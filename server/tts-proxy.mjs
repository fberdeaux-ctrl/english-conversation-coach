/**
 * Couche HTTP du proxy local Voxtral TTS — écoute UNIQUEMENT sur 127.0.0.1.
 * Le métier (validation, appel Mistral, décodage, erreurs, logs) est dans
 * tts-core.mjs, testable avec un fetch mocké.
 *
 * Route same-origin : POST /api/tts  (relayée par Vite en dev/preview)
 * Corps accepté : { "text": "...", "voiceId": "voice_447" }
 * Réponse : audio binaire Content-Type: audio/mpeg, ou JSON { error } assaini.
 *
 * La clé MISTRAL_API_KEY est lue uniquement dans l'environnement serveur.
 * Lancement : node --env-file=.env server/tts-proxy.mjs  (ou npm run proxy)
 */
import http from 'node:http';
import {
  ALLOWED_VOICES,
  DEFAULT_MODEL,
  DEFAULT_TIMEOUT_MS,
  synthesizeSpeech,
  validateTtsRequest,
} from './tts-core.mjs';

// Support optionnel d'un proxy sortant (HTTPS_PROXY), sans effet sinon.
const proxyUri = process.env.HTTPS_PROXY || process.env.https_proxy || '';
if (proxyUri) {
  try {
    const { ProxyAgent, setGlobalDispatcher } = await import('undici');
    setGlobalDispatcher(new ProxyAgent(proxyUri));
    console.log('[tts-proxy] Proxy sortant HTTPS_PROXY activé pour les appels API.');
  } catch {
    console.warn('[tts-proxy] undici indisponible : appel API direct (proxy sortant ignoré).');
  }
}

const HOST = '127.0.0.1';
const PORT = Number(process.env.TTS_PROXY_PORT || 8787);
const MODEL = process.env.TTS_MODEL || DEFAULT_MODEL;
const TIMEOUT_MS = Number(process.env.TTS_TIMEOUT_MS || DEFAULT_TIMEOUT_MS);
const API_KEY = process.env.MISTRAL_API_KEY || '';
const MAX_BODY_BYTES = 64 * 1024;

const ALLOWED_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
]);

function corsHeaders(origin) {
  const headers = {
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function sendJson(res, status, body, origin, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    ...corsHeaders(origin),
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('body_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

async function handleTts(req, res, origin) {
  // Validation de la méthode et du content-type.
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Méthode non autorisée.' }, origin, { Allow: 'POST' });
    return;
  }
  const contentType = req.headers['content-type'] || '';
  if (!contentType.includes('application/json')) {
    sendJson(res, 415, { error: 'Content-Type application/json requis.' }, origin);
    return;
  }
  if (!API_KEY) {
    sendJson(res, 500, { error: 'Clé API serveur absente : configurez MISTRAL_API_KEY puis relancez le proxy.' }, origin);
    return;
  }

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    sendJson(res, 400, { error: 'Corps JSON invalide ou trop volumineux.' }, origin);
    return;
  }

  const validation = validateTtsRequest(body);
  if (!validation.ok) {
    sendJson(res, validation.status, { error: validation.error }, origin);
    return;
  }

  // Annulation si le navigateur interrompt la requête (fermeture de la réponse).
  const clientAbort = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) clientAbort.abort();
  });

  const result = await synthesizeSpeech(validation.value, {
    fetchImpl: fetch,
    apiKey: API_KEY,
    model: MODEL,
    timeoutMs: TIMEOUT_MS,
    signal: clientAbort.signal,
    log: (entry) => {
      // Uniquement requestId, voix, caractères, latence, statut.
      console.log(
        `[tts] requestId=${entry.requestId} voice=${entry.voice} chars=${entry.chars} latencyMs=${entry.latencyMs} status=${entry.status}`,
      );
    },
  });

  if (result.ok) {
    res.writeHead(200, {
      'Content-Type': result.contentType,
      'Content-Length': result.audio.length,
      ...corsHeaders(origin),
    });
    res.end(result.audio);
    return;
  }
  if (result.cancelled && !res.writableFinished && res.destroyed) {
    return; // client parti : rien à répondre
  }
  sendJson(res, result.status === 499 ? 400 : result.status, { error: result.error }, origin);
}

const server = http.createServer((req, res) => {
  const origin = req.headers.origin;
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(origin));
    res.end();
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, model: MODEL, keyConfigured: Boolean(API_KEY), allowedVoices: ALLOWED_VOICES.length }, origin);
    return;
  }
  if (url.pathname === '/api/tts') {
    handleTts(req, res, origin).catch(() => {
      if (!res.writableFinished) sendJson(res, 500, { error: 'Erreur interne du proxy audio.' }, origin);
    });
    return;
  }
  sendJson(res, 404, { error: 'Route inconnue.' }, origin);
});

server.listen(PORT, HOST, () => {
  console.log(`[tts-proxy] Écoute sur http://${HOST}:${PORT} (loopback uniquement)`);
  console.log(`[tts-proxy] Modèle imposé : ${MODEL} — clé serveur ${API_KEY ? 'configurée' : 'ABSENTE'}`);
});
