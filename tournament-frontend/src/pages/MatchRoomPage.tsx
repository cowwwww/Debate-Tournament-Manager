import JudgeWorkspace from '../components/JudgeWorkspace';
import { useChairAudio } from '../hooks/useChairAudio';
import { takeAudioFocus } from '../services/audioFocus';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Chip, Container, Paper, Stack, TextField, Typography, LinearProgress } from '@mui/material';
import { hasAdminAccess } from '../services/accessService';
import RunTimerDisplay from '../components/RunTimerDisplay';
import { audioUrl, roomError, roomRequest, type MatchRoom, type RoomPerson } from '../services/matchRoomService';

const silence = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQIAAAAAAA==';
export default function MatchRoomPage() {
  const { matchId = '' } = useParams();
  const [search] = useSearchParams();
  return <RoomSession key={matchId + search.toString()} matchId={matchId} admin={search.get('admin') === '1' && hasAdminAccess()} />;
}
function RoomSession({matchId,admin}:{matchId:string;admin:boolean}) {

  const key = `ada-room-session:${matchId}`;
  const [token, setToken] = useState(() => sessionStorage.getItem(key) || '');
  const [code, setCode] = useState('');
  const [room, setRoom] = useState<MatchRoom | null>(null);
  const [info, setInfo] = useState<{ configured: boolean; round: string; timerName: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [networkError, setNetworkError] = useState('');
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [audioAttempt, setAudioAttempt] = useState(0);
  const [audioError, setAudioError] = useState('');
  const [resultRetry, setResultRetry] = useState(0);
  const [clock, setClock] = useState(Date.now());
  const offset = useRef(0);
  const lastSnapshot = useRef(0);
  const playingIndex = useRef(-1);
  const audio = useRef<HTMLAudioElement | null>(null);
  const display = useRef<HTMLDivElement>(null);
  const latest = useRef<MatchRoom | null>(null);
  const accept = useCallback((value: MatchRoom) => {
    if (value.serverNow < lastSnapshot.current) return;
    lastSnapshot.current = value.serverNow; offset.current = value.serverNow - Date.now();
    latest.current = value; setRoom(value); setConnected(true); setNetworkError('');
  }, []);
  useEffect(() => {
    if (token || admin) return;
    roomRequest<{ configured: boolean; round: string; timerName: string }>(matchId, 'info').then(setInfo).catch(e => setError(roomError(e)));
  }, [matchId, token, admin]);
  useEffect(() => {
    audio.current = new Audio(); audio.current.preload = 'auto';
    return () => { audio.current?.pause(); audio.current = null; };
  }, []);
  useEffect(() => {
    const interval = window.setInterval(() => setClock(Date.now()), 200);
    return () => clearInterval(interval);
  }, []);
  useEffect(() => {
    if (!token && !admin) return;
    let cancelled = false, timeout: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await roomRequest<MatchRoom>(matchId, 'state', { token: admin ? '' : token }, admin);
        if (!cancelled) accept(result);
      } catch (e) {
        if (!cancelled) {
          setNetworkError(roomError(e)); setConnected(false);
          if (typeof e === 'object' && e && 'status' in e && e.status === 401) {
            sessionStorage.removeItem(key); setToken(''); setRoom(null);
          }
        }
      } finally { if (!cancelled) timeout = setTimeout(poll, 800); }
    };
    void poll();
    return () => { cancelled = true; clearTimeout(timeout); };
  }, [token, admin, matchId, key, accept]);
  const needsResultAudio = !!room?.ballotStatus?.needsAudio;
  const resultAudioError = room?.ballotStatus?.audioError;
  useEffect(() => {
    if (!needsResultAudio || resultAudioError) return;
    let stopped = false, timeout: ReturnType<typeof setTimeout>;
    const prepare = async () => {
      try { await roomRequest(matchId, 'prepare-results', { token: admin ? '' : token }, admin); }
      catch (e) { if (!stopped) setError(roomError(e)); }
      if (!stopped) timeout = setTimeout(prepare, 10000);
    };
    void prepare(); return () => { stopped = true; clearTimeout(timeout); };
  }, [needsResultAudio, resultAudioError, resultRetry, matchId, token, admin]);
  const unlockAudio = async () => {
    takeAudioFocus(() => { audio.current?.pause(); setAudioEnabled(false); });
    try {
      const player = audio.current!;
      player.src = silence; await player.play(); player.pause(); player.removeAttribute('src');
      setAudioEnabled(true); setAudioAttempt(v => v + 1); setAudioError(''); return true;
    } catch { setAudioError('请点击“启用声音”，允许此页面播放比赛音频'); return false; }
  };
  const action = async (name: string) => {
    setBusy(true); setError('');
    try {
      if (name === 'ready' && !audioEnabled && !await unlockAudio()) return;
      accept(await roomRequest<MatchRoom>(matchId, 'action', { token: admin ? '' : token, action: name, index: room?.index }, admin));
      if (name === 'leave') { sessionStorage.removeItem(key); setToken(''); setRoom(null); }
    } catch (e) { setError(roomError(e)); } finally { setBusy(false); }
  };
  const login = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const result = await roomRequest<{ token: string; room: MatchRoom }>(matchId, 'login', { code });
      sessionStorage.setItem(key, result.token); setToken(result.token); setCode(''); accept(result.room);
    } catch (e) { setError(roomError(e)); } finally { setBusy(false); }
  };
  // The server decides segment boundaries. Audio follows that timeline; an ended
  // event on one browser never advances everyone else's match.
  const segment = room?.segments[room.index];
  const chairAudio = useChairAudio(room?.phase !== 'finished' ? room?.segments : undefined);
  const segmentUrl = segment?.audioUrl, segmentDuration = segment?.duration || 0;
  useEffect(() => {
    const player = audio.current;
    if (!player) return;
    if (!audioEnabled || !segmentUrl || room?.phase === 'waiting' || room?.phase === 'finished' || !connected) { player.pause(); return; }
    const url = chairAudio.current.get(segmentUrl) || new URL(audioUrl(segmentUrl), window.location.origin).href;
    const sync = () => {
      const state = latest.current;
      if (!state || !audio.current) return;
      const elapsed = state.phase === 'running' ? Math.max(0, Date.now() + offset.current - state.tickAt) : 0;
      const seconds = Math.max(0, segmentDuration - (state.remaining - elapsed) / 1000);
      if (Number.isFinite(player.duration) && Math.abs(player.currentTime - seconds) > 0.65) player.currentTime = Math.min(seconds, player.duration);
    };
    if (player.src !== url || playingIndex.current !== room?.index) { playingIndex.current = room?.index ?? -1; player.src = url; player.load(); }
    player.onloadedmetadata = sync;
    player.onerror = () => setAudioError('本机未能播放这段音频，可重试或查看当前主席稿。');
    sync();
    if (room?.phase === 'running' && !player.ended) void player.play().catch(() => setAudioError('声音播放被阻止，请点击“启用声音”'));
    else player.pause();
    const interval = window.setInterval(sync, 2000);
    return () => { clearInterval(interval); player.onloadedmetadata = null; player.onerror = null; };
  }, [segmentUrl, segmentDuration, room?.index, room?.phase, room?.speechReplay, audioEnabled, audioAttempt, connected, chairAudio]);

  if (!token && !admin) return <Container maxWidth="sm"><Paper sx={{ p: 4, borderRadius: 3 }}>
    <Typography variant="h4" gutterBottom>进入比赛房间</Typography>
    <Typography color="text.secondary" sx={{ mb: 3 }}>{info?.round} · {info?.timerName || '本场专属计时器'}</Typography>
    {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    {info && !info.configured && <Alert severity="info" sx={{ mb: 2 }}>主办方尚未开放本场房间，请稍后再试。</Alert>}
    <Stack component="form" onSubmit={login} spacing={2}>
      <TextField label="个人短码" placeholder="例如 cqh0099" type="password" autoComplete="off" value={code} onChange={e => setCode(e.target.value)} />
      <Button type="submit" variant="contained" disabled={busy || !code.trim() || info?.configured === false}>进入本场比赛</Button>
      <Typography variant="caption" color="text.secondary">使用主办方分配给你的短码，进入后点击“准备”。</Typography>
    </Stack>
  </Paper></Container>;
  if (!room) return <Container><Typography>正在连接比赛房间…</Typography>{(error || networkError) && <Alert severity="error">{error || networkError}</Alert>}</Container>;
  const expanded = room.phase !== 'waiting';
  const requiredPeople = room.people.filter(p => room.prepFirst ? p.role === 'member' : p.role !== 'chairman');
  const me = room.people.find(p => p.key === room.me);
  const elapsed = connected && room.phase === 'running' ? Math.max(0, clock + offset.current - room.tickAt) : 0;
  const first = Math.max(0, room.remaining - (room.activeSide === 'A' ? elapsed : 0));
  const second = Math.max(0, room.remaining2 - (room.activeSide === 'B' ? elapsed : 0));
  const person = (p: RoomPerson) => <Box key={p.key} sx={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 1.5, py: 1 }}>
    <Box sx={{ width: 34, height: 34, flexShrink: 0, display: 'grid', placeItems: 'center', borderRadius: '50%', bgcolor: p.key === room.me ? '#e7ede9' : '#f3f3ef', color: '#526158', fontFamily: 'serif' }}>{p.name.slice(0, 1)}</Box>
    <Box sx={{ minWidth: 0, flex: 1 }}><Typography sx={{ fontWeight: 600, fontSize: 15, overflowWrap: 'anywhere', lineHeight: 1.5 }}>{p.name}{p.key === room.me && <Box component="span" sx={{ ml: 1, color: '#777', fontSize: 11 }}>我</Box>}</Typography>
      <Typography variant="caption" color="text.secondary">{p.role === 'chairman' ? '主席 · 可选到场' : p.role === 'judge' ? '评委' : `第 ${p.position} 辩`}</Typography></Box>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: .6, flexShrink: 0, fontSize: 11, color: p.online && p.ready ? '#35624a' : '#7d817c' }}><Box component="span" sx={{ width: 5, height: 5, borderRadius: '50%', bgcolor: p.online && p.ready ? '#598a68' : '#b9bcb6' }} />{!p.online ? '未到场' : p.ready ? '已准备' : '已到场'}</Box>
  </Box>;
  const team = (side: 'A' | 'B') => <Box sx={{ minWidth: 0 }}>
    <Stack direction="row" spacing={1} alignItems="baseline" sx={{ mb: 1 }}><Typography sx={{ fontSize: 10, letterSpacing: '.15em', color: '#7b847c' }}>{side === 'A' ? 'AFFIRMATIVE' : 'NEGATIVE'}</Typography><Typography sx={{ fontSize: 13, color: '#516256' }}>{side === 'A' ? '正方' : '反方'}</Typography></Stack>
    {room.people.filter(p => p.side === side).length > 1 && <Typography sx={{ fontSize: 17, fontWeight: 600, mb: 1 }}>{room.people.find(p => p.side === side)?.teamName}</Typography>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: 'repeat(auto-fit, minmax(220px, 1fr))' }, columnGap: 3 }}>{room.people.filter(p => p.side === side).map(person)}</Box>
  </Box>;
  return <Container maxWidth="xl" sx={{ px: { xs: 2, md: 5 }, color: '#27322c' }}><Stack spacing={2.5}>
    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" gap={2}>
      <Box><Typography sx={{ fontSize: 10, letterSpacing: '.2em', color: '#7b847c', mb: .75 }}>ADA / LIVE DEBATE</Typography><Typography component="h1" sx={{ fontSize: { xs: 20, md: 26 }, fontWeight: 600, letterSpacing: '-.02em' }}>{room.timerName}</Typography><Typography sx={{ fontSize: 12, color: '#7b847c', mt: .5 }}>{room.round} · {admin ? '管理视角' : me?.name}</Typography></Box>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap"><Chip size="small" variant="outlined" color={connected ? 'success' : 'error'} label={connected ? '实时同步' : '连接中断'} sx={{ border: 0, bgcolor: '#f1f4f0' }} />
        <Button size="small" color="inherit" onClick={() => audioEnabled ? (audio.current?.pause(), setAudioEnabled(false)) : void unlockAudio()}>{audioEnabled ? '关闭声音' : '启用声音'}</Button>{!admin && <Button size="small" color="inherit" onClick={() => action('leave')}>离开房间 ↗</Button>}</Stack>
    </Stack>
    {error && <Alert severity="error">{error}</Alert>}
    {audioError && <Alert severity="warning" action={<Button onClick={() => void unlockAudio()}>重试声音</Button>}>{audioError}</Alert>}
    {!connected && <Alert severity="warning">{networkError || '暂时无法同步'}；当前显示已冻结，重新连接后会恢复服务器进度。</Alert>}
    <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: { xs: 1, md: 3 }, borderTop: '1px solid #e4e7e1', py: 1 }}>
      <Typography sx={{ fontSize: 10, letterSpacing: '.18em', color: '#7b847c', mr: 1 }}>评审席</Typography>
      {room.people.filter(p => p.role !== 'member').map(p => <Box key={p.key} sx={{ width: { xs: '100%', sm: 245 }, minWidth: 0 }}>{person(p)}</Box>)}
    </Box>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 50px minmax(0, 1fr)' }, gap: { xs: 2, md: 4 }, px: { xs: 2, md: 3 }, py: 2, border: '1px solid #e4e7e1', borderRadius: 2, bgcolor: '#fff' }}>
      {team('A')}<Typography sx={{ display: { xs: 'none', md: 'grid' }, placeItems: 'center', fontFamily: 'serif', fontStyle: 'italic', color: '#a1aaa1', fontSize: 22 }}>vs.</Typography>{team('B')}
    </Box>
    <Paper elevation={0} ref={display} sx={{ position: 'relative', isolation: 'isolate', overflow: 'hidden', minHeight: room.phase === 'finished' ? 150 : expanded ? { xs: 480, md: 'min(65vh, 700px)' } : 430, display: 'flex', flexDirection: 'column', justifyContent: 'center', '& > :not(.room-backdrop)': { position: 'relative', zIndex: 1 }, p: { xs: 2.5, md: 4 }, textAlign: 'center', border: '1px solid #e0e4dc', borderRadius: 3, bgcolor: '#fff', color: '#26342d', '&:fullscreen': { minHeight: '100vh', boxSizing: 'border-box', borderRadius: 0, p: { xs: 3, md: 7 } } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" gap={1} sx={{ mb: 3 }}>
    <Typography sx={{ fontSize: 12, color: room.phase === 'paused' ? '#a4563c' : '#6c776c', bgcolor: 'rgba(255,255,255,.85)', px: 1.5, py: .5, borderRadius: 8 }}>{room.phase === 'waiting' ? room.prepFirst ? '等待双方辩手准备' : '等待辩手和评委准备' : room.phase === 'paused' ? `${room.pausedBy} 暂停了比赛` : room.phase === 'finished' ? '本场流程已结束' : `流程 ${String(room.index + 1).padStart(2, '0')} / ${room.segments.length}`}</Typography>
          <Button size="small" color="inherit" onClick={() => { void (document.fullscreenElement ? document.exitFullscreen() : display.current?.requestFullscreen())?.catch(() => setError('此浏览器暂不支持全屏')); }}>全屏 ↗</Button>
        </Stack>
        <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
        {room.phase === 'waiting' ? <Box sx={{ py: 4 }}><Typography variant="h5">就位后点击准备</Typography><Typography variant="h2" sx={{ my: 4 }}>{requiredPeople.filter(p => p.ready && p.online).length} / {requiredPeople.length}</Typography><Typography color="text.secondary">{room.prepFirst ? '双方辩手准备后开始备赛，主席无需到场' : '辩手和评委准备后开始，主席无需到场'}</Typography></Box>
          : room.phase === 'finished' ? <Typography variant="h3" sx={{ py: 2 }}>比赛已结束</Typography>
          : segment?.kind === 'ballots' ? <Box sx={{ py: 5 }}><Typography variant="h4">等待评委提交三票</Typography><Typography sx={{ mt: 2 }}>{room.ballotStatus?.submitted || 0} / {room.ballotStatus?.total || 0} 位评委已提交</Typography><Typography sx={{ mt: 2 }} color="text.secondary">{room.ballotStatus?.needsAudio ? '正在生成本场赛果播报，请稍候…' : '全部提交后自动公布印象票，随后逐位述票。'}</Typography>
            {room.ballotStatus?.audioError && <Alert severity="warning" sx={{ mt: 2 }} action={<Button onClick={async () => { setError(''); try { await roomRequest(matchId, 'prepare-results', { token: admin ? '' : token }, admin); setResultRetry(v => v + 1); } catch (e) { setError(roomError(e)); } }}>重试</Button>}>{room.ballotStatus.audioError}</Alert>}</Box>
          : segment?.kind === 'speech' ? <Box sx={{ mx: 'auto', maxWidth: 740, py: 4 }}><Typography variant="overline" color="text.secondary">AI 主席 · {segment.label}</Typography><Typography sx={{ mt: 2, fontSize: { xs: 20, md: 28 }, lineHeight: 1.65 }}>{segment.text}</Typography></Box>
          : segment?.kind === 'announcement' ? <Typography variant="h4">正在准备赛果播报…</Typography>
          : segment?.kind === 'gate' ? <Box sx={{ py: 6 }}><Typography variant="h3">备赛已结束</Typography><Typography sx={{ mt: 3 }}>等待评委到场并点击准备，随后自动开始试音。</Typography></Box>
          : segment?.kind === 'decision' ? <Box sx={{ py: 6 }}><Typography variant="h3">是否需要数据检验？</Typography><Typography sx={{ mt: 3 }}>双方及评委可申请；无人申请时由评委确认跳过。</Typography></Box>
          : segment?.kind === 'check' ? <Box sx={{ py: 5 }}><Typography variant="h3" fontWeight={800}>{segment.label}</Typography><Typography sx={{ mt: 3 }}>{segment.buttonLabel === '试音结束' ? '请检查麦克风，完成后点击“试音结束”' : '完成当前事项后，点击下方按钮继续'}</Typography></Box>
          : <RunTimerDisplay label={segment?.label || ''} remainingSeconds={first / 1000} secondarySeconds={second / 1000} dual={segment?.dual} activeSide={room.activeSide} />}
        </Box>
        <Stack direction="row" useFlexGap flexWrap="wrap" justifyContent="center" spacing={1.5} sx={{ mt: 3, '& .MuiButton-root': { minWidth: 140, borderRadius: 8, boxShadow: 'none', px: 3, py: 1 } }}>
          {me && (room.phase === 'waiting' || (!me.ready && room.phase !== 'finished')) && <Button variant="contained" color={me.ready ? 'inherit' : 'success'} disabled={busy || !connected} onClick={() => action(me.ready ? 'unready' : 'ready')}>{me.ready ? '取消准备' : '准备（启用比赛声音）'}</Button>}
          {room.phase === 'running' && segment?.kind === 'check' && (segment.feedback ? segment.targetKey === me?.key : room.canControl || segment.anyParticipant || segment.targetRole === me?.role || segment.targetKey === me?.key || (!!me?.side && segment.targetSide === me.side)) && <Button variant="contained" disabled={busy || !connected || (!!segment.feedback && room.remaining > 0)} onClick={() => action('check_complete')}>{segment.feedback && room.remaining > 0 ? '述票剩余 '+Math.ceil(room.remaining/1000)+' 秒' : segment.buttonLabel || '试音结束'}</Button>}
          {room.phase === 'running' && segment?.kind === 'decision' && <Stack direction="row" spacing={2}><Button variant="contained" disabled={busy || !connected} onClick={() => action('run_optional')}>申请数据检验</Button>{(room.canControl || me?.role === 'judge') && <Button disabled={busy || !connected} onClick={() => action('skip_optional')}>无人申请，跳过</Button>}</Stack>}
          {room.phase === 'running' && room.canControl && <Button variant="outlined" color="inherit" disabled={busy || !connected} onClick={() => action('pause')}>暂停比赛</Button>}
          {(room.phase === 'running' || room.phase === 'paused') && segment?.kind === 'speech' && room.canControl && <Button variant="outlined" disabled={busy || !connected} onClick={() => action('replay')}>重播本段主席稿</Button>}
          {room.phase === 'paused' && (room.canResume ? <Button variant="contained" color="success" disabled={busy || !connected} onClick={() => action('resume')}>恢复比赛</Button> : <Typography>等待暂停者、主席或管理员恢复比赛</Typography>)}
          {room.phase === 'running' && segment?.dual && (room.canControl || me?.role === 'member') && <Button variant="outlined" color="inherit" disabled={busy || !connected || (room.activeSide === 'A' ? second : first) <= 0} onClick={() => action('switch')}>切换至{room.activeSide === 'A' ? '反' : '正'}方计时</Button>}
          {admin && !room.ballotStatus?.final && room.phase !== 'waiting' && <Button color="inherit" disabled={busy || !connected} onClick={() => { if (window.confirm('重置后所有人需要重新准备，确定吗？')) void action('reset'); }}>重置流程</Button>}
        </Stack>
        {room.phase !== 'waiting' && <LinearProgress variant="determinate" value={Math.min(100, room.index / room.segments.length * 100)} sx={{ mt: 3, height: 2, bgcolor: '#dde3d9', '& .MuiLinearProgress-bar': { bgcolor: '#728572' } }} />}
    </Paper>
          {room.ballotStatus?.impression && <Box sx={{ bgcolor: '#fff', border: '1px solid #e0e4dc', borderRadius: 2, p: 3 }}>
      <Typography variant="h6">{room.ballotStatus.final ? '最终赛果' : '印象票结果'}</Typography>
      <Typography sx={{ fontSize: 28, my: 1 }}>正方 {room.ballotStatus.final?.A ?? room.ballotStatus.impression.counts.A} : {room.ballotStatus.final?.B ?? room.ballotStatus.impression.counts.B} 反方</Typography>
      {room.ballotStatus.final ? <><Typography>{room.ballotStatus.final.winner ? `${room.ballotStatus.final.winner === 'A' ? '正方' : '反方'}获胜，恭喜！` : room.ruling ? `组委裁定 ${room.ruling.result} · ${room.ruling.reason}` : '总票数相同，等待组委处理'}</Typography>{room.ballotStatus.final.rows.map(row => <Typography key={row.key} variant="body2" sx={{ mt: 1 }}>{row.name}：印象票 {row.impression === 'A' ? '正方' : '反方'} · 环节票 {row.stage === 'A' ? '正方' : '反方'} · 决胜票 {row.decisive === 'A' ? '正方' : '反方'}</Typography>)}</> : room.ballotStatus.impression.rows.map(row => <Typography key={row.name} variant="body2">{row.name}：{row.impression === 'A' ? '正方' : '反方'}</Typography>)}
    </Box>}
    {(admin || me?.role === 'judge') && <JudgeWorkspace room={room} token={token} admin={admin} onUpdate={accept} />}
    <Typography sx={{ fontSize: 12, color: '#7b847c', textAlign: 'center', lineHeight: 1.8 }}>双方辩手准备后先开始备赛；备赛结束等待评委就位。仅主席或主控可因紧急情况暂停。对辩时双方可切换发言计时。</Typography>
  </Stack></Container>;
}
