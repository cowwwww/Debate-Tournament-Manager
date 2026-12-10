// Public display names for participants already placed in published matches.
// Never serialize registration/member records: those contain private application data.
routerAdd('GET', '/api/tournaments/:id/roster', c => {
  const id = c.pathParam('id');
  if (!/^[a-z0-9]{15}$/.test(id)) return c.json(400, { error: 'Invalid tournament' });
  const dao = $app.dao();
  dao.findRecordById('tournaments', id);
  const matches = dao.findRecordsByFilter('matches', 'tournamentId = {:id}', '', 10000, 0, { id });
  const teams = {}, memberIds = {};
  matches.forEach(m => {
    [m.getString('sideAId'), m.getString('sideBId')].forEach(key => { if (key) teams[key] = true; });
    ['sideACompetingMembers', 'sideBCompetingMembers'].forEach(field => {
      m.getStringSlice(field).forEach(key => { memberIds[key] = true; });
    });
  });
  const registrations = [], members = [];
  Object.keys(teams).forEach(key => {
    try { const r = dao.findRecordById('registrations', key); if ((r.getString('tournamentId') || r.getString('tournament')) === id) registrations.push({ id: key, teamName: r.getString('teamName') }); } catch (_) {}
  });
  Object.keys(memberIds).forEach(key => {
    try { const r = dao.findRecordById('team_members', key); const registrationId = r.getString('registrationId') || r.getString('teamname');
      if (registrations.some(team => team.id === registrationId)) members.push({ id: key, registrationId, name: r.getString('name') });
    } catch (_) {}
  });
  return c.json(200, { registrations, members });
});
