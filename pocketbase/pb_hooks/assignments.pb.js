onModelAfterCreate(e => require(`${__hooks}/lib/assignments.js`).sync(e.dao, e.model), 'matches');
onModelAfterUpdate(e => require(`${__hooks}/lib/assignments.js`).sync(e.dao, e.model), 'matches');
onModelAfterDelete(e => {
  const tasks = e.dao.findRecordsByFilter('judge_assignments', 'matchId = {:id}', '', 0, 0, { id: e.model.id });
  for (const task of tasks) e.dao.deleteRecord(task);
}, 'matches');
onModelAfterCreate(e => require(`${__hooks}/lib/assignments.js`).sync(e.dao, e.dao.findRecordById('matches', e.model.getString('matchId'))), 'judge_scores');
onModelAfterUpdate(e => require(`${__hooks}/lib/assignments.js`).sync(e.dao, e.dao.findRecordById('matches', e.model.getString('matchId'))), 'judge_scores');
onModelAfterDelete(e => require(`${__hooks}/lib/assignments.js`).sync(e.dao, e.dao.findRecordById('matches', e.model.getString('matchId'))), 'judge_scores');
