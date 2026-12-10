import PocketBase, { BaseAuthStore } from 'pocketbase';
import pb from './pocketbase';

export interface RoomPerson {
  key: string; name: string; role: 'member' | 'judge' | 'chairman'; side?: 'A' | 'B';
  position?: number; teamName?: string; ready: boolean; online: boolean;
}
export interface RoomSegment { label: string; kind: 'music' | 'speech' | 'timer' | 'check' | 'gate' | 'decision' | 'ballots' | 'announcement'; duration: number; dual?: boolean; audioUrl?: string; text?: string; targetSide?: string; targetKey?: string; targetRole?: string; anyParticipant?: boolean; buttonLabel?: string; preparation?: boolean; feedback?: boolean }
export type SpeechVoice = 'system' | 'xiaoxiao' | 'yunxi' | 'xiaoyi';
export const speechVoices: { value: SpeechVoice; label: string }[] = [{ value: 'xiaoxiao', label: '晓晓 · 自然女声' }, { value: 'yunxi', label: '云希 · 清朗男声' }, { value: 'xiaoyi', label: '晓伊 · 柔和女声' }, { value: 'system', label: '系统语音 · 离线' }];
export interface RoomAudioClip { voice?: SpeechVoice; url: string; seconds: number; text?: string; source?: 'tts' | 'auto' | 'recording' | 'url' }
export interface RoomProgram {
  people: RoomPerson[];
  chairProgram: boolean;
  cues: { key: string; text: string; label: string }[];
  checks: { key: string; label: string; text: string }[];
  steps: { index: number; label: string; text: string; endText: string; duration: number; dual: boolean; speakerKey: string; optional: boolean }[];
}
export interface RoomConfig {
  voice?: SpeechVoice;
  timerId?: string; musicUrl?: string; musicSeconds?: number; prepFirst?: boolean; cueAudio?: Record<string, RoomAudioClip>; musicClip?: RoomAudioClip;
  soundChecksEnabled?: boolean; autoAnnouncements?: boolean; includeOptional?: boolean;
  checkAudio?: Record<string, RoomAudioClip>; stepSpeakers?: Record<string, string>;
  stepAudio: Record<string, { start?: RoomAudioClip; end?: RoomAudioClip }>;
}
export function audioUrl(path: string): string {
  return path.startsWith('/api/files/') ? `${pb.baseURL}${path}` : path;
}
export interface Ballot { impression: 'A' | 'B'; stage: 'A' | 'B'; decisive: 'A' | 'B'; submittedAt: string }
export interface BallotStatus { submitted: number; total: number; submittedNames: string[]; mine: Ballot | null; needsAudio: boolean; audioError: string;
  impression: { counts: { A: number; B: number }; rows: { name: string; impression: string }[] } | null;
  final: { A: number; B: number; winner: string; rows: (Ballot & { key: string; name: string })[] } | null;
}
export interface MatchRoom {
  aiChair?: boolean;
  speechReplay?: number;
  ballotStatus?: BallotStatus;
  ruling?: { result: string; reason: string };
  matchId: string; round: string; timerId: string; timerName: string; phase: 'waiting' | 'running' | 'paused' | 'finished';
  prepFirst: boolean; index: number; segments: RoomSegment[]; remaining: number; remaining2: number;
  activeSide: 'A' | 'B'; tickAt: number; pausedBy: string; revision: number; serverNow: number;
  stale: boolean; me: string | null; canControl: boolean; canResume: boolean; people: RoomPerson[]; config?: RoomConfig; pendingConfig?: RoomConfig; pendingTimerName?: string; codes?: IssuedCode[]; appearance?: { backgroundColor: string; textColor: string };
}
export interface IssuedCode { key: string; name: string; code: string }
const guest = new PocketBase(pb.baseURL, new BaseAuthStore());
guest.autoCancellation(false);
export function roomRequest<T>(matchId: string, operation: string, body?: object, admin = false): Promise<T> {
  return (admin ? pb : guest).send<T>(`/api/match-room/${encodeURIComponent(matchId)}/${operation}`, {
    method: body ? 'POST' : 'GET', body,
  });
}
export function roomError(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败，请重试';
}

export async function generateVoice(text: string, voice: SpeechVoice = 'xiaoxiao', allowFallback = false): Promise<RoomAudioClip> {
  return pb.send<RoomAudioClip>('/api/room-audio/tts', { method: 'POST', body: { text, voice, allowFallback } });
}
