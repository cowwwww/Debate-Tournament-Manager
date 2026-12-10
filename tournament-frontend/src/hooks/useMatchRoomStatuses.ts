import { useEffect, useState } from 'react';
import PocketBase, { BaseAuthStore } from 'pocketbase';
import pb from '../services/pocketbase';
export interface RoomStatus { phase: 'unconfigured' | 'waiting' | 'running' | 'paused' | 'finished'; label: string; pausedBy?: string; waitingForJudges?: boolean }
const publicClient = new PocketBase(pb.baseURL, new BaseAuthStore());
publicClient.autoCancellation(false);
export default function useMatchRoomStatuses(ids: string[]) {
  const key = [...new Set(ids)].sort().join(',');
  const [statuses, setStatuses] = useState<Record<string, RoomStatus>>({});
  const [connected, setConnected] = useState(true);
  useEffect(() => {
    let cancelled = false, timeout: ReturnType<typeof setTimeout>;
    const ids = key ? key.split(',') : [];
    const poll = async () => {
      try {
        const values: Record<string, RoomStatus> = {};
        for (let i = 0; i < ids.length; i += 100) Object.assign(values, await publicClient.send('/api/match-room/status', { method: 'POST', body: { ids: ids.slice(i, i + 100) } }));
        if (!cancelled) { setStatuses(values); setConnected(true); }
      } catch { if (!cancelled) setConnected(false); }
      finally { if (!cancelled && ids.length) timeout = setTimeout(poll, 2000); }
    };
    void poll();
    return () => { cancelled = true; clearTimeout(timeout); };
  }, [key]);
  return { statuses, connected };
}
