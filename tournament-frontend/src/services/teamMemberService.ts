import pb from './pocketbase';
import type { RecordModel } from 'pocketbase';

export type TeamMemberRole = 'leader' | 'accompanying_judge' | 'member';

export interface TeamMember {
  id: string;
  registrationId: string;
  tournamentId: string;
  name: string;
  role: TeamMemberRole;
  roles?: TeamMemberRole[];
  school?: string;
  year?: string;
  contact?: string;
  experience?: string;
  sourceProfile?: string;
  teamName?: string;
  isCompeting?: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Maps Chinese role names from PocketBase to internal role types
 */
const mapRole = (role: string): TeamMemberRole => {
  switch (role) {
    case '领队':
    case 'leader':
      return 'leader';
    case '随评':
    case '随队评委':
    case 'accompanying_judge':
      return 'accompanying_judge';
    case '队员':
    case 'member':
    default:
      return 'member';
  }
};

const mapRoles = (raw: unknown, fallback: TeamMemberRole): TeamMemberRole[] => {
  const values = Array.isArray(raw) ? raw : [];
  const roles = values.map((role) => mapRole(String(role)));
  return [...new Set(roles.length ? roles : [fallback])];
};

export const hasTeamMemberRole = (member: Pick<TeamMember, 'role' | 'roles'>, role: TeamMemberRole): boolean =>
  member.role === role || Boolean(member.roles?.includes(role));

export const teamMemberRoleLabel = (member: Pick<TeamMember, 'role' | 'roles'>): string => {
  const roles = member.roles?.length ? member.roles : [member.role];
  return roles.map((role) => {
    if (role === 'leader') return '领队';
    if (role === 'accompanying_judge') return '随评';
    return '队员';
  }).join(' / ');
};

const getRegistrationRef = (record: RecordModel): string =>
  record.registrationId ||
  record.teamname ||
  record.teamNameId ||
  record.expand?.teamname?.id ||
  '';

const getTournamentRef = (record: RecordModel): string =>
  record.tournamentId || record.tournament || record.expand?.tournament?.id || '';

const mapRecord = (record: RecordModel): TeamMember => {
  const role = mapRole(record.role);
  return {
    id: record.id,
    // PocketBase may use either registrationId or teamname relation key.
    registrationId: getRegistrationRef(record),
    tournamentId: getTournamentRef(record),
    name: record.name || '',
    // Translate Chinese role names to internal types.
    role,
    roles: mapRoles(record.roles, role),
    school: record.school || '',
    year: record.year || '',
    contact: record.contact || '',
    experience: record.experience || '',
    sourceProfile: record.sourceProfile || '',
    teamName: record.teamName || '',
    isCompeting: typeof record.isCompeting === 'boolean' ? record.isCompeting : true,
    createdAt: record.created || '',
    updatedAt: record.updated || '',
  };
};

export const getTeamMembers = async (registrationId: string): Promise<TeamMember[]> => {
  try {
    const attempts = [`registrationId="${registrationId}"`, `teamname="${registrationId}"`];
    for (const filter of attempts) {
      try {
        const records = await pb.collection('team_members').getFullList({
          filter,
        });
        if (records.length > 0) return records.map(mapRecord);
      } catch (error) {
        console.warn('Team member filter failed:', filter, error);
      }
    }
    const all = await pb.collection('team_members').getFullList();
    return all.map(mapRecord).filter((m) => m.registrationId === registrationId);
  } catch (error) {
    console.error('Error getting team members:', error);
    return [];
  }
};

export const getTournamentTeamMembers = async (tournamentId: string): Promise<TeamMember[]> => {
  try {
    const attempts = [`tournamentId="${tournamentId}"`, `tournament="${tournamentId}"`];
    for (const filter of attempts) {
      try {
        const records = await pb.collection('team_members').getFullList({
          filter,
        });
        if (records.length > 0) return records.map(mapRecord);
      } catch (error) {
        console.warn('Tournament team member filter failed:', filter, error);
      }
    }
    const all = await pb.collection('team_members').getFullList();
    return all.map(mapRecord).filter((m) => m.tournamentId === tournamentId);
  } catch (error) {
    console.error('Error getting tournament team members:', error);
    return [];
  }
};

const pocketRoleValues = (role: TeamMember['role']): string[] => {
  if (role === 'leader') return ['领队', 'leader'];
  if (role === 'accompanying_judge') return ['随评', 'accompanying_judge'];
  return ['队员', 'member'];
};

export const createTeamMember = async (
  member: Omit<TeamMember, 'id' | 'createdAt' | 'updatedAt'>
): Promise<TeamMember> => {
  try {
    const { registrationId, tournamentId, role, ...fieldRest } = member;

    const fieldBases = [
      { ...fieldRest, registrationId, teamname: registrationId, tournamentId, tournament: tournamentId },
      { ...fieldRest, teamname: registrationId, tournament: tournamentId },
      { ...fieldRest, registrationId, tournamentId },
    ];

    let lastError: unknown;
    for (const base of fieldBases) {
      for (const roleVal of pocketRoleValues(role)) {
        const payload = { ...base, isCompeting: member.isCompeting ?? role !== 'accompanying_judge', role: roleVal };
        try {
          const record = await pb.collection('team_members').create(payload);
          return mapRecord(record);
        } catch (error) {
          lastError = error;
        }
      }
    }
    throw lastError;
  } catch (error) {
    console.error('Error creating team member:', error);
    throw new Error('Failed to create team member');
  }
};

export const updateTeamMember = async (id: string, member: Partial<TeamMember>): Promise<TeamMember> => {
  try {
    const updates = member.role && !member.roles ? { ...member, roles: [member.role] } : member;
    return mapRecord(await pb.collection('team_members').update(id, updates));
  } catch (error) {
    console.error('Error updating team member:', error);
    throw new Error('Failed to update team member');
  }
};

export const deleteTeamMember = async (id: string): Promise<void> => {
  try {
    await pb.collection('team_members').delete(id);
  } catch (error) {
    console.error('Error deleting team member:', error);
    throw new Error('Failed to delete team member');
  }
};

export const createTeamMembersFromComposition = async (
  registrationId: string,
  tournamentId: string,
  teamComposition: Array<{ name: string; role: string; email?: string; phone?: string; isCompeting?: boolean }>
): Promise<TeamMember[]> => {
  const members: TeamMember[] = [];

  try {
    for (const member of teamComposition) {
      const teamMember = await createTeamMember({
        registrationId,
        tournamentId,
        name: member.name,
        role: member.role as TeamMember['role'],
        contact: member.phone || member.email,
        isCompeting: member.isCompeting ?? mapRole(member.role) !== 'accompanying_judge',
      });
      members.push(teamMember);
    }
  } catch (error) {
    await Promise.allSettled(members.map((member) => deleteTeamMember(member.id)));
    throw error;
  }

  return members;
};
