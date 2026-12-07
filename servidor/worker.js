/* =====================================================================
   Day ♡ — servidor (Cloudflare Worker + KV)
   - contas (só "dayane" e "teste"), sessão por token
   - backup criptografado no celular dela (o servidor não consegue ler)
   - resumo que ELA escolhe compartilhar com o Rorô
   - recados e cartinhas escritos pelo Rorô
   - notificações (Web Push) e lembrete do AC pelo cron
   ===================================================================== */

const PERMITIDOS = ['dayane', 'teste'];
const ORIGENS = ['https://rcbcruz.github.io', 'http://localhost:8766'];
const CONTENT_PADRAO = { recados: [], cartas: [], especial: {}, pedidos: [], carinhos: [], encontro: null };

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get('Origin') || '';
    const cors = {
      'Access-Control-Allow-Origin': ORIGENS.includes(origin) ? origin : ORIGENS[0],
      'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
      'Vary': 'Origin'
    };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    try {
      const res = await rotear(req, env, ctx);
      Object.entries(cors).forEach(([k, v]) => res.headers.set(k, v));
      return res;
    } catch (e) {
      const status = e.status || 500;
      return new Response(JSON.stringify({ erro: e.status ? e.message : 'Erro no servidor' }),
        { status, headers: { ...cors, 'Content-Type': 'application/json' } });
    }
  },
  async scheduled(evt, env, ctx) {
    ctx.waitUntil(cron(env));
  }
};

/* ---------------- utilidades ---------------- */
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
const falha = (msg, status = 400) => { const e = new Error(msg); e.status = status; throw e; };
const enc = new TextEncoder();
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const aleatorio = n => hex(crypto.getRandomValues(new Uint8Array(n)));
async function sha256(txt) { return hex(await crypto.subtle.digest('SHA-256', enc.encode(txt))); }
function iguais(a, b) { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
const kvGet = async (env, k, padrao = null) => (await env.DB.get(k, 'json')) ?? padrao;
const kvPut = (env, k, v, opts) => env.DB.put(k, JSON.stringify(v), opts);

function aparelho(req) {
  const ua = req.headers.get('User-Agent') || '';
  const so = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iPhone' : /Windows/i.test(ua) ? 'Windows' : /Mac/i.test(ua) ? 'Mac' : 'Outro';
  const nav = /SamsungBrowser/i.test(ua) ? 'Samsung Internet' : /Edg\//i.test(ua) ? 'Edge' : /Chrome|CriOS/i.test(ua) ? 'Chrome' : /Firefox/i.test(ua) ? 'Firefox' : /Safari/i.test(ua) ? 'Safari' : '';
  return nav ? `${so} · ${nav}` : so;
}
async function registrar(env, req, tipo, u, extra) {
  const logs = await kvGet(env, 'logs', []);
  logs.unshift({ tipo, u, at: Date.now(), disp: aparelho(req), ...(extra || {}) });
  await kvPut(env, 'logs', logs.slice(0, 150));
}
async function corpo(req) { try { return await req.json(); } catch { return {}; } }
async function sessao(req, env, papel) {
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/, '');
  if (!t) falha('Faça login de novo.', 401);
  const s = await kvGet(env, 'sess:' + t);
  if (!s || (papel && s.role !== papel)) falha('Faça login de novo.', 401);
  return s;
}
async function novaSessao(env, u, role) {
  const t = aleatorio(24);
  await kvPut(env, 'sess:' + t, { u, role }, { expirationTtl: 60 * 60 * 24 * 365 });
  return t;
}

