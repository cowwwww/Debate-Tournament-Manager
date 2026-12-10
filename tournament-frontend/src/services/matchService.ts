import pb from './pocketbase';
import type { RecordModel } from 'pocketbase';

export interface Match {
  id: string;
  tournamentId: string;
  round: string;
  bracketType?: 'single_elimination' | 'round_robin';
  bracketPosition?: number;
  room?: string;
  sideAId: string;
  sideBId: string;
  judgeIds: string[];
  chairmanId?: string;
  hostName?: string;
  topicId?: string;
  scheduledAt?: string;
  sourceMatchCode?: string;
  preparationTime?: string;
  matchTime?: string;
  meetingNumber?: string;
  voteResult?: string;
  bestDebater?: string;
  recordingUrl?: string;
  sourceJudgeText?: string;
  rulingReason?: string;
  result?: string;
  status?: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  sideACompetingMembers?: string[];
  sideBCompetingMembers?: string[];
  createdAt: string;
  updatedAt: string;
}

function readRelation(record: RecordModel, modern: string, legacy: string): string {
  const value = record?.[modern] ?? record?.[legacy] ?? '';
  return typeof value === 'object' && value ? String(value.id || '') : String(value || '');
}

function readList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string' && value.trim()) {
    try {
      const decoded = JSON.parse(value);
      return Array.isArray(decoded) ? decoded.map(String) : [value];
    } catch {
      return [value];
    }
  }
  return [];
}

const mapRecord = (record: RecordModel): Match => ({
  id: record.id,
  tournamentId: readRelation(record, 'tournamentId', 'tournament'),
  round: record.round || '第1轮',
  bracketType: record.bracketType || undefined,
  bracketPosition: record.bracketPosition ?? 0,
  room: record.room || '',
  sideAId: readRelation(record, 'sideAId', 'sideA'),
  sideBId: readRelation(record, 'sideBId', 'sideB'),
  judgeIds: readList(record.judgeIds || record.judges),
  chairmanId: readRelation(record, 'chairmanId', 'chairman'),
  hostName: record.hostName || record.host || '',
  topicId: record.topicId || record.topic || '',
  scheduledAt: record.scheduledAt || record.date || '',
  sourceMatchCode: record.sourceMatchCode || '',
  preparationTime: record.preparationTime || '',
  matchTime: record.matchTime || '',
  meetingNumber: record.meetingNumber || record.room || '',
  voteResult: record.voteResult || '',
  bestDebater: record.bestDebater || '',
  recordingUrl: record.recordingUrl || '',
  sourceJudgeText: record.sourceJudgeText || '',
  rulingReason: record.rulingReason || '',
  result: record.result || '',
  status: record.status || (record.result ? 'completed' : 'scheduled'),
  sideACompetingMembers: readList(record.sideACompetingMembers || record.side_a_competing_members),
  sideBCompetingMembers: readList(record.sideBCompetingMembers || record.side_b_competing_members),
  createdAt: record.created || '',
  updatedAt: record.updated || '',
});

function sortMatches(matches: Match[]): Match[] {
  return [...matches].sort((a, b) => {
    const an = Number(a.round.match(/\d+/)?.[0] || Number.MAX_SAFE_INTEGER);
    const bn = Number(b.round.match(/\d+/)?.[0] || Number.MAX_SAFE_INTEGER);
    return an - bn || a.round.localeCompare(b.round) || (a.bracketPosition ?? 0) - (b.bracketPosition ?? 0) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  });
}

export const getMatchById = async (id: string): Promise<Match | null> => {
  try {
    return mapRecord(await pb.collection('matches').getOne(id));
  } catch (error) {
    console.error('Error fetching match by ID:', error);
    return null;
  }
};

export const listMatchesByTournament = async (tournamentId: string): Promise<Match[]> => {
  for (const filter of [`tournamentId="${tournamentId}"`, `tournament="${tournamentId}"`]) {
    try {
      const records = await pb.collection('matches').getFullList({ filter });
      if (records.length > 0) return sortMatches(records.map(mapRecord));
    } catch (error) {
      console.warn('Match list filter failed:', filter, error);
    }
  }
  return [];
};

export const createMatch = async (
  match: Omit<Match, 'id' | 'createdAt' | 'updatedAt'>
): Promise<Match> => {
  // Submit once; retrying a failed write with another schema can duplicate a match.
  return mapRecord(await pb.collection('matches').create(match));
};

export const updateMatch = async (id: string, match: Partial<Match>): Promise<void> => {
  await pb.collection('matches').update(id, match);
};

export const deleteMatch = async (id: string): Promise<void> => {
  await pb.collection('matches').delete(id);
};
