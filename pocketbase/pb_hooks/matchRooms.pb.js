routerAdd('POST', '/api/match-room/:id/notebook', c => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'notebook'));
routerAdd('POST', '/api/match-room/:id/ballot', c => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'ballot'));
routerAdd('POST', '/api/match-room/:id/prepare-results', c => require(`${__hooks}/lib/matchRoom.js`).prepareResults(c));
routerAdd('POST', '/api/match-room/:id/prepare', (c) => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'prepare'), $apis.requireAdminAuth());
routerAdd('POST', '/api/match-room/status', (c) => require(`${__hooks}/lib/matchRoom.js`).statuses(c));
routerAdd('POST', '/api/match-room/:id/plan', (c) => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'plan'), $apis.requireAdminAuth());
routerAdd('GET', '/api/match-room/:id/info', (c) => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'info'));
routerAdd('POST', '/api/match-room/:id/login', (c) => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'login'));
routerAdd('POST', '/api/match-room/:id/state', (c) => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'state'));
routerAdd('POST', '/api/match-room/:id/action', (c) => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'action'));
routerAdd('GET', '/api/match-room/:id/admin', (c) => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'admin'), $apis.requireAdminAuth());
routerAdd('POST', '/api/match-room/:id/setup', (c) => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'setup'), $apis.requireAdminAuth());
routerAdd('POST', '/api/match-room/:id/code', (c) => require(`${__hooks}/lib/matchRoom.js`).handle(c, 'code'), $apis.requireAdminAuth());

onModelBeforeUpdate((e) => {
  const fields = ['sideAId', 'sideBId', 'sideACompetingMembers', 'sideBCompetingMembers', 'judgeIds', 'chairmanId'];
  if (!fields.some((key) => JSON.stringify(e.model.get(key)) !== JSON.stringify(e.model.originalCopy().get(key)))) return;
  const rooms = e.dao.findRecordsByFilter('match_rooms', 'matchId = {:id}', '', 1, 0, { id: e.model.id });
  if (rooms.length && ['running', 'paused'].includes(JSON.parse(rooms[0].getString('data')).phase)) {
    throw new BadRequestError('比赛已开始，请先在比赛房间重置流程，再修改上场名单或评委');
  }
}, 'matches');
