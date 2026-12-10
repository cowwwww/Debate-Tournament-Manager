function role(value) {
  if (["随评", "随队评委", "accompanying_judge"].includes(value)) return "accompanying_judge";
  if (["领队", "leader"].includes(value)) return "leader";
  return "member";
}

function normalizeRoles(member, updating) {
  const primary = role(member.getString("role"));
  let roles = member.getStringSlice("roles").map(role);
  if (updating) {
    const old = member.originalCopy();
    if (role(old.getString("role")) !== primary &&
        JSON.stringify(old.getStringSlice("roles")) === JSON.stringify(member.getStringSlice("roles"))) {
      roles = [primary];
    }
  }
  member.set("roles", [...new Set(roles.length ? roles : [primary])]);
}

function updateIfChanged(dao, record, values) {
  const changed = record.isNew() || Object.keys(values).some((key) => {
    const actual = Array.isArray(values[key]) ? record.getStringSlice(key) : record.get(key);
    return JSON.stringify(actual) !== JSON.stringify(values[key]);
  });
  if (!changed) return;
  for (const key of Object.keys(values)) record.set(key, values[key]);
  dao.saveRecord(record);
}

function syncMember(dao, member, deleted) {
  const active = !deleted && (role(member.getString("role")) === "accompanying_judge" ||
    member.getStringSlice("roles").map(role).includes("accompanying_judge"));
  let judge;
  try { judge = dao.findRecordsByFilter("judges", "sourceMemberId = {:id}", "", 1, 0, { id: member.id })[0]; }
  catch (error) { throw new Error(`Find linked judge: ${error}`); }
  const registrationId = member.getString("registrationId") || member.getString("teamname");
  let registrationStatus = '';
  let teamName = member.getString("teamName");
  let tournamentId = member.getString("tournamentId");
  try { const team = dao.findRecordById("registrations", registrationId); registrationStatus = team.getString("status"); teamName = team.getString("teamName") || teamName; tournamentId = team.getString("tournamentId") || team.getString("tournament") || tournamentId; }
  catch { /* Deleted registrations can still have historical match records. */ }

  if (!judge && active) {
    // Adopt an unlinked legacy profile only when both the person and team match.
    const legacy = dao.findRecordsByFilter("judges", "fullName = {:name}", "created", 0, 0,
      { name: member.getString("name") }).filter((candidate) =>
        !candidate.getString("sourceMemberId") && (
          candidate.getString("teamId") === registrationId ||
          (!candidate.getString("teamId") && teamName && candidate.getString("teamName") === teamName && candidate.getString("tournamentId") === tournamentId)
        ));
    judge = legacy.length === 1 ? legacy[0] : null;
  }
  if (!active) {
    if (judge) updateIfChanged(dao, judge, {
      judgeTypes: judge.getStringSlice("judgeTypes").filter((type) => type !== "随队评委"),
      teamId: "", teamName: "", tournamentId: "",
    });
    return;
  }

  const fresh = !judge;
  if (fresh) judge = new Record(dao.findCollectionByNameOrId("judges"));
  const values = {
    sourceMemberId: member.id,
    fullName: member.getString("name"),
    experience: member.getString("experience") || member.getString("sourceProfile"),
    phone: member.getString("contact"), wechatId: member.getString("contact"),
    teamId: registrationId, teamName, tournamentId,
    judgeTypes: [...new Set([...judge.getStringSlice("judgeTypes"), "随队评委"])],
  };
  if (fresh) Object.assign(values, { status: registrationStatus || "pending", obligationsLeft: 3, totalObligations: 3 });
  try { updateIfChanged(dao, judge, values); }
  catch (error) { throw new Error(`Save synced judge: ${error}`); }
}

function materializeRegistrationJudge(dao, registration) {
  const marker = registration.getString("notes").match(/__form_detail__\s*([\s\S]*)/);
  let detail;
  try { detail = marker ? JSON.parse(marker[1]) : null; } catch { return; }
  const submitted = detail && detail.accompanyingJudge;
  if (!submitted) return;
  const columns = submitted.columns || submitted;
  const name = String(columns.member_name || columns.name || "").trim();
  if (!name) return;
  const linked = dao.findRecordsByFilter("team_members", "registrationJudgeSource = {:id}", "", 1, 0, { id: registration.id });
  if (linked.length) return;
  const existing = dao.findRecordsByFilter("team_members", "registrationId = {:id} && name = {:name}", "", 0, 0, { id: registration.id, name });
  // Do not overwrite a role already edited in the review screen.
  if (existing.length === 1) {
    updateIfChanged(dao, existing[0], { registrationJudgeSource: registration.id });
    return;
  }
  const member = new Record(dao.findCollectionByNameOrId("team_members"));
  updateIfChanged(dao, member, {
    registrationJudgeSource: registration.id, registrationId: registration.id,
    tournamentId: registration.getString("tournamentId") || registration.getString("tournament"),
    teamName: registration.getString("teamName"), name,
    role: "accompanying_judge", roles: ["accompanying_judge"],
    school: columns.member_school || columns.school || "",
    year: columns.member_year || columns.year || "",
    contact: columns.member_phone || columns.member_wechat || columns.contact || "",
    experience: submitted.resume || submitted.experience || "",
    isCompeting: submitted.isCompeting === true,
  });
}

module.exports = { normalizeRoles, syncMember, materializeRegistrationJudge };
