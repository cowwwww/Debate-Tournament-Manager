import { useEffect, useState } from 'react';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from '@mui/material';
import pb from '../services/pocketbase';
import { getFinishedTournaments, type FinishedTournament } from '../services/finishedTournaments';

export default function ResultArchiveManager({ onClose, onSaved }: { onClose: () => void; onSaved?: () => void }) {
  const [items, setItems] = useState<FinishedTournament[]>([]);
  const [editing, setEditing] = useState(''), [title, setTitle] = useState(''), [year, setYear] = useState(String(new Date().getFullYear())), [link, setLink] = useState('');
  const [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  const reload = async () => setItems(await getFinishedTournaments());
  useEffect(() => { reload().catch(() => setError('暂时无法加载往期赛果')); }, []);
  const clear = () => { setEditing(''); setTitle(''); setLink(''); setFile(null); };
  const save = async () => {
    setError(''); setMessage('');
    if (!title.trim() || !/^\d{4}$/.test(year)) { setError('请填写赛事名称和四位年份'); return; }
    if (!file && !/^(https?:\/\/|\/(?!\/))\S+$/.test(link)) { setError('请上传 PDF 或填写有效的 https:// 链接'); return; }
    if (file && (file.size > 50000000 || !file.name.toLowerCase().endsWith('.pdf'))) { setError('请选择不超过 50 MB 的 PDF'); return; }
    setBusy(true);
    try {
      const data = new FormData(); data.append('title', title.trim()); data.append('year', year);
      const previous = items.find(item => item.id === editing);
      const keepFile = !file && previous?.file && previous.link === link;
      data.append('link', file || keepFile ? '' : link);
      if (file) data.append('file', file); else if (!keepFile) data.append('file', '');
      if (editing) await pb.collection('result_archives').update(editing, data); else await pb.collection('result_archives').create(data);
      clear(); await reload(); onSaved?.(); setMessage('已保存，首页往期赛果已更新。');
    } catch { setError('保存失败，请检查管理员登录状态及文件格式后重试'); } finally { setBusy(false); }
  };
  return <Dialog open onClose={() => { if (!busy) onClose(); }} fullWidth maxWidth="md">
    <DialogTitle>管理往期赛果</DialogTitle><DialogContent dividers><Stack spacing={2}>
      <Typography color="text.secondary">填写赛事名称、年份，再上传赛果 PDF 或粘贴公开链接。保存后直接显示在首页，无需修改 ArcX 页面。</Typography>
      {error && <Alert severity="error">{error}</Alert>}{message && <Alert severity="success">{message}</Alert>}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}><TextField label="赛事名称" value={title} onChange={e => setTitle(e.target.value)} fullWidth disabled={busy}/><TextField label="年份" value={year} onChange={e => setYear(e.target.value)} disabled={busy} sx={{ minWidth: 110 }}/></Stack>
      <TextField label="赛果链接" helperText="可填写已有赛果网页、PDF 链接，或选择下方上传" value={link} onChange={e => setLink(e.target.value)} disabled={busy || !!file}/>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap"><Button component="label" variant="outlined" disabled={busy}>上传 PDF<input hidden type="file" accept="application/pdf,.pdf" onChange={e => { setFile(e.target.files?.[0] || null); e.target.value = ''; }}/></Button>{file && <><Typography variant="body2">{file.name}</Typography><Button disabled={busy} onClick={() => setFile(null)}>取消文件</Button></>}</Stack>
      <Stack direction="row" spacing={1}><Button variant="contained" disabled={busy} onClick={save}>{busy ? '保存中…' : editing ? '保存修改' : '新增赛果'}</Button>{editing && <Button disabled={busy} onClick={clear}>取消编辑</Button>}</Stack>
      <Typography variant="h6" sx={{ pt: 2 }}>已发布赛果</Typography>
      {items.map(item => <Stack key={item.id} direction="row" spacing={1} alignItems="center" sx={{ borderTop: '1px solid #e5e5e5', pt: 1 }}><Box sx={{ flex: 1 }}><Typography>{item.title}</Typography><Typography variant="caption" color="text.secondary">{item.year}</Typography></Box>
        <Button href={item.link} target="_blank" rel="noreferrer">查看</Button><Button disabled={busy} onClick={() => { setEditing(item.id); setTitle(item.title); setYear(item.year); setLink(item.link); setFile(null); setMessage(''); }}>编辑</Button>
      </Stack>)}
    </Stack></DialogContent><DialogActions><Button disabled={busy} onClick={onClose}>完成</Button></DialogActions>
  </Dialog>;
}
