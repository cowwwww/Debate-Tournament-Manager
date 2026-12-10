function check(ok, message) { if (!ok) throw new BadRequestError(message); }
function matches(dao, id) {
  return dao.findRecordsByFilter('matches', 'tournamentId = {:id}', 'created,id', 0, 0, { id });
}
function number(match) { return Number(match.getString('round').match(/\d+/)?.[0] || 0); }
function winner(match) {
  const result = match.getString('result');
  if (result === '正方胜' || result === '轮空晋级') return match.getString('sideAId');
  return result === '反方胜' ? match.getString('sideBId') : '';
}
function create(dao, id, type, round, position, a, b, rosterA, rosterB) {
  const roster = team => {
    if (!team) return [];
    const members = dao.findRecordsByFilter('team_members', 'registrationId = {:id} && isCompeting = true', 'created,id', 0, 0, { id: team });
    const event = dao.findRecordById('tournaments', id);
    const count = event.getInt('playersPerTeam') || 4;
    return members.length === count ? members.map(m => m.id) : [];
  };
  const record = new Record(dao.findCollectionByNameOrId('matches'));
  record.load({ tournamentId: id, bracketType: type, bracketPosition: position,
    round: `第${round}轮`, sideAId: a, sideBId: b, judgeIds: [],
    sideACompetingMembers: rosterA || roster(a), sideBCompetingMembers: rosterB || roster(b),
    result: b ? '' : '轮空晋级', status: b ? 'scheduled' : 'completed' });
  dao.saveRecord(record);
}
function setEventStatus(dao, id, status) {
  const event = dao.findRecordById('tournaments', id);
  if (event.getString('status') !== status) {
    event.set('status', status);
    dao.saveRecord(event);
  }
}
function advance(dao, id) {
  const all = matches(dao, id);
  if (!all.length) return;
  if (all.every(m => m.getString('bracketType') === 'round_robin')) {
    setEventStatus(dao, id, all.every(m => m.getString('result')) ? 'completed' : 'active');
    return;
  }
  if (all.some(m => m.getString('bracketType') !== 'single_elimination')) return;
  const latest = Math.max(...all.map(number));
  const round = all.filter(m => number(m) === latest).sort((a, b) => a.getInt('bracketPosition') - b.getInt('bracketPosition'));
  if (round.length === 1) {
    setEventStatus(dao, id, winner(round[0]) ? 'completed' : 'active');
    return;
  }
  if (round.some(m => !winner(m))) return;
  const winners = round.map(winner);
  const roster = m => m.getStringSlice(winner(m) === m.getString('sideAId') ? 'sideACompetingMembers' : 'sideBCompetingMembers');
  for (let i = 0; i < winners.length; i += 2) create(dao, id, 'single_elimination', latest + 1, i / 2,
    winners[i], winners[i + 1] || '', roster(round[i]), round[i + 1] ? roster(round[i + 1]) : []);
}
function generate(dao, id, body) {
  check(!matches(dao, id).length, '该赛事已有对阵，请编辑现有对阵');
  dao.findRecordById('tournaments', id);
  check(Array.isArray(body.teamIds), '请选择参赛者');
  const teams = [...new Set(body.teamIds)];
  check(teams.length >= 2 && teams.length <= 256, '请选择 2 至 256 个参赛队伍或个人');
  for (const teamId of teams) {
    const team = dao.findRecordById('registrations', teamId);
    check((team.getString('tournamentId') || team.getString('tournament')) === id && team.getString('status') === 'approved', '参赛者必须属于本赛事并已审核通过');
  }
  const type = body.bracketType || 'single_elimination';
  check(['single_elimination', 'round_robin'].includes(type), '不支持的赛制');
  setEventStatus(dao, id, 'active');
  if (type === 'round_robin') {
    const rotating = teams.slice();
    if (rotating.length % 2) rotating.push('');
    for (let round = 1; round < rotating.length; round++) {
      for (let i = 0; i < rotating.length / 2; i++) {
        const a = rotating[i], b = rotating[rotating.length - 1 - i];
        if (a && b) create(dao, id, type, round, i, a, b);
      }
      rotating.splice(1, 0, rotating.pop());
    }
  } else {
    // Distribute first-round byes to fill a power-of-two bracket.
    const size = Math.pow(2, Math.ceil(Math.log2(teams.length)));
    let cursor = 0;
    const byes = size - teams.length;
    for (let i = 0; i < size / 2; i++) create(dao, id, type, 1, i, teams[cursor++], i < byes ? '' : teams[cursor++]);
  }
}
function handle(c, operation) {
  const id = c.pathParam('id');
  const body = $apis.requestInfo(c).data;
  $app.dao().runInTransaction(dao => {
    if (operation === 'generate') generate(dao, id, body);
    else {
      const all = matches(dao, id);
      check(all.length && all.every(m => m.getString('bracketType') === 'single_elimination'), '仅自动生成的淘汰赛支持晋级');
      advance(dao, id);
    }
  });
  return c.json(200, { ok: true });
}
function protect(dao, record, deleting) {
  const old = deleting ? record : record.originalCopy();
  const fields = ['result', 'sideAId', 'sideBId', 'round', 'tournamentId', 'bracketType', 'bracketPosition'];
  const hasScores = () => dao.findRecordsByFilter('judge_scores', 'matchId = {:id}', '', 1, 0, { id: record.id }).length > 0;
  if (deleting) {
    check(!hasScores(), '已有评分的场次不能删除');
    check(!dao.findRecordsByFilter('match_rooms', 'matchId = {:id}', '', 1, 0, { id: record.id }).length, '已配置房间的场次不能直接删除');
  }
  if (!deleting && old.getString('resultSource') === 'ballots') {
    const resolvingTie = old.getString('result') === '平局' && ['正方胜','反方胜'].includes(record.getString('result')) && record.getString('rulingReason').trim();
    const fixed = [...(resolvingTie ? [] : ['result', 'rulingReason']), 'voteResult', 'resultSource', 'sideAId', 'sideBId', 'judgeIds', 'chairmanId', 'sideACompetingMembers', 'sideBCompetingMembers'];
    check(!fixed.some(f => JSON.stringify(old.get(f)) !== JSON.stringify(record.get(f))), '房间已公布赛果，计票和上场名单已锁定');
  }
  if (!deleting && JSON.stringify(old.get('judgeIds')) !== JSON.stringify(record.get('judgeIds'))) {
    check(!hasScores(), '已有评分，不能更换评委');
  }
  if (!deleting && !fields.some(f => JSON.stringify(old.get(f)) !== JSON.stringify(record.get(f)))) return;
  if (old.getString('bracketType') === 'single_elimination') {
    check(!deleting, '自动生成的淘汰赛不能单独删除场次，以免破坏晋级关系');
    if (number(old) > 1) check(!['sideAId','sideBId'].some(f => old.getString(f) !== record.getString(f)), '晋级对阵的选手由上一轮赛果决定');
    if (['sideAId','sideBId'].some(f => old.getString(f) !== record.getString(f))) {
      const occupied = matches(dao, old.getString('tournamentId')).filter(m => m.id !== record.id && number(m) === number(old));
      const teams = [record.getString('sideAId'), record.getString('sideBId')].filter(Boolean);
      check(!occupied.some(m => teams.includes(m.getString('sideAId')) || teams.includes(m.getString('sideBId'))), '参赛者已在本轮其他场次');
    }
    check(!['round', 'tournamentId', 'bracketType', 'bracketPosition'].some(f => JSON.stringify(old.get(f)) !== JSON.stringify(record.get(f))), '自动对阵的轮次和位置不能更改');
    check(!matches(dao, old.getString('tournamentId')).some(m => number(m) > number(old)), '下一轮已生成，不能修改已晋级场次的胜方、队伍或轮次');
  }
  if (!deleting && ['sideAId', 'sideBId'].some(f => old.getString(f) !== record.getString(f))) {
    check(!dao.findRecordsByFilter('judge_scores', 'matchId = {:id}', '', 1, 0, { id: record.id }).length, '本场已有评分，不能更换参赛队伍');
    check(!old.getString('result'), '请先清除原赛果再更换参赛队伍');
  }
}
function validateScoreInput(body, creating) {
  for (const field of ['sideAScore', 'sideBScore']) {
    if (!creating && !Object.prototype.hasOwnProperty.call(body, field)) continue;
    const value = body[field];
    const numeric = typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
    check(numeric && Number.isFinite(Number(value)) && Number(value) >= 0, '请填写双方的有效分数，零分可填 0');
  }
}
function validateScore(dao, score, updating) {
  const match = dao.findRecordById('matches', score.getString('matchId'));
  check(score.getString('judgeId') !== match.getString('chairmanId') && match.getStringSlice('judgeIds').includes(score.getString('judgeId')), '评分者必须是本场已分配评委');
  check(score.getString('tournamentId') === match.getString('tournamentId') &&
    score.getString('sideAId') === match.getString('sideAId') && score.getString('sideBId') === match.getString('sideBId'), '评分的赛事及双方必须与场次一致');
  check(score.getFloat('sideAScore') >= 0 && score.getFloat('sideBScore') >= 0, '评分不能为负数');
  if (!updating) {
    const existing = dao.findRecordsByFilter('judge_scores', 'matchId = {:match} && judgeId = {:judge}', '', 1, 0,
      { match: match.id, judge: score.getString('judgeId') });
    check(!existing.length, '该评委已提交本场评分');
  }
  if (updating) {
    const old = score.originalCopy();
    check(['matchId', 'judgeId'].every(f => old.getString(f) === score.getString(f)), '不能更换评分所属场次或评委');
    if (match.getString('bracketType') === 'single_elimination') {
      check(!matches(dao, match.getString('tournamentId')).some(m => number(m) > number(match)), '下一轮已生成，评分已锁定');
    }
  }
}
function validateMatch(dao, record) {
  const id = record.getString('tournamentId');
  const sides = [record.getString('sideAId'), record.getString('sideBId')].filter(Boolean);
  check(new Set(sides).size === sides.length, '正反方不能是同一个参赛者');
  const old = record.originalCopy();
  for (const field of ['sideAId', 'sideBId']) {
    const key = record.getString(field);
    if (key && (record.isNew() || old.getString(field) !== key || old.getString('tournamentId') !== id)) {
      const team = dao.findRecordById('registrations', key);
      check((team.getString('tournamentId') || team.getString('tournament')) === id && team.getString('status') === 'approved', '只能安排本赛事已通过审核的报名');
    }
  }
  for (const judgeId of new Set([...record.getStringSlice('judgeIds'), record.getString('chairmanId')].filter(Boolean))) {
    const judge = dao.findRecordById('judges', judgeId);
    const previouslyAssigned = !record.isNew() && [...old.getStringSlice('judgeIds'),old.getString('chairmanId')].includes(judgeId);
    if (!previouslyAssigned) check(!['pending','rejected'].includes(judge.getString('status')), '只能分配审核通过的评委');
    check(!judge.getString('tournamentId') || judge.getString('tournamentId') === id, '不能分配其他赛事的专属评委');
    if (judge.getStringSlice('judgeTypes').includes('随队评委')) {
      if (judge.getString('sourceMemberId') && judge.getString('teamId')) {
        const team = dao.findRecordById('registrations', judge.getString('teamId'));
        check(team.getString('status') === 'approved', '随评所属报名尚未通过审核');
      }
      check(judge.getString('tournamentId') === id, '随队评委只能分配到所属赛事');
      check(![record.getString('sideAId'), record.getString('sideBId')].includes(judge.getString('teamId')), '随队评委不能评判自己队伍的比赛');
    }
  }
  const result = record.getString('result');
  if (['正方胜', '反方胜', '平局'].includes(result)) check(record.getString('sideAId') && record.getString('sideBId'), '赛果需要双方参赛队伍');
  if (result === '轮空晋级') check(record.getString('sideAId') && !record.getString('sideBId'), '轮空场次只能有正方参赛者');
  if (result) record.set('status', 'completed');
  else if (record.getString('status') === 'completed') record.set('status', 'scheduled');
}
function scoreResult(dao, matchId) {
  const match = dao.findRecordById('matches', matchId);
  if (match.getString('result') && match.getString('resultSource') !== 'scores') return;
  const assigned = [...new Set(match.getStringSlice('judgeIds'))].filter(id => id !== match.getString('chairmanId'));
  const scores = dao.findRecordsByFilter('judge_scores', 'matchId = {:id}', '-updated,-created', 0, 0, { id: matchId });
  const submitted = assigned.map(id => scores.find(s => s.getString('judgeId') === id && ['submitted', 'reviewed'].includes(s.getString('status'))));
  let result = '';
  if (assigned.length && submitted.every(Boolean)) {
    const margin = submitted.reduce((sum, s) => sum + s.getFloat('sideAScore') - s.getFloat('sideBScore'), 0);
    result = margin === 0 ? '平局' : margin > 0 ? '正方胜' : '反方胜';
  }
  if (match.getString('result') === result) return;
  match.set('result', result);
  match.set('resultSource', 'scores');
  dao.saveRecord(match);
}
module.exports = { handle, advance, protect, validateMatch, validateScoreInput, validateScore, scoreResult };
