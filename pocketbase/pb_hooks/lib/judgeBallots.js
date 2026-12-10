function check(ok, message) { if (!ok) throw new BadRequestError(message); }
const judges = room => room.people.filter(p => p.role === 'judge');
function tally(room) {
  const rows = judges(room).map(p => ({ key: p.key, name: p.name, ...room.ballots?.[p.key] }));
  const count = kind => ({ A: rows.filter(r => r[kind] === 'A').length, B: rows.filter(r => r[kind] === 'B').length });
  const impression = count('impression'), stage = count('stage'), decisive = count('decisive');
  const A = impression.A + stage.A + decisive.A, B = impression.B + stage.B + decisive.B;
  return { rows, impression, stage, decisive, A, B, winner: A === B ? '' : A > B ? 'A' : 'B' };
}
function summary(room, actor) {
  const voters = judges(room), submitted = voters.filter(p => room.ballots?.[p.key]?.submittedAt);
  const result = tally(room);
  return { submitted: submitted.length, total: voters.length, mine: room.ballots?.[actor?.key] || null,
    submittedNames: submitted.map(p => p.name), impression: room.impressionPublished ? { counts: result.impression, rows: result.rows.map(r => ({ name: r.name, impression: r.impression })) } : null,
    final: room.finalPublished ? result : null, audioError: room.resultAudioError || '',
    needsAudio: room.segments[room.index]?.kind === 'ballots' && submitted.length === voters.length && voters.length > 0 && !room.resultAudio };
}
function notebook(dao, room, actor, body) {
  const owner = actor.key === 'admin' ? String(body.judgeKey || '') : actor.key;
  check(judges(room).some(p => p.key === owner), '只有本场评委和管理员可以查看评委笔记');
  const record = dao.findRecordsByFilter('judge_notebooks', 'matchId = {:id} && judgeKey = {:key}', '', 1, 0, { id: room.matchId, key: owner })[0];
  const existing = record ? JSON.parse(record.getString('data')) : { notes: '', files: [], revision: 0 };
  if (body.mode === 'save') {
    check(actor.key === owner, '管理员只能查看评委笔记');
    check(body.revision === existing.revision, '笔记已在另一页面更新，请先重新载入，避免覆盖');
    check(typeof body.notes === 'string' && body.notes.length <= 50000, '笔记最多五万字');
    check(Array.isArray(body.files) && body.files.length <= 3, '最多上传三个附件');
    const files = body.files.map(file => {
      check(typeof file.name === 'string' && file.name.length <= 200 && ['application/pdf','image/png','image/jpeg','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.type), '附件支持 PDF、图片、TXT 和 Word');
      check(typeof file.base64 === 'string' && file.base64.length <= 2796204 && /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file.base64), '每个附件不能超过 2 MB');
      return { name: file.name, type: file.type, base64: file.base64 };
    });
    const target = record || new Record(dao.findCollectionByNameOrId('judge_notebooks'));
    target.load({ matchId: room.matchId, judgeKey: owner, data: { notes: body.notes, files, revision: existing.revision + 1, savedAt: new Date().toISOString() } });
    dao.saveRecord(target); return JSON.parse(target.getString('data'));
  }
  return existing;
}
function submit(room, actor, body) {
  check(actor.role === 'judge', '只有本场评委可以提交自己的三票');
  check(room.phase === 'running' || room.phase === 'paused', '请在比赛开始后提交投票');
  const votes = body.votes || {};
  check(['impression','stage','decisive'].every(key => ['A','B'].includes(votes[key])), '请为印象票、环节票和决胜票分别选择正方或反方');
  room.ballots = room.ballots || {};
  const old = room.ballots[actor.key];
  if (old) { check(['impression','stage','decisive'].every(key => old[key] === votes[key]), '三票已提交并锁定，不能重复修改'); return; }
  check(room.segments[room.index]?.kind === 'ballots' && room.phase === 'running', '请在比赛结束进入投票环节后提交');
  check(!room.impressionPublished, '本场已公布票型，不能继续投票');
  room.ballots[actor.key] = { impression: votes.impression, stage: votes.stage, decisive: votes.decisive, submittedAt: new Date().toISOString() };
}
function tail(room) {
  return [{ kind: 'ballots', label: '等待评审结果', duration: 0, votingTail: true },
    { kind: 'announcement', resultPart: 'impression', label: '公布印象票', duration: 0 },
    ...judges(room).flatMap(p => [
      { kind: 'announcement', resultPart: 'feedback:' + p.key, label: `${p.name}评委述票`, duration: 0 },
      { kind: 'check', label: `${p.name}评委述票`, targetKey: p.key, feedback: true, buttonLabel: '述票结束', duration: 300 },
    ]), { kind: 'announcement', resultPart: 'final', label: '公布最终赛果', duration: 0 }];
}
function texts(room, context) {
  const t = tally(room), side = s => s === 'A' ? '正方' : '反方';
  const lead = t.impression.A === t.impression.B ? '双方印象票暂时持平。' : `${side(t.impression.A > t.impression.B ? 'A' : 'B')}暂时领先。`;
  const winnerName = room.people.find(p => p.side === t.winner)?.teamName || '';
  const win = t.winner ? `${side(t.winner)}${winnerName}获胜！恭喜${side(t.winner)}辩手的精彩发挥，也感谢${side(t.winner === 'A' ? 'B' : 'A')}的出色表现，期待你们在之后的比赛中再接再厉。` : '双方总票数相同，请组委依据本赛规则确认后续处理，本场暂不宣布获胜方。';
  return { impression: `感谢各位评委的投票，下面公布印象票结果。${t.rows.map(r => `${r.name}老师将印象票投给了${side(r.impression)}。`).join('')}印象票投票结果是正方${t.impression.A}票，反方${t.impression.B}票。${lead}现在有请各位评委给出投票的原因。`,
    ...Object.fromEntries(t.rows.map(r => ['feedback:' + r.key, `有请${r.name}老师进行述票，点评结束后请点击述票结束按钮。`])),
    final: `感谢各位评委精彩的点评。下面宣布${context.tournamentName || room.timerName}，${context.round || ''}，场次${context.code || ''}的最终结果。${t.rows.map(r => `${r.name}老师的环节票投给了${side(r.stage)}，决胜票投给了${side(r.decisive)}。`).join('')}三种票每票各计一票，最终票数是正方${t.A}票，反方${t.B}票。${win}再次感谢评委、参赛选手和观众，感谢你们的参与，也感谢支持本次赛事的各位。本次会议即将结束，期待与您下次再见！请组委确认录屏及评委笔记完整保存。` };
}
function syncMatch(dao, room) {
  if (!room.finalPublished || room.resultSynced) return;
  const t = tally(room);
  const match = dao.findRecordById('matches', room.matchId);
  match.set('result', t.winner ? (t.winner === 'A' ? '正方胜' : '反方胜') : '平局');
  match.set('resultSource', 'ballots');
  match.set('voteResult', `正方${t.A}票 : 反方${t.B}票`);
  dao.saveRecord(match);
  for (const voter of judges(room)) {
    const votes = room.ballots[voter.key];
    const judgeId = voter.sourceId || voter.key.replace(/^j:/, '');
    const existing = dao.findRecordsByFilter('judge_scores', 'matchId = {:match} && judgeId = {:judge}', '', 1, 0, { match: room.matchId, judge: judgeId });
    const score = existing[0] || new Record(dao.findCollectionByNameOrId('judge_scores'));
    const a = ['impression', 'stage', 'decisive'].filter(key => votes[key] === 'A').length;
    score.load({ matchId: room.matchId, judgeId, judgeName: voter.name,
      tournamentId: match.getString('tournamentId'), sideAId: match.getString('sideAId'), sideBId: match.getString('sideBId'),
      sideAScore: a, sideBScore: 3 - a, criteriaScores: votes, status: 'submitted', submittedAt: votes.submittedAt,
      notes: '三票制：印象票、环节票、决胜票各计一票' });
    dao.saveRecord(score);
  }
  room.resultSynced = true;
}
module.exports = { judges, tally, summary, notebook, submit, tail, texts, syncMatch };