/* ---------------- rotas ---------------- */
async function rotear(req, env, ctx) {
  const url = new URL(req.url), p = url.pathname, m = req.method;

  if (p === '/api/vapid' && m === 'GET') return json({ chave: env.VAPID_PUBLIC });

  /* contas da Day (a senha nunca chega aqui: o app manda uma chave derivada dela) */
  if (p === '/api/signup' && m === 'POST') {
    const { user, authKey } = await corpo(req);
    const u = String(user || '').toLowerCase();
    if (!PERMITIDOS.includes(u)) { await registrar(env, req, 'cadastro_bloqueado', String(user || '').slice(0, 40)); falha('Esse app é exclusivo. O cadastro está liberado só para a Dayane.', 403); }
    if (!authKey || authKey.length < 32) falha('Senha inválida.');
    if (await env.DB.get('user:' + u)) falha('Essa conta já existe. Toque em Entrar.', 409);
    const salt = aleatorio(16);
    await kvPut(env, 'user:' + u, { salt, hash: await sha256(salt + authKey), criada: Date.now() });
    await registrar(env, req, 'cadastro', u);
    ctx.waitUntil(enviarPara(env, 'admin', { title: 'Day ♡', body: u === 'dayane' ? 'A Dayane criou a conta no app 💚' : 'A conta teste foi criada.', url: './admin.html' }));
    return json({ token: await novaSessao(env, u, 'user'), user: u });
  }
  if (p === '/api/login' && m === 'POST') {
    const { user, authKey } = await corpo(req);
    const u = String(user || '').toLowerCase();
    const c = await kvGet(env, 'user:' + u);
    if (!c) falha(PERMITIDOS.includes(u) ? 'Essa conta ainda não foi criada. Toque em Criar conta.' : 'Usuário ou senha incorretos.', 401);
    if (!iguais(await sha256(c.salt + authKey), c.hash)) { await registrar(env, req, 'senha_errada', u); falha('Usuário ou senha incorretos.', 401); }
    c.ultimoLogin = Date.now(); await kvPut(env, 'user:' + u, c);
    await registrar(env, req, 'login', u);
    return json({ token: await novaSessao(env, u, 'user'), user: u });
  }

  /* backup + resumo compartilhado + dados do lembrete */
  if (p === '/api/state' && m === 'GET') {
    const s = await sessao(req, env, 'user');
    return json((await kvGet(env, 'data:' + s.u)) || {});
  }
  if (p === '/api/state' && m === 'PUT') {
    const s = await sessao(req, env, 'user');
    const { blob, updatedAt, shared, rem } = await corpo(req);
    if (blob) {
      if (JSON.stringify(blob).length > 400000) falha('Backup grande demais.');
      await kvPut(env, 'data:' + s.u, { blob, updatedAt: updatedAt || Date.now() });
    }
    if (shared) await kvPut(env, 'shared:' + s.u, { ...shared, at: Date.now() });
    if (rem) {
      const antigo = await kvGet(env, 'rem:' + s.u, {});
      await kvPut(env, 'rem:' + s.u, { ...rem, sent: antigo.sent || {} });
    }
    return json({ ok: true });
  }

  /* eventos que ela escolheu avisar (vira notificação pro Rorô) */
  if (p === '/api/event' && m === 'POST') {
    const s = await sessao(req, env, 'user');
    const { texto, tipo } = await corpo(req);
    if (!texto) falha('Evento vazio.');
    const ev = { texto: String(texto).slice(0, 200), tipo: tipo || 'info', u: s.u, at: Date.now() };
    const feed = await kvGet(env, 'feed:' + s.u, []);
    feed.unshift(ev); await kvPut(env, 'feed:' + s.u, feed.slice(0, 60));
    if (ev.tipo !== 'feed') ctx.waitUntil(enviarPara(env, 'admin', { title: 'Day ♡', body: ev.texto, url: './admin.html' }));
    return json({ ok: true });
  }

  /* localização que ela escolheu compartilhar */
  if (p === '/api/loc' && m === 'POST') {
    const s = await sessao(req, env, 'user');
    const b = await corpo(req);
    const lat = Number(b.lat), lon = Number(b.lon);
    if (!isFinite(lat) || !isFinite(lon)) falha('Localização inválida.');
    const ate = Math.min(Number(b.ate) || Date.now() + 30 * 60e3, Date.now() + 3 * 3600e3);
    const loc = { lat, lon, acc: Math.round(Number(b.acc) || 0), at: Date.now(), ate, ajuda: !!b.ajuda, nome: String(b.nome || '').slice(0, 30) };
    await kvPut(env, 'loc:' + s.u, loc, { expiration: Math.floor(ate / 1000) + 600 });
    if (b.inicio) {
      const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(ate));
      const nome = loc.nome || 'A Day';
      const msg = loc.ajuda ? { title: `🆘 ${nome} precisa de você`, body: `Ela compartilhou a localização até ${hora}. Toque pra ver.` }
                            : { title: `📍 ${nome} compartilhou a localização`, body: `Até ${hora}. Toque pra ver no mapa.` };
      ctx.waitUntil(enviarPara(env, 'admin', { ...msg, url: './admin.html', tag: 'loc' }));
      const feed = await kvGet(env, 'feed:' + s.u, []);
      feed.unshift({ texto: `${loc.ajuda ? '🆘 Pediu ajuda e c' : '📍 C'}ompartilhou a localização até ${hora}`, tipo: 'loc', u: s.u, at: Date.now() });
      await kvPut(env, 'feed:' + s.u, feed.slice(0, 60));
    }
    return json({ ok: true });
  }
  if (p === '/api/loc/parar' && m === 'POST') {
    const s = await sessao(req, env, 'user');
    const tinha = await env.DB.get('loc:' + s.u);
    await env.DB.delete('loc:' + s.u);
    if (tinha) ctx.waitUntil(enviarPara(env, 'admin', { title: 'Day ♡', body: 'Ela parou de compartilhar a localização.', url: './admin.html', tag: 'loc' }));
    return json({ ok: true });
  }

  /* conteúdo do Rorô (recados e cartinhas) */
  if (p === '/api/content' && m === 'GET') {
    const s = await sessao(req, env);
    const [c, carinho] = await Promise.all([kvGet(env, 'content', CONTENT_PADRAO), kvGet(env, 'carinho:' + s.u)]);
    return json({ ...CONTENT_PADRAO, ...c, carinho });
  }

  /* pedidos/carinhos dela pro Rorô (ex.: "quero chocolatinho") */
  if (p === '/api/carinho' && m === 'POST') {
    const s = await sessao(req, env, 'user');
    const { texto, nome } = await corpo(req);
    if (!texto) falha('Mensagem vazia.');
    const t = String(texto).slice(0, 120), n = String(nome || 'Day').slice(0, 30);
    const feed = await kvGet(env, 'feed:' + s.u, []);
    feed.unshift({ texto: `${n}: ${t}`, tipo: 'carinho', u: s.u, at: Date.now() });
    await kvPut(env, 'feed:' + s.u, feed.slice(0, 60));
    const n2 = await enviarPara(env, 'admin', { title: `${n} ♡`, body: t, url: './admin.html', tag: 'carinho' + Date.now() });
    return json({ ok: true, enviados: n2 });
  }

  /* álbum de vocês dois */
  if (p === '/api/fotos' && m === 'GET') {
    await sessao(req, env);
    return json(await kvGet(env, 'fotos', []));
  }
  if (p.startsWith('/api/foto/') && m === 'GET') {
    await sessao(req, env);
    const id = p.split('/').pop().replace(/[^a-z0-9]/gi, '');
    const f = await env.DB.get('foto:' + id);
    if (!f) falha('Foto não encontrada.', 404);
    return json({ img: f });
  }
  if (p === '/api/fotos' && m === 'POST') {
    const s = await sessao(req, env);
    const { img, thumb, legenda, data } = await corpo(req);
    if (!/^data:image\/(jpeg|webp|png);base64,/.test(img || '') || !/^data:image\//.test(thumb || '')) falha('Imagem inválida.');
    if (img.length > 900000 || thumb.length > 40000) falha('Foto grande demais.');
    const lista = await kvGet(env, 'fotos', []);
    if (lista.length >= 300) falha('O álbum está cheio (300 fotos). Apague algumas.');
    const id = aleatorio(8), de = s.role === 'admin' ? 'roro' : s.u;
    await env.DB.put('foto:' + id, img);
    lista.unshift({ id, thumb, legenda: String(legenda || '').slice(0, 140), data: /^\d{4}-\d{2}-\d{2}$/.test(data || '') ? data : null, de, at: Date.now() });
    await kvPut(env, 'fotos', lista);
    const aviso = { title: '📸 Foto nova no álbum', body: legenda ? String(legenda).slice(0, 80) : 'Abre pra ver', url: de === 'roro' ? './' : './admin.html' };
    ctx.waitUntil(de === 'roro' ? Promise.all(PERMITIDOS.map(u => enviarPara(env, u, aviso))) : enviarPara(env, 'admin', aviso));
    return json({ ok: true, id });
  }
  if (p === '/api/fotos/apagar' && m === 'POST') {
    await sessao(req, env);
    const { id } = await corpo(req);
    const lista = (await kvGet(env, 'fotos', [])).filter(f => f.id !== id);
    await kvPut(env, 'fotos', lista); await env.DB.delete('foto:' + String(id).replace(/[^a-z0-9]/gi, ''));
    return json({ ok: true });
  }

  /* notificações: inscrever este aparelho */
  if (p === '/api/push' && m === 'POST') {
    const s = await sessao(req, env);
    const { sub } = await corpo(req);
    if (!sub || !sub.endpoint || !sub.keys) falha('Inscrição inválida.');
    const quem = s.role === 'admin' ? 'admin' : s.u;
    const lista = (await kvGet(env, 'push:' + quem, [])).filter(x => x.endpoint !== sub.endpoint);
    lista.push({ endpoint: sub.endpoint, keys: sub.keys });
    await kvPut(env, 'push:' + quem, lista.slice(-5));
    return json({ ok: true });
  }
  if (p === '/api/push/teste' && m === 'POST') {
    const s = await sessao(req, env);
    const quem = s.role === 'admin' ? 'admin' : s.u;
    const n = await enviarPara(env, quem, { title: 'Day ♡', body: 'Notificações ligadas! 💚' });
    return json({ enviados: n });
  }

  /* ---------- Rorô (ADM) ---------- */
  if (p === '/api/admin/setup' && m === 'POST') {
    const { code, authKey } = await corpo(req);
    if (await env.DB.get('admin')) falha('A senha do Rorô já foi criada. Faça login.', 409);
    if (!env.SETUP_CODE || !iguais(String(code || '').trim().toUpperCase(), env.SETUP_CODE)) falha('Código de ativação errado.', 403);
    const salt = aleatorio(16);
    await kvPut(env, 'admin', { salt, hash: await sha256(salt + authKey) });
    return json({ token: await novaSessao(env, 'rorô', 'admin') });
  }
  if (p === '/api/admin/login' && m === 'POST') {
    const { authKey } = await corpo(req);
    const a = await kvGet(env, 'admin');
    if (!a) return json({ precisaCriar: true }, 404);
    if (!iguais(await sha256(a.salt + authKey), a.hash)) falha('Senha incorreta.', 401);
    return json({ token: await novaSessao(env, 'rorô', 'admin') });
  }
  if (p === '/api/admin/overview' && m === 'GET') {
    await sessao(req, env, 'admin');
    const u = url.searchParams.get('u') === 'teste' ? 'teste' : 'dayane';
    const [shared, feed, conta, content, loc, logs, ...cs] = await Promise.all([
      kvGet(env, 'shared:' + u), kvGet(env, 'feed:' + u, []), env.DB.get('user:' + u), kvGet(env, 'content', CONTENT_PADRAO),
      kvGet(env, 'loc:' + u), kvGet(env, 'logs', []), ...PERMITIDOS.map(x => kvGet(env, 'user:' + x))
    ]);
    const contas = PERMITIDOS.map((x, i) => ({ u: x, criada: cs[i] ? cs[i].criada : null, ultimoLogin: cs[i] ? cs[i].ultimoLogin || null : null }));
    return json({ u, temConta: !!conta, shared, feed, content, loc: loc && loc.ate > Date.now() ? loc : null, contas, logs });
  }
  if (p === '/api/admin/content' && m === 'PUT') {
    await sessao(req, env, 'admin');
    const { recados, cartas, especial, pedidos, carinhos, encontro } = await corpo(req);
    const lista = (v, max) => v.map(x => String(x).trim().slice(0, max)).filter(Boolean).slice(0, 40);
    const atual = await kvGet(env, 'content', CONTENT_PADRAO);
    const novo = {
      recados: Array.isArray(recados) ? recados.map(x => String(x).slice(0, 300)).filter(Boolean).slice(0, 200) : atual.recados,
      cartas: Array.isArray(cartas) ? cartas.slice(0, 30).map((c, i) => ({ id: String(c.id || 'c' + i).slice(0, 30), quando: String(c.quando || '').slice(0, 60), texto: String(c.texto || '').slice(0, 3000) })).filter(c => c.quando && c.texto) : atual.cartas,
      especial: especial && typeof especial === 'object' ? especial : atual.especial,
      pedidos: Array.isArray(pedidos) ? lista(pedidos, 60) : (atual.pedidos || []),
      carinhos: Array.isArray(carinhos) ? lista(carinhos, 80) : (atual.carinhos || []),
      encontro: encontro === null ? null : encontro && /^\d{4}-\d{2}-\d{2}$/.test(encontro.data || '') ? { data: encontro.data, texto: String(encontro.texto || '').slice(0, 80) } : (atual.encontro || null)
    };
    await kvPut(env, 'content', novo);
    return json({ ok: true, content: novo });
  }
  if (p === '/api/admin/carinho' && m === 'POST') {
    await sessao(req, env, 'admin');
    const { texto, u } = await corpo(req);
    if (!texto) falha('Mensagem vazia.');
    const alvo = PERMITIDOS.includes(u) ? u : 'dayane';
    const c = { texto: String(texto).slice(0, 160), at: Date.now() };
    await kvPut(env, 'carinho:' + alvo, c);
    const n = await enviarPara(env, alvo, { title: 'Rorô ♡', body: c.texto, url: './', tag: 'roro' + Date.now() });
    return json({ ok: true, enviados: n });
  }
  if (p === '/api/admin/reset' && m === 'POST') {
    await sessao(req, env, 'admin');
    const { u } = await corpo(req);
    if (!PERMITIDOS.includes(u)) falha('Usuário inválido.');
    await Promise.all(['user:', 'data:', 'shared:', 'rem:', 'push:', 'feed:', 'loc:', 'carinho:'].map(k => env.DB.delete(k + u)));
    return json({ ok: true });
  }
  if (p === '/api/admin/recado' && m === 'POST') {
    await sessao(req, env, 'admin');
    const { data, texto, avisar } = await corpo(req);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) falha('Data inválida.');
    const c = await kvGet(env, 'content', CONTENT_PADRAO);
    c.especial = c.especial || {};
    if (texto) c.especial[data] = String(texto).slice(0, 600); else delete c.especial[data];
    // guarda só os últimos 120 dias de recados especiais
    const datas = Object.keys(c.especial).sort(); while (datas.length > 120) delete c.especial[datas.shift()];
    await kvPut(env, 'content', c);
    let enviados = 0;
    if (texto && avisar) {
      for (const u of PERMITIDOS) enviados += await enviarPara(env, u, { title: 'Recado novo do Rorô 💌', body: 'Abre o app pra ver', url: './' });
    }
    return json({ ok: true, enviados });
  }

  falha('Não encontrado', 404);
}

