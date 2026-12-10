import { useEffect, useRef } from 'react';
import { audioUrl, type RoomSegment } from '../services/matchRoomService';

// Keep generated speech nearby for this room only. Large recordings continue to stream.
export function useChairAudio(segments?: RoomSegment[]) {
  const cache = useRef(new Map<string, string>());
  const sizes = useRef(new Map<string, number>());
  const urls = JSON.stringify([...new Set((segments || []).map(s => s.audioUrl).filter(
    (url): url is string => !!url && (url.startsWith('/api/files/') || url.startsWith('/sounds/'))
  ))]);
  useEffect(() => {
    const pending = new AbortController();
    const wanted: string[] = JSON.parse(urls);
    for (const [url, blobUrl] of cache.current) {
      if (!wanted.includes(url)) {
        URL.revokeObjectURL(blobUrl); cache.current.delete(url); sizes.current.delete(url);
      }
    }
    const fetchClips = async () => {
      let size = Array.from(sizes.current.values()).reduce((total, bytes) => total + bytes, 0);
      for (const url of wanted) {
        if (pending.signal.aborted || size >= 32 * 1024 * 1024) break;
        if (cache.current.has(url)) continue;
        try {
          const response = await fetch(audioUrl(url), { signal: pending.signal, cache: 'force-cache' });
          const bytes = Number(response.headers.get('Content-Length'));
          if (!response.ok || !(bytes > 0 && bytes <= 4 * 1024 * 1024)) { await response.body?.cancel(); continue; }
          const blob = await response.blob();
          if (pending.signal.aborted) break;
          cache.current.set(url, URL.createObjectURL(blob));
          sizes.current.set(url, blob.size);
          size += blob.size;
        } catch { /* The player retries from the original URL when this segment starts. */ }
      }
    };
    void fetchClips();
    return () => pending.abort();
  }, [urls]);
  useEffect(() => () => {
    cache.current.forEach(url => URL.revokeObjectURL(url));
    cache.current.clear();
    sizes.current.clear();
  }, []);
  return cache;
}
