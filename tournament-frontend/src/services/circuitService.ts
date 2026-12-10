import { listMatchesByTournament, type Match } from './matchService';
import pb from './pocketbase';

export type RoundType = 'preliminary' | 'quarterfinal' | 'semifinal' | 'final';
export type CircuitStatus = 'published';

export interface CircuitRound {
  id: string;
  tournamentId: string;
  roundName: string;
  roundType: RoundType;
  roundNumber: number;
  matches: CircuitMatch[];
  status: 'pending' | 'in_progress' | 'completed';
  createdAt: string;
  updatedAt: string;
}

export interface CircuitMatch {
  id: string;
  roundId: string;
  sideAId: string;
  sideBId: string;
  sideAName?: string;
  sideBName?: string;
  judgeIds: string[];
  judgeNames?: string[];
  chairmanId?: string;
  hostName?: string;
  sideACompetingMembers?: string[];
  sideBCompetingMembers?: string[];
  room?: string;
  scheduledAt?: string;
  sourceMatchCode?: string;
  preparationTime?: string;
  matchTime?: string;
  meetingNumber?: string;
  voteResult?: string;
  bestDebater?: string;
  recordingUrl?: string;
  sourceJudgeText?: string;
  result?: string;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
}

export interface Circuit {
  id: string;
  tournamentId: string;
  name: string;
  rounds: CircuitRound[];
  status: CircuitStatus;
  totalTeams: number;
  currentRound: number;
  bracketType: 'single_elimination' | 'round_robin';
  createdAt: string;
  updatedAt: string;
}

function roundNumber(label: string): number {
  return Number(label.match(/\d+/)?.[0] || 1);
}

function roundType(number: number, totalRounds: number): RoundType {
  if (number === totalRounds) return 'final';
  if (number === totalRounds - 1) return 'semifinal';
  if (number === totalRounds - 2) return 'quarterfinal';
  return 'preliminary';
}

function circuitFromMatches(tournamentId: string, matches: Match[], totalTeams = 0): Circuit | null {
  if (matches.length === 0) return null;
  const grouped = new Map<string, Match[]>();
  for (const match of matches) {
    const current = grouped.get(match.round) || [];
    current.push(match);
    grouped.set(match.round, current);
  }
  const entries = [...grouped.entries()].sort(
    ([a], [b]) => roundNumber(a) - roundNumber(b) || a.localeCompare(b)
  );
  const usedTeams = new Set(matches.flatMap((match) => [match.sideAId, match.sideBId]).filter(Boolean));
  const rounds: CircuitRound[] = entries.map(([name, roundMatches], index) => ({
    id: `${tournamentId}-round-${index + 1}`,
    tournamentId,
    roundName: name,
    roundType: matches[0].bracketType === 'round_robin' ? 'preliminary' : roundType(index + 1, Math.max(entries.length, Math.ceil(Math.log2(usedTeams.size)))),
    roundNumber: index + 1,
    matches: roundMatches.slice().sort((a,b) => (a.bracketPosition ?? 0) - (b.bracketPosition ?? 0)).map((match) => ({
      id: match.id,
      roundId: `${tournamentId}-round-${index + 1}`,
      sideAId: match.sideAId,
      sideBId: match.sideBId,
      judgeIds: match.judgeIds,
      chairmanId: match.chairmanId,
      hostName: match.hostName,
      sideACompetingMembers: match.sideACompetingMembers,
      sideBCompetingMembers: match.sideBCompetingMembers,
      room: match.room,
      scheduledAt: match.scheduledAt,
      sourceMatchCode: match.sourceMatchCode,
      preparationTime: match.preparationTime,
      matchTime: match.matchTime,
      meetingNumber: match.meetingNumber,
      voteResult: match.voteResult,
      bestDebater: match.bestDebater,
      recordingUrl: match.recordingUrl,
      sourceJudgeText: match.sourceJudgeText,
      result: match.result,
      status: match.status || (match.result ? 'completed' : 'scheduled'),
    })),
    status: roundMatches.every((match) => Boolean(match.result)) ? 'completed' : roundMatches.some(m => m.result || m.status === 'in_progress') ? 'in_progress' : 'pending',
    createdAt: roundMatches[0]?.createdAt || '',
    updatedAt: roundMatches[0]?.updatedAt || '',
  }));
  return {
    id: tournamentId,
    tournamentId,
    name: '赛事对阵图',
    rounds,
    status: 'published',
    totalTeams: totalTeams || usedTeams.size,
    currentRound: rounds.find((round) => round.status !== 'completed')?.roundNumber || rounds.length,
    bracketType: matches[0]?.bracketType || (entries.length > 1 && matches.length >= usedTeams.size ? 'round_robin' : 'single_elimination'),
    createdAt: matches[0]?.createdAt || '',
    updatedAt: matches[0]?.updatedAt || '',
  };
}

export const getCircuit = async (tournamentId: string): Promise<Circuit | null> => {
  const matches = await listMatchesByTournament(tournamentId);
  return circuitFromMatches(tournamentId, matches);
};

export const generateBracket = async (
  tournamentId: string,
  teamIds: string[],
  bracketType: Circuit['bracketType'] = 'single_elimination'
): Promise<Circuit> => {
  await pb.send(`/api/brackets/${tournamentId}/generate`, {
    method: 'POST', body: { teamIds, bracketType },
  });
  const circuit = await getCircuit(tournamentId);
  if (!circuit) throw new Error('对阵已生成，但读取失败，请刷新');
  return circuit;
};

export const advanceEliminationRound = async (circuit: Circuit): Promise<Circuit> => {
  await pb.send(`/api/brackets/${circuit.tournamentId}/advance`, { method: 'POST', body: {} });
  return (await getCircuit(circuit.tournamentId))!;
};
