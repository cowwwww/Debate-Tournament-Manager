routerAdd('POST', '/api/brackets/:id/generate', c => require(`${__hooks}/lib/brackets.js`).handle(c, 'generate'), $apis.requireAdminAuth());
routerAdd('POST', '/api/brackets/:id/advance', c => require(`${__hooks}/lib/brackets.js`).handle(c, 'advance'), $apis.requireAdminAuth());
onModelBeforeCreate(e => require(`${__hooks}/lib/brackets.js`).validateMatch(e.dao, e.model), 'matches');
onModelBeforeUpdate(e => {
  const brackets = require(`${__hooks}/lib/brackets.js`);
  brackets.protect(e.dao, e.model, false);
  brackets.validateMatch(e.dao, e.model);
}, 'matches');
onModelBeforeDelete(e => require(`${__hooks}/lib/brackets.js`).protect(e.dao, e.model, true), 'matches');
onModelAfterUpdate(e => {
  if (e.model.getString('bracketType') && (e.model.getString('result') || e.model.originalCopy().getString('result'))) {
    e.dao.runInTransaction(dao => require(`${__hooks}/lib/brackets.js`).advance(dao, e.model.getString('tournamentId')));
  }
}, 'matches');
onModelAfterCreate(e => require(`${__hooks}/lib/brackets.js`).scoreResult(e.dao, e.model.getString('matchId')), 'judge_scores');
onModelAfterUpdate(e => require(`${__hooks}/lib/brackets.js`).scoreResult(e.dao, e.model.getString('matchId')), 'judge_scores');
onModelBeforeCreate(e => require(`${__hooks}/lib/brackets.js`).validateScore(e.dao, e.model, false), 'judge_scores');
onModelBeforeUpdate(e => require(`${__hooks}/lib/brackets.js`).validateScore(e.dao, e.model, true), 'judge_scores');

onModelBeforeDelete(e => {
  const brackets = require(`${__hooks}/lib/brackets.js`);
  brackets.validateScore(e.dao, e.model, true);
}, 'judge_scores');
onModelAfterDelete(e => require(`${__hooks}/lib/brackets.js`).scoreResult(e.dao, e.model.getString('matchId')), 'judge_scores');
// Room publication itself writes scores using the DAO within its transaction.
onRecordBeforeUpdateRequest(e => {
  require(`${__hooks}/lib/brackets.js`).validateScoreInput($apis.requestInfo(e.httpContext).data, false);
  const match = $app.dao().findRecordById('matches', e.record.getString('matchId'));
  if (match.getString('resultSource') === 'ballots') throw new BadRequestError('房间正式投票已锁定');
}, 'judge_scores');
onRecordBeforeDeleteRequest(e => {
  const match = $app.dao().findRecordById('matches', e.record.getString('matchId'));
  if (match.getString('resultSource') === 'ballots') throw new BadRequestError('房间正式投票已锁定');
}, 'judge_scores');

onRecordBeforeUpdateRequest(e => {
  if (e.record.getString('result') === e.record.originalCopy().getString('result')) return;
  const rooms = $app.dao().findRecordsByFilter('match_rooms', 'matchId = {:id}', '', 1, 0, { id: e.record.id });
  if (rooms.length && !JSON.parse(rooms[0].getString('data')).finalPublished)
    throw new BadRequestError('本场已采用房间投票，须先完成评委投票和述票');
}, 'matches');
onRecordBeforeCreateRequest(e => {
  require(`${__hooks}/lib/brackets.js`).validateScoreInput($apis.requestInfo(e.httpContext).data, true);
  const rooms = $app.dao().findRecordsByFilter('match_rooms', 'matchId = {:id}', '', 1, 0, { id: e.record.getString('matchId') });
  if (rooms.length) throw new BadRequestError('本场评分由比赛房间写入');
}, 'judge_scores');
