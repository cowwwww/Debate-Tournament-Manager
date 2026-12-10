routerAdd('GET', '/api/judge-directory', c => {
  const dao = $app.dao();
  const event = c.queryParam('tournamentId');
  const id = c.queryParam('id');
  const assigned = new Set();
  if (event) {
    for (const match of dao.findRecordsByFilter('matches', 'tournamentId = {:event}', '', 0, 0, { event })) {
      for (const key of match.getStringSlice('judgeIds')) assigned.add(key);
      assigned.add(match.getString('chairmanId'));
    }
  }
  const rows = dao.findRecordsByFilter('judges', id ? 'id = {:id}' : 'id != ""', '-created,id', 0, 0, { id });
  const profiles = [];
  for (const row of rows) {
    const scoped = row.getString('tournamentId');
    const approved = row.getString('status') === 'approved';
    if (event ? !(assigned.has(row.id) || approved && scoped === event) : (!approved || row.getStringSlice('judgeTypes').includes('随队评委'))) continue;
    const profile = { id: row.id, fullName: row.getString('fullName'), tournamentId: scoped, judgeTypes: row.getStringSlice('judgeTypes'), status: row.getString('status') };
    if (!event) {
      const data = row.publicExport();
      for (const field of ['created','experience','expertise','price','location','education','languages','affiliation','certifications','bio','specialties','rating','totalReviews','showContactInfo','splitVoteFrequency','professionalKnowledgeLevel','persuasionPreference','argumentationThreshold','biasAdjustment','consensusRevocable','lateArgumentAcceptance','ruleViolationSeverity','winningCriteria','topicBiasResponse','argumentTypePreference']) profile[field] = data[field];
      if (row.getBool('showContactInfo')) for (const field of ['phone','wechatId','email','contactMessage']) profile[field] = row.getString(field);
    }
    profiles.push(profile);
  }
  return c.json(200, profiles);
});
