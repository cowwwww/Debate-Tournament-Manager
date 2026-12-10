const ballots = require(`${__hooks}/lib/judgeBallots.js`);
const TTL = 12 * 60 * 60 * 1000;
const ONLINE = 45000;
function hash(value) { return $security.hs256(value, $app.settings().adminAuthToken.secret); }
function codeHash(id, code) { return hash(`code:${id}:${String(code).trim().toLowerCase()}`); }
function encryptedCode(code) { return $security.encrypt(code, hash('room-code-storage').slice(0, 32)); }
function savedCode(person) {
  try { return person.encryptedCode ? $security.decrypt(person.encryptedCode, hash('room-code-storage').slice(0, 32)) : ''; }
  catch { return ''; }
}
function list(record, key) { return record.getStringSlice(key); }
function fingerprint(match) {
  return JSON.stringify(['sideAId', 'sideBId', 'sideACompetingMembers', 'sideBCompetingMembers', 'judgeIds', 'chairmanId'].map(k => match.get(k)));
}
function read(record) { return record ? JSON.parse(record.getString('data')) : null; }
function check(ok, message) { if (!ok) throw new BadRequestError(message); }
function media(url) {
  check(typeof url === 'string' && (url.startsWith('/') && !url.startsWith('//') || /^https:\/\//.test(url)), '音频地址必须为站内路径或 HTTPS 地址');
  return url;
}
function roster(dao, match) {
  const entries = [], seen = {};
  for (const side of ['A', 'B']) {
    const teamId = match.getString(`side${side}Id`);
    check(teamId, '请先填写双方队伍');
    const team = dao.findRecordById('registrations', teamId);
    const ids = list(match, `side${side}CompetingMembers`);
    check(ids.length > 0 && ids.every(Boolean), '请先在对阵详情保存双方的上场名单，不能留空');
    for (let index = 0; index < ids.length; index++) {
      const member = dao.findRecordById('team_members', ids[index]);
      check(member.getString('registrationId') === teamId && member.getBool('isCompeting'), '上场名单含不属于本队或未设置参赛的成员');
      check(!seen[`m:${member.id}`], '上场名单不能重复');
      seen[`m:${member.id}`] = true;
      entries.push({ key: `m:${member.id}`, name: member.getString('name'), role: 'member', side,
        position: index + 1, teamName: team.getString('teamName'), sourceId: member.id });
    }
  }
  const chairman = match.getString('chairmanId');
  const judgeIds = [...new Set([...list(match, 'judgeIds'), ...(chairman ? [chairman] : [])])];
  check(judgeIds.some(id => id !== chairman), '请先分配至少一位评委；主席可以不分配');
  for (const id of judgeIds) {
    const judge = dao.findRecordById('judges', id);
    const source = judge.getString('sourceMemberId');
    check(!source || !seen[`m:${source}`], '本场上场队员不能同时担任本场评委');
    entries.push({ key: `j:${id}`, name: judge.getString('fullName'), role: id === chairman ? 'chairman' : 'judge', sourceId: id });
  }
  return entries;
}
function matchContext(dao, match) {
  let tournamentName = '';
  try { tournamentName = dao.findRecordById('tournaments', match.getString('tournamentId')).getString('name'); } catch {}
  let topic = match.getString('topicId') || match.getString('topic') || match.getString('motion');
  try { const record = dao.findRecordById('topics', topic); topic = record.getString('title') || record.getString('content') || topic; } catch {}
  return { tournamentName, round: match.getString('round'), code: match.getString('sourceMatchCode'), topic };
}
function segments(timer, options, people, context) {
  const steps = JSON.parse(timer.getString('timerSteps') || '[]');
  check(Array.isArray(steps) && steps.length > 0 && steps.length <= 100, '计时器需要包含有效环节');
  const result = [], program = require(`${__hooks}/lib/roomProgram.js`).plan(timer, people, options, context);
  function voice(clip, label, text) {
    check(clip?.url && Number(clip.seconds) > 0 && Number(clip.seconds) <= 600, '请先生成或录制完整的播报音频');
    result.push({ kind: 'speech', label, text, duration: Number(clip.seconds), audioUrl: media(clip.url) });
  }
  function stage(step, i) {
    const optional = step.optional || ((program.chairProgram || timer.id === '9kwcwwbcuajs3i1') && /数据检验/.test(step.label));
    if (optional && options.includeOptional === false) return;
    const duration = Number(step.duration);
    check(Number.isFinite(duration) && duration > 0 && duration <= 14400, `第 ${i + 1} 环节时长无效`);
    const clips = options.stepAudio?.[i] || {};
    if (options.autoAnnouncements || clips.start?.url) voice(clips.start, `${step.label} · 开始播报`, program.steps[i].text);
    if (optional && (program.chairProgram || timer.id === '9kwcwwbcuajs3i1')) result.push({ kind: 'decision', label: '是否申请数据检验', duration: 0 });
    result.push({ kind: 'timer', label: step.label || step.title || `环节 ${i + 1}`, duration, dual: !!step.isDualTimer, preparation: i === 0 && !!options.prepFirst });
    if (options.autoAnnouncements || clips.end?.url) { voice(clips.end, `${step.label} · 结束播报`, program.steps[i].endText); result[result.length - 1].endOfStep = i; }
  }
  const prepFirst = options.prepFirst && /备赛/.test(steps[0].label || steps[0].title || '');
  if (prepFirst) {
    stage(steps[0], 0);
    result.push({ kind: 'gate', label: '等待评委到场并准备', duration: 0 });
  }
  if (options.soundChecksEnabled) for (const entry of program.checks) {
    voice(options.checkAudio?.[entry.key], entry.label, entry.text);
    result.push({ kind: 'check', label: entry.label, duration: 0, targetSide: entry.targetSide, targetKey: entry.targetKey, buttonLabel: '试音结束' });
  }
  function cues(phase) {
    for (const cue of program.cues.filter(c => c.phase === phase)) {
      voice(options.cueAudio?.[cue.key], cue.label, cue.text);
      if (cue.confirm || cue.targetSide || cue.targetKey) result.push({ kind: 'check', label: cue.label, duration: 0,
        targetSide: cue.targetSide, targetKey: cue.targetKey, targetRole: cue.confirm === 'judges' ? 'judge' : undefined,
        anyParticipant: cue.confirm === 'recording', buttonLabel: cue.confirm === 'recording' ? '已开启会议录制' : cue.targetSide ? '自我介绍结束' : cue.targetKey ? '叙票结束' : '结果已公布，继续' });
    }
  }
  cues('before');
  steps.forEach((step, i) => { if (!(prepFirst && i === 0)) stage(step, i); });
  result.push(...ballots.tail({ people }));
  return result;
}
function beginSegment(room, at) {
  if (room.index >= room.segments.length) { room.phase = 'finished'; room.remaining = 0; room.remaining2 = 0; return; }
  const segment = room.segments[room.index];
  if (segment.reveal === 'impression') room.impressionPublished = true;
  if (segment.reveal === 'final') room.finalPublished = true;
  room.remaining = segment.duration * 1000;
  room.remaining2 = segment.dual ? room.remaining : 0;
  room.activeSide = 'A'; room.tickAt = at;
}
function advance(room, now) {
  if (room.phase !== 'running') return;
  let elapsed = Math.max(0, now - room.tickAt);
  for (let guard = 0; room.phase === 'running' && guard < 1000; guard++) {
    const current = room.segments[room.index];
    if (current?.kind === 'ballots') {
      if (!room.resultAudio) { room.tickAt = now; break; }
      room.segments = room.segments.flatMap(segment => segment.kind === 'announcement' ? (room.resultAudio[segment.resultPart] || []).map(clip => ({ kind: 'speech', label: segment.label, duration: clip.seconds, audioUrl: clip.url, text: clip.text, reveal: segment.resultPart })) : [segment]);
      room.index++; beginSegment(room, now); elapsed = 0; continue;
    }
    if (current?.kind === 'announcement') { room.tickAt = now; break; }
    if (current?.kind === 'gate') {
      const judges = room.people.filter(p => p.role === 'judge');
      if (!judges.length || !judges.every(p => p.ready && p.expires > now && now - p.lastSeen < ONLINE)) { room.tickAt = now; break; }
      room.index++; beginSegment(room, now); elapsed = 0; continue;
    }
    if (current?.kind === 'check' || current?.kind === 'decision') { if (current.feedback) room.remaining = Math.max(0,room.remaining - elapsed); room.tickAt = now; break; }
    const key = room.activeSide === 'B' ? 'remaining2' : 'remaining';
    const consume = Math.min(elapsed, room[key]);
    room[key] -= consume; elapsed -= consume; room.tickAt += consume;
    if (room[key] > 0) break;
    if (room.segments[room.index].dual && room[room.activeSide === 'A' ? 'remaining2' : 'remaining'] > 0) {
      room.activeSide = room.activeSide === 'A' ? 'B' : 'A';
    } else { room.index++; beginSegment(room, room.tickAt); }
  }
}
function maybeStart(room, now) {
  const required = room.people.filter(p => room.config?.prepFirst ? p.role === 'member' : p.role !== 'chairman');
  if (room.phase === 'waiting' && required.length && required.every(p => p.ready && p.expires > now && now - p.lastSeen < ONLINE)) {
    room.phase = 'running'; room.index = 0; room.startedAt = now; beginSegment(room, now);
  }
}
function safe(room, actor, now, stale) {
  return { matchId: room.matchId, round: room.round || '', timerId: room.timerId, timerName: room.timerName,
    phase: room.phase, aiChair: !!room.config?.autoAnnouncements, prepFirst: !!room.config?.prepFirst, index: room.index, segments: room.segments.map(segment => segment.reveal === 'final' && !room.finalPublished ? { kind: 'announcement', label: segment.label, duration: 0, resultPart: 'final' } : segment), ballotStatus: ballots.summary(room, actor), remaining: room.remaining,
    remaining2: room.remaining2, activeSide: room.activeSide, tickAt: room.tickAt,
    pausedBy: room.pausedBy || '', speechReplay: room.speechReplay || 0, revision: room.revision || 0, serverNow: now, stale,
    canResume: actor?.key === room.pausedByKey || actor?.role === 'chairman' || actor?.key === 'admin',
    me: actor ? actor.key : null, canControl: actor?.role === 'chairman' || actor?.key === 'admin',
    people: room.people.map(p => ({ key: p.key, name: p.name, role: p.role, side: p.side,
      position: p.position, teamName: p.teamName, ready: !!p.ready, online: p.expires > now && now - (p.lastSeen || 0) < ONLINE })),
    config: actor?.key === 'admin' ? room.config : undefined,
    codes: actor?.key === 'admin' ? room.people.map(p => ({ key: p.key, name: p.name, code: savedCode(p) })) : undefined,
    pendingConfig: actor?.key === 'admin' ? room.pendingProgram?.config : undefined,
    pendingTimerName: actor?.key === 'admin' ? room.pendingProgram?.timerName : undefined,
    appearance: room.appearance || { backgroundColor: '#ffffff', textColor: '#000000' },
  };
}
function handle(c, op) {
  const id = c.pathParam('id');
  check(/^[a-z0-9]{15}$/.test(id), '场次编号无效');
  const request = $apis.requestInfo(c), body = request.data || {};
  const isAdmin = !!request.admin && !body.token;
  let output, status = 200;
  $app.dao().runInTransaction((dao) => {
    const match = dao.findRecordById('matches', id);
    const records = dao.findRecordsByFilter('match_rooms', 'matchId = {:id}', '', 1, 0, { id });
    let record = records[0], room = read(record);
    if (room) {
      room.round = match.getString('round');
      const currentMusic = room.segments[room.index]?.kind === 'music';
      const before = room.segments.slice(0, room.index).filter(segment => segment.kind === 'music').length;
      if (room.segments.some(segment => segment.kind === 'music')) {
        room.segments = room.segments.filter(segment => segment.kind !== 'music'); room.index -= before;
        if (currentMusic) beginSegment(room, Date.now());
      }
    }
    const now = Date.now();
    if (room) ensureVoting(room);
    if (op === 'info') { output = { configured: !!room, round: match.getString('round'), timerName: room?.timerName || '' }; return; }
    if (op === 'admin' && !room) { output = null; return; }
    if (op === 'plan') {
      check(isAdmin, '仅管理员可配置');
      output = require(`${__hooks}/lib/roomProgram.js`).plan(dao.findRecordById('timers', String(body.timerId || '')), roster(dao, match), body, matchContext(dao, match));
      return;
    }
    if (op === 'setup' || op === 'prepare') {
      const previous = room;
      check(!match.getString('result'), '本场已有赛果，无法重新配置比赛');
      if (!room) check(!dao.findRecordsByFilter('judge_scores', 'matchId = {:id}', '', 1, 0, { id }).length, '已有手工评分，不能切换为房间投票');
      check(isAdmin, '仅管理员可配置');
      check(op === 'prepare' || !room || room.phase === 'waiting', '请先重置已开始的比赛，再更改配置');
      const timer = dao.findRecordById('timers', String(body.timerId || ''));
      const steps = JSON.parse(timer.getString('timerSteps') || '[]');
      const people = roster(dao, match), issuedCodes = [];
      if (timer.id === '9kwcwwbcuajs3i1' || steps[0]?.program === 'ada1v1-2027') {
        check(['A','B'].every(side => people.filter(p => p.role === 'member' && p.side === side).length === 1), '个人赛每方须且仅可设置一位上场选手');
      }
      for (const person of people) {
        const existing = room?.people.find(p => p.key === person.key);
        if (existing) { person.codeHash = existing.codeHash; person.encryptedCode = existing.encryptedCode || ''; }
        else {
          const code = $security.randomStringWithAlphabet(8, 'abcdefghjkmnpqrstuvwxyz23456789');
          person.codeHash = codeHash(id, code); person.encryptedCode = encryptedCode(code); issuedCodes.push({ key: person.key, name: person.name, code });
        }
      }
      room = { matchId: id, round: match.getString('round'), timerId: timer.id, timerName: timer.getString('name'), people,
        fingerprint: fingerprint(match), phase: 'waiting', index: 0, remaining: 0, remaining2: 0,
        ballotEpoch: $security.randomString(16), ballots: {}, tickAt: now, activeSide: 'A', revision: (room?.revision || 0) + 1,
        appearance: { backgroundColor: timer.getString('backgroundColor') || '#ffffff', textColor: timer.getString('textColor') || '#000000' },
        config: { voice: ['system', 'xiaoxiao', 'yunxi', 'xiaoyi'].includes(body.voice) ? body.voice : 'system', timerId: timer.id, prepFirst: !!body.prepFirst && /备赛/.test(steps[0]?.label || steps[0]?.title || ''), cueAudio: body.cueAudio || {}, soundChecksEnabled: !!body.soundChecksEnabled, autoAnnouncements: !!body.autoAnnouncements, includeOptional: body.includeOptional !== false, checkAudio: body.checkAudio || {}, stepSpeakers: body.stepSpeakers || {}, stepAudio: body.stepAudio || {} },
        segments: segments(timer, body, people, matchContext(dao, match)), attempts: {} };
      if (op === 'prepare' && previous && previous.phase !== 'waiting') {
        check(previous.fingerprint === room.fingerprint, '名单已改变，请先同步房间');
        previous.pendingProgram = { timerId: room.timerId, timerName: room.timerName, config: room.config, segments: room.segments, appearance: room.appearance, fingerprint: room.fingerprint };
        room = previous;
      }
      if (!record) { record = new Record(dao.findCollectionByNameOrId('match_rooms')); record.set('matchId', id); }
      output = { room: safe(room, { key: 'admin' }, now, false), issuedCodes };
    } else {
      check(room, '本场尚未开放，请联系主办方配置计时器和上场名单');
      const stale = room.fingerprint !== fingerprint(match);
      if (op === 'login') {
        check(!stale, '本场名单已调整，请等待管理员同步房间');
        const ip = hash(c.realIP()), attempts = room.attempts || {};
        room.attempts = Object.fromEntries(Object.entries(attempts).filter(([, v]) => v.until > now));
        const limit = room.attempts[ip] || { count: 0, until: now + 600000 };
        if (limit.count >= 10) { status = 429; output = { message: '尝试次数过多，请十分钟后重试' }; }
        else {
          const digest = codeHash(id, body.code || '');
          const person = room.people.find(p => $security.equal(p.codeHash, digest));
          if (!person) { limit.count++; room.attempts[ip] = limit; status = 401; output = { message: '短码不正确，请确认本场的个人短码' }; }
          else {
            delete room.attempts[ip];
            person.encryptedCode = encryptedCode(String(body.code).trim().toLowerCase());
            const token = $security.randomString(48);
            person.tokenHash = hash(`session:${id}:${token}`); person.expires = now + TTL; person.lastSeen = now;
            person.ready = false;
            output = { token, room: safe(room, person, now, false) };
          }
        }
      } else {
        const digest = hash(`session:${id}:${body.token || ''}`);
        const actor = isAdmin ? { key: 'admin', name: '管理员', role: 'admin' } : room.people.find(p => p.expires > now && p.tokenHash && $security.equal(p.tokenHash, digest));
        if (!actor) throw new UnauthorizedError('入场已失效，请重新输入个人短码');
        if (op !== 'admin') check(!stale, '本场名单已调整，请等待管理员同步房间');
        advance(room, now);
        if (actor.key !== 'admin') actor.lastSeen = now;
        const action = body.action;
        if (op === 'notebook') {
          output = ballots.notebook(dao, room, actor, body);
          record.set('data', room); dao.saveRecord(record); return;
        }
        if (op === 'ballot') {
          ballots.submit(room, actor, body);
          room.revision = (room.revision || 0) + 1;
        } else if (op === 'code') {
          check(isAdmin, '仅管理员可修改短码');
          const person = room.people.find(p => p.key === body.key);
          check(person, '未找到此人');
          const code = String(body.code || '').trim().toLowerCase();
          check(/^[a-z0-9]{6,20}$/.test(code), '短码需为 6–20 位字母或数字');
          const digest = codeHash(id, code);
          check(!room.people.some(p => p.key !== person.key && $security.equal(p.codeHash, digest)), '本场已有相同短码，请换一个');
          if (!$security.equal(person.codeHash, digest)) { person.tokenHash = ''; person.ready = false; person.lastSeen = 0; }
          person.codeHash = digest; person.encryptedCode = encryptedCode(code);
        } else if (op === 'action') {
          check(['ready', 'unready', 'pause', 'resume', 'replay', 'switch', 'reset', 'leave', 'check_complete', 'run_optional', 'skip_optional'].includes(action), '不支持的操作');
          if (action === 'run_optional' || action === 'skip_optional') {
            check(room.phase === 'running' && room.segments[room.index]?.kind === 'decision' && body.index === room.index, '当前不在数据检验确认环节');
            check(action === 'run_optional' || isAdmin || actor.role === 'judge' || actor.role === 'chairman', '请由评委确认无人申请数据检验');
            room.index++;
            if (action === 'skip_optional') { room.index++; if (room.segments[room.index]?.endOfStep !== undefined) room.index++; }
            beginSegment(room, now);
          } else if (action === 'check_complete') {
            const segment = room.segments[room.index];
            check(room.phase === 'running' && segment?.kind === 'check' && body.index === room.index, '当前不是此试音环节，请刷新后重试');
            check(segment.feedback ? actor.key === segment.targetKey : isAdmin || actor.role === 'chairman' || segment.anyParticipant || segment.targetRole === actor.role || segment.targetKey === actor.key || (segment.targetSide && actor.side === segment.targetSide), '请由当前试音方确认结束');
            check(!segment.feedback || room.remaining <= 0, '评委述票至少五分钟');
            room.index++; beginSegment(room, now);
          } else if (['ready', 'unready'].includes(action)) {
            check(actor.key !== 'admin' && room.phase !== 'finished', '只有本场人员可设置准备状态');
            actor.ready = action === 'ready';
          } else if (action === 'leave') { actor.ready = false; actor.lastSeen = 0; actor.tokenHash = ''; }
          else if (action === 'pause') {
            check(isAdmin || actor.role === 'chairman', '仅主席或主控可因紧急情况暂停'); check(room.phase === 'running', '比赛尚未运行或已暂停'); room.phase = 'paused'; room.pausedBy = actor.name; room.pausedByKey = actor.key;
          } else {
            check(isAdmin || actor.role === 'chairman' || (action === 'resume' && actor.key === room.pausedByKey) || (action === 'switch' && actor.role === 'member'), '仅暂停者、主席或管理员可以恢复；切换计时需主席或管理员');
            if (action === 'resume') { check(room.phase === 'paused', '当前未暂停'); room.phase = 'running'; room.tickAt = now; }
            if (action === 'replay') {
              check(['paused','running'].includes(room.phase) && body.index === room.index && room.segments[room.index]?.kind === 'speech', '只能重播当前主席稿');
              beginSegment(room, now);
              room.speechReplay = (room.speechReplay || 0) + 1;
              room.phase = 'running';
            }
            if (action === 'switch') {
              check(room.phase === 'running' && room.segments[room.index]?.dual, '当前不是双边计时环节');
              const other = room.activeSide === 'A' ? 'remaining2' : 'remaining';
              check(room[other] > 0, '另一方时间已用完'); room.activeSide = room.activeSide === 'A' ? 'B' : 'A'; room.tickAt = now;
            }
            if (action === 'reset') {
              check(isAdmin, '仅管理员可重置');
              check(!room.resultSynced && !room.finalPublished, '已公布的赛果不能通过重置房间撤销，请走赛事复核流程');
              if (room.pendingProgram) { check(room.pendingProgram.fingerprint === fingerprint(match), '待启用流程的名单已改变，请重新生成'); Object.assign(room, room.pendingProgram); delete room.pendingProgram; }
              room.phase = 'waiting'; ensureVoting(room);
              room.ballots = {}; room.ballotEpoch = $security.randomString(16); delete room.resultAudio; delete room.resultAudioError; delete room.audioLease; delete room.impressionPublished; delete room.finalPublished; delete room.resultSynced;
              const voteStart = room.segments.findIndex(s => s.kind === 'ballots');
              room.segments = room.segments.slice(0, voteStart < 0 ? room.segments.length : voteStart).concat(ballots.tail(room));
              room.phase = 'waiting'; room.index = 0; room.remaining = 0; room.remaining2 = 0;
              room.people.forEach(p => { p.ready = false; }); room.pausedBy = ''; room.pausedByKey = ''; 
            }
          }
          room.revision = (room.revision || 0) + 1;
        }
        if (!stale) maybeStart(room, now);
        output = safe(room, actor, now, stale);
        if (room.finalPublished && match.getString('rulingReason')) {
          output.ruling = { result: match.getString('result'), reason: match.getString('rulingReason') };
        }
      }
    }
    ballots.syncMatch(dao, room);
    record.set('data', room); dao.saveRecord(record);
  });
  c.response().header().set('Cache-Control', 'no-store');
  return c.json(status, output);
}
function statuses(c) {
  const ids = $apis.requestInfo(c).data.ids;
  check(Array.isArray(ids) && ids.length <= 100 && ids.every(id => /^[a-z0-9]{15}$/.test(id)), '场次列表无效');
  const output = {};
  $app.dao().runInTransaction(dao => {
    const now = Date.now();
    for (const id of [...new Set(ids)]) {
      const record = dao.findRecordsByFilter('match_rooms', 'matchId = {:id}', '', 1, 0, { id })[0];
      if (!record) { output[id] = { phase: 'unconfigured', label: '尚未开放房间' }; continue; }
      const room = read(record);
      const ticking = room.phase === 'running' || (room.finalPublished && !room.resultSynced);
      if (ticking) { ensureVoting(room); advance(room, now); ballots.syncMatch(dao, room); }
      const segment = room.segments[room.index];
      output[id] = { phase: room.phase, label: room.phase === 'waiting' ? '等待辩手准备' : room.phase === 'finished' ? '流程结束' : segment?.label || '', pausedBy: room.phase === 'paused' ? room.pausedBy : '', waitingForJudges: segment?.kind === 'gate' };
      if (ticking) {
        record.set('data', room); dao.saveRecord(record);
      }
    }
  });
  c.response().header().set('Cache-Control', 'no-store'); return c.json(200, output);
}
function ensureVoting(room) {
  if (room.phase === 'finished' || room.segments.some(s => s.kind === 'ballots')) return;
  const start = room.segments.findIndex(s => s.label === '等待评审结果');
  const cut = start < 0 ? room.segments.length : start;
  room.segments = room.segments.slice(0, cut).concat(ballots.tail(room));
  if (room.index >= cut) { room.index = cut; room.remaining = 0; room.remaining2 = 0; }
  room.ballotEpoch = room.ballotEpoch || $security.randomString(16); room.ballots = room.ballots || {};
}
function prepareResults(c) {
  const id = c.pathParam('id'), request = $apis.requestInfo(c), body = request.data || {};
  let snapshot, context, epoch, lease;
  const get = dao => dao.findRecordsByFilter('match_rooms', 'matchId = {:id}', '', 1, 0, { id })[0];
  $app.dao().runInTransaction(dao => {
    const record = get(dao); check(record, '房间尚未配置'); const room = read(record);
    const digest = hash(`session:${id}:${body.token || ''}`);
    check(request.admin && !body.token || room.people.some(p => p.expires > Date.now() && p.tokenHash && $security.equal(p.tokenHash, digest)), '入场已失效');
    check(room.segments[room.index]?.kind === 'ballots', '当前不在评审结果环节');
    check(ballots.judges(room).length && ballots.judges(room).every(p => room.ballots?.[p.key]?.submittedAt), '请等待全部评委提交三票');
    if (room.resultAudio || room.audioLease?.until > Date.now()) return;
    lease = $security.randomString(16); epoch = room.ballotEpoch;
    room.audioLease = { key: lease, until: Date.now() + 600000 }; delete room.resultAudioError;
    snapshot = room; context = matchContext(dao, dao.findRecordById('matches', id));
    record.set('data', room); dao.saveRecord(record);
  });
  if (!snapshot) return c.json(200, { status: 'pending' });
  let clips = {}, error = '';
  try {
    const scripts = ballots.texts(snapshot, context), speech = require(`${__hooks}/lib/speech.js`);
    let voice = snapshot.config?.voice || 'system';
    for (const part of Object.keys(scripts)) {
      // Limit individual clips without dropping names or the final closing speech.
      const chunks = scripts[part].match(/[^。！？]+[。！？]?/g) || [scripts[part]];
      const texts = []; let text = '';
      for (const chunk of chunks) { if (text.length + chunk.length > 450) { texts.push(text); text = ''; } text += chunk; }
      if (text) texts.push(text);
      clips[part] = texts.map(text => {
        const clip = speech.generateWithFallback(text, voice);
        voice = clip.voice;
        return clip;
      });
    }
  } catch { error = '赛果语音生成失败，请检查网络后点击重试。投票已保存，不会丢失。'; }
  $app.dao().runInTransaction(dao => {
    const record = get(dao), room = read(record);
    if (room.ballotEpoch !== epoch || room.audioLease?.key !== lease) return;
    delete room.audioLease;
    if (error) room.resultAudioError = error; else { room.resultAudio = clips; delete room.resultAudioError; }
    record.set('data', room); dao.saveRecord(record);
  });
  return c.json(200, { status: error ? 'error' : 'ready', error });
}
module.exports = { handle, advance, beginSegment, statuses, prepareResults };
