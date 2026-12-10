import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Container, Paper, Typography, Stack, TextField, Button, Alert } from '@mui/material';
import { ClientResponseError, type RecordModel } from 'pocketbase';
import pb from '../services/pocketbase';
import { hasAdminAccess } from '../services/accessService';

type LegacyAdminAuthResponse = { token?: string; admin?: RecordModel; record?: RecordModel };

function isBackendUnavailable(error: unknown): boolean {
  return error instanceof ClientResponseError && (error.status === 0 || error.status >= 500);
}

async function authAsAdministrator(identity: string, password: string): Promise<boolean> {
  try {
    await pb.collection('_superusers').authWithPassword(identity, password);
    return true;
  } catch (error) {
    if (isBackendUnavailable(error)) throw error;
    if (!(error instanceof ClientResponseError) || error.status !== 404) return false;
  }

  try {
    const result = await pb.send<LegacyAdminAuthResponse>('/api/admins/auth-with-password', {
      method: 'POST',
      body: { identity, password },
    });
    const admin = result.admin || result.record;
    if (!result.token || !admin) return false;
    pb.authStore.save(result.token, {
      ...admin,
      collectionName: '_superusers',
      _legacyAdmin: true,
    });
    return true;
  } catch (error) {
    if (isBackendUnavailable(error)) throw error;
    return false;
  }
}

export default function AdminLoginPage() {
  const navigate = useNavigate();
  const [identity, setIdentity] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (hasAdminAccess()) return <Navigate to="/admin" replace />;

  const login = async (event: FormEvent) => {
    event.preventDefault();
    if (!identity.trim() || !password || loading) return;
    setLoading(true);
    setError('');
    try {
      if (await authAsAdministrator(identity.trim(), password)) {
        navigate('/admin', { replace: true });
      } else {
        setError('管理员账号或密码错误');
      }
    } catch {
      setError('暂时无法连接服务器，请稍后重试');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Container maxWidth="sm" sx={{ py: 6 }}>
      <Paper sx={{ p: { xs: 3, sm: 5 }, borderRadius: 3 }}>
        <Typography variant="h4" sx={{ fontWeight: 700, mb: 3 }}>管理员登录</Typography>
        <Stack component="form" onSubmit={login} spacing={3}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="管理员邮箱" type="email" autoComplete="username" required fullWidth
            value={identity} onChange={(event) => setIdentity(event.target.value)} disabled={loading} />
          <TextField label="密码" type="password" autoComplete="current-password" required fullWidth
            value={password} onChange={(event) => setPassword(event.target.value)} disabled={loading} />
          <Button type="submit" variant="contained" size="large" disabled={loading || !identity.trim() || !password}>
            {loading ? '登录中…' : '登录'}
          </Button>
        </Stack>
      </Paper>
    </Container>
  );
}
