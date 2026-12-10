import PocketBase, { BaseAuthStore, ClientResponseError } from 'pocketbase';
import pb from './pocketbase';

/** PocketBase collection name (must match Admin → Collections). */
const COLLECTION =
  (import.meta.env.VITE_POCKETBASE_TOURNAMENTS_COLLECTION as string | undefined)?.trim() ||
  'tournaments';

function shouldRetryPublicListAfterAuthClear(err: unknown): boolean {
  if (!(err instanceof ClientResponseError)) return false;
  return err.status === 401 || err.status === 403;
}

/** Load all tournament records; retries once without Authorization after 401/403. */
async function loadTournamentRecords(): Promise<Record<string, unknown>[]> {
  const col = pb.collection(COLLECTION);
  const trySort = async () =>
    col.getFullList({
      sort: '-created',
    }) as Promise<Record<string, unknown>[]>;

  try {
    return await trySort();
  } catch (err) {
    if (shouldRetryPublicListAfterAuthClear(err)) {
      const guest = new PocketBase(pb.baseURL, new BaseAuthStore());
      try {
        return await guest.collection(COLLECTION).getFullList({ sort: '-created' });
      } catch (retryErr) {
        console.warn('Public tournament list retry failed:', retryErr);
      }
    }
    // Invalid sort / older PocketBase — try without sort
    try {
      return (await col.getFullList()) as Record<string, unknown>[];
    } catch (fallbackErr) {
      console.error('Tournament list (no sort) failed:', fallbackErr);
      throw err;
    }
  }
}

export type Tournament = {
  id: string;
  name: string;
  title: string;
  description: string;
  startDate: string;
  endDate: string;
  registrationDeadline: string;
  date: string;
  location: string;
  type: string;
  status: string;
  price: number;
  teamsize: string;
  organizer: string;
  contact: string;
  category: string;
  image: string;
  totalTeams: number;
  playersPerTeam: number;
  participationRequirements: string;
  registrationLink?: string;
  ruleBookLink?: string;
  award?: string;
  bestSpeakerStats?: Array<{ rank: number; name: string; awards: string }>;
  importSource?: string;
  createdAt: string;
  updatedAt: string;
  createdBy?: string;
  scoringConfig?: Array<{ key: string; label: string; max: number; weight?: number }>;
};

const staticTournaments: Tournament[] = [
];

const sortByDateDesc = (items: Tournament[]) =>
  [...items].sort((a, b) => {
    const aTime = new Date(a.startDate || a.date || a.createdAt || 0).getTime();
    const bTime = new Date(b.startDate || b.date || b.createdAt || 0).getTime();
    return bTime - aTime;
  });

export const getTournaments = async (): Promise<Tournament[]> => {
  try {
    const records = await loadTournamentRecords();

    const mapped = records.map((record) => ({
      id: record.id as string,
      name: (record.name || record.title || '') as string,
      title: (record.title || record.name || '') as string,
      description: (record.description || '') as string,
      startDate: (record.startDate || '') as string,
      endDate: (record.endDate || '') as string,
      registrationDeadline: (record.registrationDeadline || '') as string,
      date: (record.date || '') as string,
      location: (record.location || '') as string,
      type: (record.type || '') as string,
      status: (record.status || 'upcoming') as string,
      price: (record.price || 0) as number,
      teamsize: (record.teamsize || '') as string,
      organizer: (record.organizer || '') as string,
      contact: (record.contact || '') as string,
      category: (record.category || '') as string,
      image: (record.image || '') as string,
      totalTeams: (record.totalTeams || 0) as number,
      playersPerTeam: (record.playersPerTeam || 0) as number,
      participationRequirements: (record.participationRequirements || '') as string,
      registrationLink: record.registrationLink as string | undefined,
      ruleBookLink: record.ruleBookLink as string | undefined,
      award: record.award as string | undefined,
      bestSpeakerStats: record.bestSpeakerStats as Tournament['bestSpeakerStats'],
      importSource: record.importSource as string | undefined,
      createdAt: (record.created || '') as string,
      updatedAt: (record.updated || '') as string,
      createdBy: (record.createdBy || '') as string,
      scoringConfig: (record.scoringConfig || record.scoring || []) as Tournament['scoringConfig'],
    }));

    // Merge static tournaments (for environments where PocketBase seeding is unavailable)
    const merged = [
      ...staticTournaments.filter(
        (staticT) => !mapped.some((t) => t.id === staticT.id || t.title === staticT.title)
      ),
      ...mapped,
    ];

    return sortByDateDesc(merged);
  } catch (error) {
    if (error instanceof ClientResponseError) {
      console.error(
        `Error fetching tournaments (${error.status}):`,
        error.message,
        error.response,
        `(collection: ${COLLECTION})`
      );
    } else {
      console.error('Error fetching tournaments:', error);
    }
    return sortByDateDesc(staticTournaments);
  }
};

