import pb from './pocketbase';
import { ClientResponseError, type RecordModel } from 'pocketbase';
import { hasAdminAccess } from './accessService';

export type RegistrationStatus = 'pending' | 'approved' | 'rejected';
export type PaymentStatus = 'pending' | 'paid' | 'refunded';

export interface Registration {
  id: string;
  tournamentId: string;
  teamName: string;
  participants: string[];
  wechatId?: string;
  contact?: string;
  category?: string;
  notes?: string;
  status: RegistrationStatus;
  paymentStatus: PaymentStatus;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
  // Optional fields to align with legacy structures
  email?: string;
  phone?: string;
  school?: string;
  experience?: string;
  // File uploads
  documents?: string[]; // File URLs or IDs
  resumes?: string[]; // File URLs or IDs
  judgeResume?: string; // For accompanying judge
  // Team composition
  teamComposition?: Array<{
    name: string;
    role: string;
    email?: string;
    phone?: string;
  }>;
  // Accompanying judge info
  needsAccompanyingJudge?: boolean;
  judgeReview?: string;
  judgeObligationsRemaining?: number;
  judgeObligationsTotal?: number;
  sourceData?: Record<string, unknown>;
  accompanyingJudge?: {
    name: string;
    experience: string;
    contact: string;
  };
}

const staticRegistrations: Registration[] = [
];

const sortRegs = (items: Registration[]) =>
  [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

/** PocketBase often uses a relation field `tournament` while older code used `tournamentId`. */
export const getRecordTournamentId = (record: RecordModel): string => {
  if (!record || typeof record !== 'object') return '';
  const raw =
    record.tournamentId ??
          record.tournament ??
          record.expand?.tournament?.id ??
          record.expand?.tournamentId?.id;
  if (raw == null || raw === '') return '';
  if (typeof raw === 'string') return raw;
  if (typeof raw === 'object' && raw !== null && 'id' in raw) return String((raw as { id: unknown }).id);
  return String(raw);
};

const normalizeParticipants = (raw: unknown): string[] => {
  if (Array.isArray(raw)) return raw.map((x) => String(x));
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map((x) => String(x)) : [];
    } catch {
      return raw.trim() ? [raw] : [];
    }
  }
  return [];
};

const mapRecord = (record: RecordModel): Registration => ({
  id: record.id,
  tournamentId: getRecordTournamentId(record),
  teamName: record.teamName || record.name || '',
  participants: normalizeParticipants(record.participants),
  wechatId: record.wechatId || record.wechat_id,
  contact: record.contact,
  category: record.category,
  notes: record.notes,
  needsAccompanyingJudge: Boolean(record.needsAccompanyingJudge),
  judgeReview: record.judgeReview || '',
  judgeObligationsRemaining: record.judgeObligationsRemaining,
  judgeObligationsTotal: record.judgeObligationsTotal,
  sourceData: record.sourceData || undefined,
  status: (record.status as RegistrationStatus) || 'pending',
  paymentStatus: (record.paymentStatus as PaymentStatus) || 'pending',
  createdBy: record.createdBy || record.owner || record.expand?.createdBy?.id,
  createdAt: record.created || '',
  updatedAt: record.updated || '',
});

/** Admin / organizer routes use the server API because browser rules block private records. */
function isAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname;
  return (
    p.includes('/admin') ||
    p.includes('laocaodeadmin') ||
    p.includes('/registration-management') ||
    p.includes('/organizer/') ||
    p.includes('/manage-matches')
  );
}

/** Ask the server to authorize the signed-in user before reading private registrations. */
async function fetchRegistrationsViaProxy(tournamentId?: string): Promise<Registration[]> {
  if (!pb.authStore.isValid || !pb.authStore.token) return [];
  const headers = { Authorization: `Bearer ${pb.authStore.token}` };
  const q = tournamentId ? `?tournamentId=${encodeURIComponent(tournamentId)}` : '';
  try {
    const res = await fetch(`/api/registrations-list${q}`, { headers });
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data.items) ? data.items : [];
    return items.map(mapRecord);
  } catch (e) {
    console.warn('Admin proxy registrations list failed', e);
    return [];
  }
}

/** Superusers can read directly; deployments without that session can use the server gateway. */
async function fetchRegistrationsAsAdmin(tournamentId?: string): Promise<Registration[]> {
  if (hasAdminAccess()) {
    try {
      const records = await pb.collection('registrations').getFullList(
        tournamentId ? { filter: `tournamentId="${tournamentId}"` } : undefined
      );
      return records.map(mapRecord);
    } catch (error) {
      console.warn('Direct admin registrations list failed; trying proxy', error);
    }
  }
  return fetchRegistrationsViaProxy(tournamentId);
}

function mergeRegistrations(primary: Registration[], extra: Registration[]): Registration[] {
  const m = new Map<string, Registration>();
  for (const r of primary) m.set(r.id, r);
  for (const r of extra) {
    if (!m.has(r.id)) m.set(r.id, r);
  }
  return sortRegs([...m.values()]);
}

