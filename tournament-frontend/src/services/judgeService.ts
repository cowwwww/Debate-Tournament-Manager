import pb from './pocketbase';
import { hasAdminAccess } from './accessService';
import type { RecordModel } from 'pocketbase';

export type JudgeType = '随队评委' | '外聘评委' | '教学导师' | '技术裁判';

export interface Judge {
  id: string;
  userId?: string;
  tournamentId?: string;
  sourceMemberId?: string;
  fullName: string;
  wechatId?: string;
  phone?: string;
  experience?: string;
  expertise?: string[];
  price?: number;
  location?: string;
  education?: string;
  affiliation?: string;
  languages?: string[];
  showContactInfo?: boolean;
  judgeTypes?: JudgeType[];
  status?: 'pending' | 'approved' | 'rejected';
  rating?: number;
  totalReviews?: number;
  // Judge obligation tracking
  maxObligationRounds?: number; // How many rounds they can judge per tournament
  currentObligationRounds?: number; // How many they've judged so far
  obligationsLeft?: number; // How many obligations they have left
  totalObligations?: number; // Total obligations assigned
  teamId?: string; // ID of the team they belong to (for accompanying judges)
  teamName?: string; // Name of the team they belong to (for accompanying judges)
  comments?: string; // Admin comments/notes about the judge
  createdAt: string;
  updatedAt: string;
}

const mapRecord = (record: RecordModel): Judge => ({
  id: record.id,
  tournamentId: record.tournamentId || '',
  sourceMemberId: record.sourceMemberId || '',
  userId: record.userId || record.user || '',
  fullName: record.fullName || 'Unknown Judge',
  wechatId: record.wechatId,
  phone: record.phone,
  experience: record.experience || '',
  expertise: record.expertise || [],
  price: record.price ?? 0,
  location: record.location || '北京',
  education: record.education || '',
  affiliation: record.affiliation || '',
  languages: record.languages || ['中文'],
  showContactInfo: !!record.showContactInfo,
  judgeTypes: record.judgeTypes || [],
  status: (record.status as Judge['status']) || 'pending',
  rating: record.rating ?? 0,
  totalReviews: record.totalReviews ?? 0,
  maxObligationRounds: record.maxObligationRounds ?? 3,
  currentObligationRounds: record.currentObligationRounds ?? 0,
  obligationsLeft: record.obligationsLeft ?? 3,
  totalObligations: record.totalObligations ?? 3,
  teamId: record.teamId || '',
  teamName: record.teamName || '',
  comments: record.comments || '',
  createdAt: record.created || '',
  updatedAt: record.updated || '',
});

export function judgesForTournament(judges: Judge[], tournamentId: string): Judge[] {
  return judges.filter(judge => (!judge.tournamentId || judge.tournamentId === tournamentId) && (judge.judgeTypes?.includes('随队评委')
    ? judge.tournamentId === tournamentId
    : !judge.sourceMemberId || Boolean(judge.judgeTypes?.length)));
}

export function publicJudgeDirectory(params: { tournamentId?: string; id?: string } = {}) {
  return pb.send<RecordModel[]>('/api/judge-directory', { method: 'GET', query: params });
}

export const listJudges = async (tournamentId?: string): Promise<Judge[]> => {
  if (!hasAdminAccess()) return (await publicJudgeDirectory({ tournamentId })).map(mapRecord);
  const records = await pb.collection('judges').getFullList();
  const judges = records.map(mapRecord);
  return tournamentId ? judgesForTournament(judges, tournamentId) : judges;
};

export const getJudgeById = async (id: string): Promise<Judge | null> => {
  try {
    const record = hasAdminAccess() ? await pb.collection('judges').getOne(id) : (await publicJudgeDirectory({ id }))[0];
    if (!record) return null;
    return mapRecord(record);
  } catch (error) {
    console.error('Error fetching judge by ID:', error);
    return null;
  }
};

export const createJudge = async (
  judge: Omit<Judge, 'id' | 'createdAt' | 'updatedAt'>
): Promise<Judge> => {
  try {
    const record = await pb.collection('judges').create(judge);
    return mapRecord(record);
  } catch (error) {
    console.error('Error creating judge:', error);
    throw new Error('Failed to create judge');
  }
};

export const updateJudge = async (id: string, judge: Partial<Judge>): Promise<void> => {
  try {
    await pb.collection('judges').update(id, judge);
  } catch (error) {
    console.error('Error updating judge:', error);
    throw new Error('Failed to update judge');
  }
};

export const updateJudgeTypes = async (id: string, judgeTypes: JudgeType[]): Promise<void> => {
  await updateJudge(id, { judgeTypes });
};

export const deleteJudge = async (id: string): Promise<void> => {
  try {
    await pb.collection('judges').delete(id);
  } catch (error) {
    console.error('Error deleting judge:', error);
    throw new Error('Failed to delete judge');
  }
};
