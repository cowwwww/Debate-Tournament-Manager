import PocketBase from 'pocketbase';

// Local development can override the public production API via .env.local.
const POCKETBASE_URL =
  (import.meta.env.VITE_POCKETBASE_URL as string | undefined)?.trim() ||
  'https://api.bianluns.com';

const pb = new PocketBase(POCKETBASE_URL);
pb.autoCancellation(false);

// Expired or invalid tokens are still sent as Authorization unless cleared — that breaks
// public List/Search rules (server returns 401/403 and the app showed an empty list).
if (pb.authStore.token && (!pb.authStore.isValid ||
    (pb.authStore.model?.collectionName !== '_superusers' && pb.authStore.model?._legacyAdmin !== true))) {
  pb.authStore.clear();
}

console.log('PocketBase URL:', POCKETBASE_URL);

export default pb;
