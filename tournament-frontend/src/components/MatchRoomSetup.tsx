import { takeAudioFocus } from '../services/audioFocus';
import { useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography, Accordion, AccordionSummary, AccordionDetails, FormControlLabel, Switch } from '@mui/material';
import pb from '../services/pocketbase';
import { audioUrl, speechVoices, type SpeechVoice, generateVoice, roomRequest, roomError, type MatchRoom, type RoomConfig, type RoomProgram, type RoomAudioClip } from '../services/matchRoomService';
import RoomAudioEditor from './RoomAudioEditor';

interface Timer { id: string; name: string }
const defaults: RoomConfig = { timerId: '', voice: 'xiaoxiao', prepFirst: true, cueAudio: {}, stepAudio: {}, checkAudio: {}, soundChecksEnabled: true, autoAnnouncements: true, includeOptional: true };
export default function MatchRoomSetup({ matchId, onClose }: { matchId: string; onClose: () => void }) {
  const [timers, setTimers] = useState<Timer[]>([]), [room, setRoom] = useState<MatchRoom | null>(null);
  const [program, setProgram] = useState<RoomProgram | null>(null);
  const [config, setConfig] = useState<RoomConfig>(defaults);
  const [preview, setPreview] = useState<RoomAudioClip | null>(null);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [error, setError] = useState(''), [message, setMessage] = useState('');
  const [busy, setBusy] = useState(true), [audioBusy, setAudioBusy] = useState(0);
  const pending = busy || audioBusy > 0;
  const finalized = room?.phase === 'finished' || Boolean(room?.ballotStatus?.final);
  const locked = !!room && room.phase !== 'waiting';
  useEffect(() => {
    let cancelled = false;
    Promise.all([pb.collection('timers').getFullList(), roomRequest<MatchRoom | null>(matchId, 'admin', undefined, true)])
      .then(([records, saved]) => {
        if (cancelled) return;
        const choices = records.map(r => ({ id: r.id, name: r.name || '未命名计时器' }));
        setTimers(choices); setRoom(saved);
        setConfig({ ...defaults, ...saved?.config, ...saved?.pendingConfig, timerId: saved?.pendingConfig?.timerId || saved?.timerId || choices.find(t => t.id === '9kwcwwbcuajs3i1')?.id || choices[0]?.id || '' });
      }).catch(e => { if (!cancelled) setError(roomError(e)); }).finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [matchId]);
  useEffect(() => {
    if (!config.timerId) return;
    let cancelled = false;
    roomRequest<RoomProgram>(matchId, 'plan', { timerId: config.timerId, stepSpeakers: config.stepSpeakers }, true)
      .then(value => { if (!cancelled) setProgram(value); })
      .catch(e => { if (!cancelled) { setProgram(null); setError(roomError(e)); } });
    return () => { cancelled = true; };
  }, [matchId, config.timerId, config.stepSpeakers]);
  const save = async (replaceVoice = false, enableChair = false) => {
    setBusy(true); setError(''); setMessage('');
    try {
      const next: RoomConfig = { ...config, autoAnnouncements: enableChair || config.autoAnnouncements, cueAudio: { ...config.cueAudio }, checkAudio: { ...config.checkAudio }, stepAudio: { ...config.stepAudio } };
      const plan = await roomRequest<RoomProgram>(matchId, 'plan', next, true);
      const total = (next.soundChecksEnabled ? plan.checks.length : 0) + (next.autoAnnouncements ? plan.steps.filter(step => !step.optional || next.includeOptional !== false).length * 2 : 0) + plan.cues.length;
      let done = 0, offline = false;
      const prepare = async (clip: RoomAudioClip | undefined, text: string, label: string) => {
        setMessage(`准备播报 ${++done} / ${total} · ${label}${offline ? ' · 离线语音' : ''}`);
        if (clip?.url && (clip.source === 'recording' || clip.source === 'url' || (!replaceVoice && (clip.source !== 'auto' || clip.text === text)))) return clip;
        const wanted = offline ? 'system' : (replaceVoice ? config.voice : clip?.voice || config.voice) || 'xiaoxiao';
        const result = await generateVoice(text, wanted, true);
        if (wanted !== 'system' && result.voice === 'system') offline = true;
        return { ...result, source: clip?.source === 'tts' ? 'tts' as const : 'auto' as const };
      };
      if (next.soundChecksEnabled) for (const check of plan.checks) next.checkAudio![check.key] = await prepare(next.checkAudio?.[check.key], check.text, check.label);
      if (next.autoAnnouncements) for (const step of plan.steps) {
        if (step.optional && next.includeOptional === false) continue;
        next.stepAudio[step.index] = {
          start: await prepare(next.stepAudio[step.index]?.start, step.text, `${step.label}开始`),
          end: await prepare(next.stepAudio[step.index]?.end, step.endText, `${step.label}结束`),
        };
      }
      for (const cue of plan.cues) next.cueAudio![cue.key] = await prepare(next.cueAudio?.[cue.key], cue.text, cue.label);
      if (offline) next.voice = 'system';
      const result = await roomRequest<{ room: MatchRoom }>(matchId, locked ? 'prepare' : 'setup', next, true);
      setConfig(next); setRoom(result.room);
      setMessage((locked ? '新流程已保存，重置后启用。' : next.autoAnnouncements ? 'AI 主席已就绪。将下方个人短码发给本场辩手和评委，他们准备后会自动开赛。' : '房间流程和个人短码已保存。') + (offline ? ' 在线音色暂不可用，已改用离线中文语音。' : ''));
    } catch (e) { setError(roomError(e)); } finally { setBusy(false); }
  };
  const setCode = async (key: string) => {
    setBusy(true); setError(''); setMessage('');
    try {
      setRoom(await roomRequest<MatchRoom>(matchId, 'code', { key, code: codes[key] }, true));
      setMessage('短码已留存。若输入的是原短码，现有入场状态不受影响。'); setCodes(p => ({ ...p, [key]: '' }));
    } catch (e) { setError(roomError(e)); } finally { setBusy(false); }
  };
  const reset = async () => {
    if (!window.confirm('重置后所有人需重新准备，并从新流程的第一个环节开始。现有短码保持不变。确定吗？')) return;
    setBusy(true); setError('');
    try { setRoom(await roomRequest<MatchRoom>(matchId, 'action', { action: 'reset' }, true)); }
    catch (e) { setError(roomError(e)); } finally { setBusy(false); }
  };
  const trackAudio = (value: boolean) => setAudioBusy(count => Math.max(0, count + (value ? 1 : -1)));
  return <Dialog open onClose={() => { if (!pending) onClose(); }} maxWidth="lg" fullWidth>
    <DialogTitle>比赛房间 · AI 主席</DialogTitle>
    <DialogContent dividers><Stack spacing={2}>
      {error && <Alert severity="error">{error}</Alert>}
      {message && <Alert severity="info">{message}</Alert>}
      {busy && <CircularProgress size={22} />}
      {room?.stale && <Alert severity="warning">上场名单已修改，请重新保存房间配置以同步人员。</Alert>}
      {finalized && <Alert severity="info">赛果已归档，可查看本场配置及个人短码。</Alert>}
      {locked && !finalized && <Alert severity="info" action={<Button onClick={reset} disabled={pending}>重置并编辑</Button>}>{room?.pendingTimerName ? `新流程「${room.pendingTimerName}」已生成，重置后启用。短码保持不变。` : '比赛已开始；短码仍可查看。更改流程前请先重置。'}</Alert>}
      <Stack spacing={1} sx={{ p: 2, bgcolor: '#f6f7f3', borderRadius: 2 }}>
        <Typography fontWeight={600}>AI 主席</Typography>
        <Typography variant="body2">按本场名单和计时器准备主席稿。开赛后自动播报、计时，评委提交三票并完成述票后公布结果。</Typography>
        <TextField select size="small" label="选择声音" value={config.voice || 'xiaoxiao'} disabled={pending} onChange={e => { setConfig(p => ({ ...p, voice: e.target.value as SpeechVoice })); setPreview(null); }}>{speechVoices.map(voice => <MenuItem key={voice.value} value={voice.value}>{voice.label}</MenuItem>)}</TextField>
        <Typography variant="caption" color="text.secondary">在线音色通过 Microsoft Edge 合成，播报文字会发送给语音服务。生成后音频保存在本赛事服务器；现场录音和上传音频会保留。</Typography>
        <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1}>
          <Button variant="contained" disabled={pending || locked || !program} onClick={() => void save(false, true)}>{room?.aiChair ? '更新 AI 主席' : '启用 AI 主席'}</Button>
          <Button href="/ai-chair" target="_blank" rel="noopener">试主持</Button>
          <Button disabled={pending || finalized || !program} onClick={() => void save(true, true)}>按所选音色重新生成</Button>
        </Stack>
        <Button size="small" sx={{ alignSelf: 'start' }} disabled={pending} onClick={() => setPreview({ url: config.voice && config.voice !== 'system' ? `/sounds/voice-previews/${config.voice}.mp3` : '/sounds/ai-chair/opening.wav', seconds: 0 })}>试听音色</Button>
        {preview && <Box component="audio" controls src={audioUrl(preview.url)} onPlay={e => { const player = e.currentTarget; takeAudioFocus(() => player.pause()); }} sx={{ width: '100%' }} />}
      </Stack>
      <TextField select label="绑定计时器" value={config.timerId || ''} disabled={pending || locked}
        onChange={e => setConfig(p => ({ ...p, timerId: e.target.value, stepAudio: {}, stepSpeakers: {} }))}>
        {timers.map(t => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
      </TextField>
      <Stack direction="row" flexWrap="wrap">
        <FormControlLabel label="辩手先备赛，结束后等评委" control={<Switch checked={!!config.prepFirst} disabled={pending || locked} onChange={(_, v) => setConfig(p => ({ ...p, prepFirst: v }))} />} />
        <FormControlLabel label="赛前逐项试音" control={<Switch checked={!!config.soundChecksEnabled} disabled={pending || locked} onChange={(_, v) => setConfig(p => ({ ...p, soundChecksEnabled: v }))} />} />
        <FormControlLabel label="自动播报环节及发言人" control={<Switch checked={!!config.autoAnnouncements} disabled={pending || locked} onChange={(_, v) => setConfig(p => ({ ...p, autoAnnouncements: v }))} />} />
        <FormControlLabel label="包含可选数据检验" control={<Switch checked={config.includeOptional !== false} disabled={pending || locked} onChange={(_, v) => setConfig(p => ({ ...p, includeOptional: v }))} />} />
      </Stack>
      <Typography variant="body2" color="text.secondary">文字语音使用免费中文合成，首次保存时自动生成缺少的播报。各环节的发言人可在下方调整。</Typography>
      {config.soundChecksEnabled && <Accordion><AccordionSummary>试音点名录音</AccordionSummary><AccordionDetails><Stack spacing={2}>
        {program?.checks.map(check => <RoomAudioEditor defaultVoice={config.voice} key={check.key} label={check.label} disabled={busy || locked} onBusy={trackAudio}
          defaultText={check.text} clip={config.checkAudio?.[check.key]}
          onChange={clip => setConfig(p => ({ ...p, checkAudio: { ...p.checkAudio, [check.key]: clip } }))} />)}
      </Stack></AccordionDetails></Accordion>}
      <Accordion><AccordionSummary>各环节发言人、开始／结束录音</AccordionSummary><AccordionDetails><Stack spacing={3}>
        {program?.steps.map(step => <Box key={step.index}>
          <Typography variant="h6">{step.index + 1}. {step.label} · {step.dual ? '双方各' : ''}{step.duration / 60} 分钟</Typography>
          <TextField select fullWidth size="small" label="发言人" sx={{ my: 2 }} disabled={pending || locked}
            value={config.stepSpeakers?.[step.index] ?? step.speakerKey} onChange={e => setConfig(p => ({ ...p, stepSpeakers: { ...p.stepSpeakers, [step.index]: e.target.value }, stepAudio: { ...p.stepAudio, [step.index]: { ...p.stepAudio[step.index], start: p.stepAudio[step.index]?.start?.source === 'auto' ? undefined : p.stepAudio[step.index]?.start } } }))}>
            <MenuItem value="">按环节名称播报</MenuItem>
            {program.people.filter(p => p.role === 'member').map(p => <MenuItem key={p.key} value={p.key}>{p.side === 'A' ? '正方' : '反方'}{p.position}辩 · {p.name}</MenuItem>)}
          </TextField>
          <Stack spacing={1}>{(['start', 'end'] as const).map(position => <RoomAudioEditor defaultVoice={config.voice} key={position}
            label={`${position === 'start' ? '开始' : '结束'}播报`} disabled={busy || locked} onBusy={trackAudio}
            defaultText={position === 'start' ? step.text : step.endText}
            clip={config.stepAudio[step.index]?.[position]}
            onChange={clip => setConfig(p => ({ ...p, stepAudio: { ...p.stepAudio, [step.index]: { ...p.stepAudio[step.index], [position]: clip } } }))} />)}</Stack>
        </Box>)}
      </Stack></AccordionDetails></Accordion>
      {!!program?.cues.length && <Accordion><AccordionSummary>主席流程：介绍、录制确认、叙票及赛果</AccordionSummary><AccordionDetails><Stack spacing={2}>
        {program.cues.map(cue => <RoomAudioEditor defaultVoice={config.voice} key={cue.key} label={cue.label} defaultText={cue.text} clip={config.cueAudio?.[cue.key]} disabled={busy || locked} onBusy={trackAudio} onChange={clip => setConfig(p => ({ ...p, cueAudio: { ...p.cueAudio, [cue.key]: clip } }))} />)}
      </Stack></AccordionDetails></Accordion>}
      <Button variant="contained" disabled={pending || locked || !config.timerId || !program} onClick={() => void save()}>保存流程、生成语音及短码</Button>
      <Typography variant="h6">个人短码（仅管理员可见）</Typography>
      {room?.people.map(p => {
        const saved = room.codes?.find(code => code.key === p.key)?.code;
        return <Stack key={p.key} direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ sm: 'center' }}>
          <Typography sx={{ minWidth: 160 }}>{p.name} · {p.role === 'chairman' ? '主席' : p.role === 'judge' ? '评委' : `${p.side === 'A' ? '正' : '反'}方${p.position}辩`}</Typography>
          <TextField size="small" label="当前短码" value={saved || ''} placeholder="旧短码待留存" InputProps={{ readOnly: true }} />
          <Button disabled={!saved} onClick={() => navigator.clipboard.writeText(saved!).catch(() => setError('复制失败，请手动复制'))}>复制</Button>
          <TextField size="small" label={saved ? '设置新短码' : '输入原短码或新短码'} placeholder="例如 cqh0099" value={codes[p.key] || ''} disabled={pending} onChange={e => setCodes(v => ({ ...v, [p.key]: e.target.value }))} />
          <Button onClick={() => setCode(p.key)} disabled={pending || !codes[p.key]}>保存短码</Button>
        </Stack>;
      })}
      {room?.codes?.some(c => !c.code) && <Typography variant="caption">旧版本仅保存短码校验值，无法反查。输入一次原短码保存，或由本人再次用原短码入场，即可留存显示。</Typography>}
      {room && <Button href={`/matches/${matchId}/room?admin=1`} target="_blank">以管理员身份进入房间</Button>}
    </Stack></DialogContent>
    <DialogActions><Button disabled={pending} onClick={onClose}>关闭</Button></DialogActions>
  </Dialog>;
}
