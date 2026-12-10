import pb from './pocketbase';

type UserRecord = {
  id?: string;
  collectionName?: string;
  _legacyAdmin?: boolean;
};

export function getCurrentUser(): UserRecord | null {
  return (pb.authStore.model as UserRecord | null) || null;
}

export function hasAdminAccess(): boolean {
  const user = getCurrentUser();
  return (
    pb.authStore.isValid &&
    (user?.collectionName === '_superusers' ||
      user?._legacyAdmin === true)
  );
}
