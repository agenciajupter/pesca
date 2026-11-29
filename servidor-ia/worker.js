/* Cardume · servidor da IA (Cloudflare Worker)
   Guarda a chave da IA em segredo e só atende quem entrou no app com conta Google.
   Usa a Gemini (Google), que tem plano grátis. Se não houver chave da Gemini mas houver
   chave da Anthropic, usa o Claude.

   Configuração (painel da Cloudflare › seu Worker › Settings › Variables and Secrets):
     GEMINI_KEY        (Secret)  → chave do Google AI Studio (aistudio.google.com › Get API key)
     FIREBASE_PROJECT  (Text)    → cardume-439ed
     ALLOWED_ORIGIN    (Text)    → https://agenciajupter.github.io
     DAILY_LIMIT       (Text, opcional) → usos de IA por pessoa por dia (padrão 10)
     OWNER_UID         (Text, opcional) → seu UID do Firebase: você usa a IA sem limite
     GEMINI_MODEL      (Text, opcional) → modelo da Gemini (padrão gemini-3.5-flash-lite)
     ANTHROPIC_KEY     (Secret, opcional) → só se um dia quiser usar o Claude (pago)
   Limite por pessoa: crie um KV namespace e ligue ao Worker com o nome LIMITS. */

const CLAUDE_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
let jwksCache = { at: 0, keys: [] };
const memCount = new Map(); // reserva, se o KV não estiver ligado
const lastUse = new Map(); // libera 1 continuação até 3 min depois de um uso contado

const b64urlToBytes = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
const json = (obj, status, cors) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json', ...cors } });

async function getKeys() {
  if (Date.now() - jwksCache.at < 3600e3 && jwksCache.keys.length) return jwksCache.keys;
  const r = await fetch(JWKS_URL); const j = await r.json();
  jwksCache = { at: Date.now(), keys: j.keys || [] }; return jwksCache.keys;
}

// confere o "crachá" (ID token) do Firebase: assinatura do Google, projeto, validade e conta Google
async function verifyFirebase(token, project) {
  const parts = (token || '').split('.'); if (parts.length !== 3) throw new Error('token');
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(parts[1])));
  if (header.alg !== 'RS256') throw new Error('alg');
  const jwk = (await getKeys()).find((k) => k.kid === header.kid); if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  const now = Math.floor(Date.now() / 1000);
  if (!ok || payload.aud !== project || payload.iss !== 'https://securetoken.google.com/' + project || payload.exp < now || payload.iat > now + 300 || !payload.sub) throw new Error('invalid');
  if (payload.firebase && payload.firebase.sign_in_provider === 'anonymous') throw new Error('anon');
  return payload.sub;
}

// conta um uso da pessoa no dia (horário de Brasília); devolve quantos restam ou -1 se acabou
async function countUse(env, uid) {
  const lim = Math.max(1, +(env.DAILY_LIMIT || 10));
  const day = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10), k = `${uid}:${day}`;
  let n;
  if (env.LIMITS) n = +(await env.LIMITS.get(k) || 0);
  else n = memCount.get(k) || 0;
  if (n >= lim) return { left: -1, lim };
  if (env.LIMITS) await env.LIMITS.put(k, String(n + 1), { expirationTtl: 172800 });
  else memCount.set(k, n + 1);
  return { left: lim - n - 1, lim };
}

