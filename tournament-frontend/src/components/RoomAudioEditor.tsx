import { takeAudioFocus } from '../services/audioFocus';
import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Stack, TextField, Typography, MenuItem } from '@mui/material';
import pb from '../services/pocketbase';
import { audioUrl, generateVoice, roomError, speechVoices, type SpeechVoice, type RoomAudioClip } from '../services/matchRoomService';

export default function RoomAudioEditor({ label, clip, onChange, disabled = false, defaultText = '', defaultVoice = 'xiaoxiao', onBusy }: {
  label: string; clip?: RoomAudioClip; onChange: (clip: RoomAudioClip) => void;
  disabled?: boolean; defaultText?: string; defaultVoice?: SpeechVoice; onBusy?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false), [recording, setRecording] = useState(false), [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null), stream = useRef<MediaStream | null>(null);
  const alive = useRef(true), timeout = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => { alive.current = true; return () => {
    alive.current = false; clearTimeout(timeout.current);
    if (recorder.current?.state === 'recording') recorder.current.stop();
    stream.current?.getTracks().forEach(track => track.stop());
  }; }, []);
  const working = (value: boolean) => { setBusy(value); onBusy?.(value); };
  const store = async (blob: Blob, fallbackSeconds?: number) => {
    let seconds = fallbackSeconds || 0;
    const context = new AudioContext();
    try { seconds = (await context.decodeAudioData(await blob.arrayBuffer())).duration; }
    catch { if (!seconds) throw new Error('无法读取音频时长，请选择 WAV、MP3 或录音文件'); }
    finally { await context.close(); }
    if (!(seconds > 0 && seconds <= 1800) || blob.size > 50000000) throw new Error('音频不能超过 30 分钟或 50 MB');
    const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : blob.type.includes('webm') ? 'webm' : blob.type.includes('mpeg') ? 'mp3' : 'wav';
    const data = new FormData(); data.append('file', blob, `recording.${ext}`); data.append('seconds', String(seconds));
    const saved = await pb.collection('room_audio').create(data);
    if (alive.current) onChange({ url: `/api/files/${saved.collectionId}/${saved.id}/${saved.file}`, seconds, source: 'recording' });
  };
  const record = async () => {
    setError(''); working(true);
    try {
      const captured = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) { captured.getTracks().forEach(track => track.stop()); return; }
      stream.current = captured;
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(value => MediaRecorder.isTypeSupported(value));
      const device = new MediaRecorder(captured, type ? { mimeType: type } : undefined);
      recorder.current = device;
      const chunks: BlobPart[] = [], started = performance.now();
      device.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      device.onstop = async () => {
        clearTimeout(timeout.current); captured.getTracks().forEach(track => track.stop());
        if (!alive.current) return;
        setRecording(false);
        try { await store(new Blob(chunks, { type: device.mimeType }), (performance.now() - started) / 1000); }
        catch (e) { setError(roomError(e)); } finally { working(false); }
      };
      device.start(); setRecording(true);
      timeout.current = setTimeout(() => { if (device.state === 'recording') device.stop(); }, 600000);
    } catch (e) { setError(roomError(e)); stream.current?.getTracks().forEach(track => track.stop()); working(false); }
  };
  const generate = async () => {
    working(true); setError('');
    try { onChange(await generateVoice(clip?.text || defaultText, clip?.voice || defaultVoice)); }
    catch (e) { setError(roomError(e)); } finally { working(false); }
  };
  return <Stack spacing={1} sx={{ border: '1px solid', borderColor: 'divider', p: 2, borderRadius: 2 }}>
    <Typography fontWeight={600}>{label}</Typography>
    {error && <Alert severity="error">{error}</Alert>}
    <TextField size="small" label="播报文字" multiline value={clip?.text ?? defaultText} disabled={disabled || busy}
      onChange={e => onChange({ ...clip, url: '', seconds: 0, text: e.target.value, source: 'tts' })} />
    <TextField select size="small" label="生成音色" value={clip?.voice || defaultVoice} disabled={disabled || busy} onChange={e => onChange({ ...clip, url: '', seconds: 0, text: clip?.text ?? defaultText, voice: e.target.value as SpeechVoice, source: 'tts' })}>{speechVoices.map(voice => <MenuItem key={voice.value} value={voice.value}>{voice.label}</MenuItem>)}</TextField>
    <Stack direction="row" flexWrap="wrap" gap={1}>
      <Button disabled={disabled || busy || !(clip?.text || defaultText)} onClick={generate}>文字生成语音</Button>
      <Button color={recording ? 'error' : 'primary'} disabled={disabled || (busy && !recording)} onClick={() => recording ? recorder.current?.stop() : void record()}>
        {recording ? '结束录音并保存' : '现场录音'}
      </Button>
      <Button component="label" disabled={disabled || busy}>上传音频<input type="file" accept="audio/*" hidden onChange={async e => {
        const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
        working(true); setError(''); try { await store(file); } catch (failure) { setError(roomError(failure)); } finally { working(false); }
      }} /></Button>
      {busy && <Typography variant="caption">{recording ? '正在录音…' : '正在生成或保存音频…'}</Typography>}
    </Stack>
    <Stack direction="row" spacing={1}>
      <TextField size="small" label="音频地址" fullWidth value={clip?.url || ''} disabled={disabled || busy}
        onChange={e => onChange({ ...clip, url: e.target.value, seconds: clip?.seconds || 0, source: 'url' })} />
      <TextField size="small" type="number" label="秒数" value={clip?.seconds || ''} disabled={disabled || busy} sx={{ width: 120 }}
        onChange={e => onChange({ ...clip, url: clip?.url || '', seconds: Number(e.target.value) })} />
    </Stack>
    {clip?.url && <Box component="audio" controls onPlay={event => { const player = event.currentTarget; takeAudioFocus(() => player.pause()); }} preload="metadata" src={audioUrl(clip.url)} sx={{ width: '100%' }} />}
  </Stack>;
}
