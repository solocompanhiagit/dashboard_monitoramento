import { extractBearerToken, jsonResponse, readJsonSafe, resolveServerDataPath, verifyJwt } from './_auth.mjs';

export async function handler(event) {
  if (event.httpMethod !== 'GET') {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  const token = extractBearerToken(event.headers);
  const claims = verifyJwt(token);
  if (!claims) {
    return jsonResponse(401, { error: 'Autenticação obrigatória.' });
  }

  const query = event.queryStringParameters || {};
  const requestedClientId = String(
    query.client_id || (Array.isArray(claims.tenant_ids) ? claims.tenant_ids[0] : '')
  ).trim();

  // Strict sanitization to prevent path traversal
  if (!requestedClientId || !/^[A-Z0-9_-]+$/i.test(requestedClientId)) {
    return jsonResponse(400, { error: 'Identificador de cliente inválido.' });
  }

  // Enforce strict server-side multi-tenant authorization
  const isAuthorized =
    claims.role === 'admin' ||
    (Array.isArray(claims.tenant_ids) && claims.tenant_ids.includes(requestedClientId));

  if (!isAuthorized) {
    return jsonResponse(403, {
      error: 'Acesso negado: você não tem permissão para consultar os laudos deste cliente.',
    });
  }

  const tenantData = readJsonSafe(resolveServerDataPath('tenants', `${requestedClientId}.json`));
  if (!tenantData) {
    return jsonResponse(404, { error: 'Base de dados do cliente não encontrada.' });
  }

  const references = readJsonSafe(resolveServerDataPath('references.json'));
  const allTenants = readJsonSafe(resolveServerDataPath('tenants', 'index.json')) || [];
  const permittedTenants =
    claims.role === 'admin'
      ? allTenants
      : allTenants.filter((t) => Array.isArray(claims.tenant_ids) && claims.tenant_ids.includes(t.id));

  return jsonResponse(200, {
    tenantData,
    references,
    permittedTenants,
  });
}