export const getTournamentById = async (id: string): Promise<Tournament | null> => {
  const staticMatch = staticTournaments.find((t) => t.id === id);
  if (staticMatch) return staticMatch;

  try {
    const record = await pb.collection(COLLECTION).getOne(id);
    
    return {
      id: record.id,
      name: record.name || record.title || '',
      title: record.title || record.name || '',
      description: record.description || '',
      startDate: record.startDate || '',
      endDate: record.endDate || '',
      registrationDeadline: record.registrationDeadline || '',
      date: record.date || '',
      location: record.location || '',
      type: record.type || '',
      status: record.status || 'upcoming',
      price: record.price || 0,
      teamsize: record.teamsize || '',
      organizer: record.organizer || '',
      contact: record.contact || '',
      category: record.category || '',
      image: record.image || '',
      totalTeams: record.totalTeams || 0,
      playersPerTeam: record.playersPerTeam || 0,
      participationRequirements: record.participationRequirements || '',
      registrationLink: record.registrationLink,
      ruleBookLink: record.ruleBookLink,
      award: record.award,
      bestSpeakerStats: record.bestSpeakerStats as Tournament['bestSpeakerStats'],
      importSource: record.importSource,
      scoringConfig: (record.scoringConfig || record.scoring || []) as Tournament['scoringConfig'],
      createdAt: record.created || '',
      updatedAt: record.updated || '',
      createdBy: record.createdBy || '',
    };
  } catch (error) {
    console.error('Error fetching tournament by ID:', error);
    return null;
  }
};

export const createTournament = async (tournament: Record<string, unknown>): Promise<Tournament> => {
  try {
    const record = await pb.collection(COLLECTION).create(tournament);
    
    return {
      id: record.id,
      name: record.name || record.title || '',
      title: record.title || record.name || '',
      description: record.description || '',
      startDate: record.startDate || '',
      endDate: record.endDate || '',
      registrationDeadline: record.registrationDeadline || '',
      date: record.date || '',
      location: record.location || '',
      type: record.type || '',
      status: record.status || 'upcoming',
      price: record.price || 0,
      teamsize: record.teamsize || '',
      organizer: record.organizer || '',
      contact: record.contact || '',
      category: record.category || '',
      image: record.image || '',
      totalTeams: record.totalTeams || 0,
      playersPerTeam: record.playersPerTeam || 0,
      participationRequirements: record.participationRequirements || '',
      award: record.award,
      bestSpeakerStats: record.bestSpeakerStats as Tournament['bestSpeakerStats'],
      importSource: record.importSource,
      scoringConfig: (record.scoringConfig || record.scoring || []) as Tournament['scoringConfig'],
      createdAt: record.created || '',
      updatedAt: record.updated || '',
    };
  } catch (error) {
    console.error('Error creating tournament:', error);
    throw error; // Re-throw so caller can see the actual PocketBase error
  }
};

export const updateTournament = async (id: string, tournament: Partial<Tournament>): Promise<void> => {
  try {
    await pb.collection(COLLECTION).update(id, tournament);
  } catch (error) {
    console.error('Error updating tournament:', error);
    throw new Error('Failed to update tournament');
  }
};

export const deleteTournament = async (id: string): Promise<void> => {
  try {
    await pb.collection(COLLECTION).delete(id);
  } catch (error) {
    console.error('Error deleting tournament:', error);
    throw new Error('Failed to delete tournament');
  }
};