// pedido no formato do app (estilo Anthropic) → Gemini → resposta no formato do app
async function askGemini(body, env) {
  const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const contents = (body.messages || []).slice(-30).map((m) => {
    const list = typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : (Array.isArray(m.content) ? m.content : []);
    const parts = list.slice(0, 8).map((c) => c.type === 'image' && c.source && c.source.data
      ? { inline_data: { mime_type: c.source.media_type || 'image/jpeg', data: c.source.data } }
      : { text: String(c.text || '') }).filter((p) => p.inline_data || p.text);
    return { role: m.role === 'assistant' ? 'model' : 'user', parts };
  }).filter((m) => m.parts.length);
  const req = { contents, generationConfig: { maxOutputTokens: 4096, temperature: 0.4 } };
  if (typeof body.system === 'string' && body.system) {
    req.systemInstruction = { parts: [{ text: body.system.slice(0, 4000) }] };
    if (/JSON/i.test(body.system)) req.generationConfig.responseMimeType = 'application/json';
  }
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_KEY }, body: JSON.stringify(req),
  });
  if (!r.ok) {
    const t = await r.text();
    if (r.status === 429) return { status: 429, out: { error: 'A IA gratuita atingiu o limite de hoje. Tente de novo mais tarde.', limit: 'global' } };
    return { status: 502, out: { error: 'Gemini ' + r.status, detail: t.slice(0, 300) } };
  }
  const j = await r.json(), cand = (j.candidates || [])[0] || {};
  const text = ((cand.content && cand.content.parts) || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
  if (!text && cand.finishReason === 'SAFETY') return { status: 502, out: { error: 'A IA recusou essa imagem.' } };
  return { status: 200, out: { content: [{ type: 'text', text }], stop_reason: cand.finishReason === 'MAX_TOKENS' ? 'max_tokens' : 'end_turn' } };
}

async function askClaude(body, env) {
  const clean = {
    model: CLAUDE_MODELS.includes(body.model) ? body.model : 'claude-sonnet-5-5',
    max_tokens: Math.min(+body.max_tokens || 2000, 3000),
    messages: Array.isArray(body.messages) ? body.messages.slice(-30) : [],
  };
  if (typeof body.system === 'string') clean.system = body.system.slice(0, 4000);
  const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(clean) });
  return { status: r.status, raw: await r.text() };
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') || '';
    const allowed = (env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim()).filter(Boolean);
    const okOrigin = allowed.includes(origin);
    const cors = okOrigin ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST, OPTIONS', 'access-control-expose-headers': 'x-ia-restante, x-ia-limite', 'vary': 'origin' } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: okOrigin ? 204 : 403, headers: cors });
    if (req.method !== 'POST') return json({ ok: 'Cardume IA: servidor funcionando.', gemini: !!env.GEMINI_KEY, limites: !!env.LIMITS }, 200, cors);
    if (!okOrigin) return json({ error: 'origem não permitida' }, 403, cors);
    if ((!env.GEMINI_KEY && !env.ANTHROPIC_KEY) || !env.FIREBASE_PROJECT) return json({ error: 'servidor sem configuração' }, 500, cors);

    let uid;
    try { uid = await verifyFirebase((req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), env.FIREBASE_PROJECT); }
    catch { return json({ error: 'Entre com sua conta Google para usar a IA.' }, 401, cors); }

    let body;
    try { body = await req.json(); } catch { return json({ error: 'pedido inválido' }, 400, cors); }
    if (JSON.stringify(body).length > 12e6) return json({ error: 'pedido grande demais' }, 413, cors);

    // a identificação de peixe faz 2 pedidos (olhar a foto + comparar); o 2º não conta de novo
    const owner = (env.OWNER_UID || '').split(',').map((x) => x.trim()).filter(Boolean).includes(uid);
    const lu = lastUse.get(uid), cont = body.continuation === true && lu && Date.now() - lu.t < 180e3 && lu.free > 0;
    if (cont) lu.free--;
    const use = cont || owner ? { left: null, lim: null } : await countUse(env, uid);
    if (!cont && use.left !== -1) lastUse.set(uid, { t: Date.now(), free: 1 });
    if (lastUse.size > 5000) lastUse.clear();
    if (use.left === -1) return json({ error: `Você já usou seus ${use.lim} usos de IA de hoje. Amanhã libera de novo.`, limit: 'user' }, 429, { ...cors, 'x-ia-restante': '0', 'x-ia-limite': String(use.lim) });
    const extra = use.left === null ? {} : { 'x-ia-restante': String(use.left), 'x-ia-limite': String(use.lim) };

    delete body.continuation;
    if (env.GEMINI_KEY) { const g = await askGemini(body, env); return json(g.out, g.status, { ...cors, ...extra }); }
    const c = await askClaude(body, env);
    return new Response(c.raw, { status: c.status, headers: { 'content-type': 'application/json', ...cors, ...extra } });
  },
};
