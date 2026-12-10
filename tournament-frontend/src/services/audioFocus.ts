// One audible ADA page per browser origin; timers keep running when another tab takes sound.
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ada-audio-focus') : null;
let stopCurrent: (() => void) | undefined;
channel?.addEventListener('message', () => { stopCurrent?.(); stopCurrent = undefined; });
export function takeAudioFocus(stop: () => void) {
  if (stopCurrent !== stop) stopCurrent?.();
  stopCurrent = stop; channel?.postMessage('claim');
}
