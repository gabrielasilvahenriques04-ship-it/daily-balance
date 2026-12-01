/* =========================================================
   DAILY BALANCE · SERVIDOR DA WHOOP (Cloudflare Worker)

   Serve apenas de intermediário entre a app e a WHOOP:
   - guarda em segredo a chave da WHOOP (WHOOP_CLIENT_SECRET);
   - troca o código de autorização por "tokens" de acesso;
   - renova o acesso quando expira;
   - passa os pedidos de dados da app para a WHOOP.
   NÃO guarda nenhum dado: os tokens e os dados ficam no telemóvel.

   Variáveis a definir no painel da Cloudflare (Settings → Variables and Secrets):
     WHOOP_CLIENT_ID      (texto)   — da app criada em developer.whoop.com
     WHOOP_CLIENT_SECRET  (segredo) — da mesma app; nunca a partilhes
     APP_URL              (texto)   — https://gabrielasilvahenriques04-ship-it.github.io/daily-balance/
   ========================================================= */

const WHOOP_AUTH = 'https://api.prod.whoop.com/oauth/oauth2/auth';
const WHOOP_TOKEN = 'https://api.prod.whoop.com/oauth/oauth2/token';
const WHOOP_API = 'https://api.prod.whoop.com/developer/';
const SCOPES = 'offline read:cycles read:sleep read:workout read:recovery read:profile';
const ALLOWED_API = /^v[12]\/(cycle|activity\/sleep|activity\/workout|recovery|user\/profile\/basic)(\/[\w-]+)?$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const appOrigin = new URL(env.APP_URL).origin;
    const cors = {
      'Access-Control-Allow-Origin': appOrigin,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Max-Age': '86400',
    };
    const json = (body, status = 200) => new Response(JSON.stringify(body), {
      status, headers: { 'Content-Type': 'application/json', ...cors } });

    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    const redirectUri = `${url.origin}/auth/callback`;

    try {
      // 1) Começar a ligação: envia para a página de autorização da WHOOP
      if (url.pathname === '/auth/start') {
        const state = url.searchParams.get('state') || '';
        if (!/^[\w-]{8,64}$/.test(state)) return new Response('Pedido inválido', { status: 400 });
        const auth = new URL(WHOOP_AUTH);
        auth.search = new URLSearchParams({ client_id: env.WHOOP_CLIENT_ID, redirect_uri: redirectUri,
          response_type: 'code', scope: SCOPES, state }).toString();
        return Response.redirect(auth.toString(), 302);
      }

      // 2) A WHOOP devolve um código: troca-o por tokens e volta para a app
      if (url.pathname === '/auth/callback') {
        const code = url.searchParams.get('code'), state = url.searchParams.get('state') || '';
        const back = new URL(env.APP_URL);
        if (!code) { back.hash = 'whoop-erro=' + encodeURIComponent(url.searchParams.get('error') || 'cancelado'); return Response.redirect(back.toString(), 302); }
        const tok = await tokenRequest(env, { grant_type: 'authorization_code', code, redirect_uri: redirectUri });
        if (!tok.ok) { back.hash = 'whoop-erro=troca'; return Response.redirect(back.toString(), 302); }
        const payload = { ...tok.body, state, obtained_at: Date.now() };
        back.hash = 'whoop=' + btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
        return Response.redirect(back.toString(), 302);
      }

      // 3) Renovar o acesso
      if (url.pathname === '/auth/refresh' && request.method === 'POST') {
        const { refresh_token } = await request.json();
        if (!refresh_token) return json({ error: 'sem refresh_token' }, 400);
        const tok = await tokenRequest(env, { grant_type: 'refresh_token', refresh_token, scope: 'offline' });
        return json(tok.ok ? { ...tok.body, obtained_at: Date.now() } : { error: 'renovação recusada' }, tok.ok ? 200 : 401);
      }

      // 4) Pedidos de dados (só os endereços de leitura permitidos)
      if (url.pathname.startsWith('/api/') && request.method === 'GET') {
        const path = url.pathname.slice(5);
        if (!ALLOWED_API.test(path)) return json({ error: 'endereço não permitido' }, 404);
        const r = await fetch(WHOOP_API + path + url.search, { headers: { Authorization: request.headers.get('Authorization') || '' } });
        return new Response(await r.text(), { status: r.status, headers: { 'Content-Type': 'application/json', ...cors } });
      }

      if (url.pathname === '/') return new Response('Daily Balance · servidor WHOOP a funcionar.', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      return json({ error: 'não encontrado' }, 404);
    } catch (e) {
      return json({ error: 'erro no servidor' }, 500);
    }
  },
};

async function tokenRequest(env, params) {
  const r = await fetch(WHOOP_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, client_id: env.WHOOP_CLIENT_ID, client_secret: env.WHOOP_CLIENT_SECRET }).toString(),
  });
  let body = {};
  try { body = await r.json(); } catch (e) { /* resposta vazia */ }
  return { ok: r.ok && !!body.access_token, body };
}
