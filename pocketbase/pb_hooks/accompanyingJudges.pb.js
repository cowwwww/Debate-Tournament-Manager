onModelBeforeCreate((event) => {
  require(`${__hooks}/lib/accompanyingJudges.js`).normalizeRoles(event.model, false);
}, "team_members");

onModelBeforeUpdate((event) => {
  require(`${__hooks}/lib/accompanyingJudges.js`).normalizeRoles(event.model, true);
}, "team_members");

onModelAfterCreate((event) => {
  require(`${__hooks}/lib/accompanyingJudges.js`).syncMember(event.dao, event.model, false);
}, "team_members");

onModelAfterUpdate((event) => {
  require(`${__hooks}/lib/accompanyingJudges.js`).syncMember(event.dao, event.model, false);
}, "team_members");

onModelAfterDelete((event) => {
  require(`${__hooks}/lib/accompanyingJudges.js`).syncMember(event.dao, event.model, true);
}, "team_members");

onModelAfterCreate((event) => {
  require(`${__hooks}/lib/accompanyingJudges.js`).materializeRegistrationJudge(event.dao, event.model);
}, "registrations");

onModelAfterUpdate((event) => {
  const sync = require(`${__hooks}/lib/accompanyingJudges.js`);
  const members = event.dao.findRecordsByFilter("team_members", "registrationId = {:id}", "", 0, 0, { id: event.model.id });
  for (const member of members) {
    sync.syncMember(event.dao, member, false);
    const state = event.model.getString('status');
    if (state !== event.model.originalCopy().getString('status')) {
      const judge = event.dao.findRecordsByFilter('judges', 'sourceMemberId = {:id}', '', 1, 0, { id: member.id })[0];
      if (judge && judge.getString('status') === event.model.originalCopy().getString('status')) {
        judge.set('status', state);
        event.dao.saveRecord(judge);
      }
    }
  }
}, "registrations");

onAfterBootstrap((event) => {
  // Repair missed historical syncs, including registrations saved only in notes.
  const sync = require(`${__hooks}/lib/accompanyingJudges.js`);
  if (!event.app.dao().findCollectionByNameOrId('judges').schema.getFieldByName('sourceMemberId')) return;
  event.app.dao().runInTransaction((dao) => {
    const registrations = dao.findRecordsByFilter("registrations", 'id != ""', "", 0, 0);
    for (const registration of registrations) {
      try { sync.materializeRegistrationJudge(dao, registration); }
      catch (error) { throw new Error(`Registration judge recovery failed: ${error}`); }
    }
    const members = dao.findRecordsByFilter("team_members", 'id != ""', "", 0, 0);
    for (const member of members) {
      try { sync.syncMember(dao, member, false); }
      catch (error) { throw new Error(`Team member judge recovery failed: ${error}`); }
    }
  });
});
