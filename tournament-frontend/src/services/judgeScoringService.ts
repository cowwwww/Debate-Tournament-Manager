import pb from './pocketbase';
import type { RecordModel } from 'pocketbase';

export interface JudgeScoringAssignment {
  id: string;
  judgeId: string;
  judgeName: string;
  matchId: string;
  matchName: string;
  tournamentId: string;
  tournamentName: string;
  deadline?: string;
  status: 'assigned' | 'in_progress' | 'submitted' | 'overdue';
  assignedAt: string;
  submittedAt?: string;
}

const mapAssignmentRecord = (record: RecordModel): JudgeScoringAssignment => ({
  id: record.id,
  judgeId: record.judgeId,
  judgeName: record.judgeName,
  matchId: record.matchId,
  matchName: record.matchName,
  tournamentId: record.tournamentId,
  tournamentName: record.tournamentName,
  deadline: record.deadline,
  status: (record.status as JudgeScoringAssignment['status']) || 'assigned',
  assignedAt: record.assignedAt || record.created,
  submittedAt: record.submittedAt,
});

export const getMatchAssignments = async (matchId: string): Promise<JudgeScoringAssignment[]> => {
  try {
    const records = await pb.collection('judge_assignments').getFullList({
      filter: `matchId="${matchId}"`,
    });
    return records.map(mapAssignmentRecord);
  } catch (error) {
    console.error('Error getting match assignments:', error);
    throw error;
  }
};

export const assignJudgeToMatch = async (
  assignment: Omit<JudgeScoringAssignment, 'id' | 'assignedAt' | 'status'>
): Promise<JudgeScoringAssignment> => {
  try {
    const payload = {
      ...assignment,
      status: 'assigned',
    };

    const record = await pb.collection('judge_assignments').create(payload);
    return mapAssignmentRecord(record);
  } catch (error) {
    console.error('Error assigning judge:', error);
    throw new Error('Failed to assign judge');
  }
};

export const syncJudgeAssignmentsForMatch = async (
  match: { id: string; tournamentId: string; round: string; room?: string; judgeIds: string[] },
  judges: Array<{ id: string; fullName: string }>,
  tournamentName: string
): Promise<void> => {
  const existing = await getMatchAssignments(match.id);
  const requested = new Set(match.judgeIds);

  for (const assignment of existing) {
    if (!requested.has(assignment.judgeId) && assignment.status !== 'submitted') {
      await pb.collection('judge_assignments').delete(assignment.id);
    }
  }

  const existingIds = new Set(existing.map((assignment) => assignment.judgeId));
  for (const judgeId of match.judgeIds) {
    if (existingIds.has(judgeId)) continue;
    const judge = judges.find((candidate) => candidate.id === judgeId);
    await assignJudgeToMatch({
      judgeId,
      judgeName: judge?.fullName || judgeId,
      matchId: match.id,
      matchName: `${match.round}${match.room ? ` - ${match.room}` : ''}`,
      tournamentId: match.tournamentId,
      tournamentName,
    });
  }
};

