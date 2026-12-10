import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Container, Stack, Typography } from '@mui/material';
import { takeAudioFocus } from '../services/audioFocus';

type Phase = 'idle' | 'opening' | 'timing' | 'closing' | 'finished';
const steps = [
  { id: 'opening', name: '主席开场', text: '欢迎来到即兴辩论赛。下面进入正方立论环节。请正方辩手开始发言，时间为十五秒。' },
  { id: 'timing', name: '正方立论', text: '正方发言中' },
  { id: 'closing', name: '到时提醒', text: '正方立论时间到，请停止发言。感谢正方辩手。' },
] as const;
const duration = 15000;

export default function AIChair() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [paused, setPaused] = useState(false), [error, setError] = useState('');
  const [seconds, setSeconds] = useState(15);
  const player = useRef<HTMLAudioElement>(null), deadline = useRef(0), left = useRef(duration);
  const active = useRef<Phase>('idle'), attempt = useRef(0);
  const move = (next: Phase) => { active.current = next; setPhase(next); };
  const pause = () => {
    ++attempt.current;
    if (active.current === 'timing' && deadline.current) {
      left.current = Math.max(0, deadline.current - performance.now()); deadline.current = 0;
    }
    player.current?.pause(); setPaused(true);
  };
  const play = async () => {
    const version = ++attempt.current;
    try { await player.current!.play(); }
    catch {
      if (version !== attempt.current || !player.current) return;
      setPaused(true); setError('语音未能播放，请检查网络和设备声音后点「继续试主持」。');
    }
  };
  const speak = (cue: 'opening' | 'closing') => {
    move(cue); setPaused(false);
    player.current!.src = `/sounds/ai-chair/${cue}.wav`;
    void play();
  };
  const start = () => {
    takeAudioFocus(pause); setError(''); left.current = duration; deadline.current = 0; setSeconds(15); speak('opening');
  };
  const resume = () => {
    takeAudioFocus(pause);
    setError(''); setPaused(false);
    if (active.current === 'timing') deadline.current = performance.now() + left.current;
    else if (player.current?.error) speak(phase === 'closing' ? 'closing' : 'opening');
    else void play();
  };
  const ended = () => {
    if (active.current === 'opening') {
      left.current = duration; deadline.current = performance.now() + duration; setSeconds(15); move('timing');
    } else if (active.current === 'closing') move('finished');
  };
  useEffect(() => {
    if (phase !== 'timing' || paused) return;
    const tick = () => {
      if (!deadline.current || active.current !== 'timing') return;
      left.current = Math.max(0, deadline.current - performance.now());
      setSeconds(Math.ceil(left.current / 1000));
      if (!left.current) { deadline.current = 0; speak('closing'); }
    };
    const timer = window.setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [phase, paused]);
  useEffect(() => {
    const audio = player.current;
    return () => { ++attempt.current; audio?.pause(); };
  }, []);
  const current = steps.find(step => step.id === phase);
  const running = !!current;
  return <Container maxWidth="md" sx={{ py: { xs: 2, md: 6 } }}>
    <Box sx={{ mb: 3 }}><Typography component="h1" variant="h4" fontWeight={650}>AI 主席</Typography>
      <Typography sx={{ mt: 1, color: 'text.secondary' }}>试听一段 1v1 比赛。主席念完开场词后，正方有 15 秒发言。</Typography></Box>
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '2fr 1fr' }, border: '1px solid #d6dfd7', borderRadius: 3, overflow: 'hidden' }}>
      <Box sx={{ bgcolor: '#edf2eb', color: '#233b2d', p: { xs: 3, md: 4 }, minHeight: 300, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 3 }}>
        <Typography variant="body2" fontWeight={600}>{paused && running ? '已暂停' : current?.name || (phase === 'finished' ? '试主持结束' : '普通话 · 试主持')}</Typography>
        {phase === 'timing' ? <Box><Typography sx={{ fontSize: { xs: 62, sm: 78 }, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>00:{String(seconds).padStart(2,'0')}</Typography><Typography>{current?.text}</Typography></Box>
          : <Typography sx={{ fontSize: { xs: 23, md: 29 }, lineHeight: 1.6, fontWeight: 500 }}>{current?.text || (phase === 'finished' ? '本次试主持已完成。' : '正方立论')}</Typography>}
        <Stack direction="row" spacing={1}><Button variant="contained" onClick={running ? paused ? resume : pause : start}>{running ? paused ? '继续试主持' : '暂停' : phase === 'finished' ? '再试一次' : '开始试主持'}</Button></Stack>
      </Box>
      <Box sx={{ p: { xs: 3, md: 3.5 }, bgcolor: 'white' }}><Typography variant="subtitle2" sx={{ mb: 2 }}>本次流程</Typography>
        {steps.map((step, index) => <Stack key={step.id} direction="row" alignItems="center" spacing={1.5} sx={{ py: 1.2 }}>
          <Box aria-hidden sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: step.id === phase ? '#386046' : '#d5ddd3' }} />
          <Typography fontWeight={step.id === phase ? 700 : 400}>{index + 1}. {step.name}</Typography>
        </Stack>)}</Box>
    </Box>
    {error && <Alert severity="warning" sx={{ mt: 2 }}>{error}</Alert>}
    <Typography variant="body2" color="text.secondary" sx={{ mt: 2.5 }}>正式比赛中，管理员在场次详情配置 AI 主席。辩手和评委用个人短码入场，按本场赛程自动播报。</Typography>
    <audio ref={player} onEnded={ended} preload="auto" src="/sounds/ai-chair/opening.wav" />
  </Container>;
}
