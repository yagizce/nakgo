'use strict';
// İstemci hatalarını Sentry'ye aktarır. Tarayıcı yalnız kendi sunucumuza yazar (CSP connect-src 'self'),
// Sentry adresi ve anahtarı sunucuda kalır. SENTRY_DSN tanımlı değilse hiçbir şey gönderilmez.
const crypto = require('node:crypto');

const MAX_BODY = 8192;
const MAX_TEXT = 500;
const MAX_FRAMES = 30;
const SURFACES = ['web', 'admin', 'android', 'ios'];

function parseDsn(dsn) {
  const m = /^https:\/\/([0-9a-f]{16,64})@([a-z0-9.-]+\.sentry\.io)\/([0-9]{1,20})$/.exec(String(dsn || '').trim());
  return m ? {key: m[1], host: m[2], project: m[3]} : null;
}

// Kişisel veri sızmasın: e-posta, telefon benzeri rakam dizileri, JWT ve uzun anahtar benzeri metinler maskelenir.
function scrub(text, max = MAX_TEXT) {
  return String(text || '')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[e-posta]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, '[belirteç]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[anahtar]')
    .replace(/\+?\d[\d\s().-]{8,}\d/g, '[numara]')
    .slice(0, max);
}

// Yalnız yol kalır; sorgu ve # parçası (ilan numarası, oturum dönüşü) atılır.
function cleanUrl(url) {
  try {
    const u = new URL(String(url || ''));
    if (!/^https?:$/.test(u.protocol)) return '';
    return u.origin + u.pathname;
  } catch { return ''; }
}

// Chrome/Edge ("at fn (url:1:2)") ve Safari/Firefox ("fn@url:1:2") yığınları; Sentry eski çerçeveyi önce ister.
function frames(stack) {
  const out = [];
  for (const line of String(stack || '').split('\n').slice(0, MAX_FRAMES * 2)) {
    const m = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line) || /^\s*(.*?)@(.+?):(\d+):(\d+)\s*$/.exec(line);
    if (!m) continue;
    const file = cleanUrl(m[2]);
    if (!file) continue;
    out.push({function: scrub(m[1] || '?', 120), filename: file, abs_path: file, lineno: Number(m[3]), colno: Number(m[4]), in_app: true});
    if (out.length >= MAX_FRAMES) break;
  }
  return out.reverse();
}

function buildEvent(input, now = new Date()) {
  if (!input || typeof input !== 'object') return null;
  const type = scrub(input.type || 'Error', 80).replace(/[^\w$.]/g, '') || 'Error';
  const value = scrub(input.message);
  if (!value) return null;
  const surface = SURFACES.includes(input.surface) ? input.surface : 'web';
  const stack = frames(input.stack);
  const event = {
    event_id: crypto.randomUUID().replace(/-/g, ''),
    timestamp: now.toISOString(),
    platform: 'javascript',
    level: 'error',
    logger: 'nakgo-client',
    environment: 'production',
    release: /^[0-9a-f]{7,40}$/.test(String(process.env.VERCEL_GIT_COMMIT_SHA || '')) ? 'nakgo@' + process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 12) : undefined,
    tags: {surface, kind: input.kind === 'rejection' ? 'rejection' : 'error'},
    request: {url: cleanUrl(input.url)},
    exception: {values: [{type, value, ...(stack.length ? {stacktrace: {frames: stack}} : {})}]},
  };
  if (!event.request.url) delete event.request;
  return event;
}

function envelope(event) {
  return JSON.stringify({event_id: event.event_id, sent_at: event.timestamp}) + '\n' +
    JSON.stringify({type: 'event'}) + '\n' + JSON.stringify(event) + '\n';
}

// Yalnız kendi alan adlarımızdan gelen istek kabul edilir; başka sitelerin bu uç noktayı kullanması engellenir.
function sameOrigin(req) {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try { return new URL(origin).host === new URL(req.url).host; } catch { return false; }
}

function createHandler({env = process.env, send = fetch} = {}) {
  return async function handler(req) {
    const headers = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'};
    if (req.method !== 'POST') return new Response(null, {status: 405, headers: {...headers, Allow: 'POST'}});
    if (!sameOrigin(req)) return new Response(null, {status: 403, headers});
    const length = Number(req.headers.get('content-length') || 0);
    if (length > MAX_BODY) return new Response(null, {status: 413, headers});
    let text;
    try { text = await req.text(); } catch { return new Response(null, {status: 400, headers}); }
    if (text.length > MAX_BODY) return new Response(null, {status: 413, headers});
    let input;
    try { input = JSON.parse(text); } catch { return new Response(null, {status: 400, headers}); }
    const dsn = parseDsn(env.SENTRY_DSN);
    const event = buildEvent(input);
    if (!dsn || !event) return new Response(null, {status: 204, headers});
    try {
      await send(`https://${dsn.host}/api/${dsn.project}/envelope/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-sentry-envelope',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${dsn.key}, sentry_client=nakgo-relay/1.0`,
        },
        body: envelope(event),
        signal: AbortSignal.timeout(3000),
      });
    } catch { /* Hata raporu başarısızsa kullanıcı etkilenmez. */ }
    return new Response(null, {status: 204, headers});
  };
}

module.exports = {parseDsn, scrub, cleanUrl, frames, buildEvent, envelope, sameOrigin, createHandler, MAX_BODY};
