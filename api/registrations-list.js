/**
 * List registrations using PocketBase superuser auth (server-side only).
 * Use when the browser cannot list `registrations` due to API rules.
 *
 * Env (Vercel / server):
 *   POCKETBASE_URL or VITE_POCKETBASE_URL
 *   PB_SUPERUSER_EMAIL, PB_SUPERUSER_PASSWORD
 * The caller must be an authenticated PocketBase database administrator.
 */
async function parseResponse(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const PB_URL = (process.env.POCKETBASE_URL || process.env.VITE_POCKETBASE_URL || '').replace(/\/$/, '');
  const callerAuthorization = req.headers.authorization || '';
  const callerToken = callerAuthorization.replace(/^Bearer\s+/i, '').trim();

  if (!callerToken) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  if (!PB_URL) {
    return res.status(503).json({ error: 'PocketBase URL not configured' });
  }

  try {
    let adminToken = '';
    for (const path of [
      '/api/collections/_superusers/auth-refresh',
      '/api/admins/auth-refresh',
    ]) {
      const response = await fetch(`${PB_URL}${path}`, {
        method: 'POST',
        headers: { Authorization: callerToken },
      });
      if (response.ok) {
        adminToken = callerToken;
        break;
      }
      if (response.status !== 404 && path.includes('_superusers')) break;
    }

    if (!adminToken) return res.status(403).json({ error: 'Forbidden' });

    const tournamentId = typeof req.query.tournamentId === 'string' ? req.query.tournamentId.trim() : '';
    let url = `${PB_URL}/api/collections/registrations/records?perPage=500&sort=-created,id`;
    if (tournamentId) {
      const value = JSON.stringify(tournamentId);
      const filter = `(tournamentId=${value} || tournament=${value})`;
      url += `&filter=${encodeURIComponent(filter)}`;
    }

    const items = [];
    for (let page = 1; ; page++) {
      const listRes = await fetch(url + '&page=' + page, { headers: { Authorization: adminToken } });
      const data = await listRes.json();
      if (!listRes.ok) return res.status(listRes.status).json({ error: data.message || 'PocketBase list failed' });
      items.push(...data.items);
      if (page >= data.totalPages || !data.items.length) break;
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ items });
  } catch (e) {
    console.error('registrations-list', e);
    return res.status(500).json({ error: e.message || 'Server error' });
  }
};
