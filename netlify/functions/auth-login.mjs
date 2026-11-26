import { hashPassword, jsonResponse, readJsonSafe, resolveServerDataPath, signJwt } from './_auth.mjs';

export async function handler(event) {
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method Not Allowed' });
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse(400, { error: 'Payload JSON inválido.' });
  }

  const identifier = String(body.identifier || body.email || '').trim().toLowerCase();
  const password = String(body.password || '').trim();

  if (!identifier || !password) {
    return jsonResponse(400, { error: 'Informe e-mail/código de acesso e senha.' });
  }

  const accounts = readJsonSafe(resolveServerDataPath('accounts.json')) || [];
  const account = accounts.find(
    (a) =>
      a.email.toLowerCase() === identifier ||
      a.accessCode.toLowerCase() === identifier ||
      (Array.isArray(a.aliases) && a.aliases.some((al) => al.toLowerCase() === identifier))
  );

  if (!account || account.passwordHash !== hashPassword(password)) {
    return jsonResponse(401, { error: 'Credenciais inválidas.' });
  }

  const user = {
    id: account.id,
    email: account.email,
    name: account.name,
    role: account.role,
    tenant_ids: account.tenant_ids,
  };

  const token = signJwt({
    sub: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    tenant_ids: user.tenant_ids,
  });

  return jsonResponse(200, { token, user });
}
