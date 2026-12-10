// Anonymous applications and their members must be saved together.
onRecordBeforeCreateRequest(e => {
  if (!$apis.requestInfo(e.httpContext).admin) throw new ForbiddenError('请通过赛事报名表提交完整报名');
}, 'registrations', 'team_members');

routerAdd('POST', '/api/tournaments/:id/register', c => {
  const body = $apis.requestInfo(c).data;
  const tournamentId = c.pathParam('id');
  if (!/^[a-f0-9-]{36}$/.test(body.requestId || '')) throw new BadRequestError('请刷新报名表后重试');
  const key = $security.hs256(tournamentId + ':' + body.requestId, $app.settings().adminAuthToken.secret).slice(0, 15);
  $app.dao().runInTransaction(dao => {
    // A retry after a lost response must not create a second application.
    if (dao.findRecordsByFilter('registrations', 'id = {:id}', '', 1, 0, { id: key }).length) return;
    const event = dao.findRecordById('tournaments', tournamentId);
    const deadline = Date.parse(event.getString('registrationDeadline'));
    if (['active', 'completed', 'closed'].includes(event.getString('status')) || Date.now() > deadline)
      throw new BadRequestError('本赛事报名已截止');
    const form = dao.findRecordsByFilter('form_configs', 'tournamentId = {:id}', '-updated,id', 1, 0, { id: tournamentId })[0];
    if (form && !form.getBool('isActive')) throw new BadRequestError('本赛事报名表已停用');
    const rows = body.members;
    const individual = event.getInt('playersPerTeam') === 1 || event.getString('teamsize') === '1';
    const fields = form ? JSON.parse(form.getString('fields') || '[]') : [];
    const field = fields.find(f => f.type === 'team_members') || {};
    const min = individual ? 1 : field.minTeamMembers || form?.getInt('minTeamMembers') || 4;
    const max = individual ? 1 : field.maxTeamMembers || form?.getInt('maxTeamMembers') || 12;
    if (!Array.isArray(rows) || rows.length < min || rows.length > max || rows.some(row => !row || typeof row.name !== 'string' || !row.name.trim()))
      throw new BadRequestError('请按赛事人数要求填写完整参赛名单');
    const teamName = individual ? rows[0].name.trim() : String(body.teamName || '').trim();
    if (!teamName) throw new BadRequestError('请填写队伍名称');
    const detail = body.detail || {};
    if (detail.accompanyingJudge && form && !form.getBool('allowJudgeSelection')) throw new BadRequestError('本赛事未开放随评报名');
    if (individual && detail.accompanyingJudge) detail.accompanyingJudge.isCompeting = false;
    const values = body.values || {};
    const omitted = new Set(['category']);
    if (individual && fields.some(f => ['contact_name','participant_name','name'].includes(f.id))) omitted.add('team_name');
    const validate = (field, value) => {
      const text = String(value || '').trim();
      if (!text) {
        if (field.required) throw new BadRequestError('请填写' + field.label);
        return;
      }
      if (field.minLength && text.length < field.minLength || field.maxLength && text.length > field.maxLength)
        throw new BadRequestError(field.label + '长度不符合要求');
      if (field.type === 'select' && Array.isArray(field.options) && !field.options.includes(text))
        throw new BadRequestError(field.label + '选项无效');
      if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text))
        throw new BadRequestError(field.label + '格式无效');
    };
    for (const field of fields) {
      if (!omitted.has(field.id) && !['team_members','judge_selection','file'].includes(field.type)) validate(field, values[field.id]);
    }
    if (form) {
      const columns = JSON.parse(form.getString('memberInfoFields') || '[]');
      for (const [index] of rows.entries()) for (const col of columns) validate(col, detail.members?.[index]?.[col.id]);
      if (detail.accompanyingJudge) for (const col of columns) validate(col, detail.accompanyingJudge.columns?.[col.id]);
    }
    const fileFields = form ? fields.filter(f => f.type === 'file') : [
      { id:'documents', label:'证件照片', accept:'.jpg,.jpeg,.png' },
      { id:'resumes', label:'随评履历证明', accept:'.jpg,.jpeg,.png,.pdf' },
    ];
    const files = body.files || {};
    if (Object.keys(files).some(key => !fileFields.some(f => f.id === key))) throw new BadRequestError('附件与赛事报名表不符');
    for (const field of fileFields) {
      const file = files[field.id];
      if (!file && !field.required) continue;
      if (!file || typeof file.filename !== 'string' || file.filename.length > 180 ||
          typeof file.base64 !== 'string' || !file.base64.length || file.base64.length > 2796204 ||
          !/^[A-Za-z0-9+/]+={0,2}$/.test(file.base64)) throw new BadRequestError('请提交有效附件，每份不超过 2 MB');
      const ext = (file.filename.toLowerCase().match(/\.[a-z0-9]+$/) || [])[0];
      if (!['.jpg','.jpeg','.png','.pdf','.doc','.docx','.txt'].includes(ext) ||
          (field.accept && field.accept.split(',').every(x => x.trim().startsWith('.')) && !field.accept.toLowerCase().split(',').map(x => x.trim()).includes(ext)))
        throw new BadRequestError('附件格式与报名表不符');
      const attachment = new Record(dao.findCollectionByNameOrId('application_files'));
      attachment.load({ registrationId:key, label:field.label || field.id, filename:file.filename, content:{ base64:file.base64 } });
      dao.saveRecord(attachment);
    }
    const registration = new Record(dao.findCollectionByNameOrId('registrations'));
    registration.id = key;
    registration.load({ tournamentId, tournament: tournamentId, teamName, participants: rows.map(r => r.name.trim()),
      contact: body.contact || '', wechatId: body.wechatId || '', school: body.school || '', experience: body.experience || '',
      status: 'pending', paymentStatus: 'pending', notes: String(body.notes || '').replace(/__form_detail__/g, 'form detail') + '\n__form_detail__\n' + JSON.stringify(detail) });
    dao.saveRecord(registration);
    rows.forEach((row, index) => {
      const member = new Record(dao.findCollectionByNameOrId('team_members'));
      member.load({ tournamentId, registrationId: key, teamName, name: row.name.trim(), role: individual || index ? 'member' : 'leader',
        isCompeting: individual || index !== 0 || detail.leaderCompeting !== false, school: row.school || '', year: row.year || '',
        contact: row.contact || '', experience: row.experience || '' });
      dao.saveRecord(member);
    });
  });
  return c.json(200, { id: key });
});

