import { useEffect, useState } from 'react';
import { Alert, Button, Stack } from '@mui/material';
import pb from '../services/pocketbase';

interface ApplicationFile { id: string; label: string; filename: string }

export default function ApplicationFiles({ registrationId }: { registrationId: string }) {
  const [files, setFiles] = useState<ApplicationFile[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    setFiles([]); setError('');
    pb.collection('application_files').getFullList<ApplicationFile>({
      filter: pb.filter('registrationId = {:id}', { id: registrationId }), fields: 'id,label,filename',
    }).then(rows => { if (current) setFiles(rows); }).catch(() => { if (current) setError('报名附件读取失败'); });
    return () => { current = false; };
  }, [registrationId]);

  async function download(file: ApplicationFile) {
    try {
      const record = await pb.collection('application_files').getOne(file.id);
      const bytes = Uint8Array.from(atob(record.content.base64), char => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
      const link = document.createElement('a');
      link.href = url; link.download = file.filename; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setError('附件下载失败，请再试一次'); }
  }
  return <Stack alignItems="flex-start">
    {error && <Alert severity="error">{error}</Alert>}
    {files.map(file => <Button key={file.id} onClick={() => download(file)}>下载{file.label} · {file.filename}</Button>)}
  </Stack>;
}