export const listRegistrationsByTournament = async (tournamentId: string): Promise<Registration[]> => {
  console.log('Fetching registrations for tournament:', tournamentId);

  // On admin pages, try admin-level fetching FIRST (PB rules block browser list)
  if (isAdminPath()) {
    const adminResults = await fetchRegistrationsAsAdmin(tournamentId);
    const scoped = adminResults.filter((r) => r.tournamentId === tournamentId);
    if (scoped.length > 0) {
      console.log('Got registrations via admin path:', scoped.length);
      return sortRegs(scoped);
    }
  }

  // Try normal PB SDK (works if collection has open list rules)
  try {
    let records: RecordModel[] = [];
    const filterAttempts = [`tournamentId="${tournamentId}"`, `tournament="${tournamentId}"`];
    for (const filter of filterAttempts) {
      try {
        const batch = await pb.collection('registrations').getFullList({
          filter,
        });
        if (batch.length > 0) {
          records = batch;
          break;
        }
      } catch (err) {
        console.warn('Registration list filter failed:', filter, (err as Error)?.message);
      }
    }

    if (records.length === 0) {
      try {
        const all = await pb.collection('registrations').getFullList();
        records = all.filter((r) => getRecordTournamentId(r) === tournamentId);
      } catch (err) {
        console.warn('Registration full list failed:', (err as Error)?.message);
      }
    }

    const mapped = records.map(mapRecord).filter((r) => r.tournamentId === tournamentId);
    if (mapped.length > 0) {
      console.log('Got registrations via PB SDK:', mapped.length);
      // On admin pages, also merge with admin results for completeness
      if (isAdminPath()) {
        const adminResults = await fetchRegistrationsAsAdmin(tournamentId);
        return mergeRegistrations(mapped, adminResults);
      }
      return sortRegs(mapped);
    }
  } catch (error) {
    console.warn('PB SDK registrations list failed:', error);
  }

  console.log('No registrations found for tournament:', tournamentId);
  return [];
};

export const listAllRegistrations = async (): Promise<Registration[]> => {
  // On admin pages, prioritize admin approaches
  if (isAdminPath()) {
    const adminResults = await fetchRegistrationsAsAdmin(undefined);
    if (adminResults.length > 0) {
      console.log('Got all registrations via admin path:', adminResults.length);
      return sortRegs(adminResults);
    }
  }

  try {
    const records = await pb.collection('registrations').getFullList();
    const mapped = records.map(mapRecord);
    if (mapped.length > 0) {
      if (isAdminPath()) {
        const adminResults = await fetchRegistrationsAsAdmin(undefined);
        return mergeRegistrations(mapped, adminResults);
      }
      return sortRegs(mapped);
    }
  } catch (error) {
    console.warn('PB SDK all registrations list failed:', error);
  }

  return sortRegs(staticRegistrations);
};

export const createRegistration = async (
  registration: Omit<Registration, 'id' | 'createdAt' | 'updatedAt' | 'status' | 'paymentStatus'>
): Promise<Registration> => {
  const tid = String((registration as Registration).tournamentId || '');
  if (!tid) throw new Error('缺少 tournamentId');

  const raw = { ...(registration as unknown as Record<string, unknown>) };
  delete raw.id;
  delete raw.createdAt;
  delete raw.createdBy;
  delete raw.updatedAt;
  delete raw.status;
  delete raw.paymentStatus;
  delete raw.tournamentId;
  delete raw.tournament;

  const meta: Record<string, unknown> = {
    status: 'pending' as const,
    paymentStatus: 'pending' as const,
  };
  if (pb.authStore.isValid && pb.authStore.model?.collectionName === 'users') {
    meta.createdBy = pb.authStore.model.id;
  }

  const dropUndefined = (obj: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));

  try {
    const record = await pb.collection('registrations').create(dropUndefined({ ...raw, tournamentId: tid, tournament: tid, ...meta }));
    return mapRecord(record);
  } catch (error) {
    if (error instanceof ClientResponseError) {
      const fields = error.response?.data as Record<string, { message?: string }> | undefined;
      const details = Object.entries(fields || {}).map(([field, value]) => `${field}：${value.message || '内容无效'}`).join('；');
      throw new Error(details ? `报名未提交：${details}` : error.message || '报名未提交，请稍后再试');
    }
    throw error;
  }
};

export const updateRegistrationStatus = async (id: string, status: RegistrationStatus) => {
  await pb.collection('registrations').update(id, { status });
};

export const updateRegistrationPayment = async (id: string, paymentStatus: PaymentStatus) => {
  await pb.collection('registrations').update(id, { paymentStatus });
};

export const updateRegistration = async (
  id: string,
  updates: Partial<
    Pick<
      Registration,
      | 'teamName'
      | 'contact'
      | 'wechatId'
      | 'notes'
      | 'needsAccompanyingJudge'
      | 'judgeReview'
      | 'judgeObligationsRemaining'
      | 'judgeObligationsTotal'
      | 'school'
      | 'experience'
      | 'participants'
    >
  >
) => {
  await pb.collection('registrations').update(id, updates);
};

export const deleteRegistration = async (id: string) => {
  await pb.send(`/api/registration/${id}`, { method: 'DELETE' });
};

export const uploadFile = async (file: File, collection: string = 'files'): Promise<string> => {
  try {
    const formData = new FormData();
    formData.append('file', file);

    const record = await pb.collection(collection).create(formData);
    return record.id;
  } catch (error) {
    console.error('Error uploading file:', error);
    throw new Error('File upload failed');
  }
};

export const uploadMultipleFiles = async (files: FileList | File[], collection: string = 'files'): Promise<string[]> => {
  const fileArray = Array.from(files);
  const uploadPromises = fileArray.map(file => uploadFile(file, collection));
  return Promise.all(uploadPromises);
};

export const getFileUrl = (fileId: string, collection: string = 'files'): string => {
  return pb.files.getUrl({ collection, id: fileId, file: fileId }, fileId);
};

export const deleteFile = async (fileId: string, collection: string = 'files'): Promise<void> => {
  try {
    await pb.collection(collection).delete(fileId);
  } catch (error) {
    console.error('Error deleting file:', error);
  }
};
