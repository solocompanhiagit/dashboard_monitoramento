import { extractBearerToken, jsonResponse, readJsonSafe, resolveServerDataPath, verifyJwt } from './_auth.mjs';

export async function handler(event) {
  if (event.httpMethod !== 'GET') {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  const token = extractBearerToken(event.headers);
  const claims = verifyJwt(token);
  if (!claims) {
    return jsonResponse(401, { error: 'Sessão inválida ou expirada.' });
  }

  const allTenants = readJsonSafe(resolveServerDataPath('tenants', 'index.json')) || [];
  const allowedTenants =
    claims.role === 'admin'
      ? allTenants
      : allTenants.filter((t) => Array.isArray(claims.tenant_ids) && claims.tenant_ids.includes(t.id));

  return jsonResponse(200, {
    role: claims.role,
    tenants: allowedTenants,
  });
}