/* ---------------- cron: lembrete do AC + recado do dia ---------------- */
function agoraEm(tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const o = Object.fromEntries(f.formatToParts(new Date()).map(x => [x.type, x.value]));
  return { data: `${o.year}-${o.month}-${o.day}`, min: (+o.hour) * 60 + (+o.minute) };
}
const minutos = hm => { const [h, m] = String(hm || '0:0').split(':').map(Number); return h * 60 + m; };
function faseDoDia(rem, data) {
  if (!rem.start || !rem.active) return null;
  const d = Math.round((Date.parse(data) - Date.parse(rem.start)) / 864e5);
  if (d < 0) return null;
  const ciclo = rem.active + (rem.pause || 0);
  return d % ciclo < rem.active ? 'pilula' : 'pausa';
}
async function cron(env) {
  const content = await kvGet(env, 'content', { especial: {} });
  for (const u of PERMITIDOS) {
    const rem = await kvGet(env, 'rem:' + u);
    if (!rem) continue;
    const { data, min } = agoraEm(rem.tz);
    const sent = rem.sent && rem.sent.data === data ? rem.sent : { data };
    let mudou = false;
    const marca = k => { sent[k] = true; mudou = true; };

    if (rem.ac && rem.time && faseDoDia(rem, data) === 'pilula' && rem.takenDate !== data) {
      const atraso = min - minutos(rem.time);
      if (atraso >= 0 && atraso < 180 && !sent.main) {
        marca('main'); await enviarPara(env, u, { title: '💊 Hora do AC', body: `Oi, ${rem.name || 'Day'}! Toca aqui quando tomar.`, url: './', tag: 'ac' });
      }
      if (atraso >= 60 && atraso < 240 && !sent.late) {
        marca('late'); await enviarPara(env, u, { title: '💊 Ainda não marcou o AC', body: 'Já tomou? Marca no app pra eu não ficar te enchendo 😅', url: './', tag: 'ac' });
      }
      if (rem.shareAc && atraso >= 120 && atraso < 300 && !sent.admin) {
        marca('admin'); await enviarPara(env, 'admin', { title: 'Day ♡', body: `A ${rem.name || 'Day'} ainda não marcou o AC de hoje.`, url: './admin.html' });
      }
    }
    // cartela acabando: avisa 3 dias e 1 dia antes de começar a próxima (às 10h)
    if (rem.ac && rem.start && rem.active && min >= 10 * 60 && min < 13 * 60 && !sent.cartela) {
      const ciclo = rem.active + (rem.pause || 0), d = Math.round((Date.parse(data) - Date.parse(rem.start)) / 864e5);
      if (d >= 0) {
        const falta = ciclo - (d % ciclo);
        if (falta === 3 || falta === 1) {
          marca('cartela');
          await enviarPara(env, u, { title: '💊 Cartela nova chegando', body: falta === 1 ? 'Amanhã começa a cartela nova. Já tem uma em casa?' : 'Em 3 dias começa a cartela nova. Lembra de comprar!', url: './' });
        }
      }
    }
    // lembrete de água (se ela ligou): das 9h às 21h, no intervalo que ela escolheu
    if (rem.aguaInt && min >= 9 * 60 && min <= 21 * 60) {
      const bebeu = rem.aguaDate === data ? (rem.aguaHoje || 0) : 0;
      const ult = sent.aguaMin ?? -999;
      if (bebeu < 8 && min - ult >= rem.aguaInt && min >= 9 * 60 + (ult < 0 ? 60 : 0)) {
        sent.aguaMin = min; mudou = true;
        await enviarPara(env, u, { title: '💧 Hora de um copinho d\'água', body: `${bebeu} de 8 copos hoje. Toca aqui pra marcar.`, url: './', tag: 'agua' });
      }
    }
    if (content.especial && content.especial[data] && min >= 9 * 60 && min < 12 * 60 && !sent.recado) {
      marca('recado'); await enviarPara(env, u, { title: 'Recado novo do Rorô 💌', body: 'Abre o app pra ver', url: './' });
    }
    if (mudou) { rem.sent = sent; await kvPut(env, 'rem:' + u, rem); }
  }
}

