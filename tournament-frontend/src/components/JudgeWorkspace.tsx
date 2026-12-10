import { useEffect, useState } from 'react';
import { Alert, Box, Button, FormControlLabel, MenuItem, Radio, RadioGroup, Stack, TextField, Typography } from '@mui/material';
import { roomError, roomRequest, type MatchRoom } from '../services/matchRoomService';

type Attachment = { name: string; type: string; base64: string };
type Notebook = { notes: string; files: Attachment[]; revision: number; savedAt?: string };
const categories = [{ key: 'impression', name: '印象票' }, { key: 'stage', name: '环节票' }, { key: 'decisive', name: '决胜票' }] as const;
export default function JudgeWorkspace({ room, token, admin, onUpdate }: { room: MatchRoom; token: string; admin: boolean; onUpdate: (room: MatchRoom) => void }) {
  const judges = room.people.filter(p => p.role === 'judge');
  const [owner, setOwner] = useState(admin ? judges[0]?.key || '' : room.me || '');
  const [notebook, setNotebook] = useState<Notebook>({ notes: '', files: [], revision: 0 });
  const [votes, setVotes] = useState({ impression: '', stage: '', decisive: '' });
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const submitted = room.ballotStatus?.mine;
  useEffect(() => {
    let active = true; setLoading(true); setError('');
    roomRequest<Notebook>(room.matchId, 'notebook', { token: admin ? '' : token, judgeKey: owner }, admin)
      .then(value => { if (active) { setNotebook(value); setDirty(false); } })
      .catch(e => { if (active) setError(roomError(e)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [room.matchId, token, admin, owner]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const save = async () => {
    setBusy(true); setError(''); setMessage('');
    try { setNotebook(await roomRequest<Notebook>(room.matchId, 'notebook', { token, mode: 'save', ...notebook }, false)); setDirty(false); setMessage('笔记与附件已保存'); }
    catch (e) { setError(roomError(e)); } finally { setBusy(false); }
  };
  const upload = async (files: FileList | null) => {
    if (!files) return;
    setError('');
    try {
      if (files.length + notebook.files.length > 3) throw new Error('最多保留三个附件，每个不超过 2 MB');
      const added: Attachment[] = [];
      for (const file of Array.from(files)) {
        if (file.size > 2 * 1024 * 1024) throw new Error(`${file.name} 超过 2 MB`);
        const types: Record<string,string> = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', txt: 'text/plain', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
        const type = types[file.name.split('.').pop()?.toLowerCase() || ''];
        if (!type) throw new Error('支持 PDF、PNG、JPG、TXT、DOCX');
        const base64 = await new Promise<string>((resolve,reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file); });
        added.push({ name: file.name, type, base64 });
      }
      setNotebook(p => ({ ...p, files: [...p.files, ...added] })); setDirty(true);
    } catch (e) { setError(roomError(e)); }
  };
  const download = (file: Attachment) => {
    const bytes = Uint8Array.from(atob(file.base64), c => c.charCodeAt(0)), url = URL.createObjectURL(new Blob([bytes], { type: file.type }));
    const a = document.createElement('a'); a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <Box sx={{ bgcolor: '#fff', border: '1px solid #e0e4dc', borderRadius: 2, p: { xs: 2, md: 3 } }}><Stack spacing={2}>
    <Typography variant="h6">{admin ? '评委笔记归档' : '我的评审工作区'}</Typography>
    <Typography variant="body2" color="text.secondary">笔记及附件仅本人和管理员可查看。三票各计一票；全部评委提交后先公布印象票，述票结束再公布最终票数。</Typography>
    {admin && <TextField select size="small" label="查看评委笔记" value={owner} onChange={e => setOwner(e.target.value)}>{judges.map(p => <MenuItem key={p.key} value={p.key}>{p.name}</MenuItem>)}</TextField>}
    {error && <Alert severity="error">{error}</Alert>}{message && <Alert severity="success">{message}</Alert>}
    <TextField label="本场评审笔记" multiline minRows={5} value={notebook.notes} disabled={loading || busy || admin} inputProps={{ maxLength: 50000 }} onChange={e => { setNotebook(p => ({ ...p, notes: e.target.value })); setDirty(true); }} />
    {notebook.files.map((file,i) => <Stack direction="row" key={i} alignItems="center"><Button onClick={() => download(file)}>{file.name} ↓</Button>{!admin && <Button color="error" disabled={busy} onClick={() => { setNotebook(p => ({ ...p, files: p.files.filter((_,n) => n !== i) })); setDirty(true); }}>移除</Button>}</Stack>)}
    {!admin && <Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center"><Button component="label" disabled={loading || busy}>上传笔记附件<input hidden type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.txt,.docx" onChange={e => { void upload(e.target.files); e.target.value = ''; }} /></Button><Button variant="outlined" disabled={loading || busy || !dirty} onClick={save}>保存笔记与附件</Button><Typography variant="caption" color={dirty ? 'warning.main' : 'text.secondary'}>{dirty ? '有未保存内容' : notebook.savedAt ? '已保存' : '最多 3 个附件，每个 2 MB'}</Typography></Stack>}
    {!admin && <><Typography variant="h6" sx={{ pt: 1 }}>本场三票</Typography><Typography variant="caption" color="text.secondary">确认提交后锁定三票，不能修改；笔记仍可继续编辑。</Typography>
      {categories.map(category => <Box key={category.key}><Typography fontWeight={600}>{category.name}</Typography><RadioGroup aria-label={category.name} row value={submitted?.[category.key] || votes[category.key]} onChange={e => setVotes(p => ({ ...p, [category.key]: e.target.value }))}>
        {(['A','B'] as const).map(side => <FormControlLabel key={side} value={side} control={<Radio disabled={!!submitted || busy} />} label={`${side === 'A' ? '正方' : '反方'} · ${room.people.find(p => p.side === side)?.teamName || ''}`} />)}
      </RadioGroup></Box>)}
      {submitted ? <Alert severity="success">三票已提交并锁定。请等待印象票公布及自己的述票环节。</Alert> : <Button variant="contained" disabled={busy || room.phase !== 'running' || room.segments[room.index]?.kind !== 'ballots' || Object.values(votes).some(v => !v)} onClick={async () => {
        setBusy(true); setError(''); try { onUpdate(await roomRequest<MatchRoom>(room.matchId, 'ballot', { token, votes })); } catch (e) { setError(roomError(e)); } finally { setBusy(false); }
      }}>确认提交三票</Button>}
    </>}
  </Stack></Box>;
}
