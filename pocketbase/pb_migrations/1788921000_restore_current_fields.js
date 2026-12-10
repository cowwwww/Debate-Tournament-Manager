// Add fields introduced after the recovered December 2025 snapshot.
// Existing fields, collection IDs, and records are preserved.
migrate((db) => {
  const dao = new Dao(db);
  const additions = {
    tournaments: {
      importSource: "text", bestSpeakerStats: "json",
    },
    registrations: {
      tournament: "text", email: "text", phone: "text", school: "text",
      experience: "text", documents: "json", resumes: "json", judgeResume: "text",
      teamComposition: "json", accompanyingJudge: "json", sourceData: "json",
      needsAccompanyingJudge: "bool", judgeReview: "text",
      judgeObligationsRemaining: "number", judgeObligationsTotal: "number",
    },
    form_configs: { memberInfoFields: "json" },
    matches: {
      chairmanId: "text", hostName: "text", sourceMatchCode: "text",
      preparationTime: "text", matchTime: "text", meetingNumber: "text",
      voteResult: "text", bestDebater: "text", recordingUrl: "text",
      sourceJudgeText: "text", status: "text",
      sideACompetingMembers: "json", sideBCompetingMembers: "json",
    },
    team_members: { roles: "json", sourceProfile: "text", teamName: "text" },
    judges: {
      userId: "text", affiliation: "text", maxObligationRounds: "number",
      currentObligationRounds: "number",
    },
    judge_scores: { submittedAt: "date" },
    resources: { fileUrl: "text" },
  };

  for (const name of Object.keys(additions)) {
    const collection = dao.findCollectionByNameOrId(name);
    for (const fieldName of Object.keys(additions[name])) {
      if (collection.schema.getFieldByName(fieldName)) continue;
      const type = additions[name][fieldName];
      collection.schema.addField(new SchemaField({
        name: fieldName, type, required: false,
        options: type === "json" ? { maxSize: 2000000 } : {},
      }));
    }
    dao.saveCollection(collection);
  }

  // The obsolete Users table contains legacy password fields. Preserve its
  // records for recovery, but keep them accessible only to database admins.
  const legacyUsers = dao.findCollectionByNameOrId("Users");
  legacyUsers.listRule = null;
  legacyUsers.viewRule = null;
  legacyUsers.createRule = null;
  dao.saveCollection(legacyUsers);
});