onModelBeforeUpdate(e => {
  const record = e.model, old = record.originalCopy();
  if (record.getString('status') === old.getString('status') && record.getString('tournamentId') === old.getString('tournamentId')) return;
  const scheduled = e.dao.findRecordsByFilter('matches', 'sideAId = {:id} || sideBId = {:id}', '', 1, 0, { id: record.id });
  if (scheduled.length && (record.getString('status') !== 'approved' || record.getString('tournamentId') !== old.getString('tournamentId')))
    throw new BadRequestError('报名已进入对阵，请先处理相关场次');
}, 'registrations');
onModelBeforeDelete(e => {
  const id = e.model.id;
  if (e.dao.findRecordsByFilter('matches', 'sideAId = {:id} || sideBId = {:id}', '', 1, 0, { id }).length)
    throw new BadRequestError('报名已进入对阵，无法删除');
  if (e.dao.findRecordsByFilter('team_members', 'registrationId = {:id}', '', 1, 0, { id }).length)
    throw new BadRequestError('请通过报名管理一并清理队员');
}, 'registrations');
routerAdd('DELETE', '/api/registration/:id', c => {
  const id = c.pathParam('id');
  $app.dao().runInTransaction(dao => {
    const team = dao.findRecordById('registrations', id);
    for (const member of dao.findRecordsByFilter('team_members', 'registrationId = {:id}', '', 0, 0, { id })) {
      dao.deleteRecord(member);
    }
    for (const file of dao.findRecordsByFilter('application_files', 'registrationId = {:id}', '', 0, 0, { id })) dao.deleteRecord(file);
    dao.deleteRecord(team);
  });
  return c.noContent(204);
}, $apis.requireAdminAuth());

onModelBeforeDelete(e => {
  const id = e.model.id;
  if (e.dao.findRecordsByFilter('matches', 'chairmanId = {:id} || judgeIds ~ {:id}', '', 1, 0, { id }).length)
    throw new BadRequestError('评委或主席已分配到场次，无法删除');
}, 'judges');
onModelBeforeDelete(e => {
  const id = e.model.id;
  if (e.dao.findRecordsByFilter('matches', 'sideACompetingMembers ~ {:id} || sideBCompetingMembers ~ {:id}', '', 1, 0, { id }).length)
    throw new BadRequestError('此人已进入上场名单，无法删除');
  const judge = e.dao.findRecordsByFilter('judges', 'sourceMemberId = {:id}', '', 1, 0, { id })[0];
  if (judge && e.dao.findRecordsByFilter('matches', 'chairmanId = {:id} || judgeIds ~ {:id}', '', 1, 0, { id: judge.id }).length)
    throw new BadRequestError('此随评已分配场次，无法删除');
}, 'team_members');