/* ---------------- Web Push (RFC 8291 + VAPID) ---------------- */
async function enviarPara(env, quem, msg) {
  const lista = await kvGet(env, 'push:' + quem, []);
  if (!lista.length) return 0;
  let ok = 0; const vivas = [];
  for (const sub of lista) {
    try {
      const r = await webPush(env, sub, JSON.stringify(msg));
      if (r.status === 404 || r.status === 410) continue; // inscrição expirou
      vivas.push(sub); if (r.ok) ok++;
    } catch (e) { vivas.push(sub); }
  }
  if (vivas.length !== lista.length) await kvPut(env, 'push:' + quem, vivas);
  return ok;
}

async function hkdf(salt, ikm, info, len) {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
const junta = (...arrs) => { const n = arrs.reduce((a, b) => a + b.length, 0), out = new Uint8Array(n); let o = 0; for (const a of arrs) { out.set(a, o); o += a.length; } return out; };

async function vapidJwt(env, aud) {
  const pub = unb64u(env.VAPID_PUBLIC);
  const jwk = { kty: 'EC', crv: 'P-256', d: env.VAPID_PRIVATE, x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), ext: true };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const h = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const p = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || 'mailto:day-app@example.com' })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(h + '.' + p));
  return `${h}.${p}.${b64u(sig)}`;
}

async function cifrar(sub, texto) {
  const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const segredo = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
  const ikm = await hkdf(auth, segredo, junta(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, junta(enc.encode(texto), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return junta(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}

async function webPush(env, sub, texto) {
  const aud = new URL(sub.endpoint).origin;
  const body = await cifrar(sub, texto);
  return fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `vapid t=${await vapidJwt(env, aud)}, k=${env.VAPID_PUBLIC}`,
      'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
      'TTL': '86400', 'Urgency': 'high'
    },
    body
  });
}

