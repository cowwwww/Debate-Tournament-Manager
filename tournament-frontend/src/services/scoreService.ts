import pb from './pocketbase';
import type { RecordModel } from 'pocketbase';

export interface Score {
  id: string;
  matchId: string;
  judgeId: string;
  sideAScore: number;
  sideBScore: number;
  comments?: string;
  submittedAt: string;
}

const mapRecord = (record: RecordModel): Score => ({
  id: record.id,
  matchId: record.matchId || record.match || '',
  judgeId: record.judgeId || record.judge || '',
  sideAScore: Number(record.sideAScore ?? record.side_a ?? 0),
  sideBScore: Number(record.sideBScore ?? record.side_b ?? 0),
  comments: record.comments || record.notes,
  submittedAt: record.created || '',
});

export const listScoresByMatch = async (matchId: string): Promise<Score[]> => {
  try {
    const records = await pb.collection('judge_scores').getFullList({
      filter: `matchId="${matchId}"`,
    });
    return records.filter(record => ['submitted', 'reviewed'].includes(record.status)).map(mapRecord);
  } catch (error) {
    console.error('Error listing scores:', error);
    return [];
  }
};
