function sync(dao, match) {
  const id = match.id;
  const voters = match.getStringSlice('judgeIds').filter(key => key !== match.getString('chairmanId'));
  const tasks = dao.findRecordsByFilter('judge_assignments', 'matchId = {:id}', 'created,id', 0, 0, { id });
  const existing = {};
  for (const task of tasks) {
    const key = task.getString('judgeId');
    if (!voters.includes(key) || existing[key]) dao.deleteRecord(task);
    else existing[key] = task;
  }
  const tid = match.getString('tournamentId');
  let title = tid;
  try { const event = dao.findRecordById('tournaments', tid); title = event.getString('name') || event.getString('title'); } catch (_) {}
  const scores = dao.findRecordsByFilter('judge_scores', 'matchId = {:id}', '', 0, 0, { id });
  for (const key of voters) {
    const task = existing[key] || new Record(dao.findCollectionByNameOrId('judge_assignments'));
    const score = scores.find(s => s.getString('judgeId') === key && ['submitted','reviewed'].includes(s.getString('status')));
    const values = { matchId: id, judgeId: key, judgeName: dao.findRecordById('judges', key).getString('fullName'),
      matchName: [match.getString('round'), match.getString('room')].filter(Boolean).join(' - '),
      tournamentId: tid, tournamentName: title, status: score ? 'submitted' : task.getString('status') === 'in_progress' ? 'in_progress' : 'assigned',
      submittedAt: score?.getString('submittedAt') || '' };
    if (task.isNew() || Object.keys(values).some(field => task.getString(field) !== values[field])) {
      task.load(values); dao.saveRecord(task);
    }
  }
}
module.exports = { sync };
