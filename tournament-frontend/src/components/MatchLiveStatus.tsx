import { Chip, Stack, Typography } from '@mui/material';
import type { RoomStatus } from '../hooks/useMatchRoomStatuses';
export default function MatchLiveStatus({ status, connected = true }: { status?: RoomStatus; connected?: boolean }) {
  const label = !connected ? '状态同步中断' : !status || status.phase === 'unconfigured' ? '未开始' : status.phase === 'paused' ? '已暂停' : status.phase === 'finished' ? '流程结束' : status.phase === 'waiting' ? '待准备' : status.waitingForJudges ? '等待评委' : '进行中';
  return <Stack spacing={.5} sx={{ alignItems: 'flex-start', minWidth: 0, overflowWrap: 'anywhere' }}><Chip size="small" label={label} color={!connected || status?.phase === 'paused' ? 'error' : status?.waitingForJudges ? 'warning' : status?.phase === 'running' ? 'success' : 'default'} variant={status?.phase === 'running' || status?.phase === 'paused' ? 'filled' : 'outlined'} />
    {status && status.phase !== 'finished' && status.phase !== 'waiting' && status.phase !== 'unconfigured' && <Typography variant="caption" color={status.phase === 'paused' ? 'error' : 'text.secondary'}>{status.pausedBy ? `${status.pausedBy} 暂停 · ` : ''}{status.label}</Typography>}
  </Stack>;
}
