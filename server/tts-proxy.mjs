/**
 * Proxy local minimal pour la synthèse vocale Mistral (Voxtral TTS).
 *
 * SÉCURITÉ :
 * - Écoute UNIQUEMENT sur 127.0.0.1 (loopback), jamais sur une interface publique.
 * - La clé API est lue dans la variable d'environnement MISTRAL_API_KEY, côté
 *   serveur uniquement. Elle n'est jamais journalisée, jamais retournée au
 *   frontend, jamais écrite dans un export.
 * - CORS limité aux origines loopback de développement (Vite dev/preview).
 *
 * API exposée :
 * - GET  /api/health  -> { ok: true, model } (sans matérialiser la clé)
 * - POST /api/tts     -> body JSON { text, voice_id, language? }
 *                        200 + audio binaire (Content-Type: audio/mpeg)
 *                        ou JSON { error: "message en français" } avec le statut adapté.
 *
 * Schéma Mistral utilisé (documenté oficiellement) :
 *   POST https://api.mistral.ai/v1/audio/speech
 *   { model, input, voice_id, response_format: "mp3", language? }
 *   Réponse : JSON { audio_data: <base64> } -> décodé ici en binaire MP3.
 *
 * Lancement :
 *   node --env-file=.env server/tts-proxy.mjs
 *   (ou avec les variables d'environnement déjà présentes)
 */
import http from 'node:http';

// Support optionnel d'un proxy sortant (HTTPS_PROXY) : utile derrière un proxy
// d'entreprise. Sans cette variable, l'appel à l'API Mistral est direct.
// undici est une dépendance optionnelle : si elle est absente, fetch direct.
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
const MODEL = process.env.TTS_MODEL || 'voxtral-mini-tts-3-1';
const API_KEY = process.env.MISTRAL_API_KEY || '';
const MISTRAL_TTS_URL = 'https://api.mistral.ai/v1/audio/speech';
const MAX_TEXT_LENGTH = 4000;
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

function sendJson(res, status, body, origin) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin) });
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

/** Traduit les erreurs de l'API Mistral en messages français, sans jamais inclure la clé. */
function mistralErrorMessage(status, rawBody) {
  switch (status) {
    case 401:
      return 'Clé API serveur invalide ou manquante (401). Vérifiez MISTRAL_API_KEY dans le fichier .env du proxy.';
    case 403:
      return "Accès refusé par l'API audio (403) : vérifiez la facturation, les crédits et l'accès au modèle dans Mistral Studio.";
    case 404:
      return "Modèle ou voix introuvable (404) : vérifiez TTS_MODEL et l'identifiant de voix.";
    case 429:
      return 'Quota ou limite de débit atteint (429). Réessayez plus tard.';
    default: {
      let detail = '';
      try {
        const parsed = JSON.parse(rawBody);
        detail = parsed?.message || parsed?.error?.message || '';
      } catch {
        // corps non JSON : on l'ignore
      }
      return `Erreur de génération audio (HTTP ${status})${detail ? ` : ${detail}` : ''}.`;
    }
  }
}

async function handleTts(req, res, origin) {
  if (!API_KEY) {
    sendJson(res, 500, {
      error: 'Clé API serveur absente : configurez MISTRAL_API_KEY dans le .env du proxy puis relancez-le.',
    }, origin);
    return;
  }

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    sendJson(res, 400, { error: 'Requête invalide : corps JSON attendu.' }, origin);
    return;
  }

  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  const voiceId = typeof body?.voice_id === 'string' ? body.voice_id.trim() : '';
  const language = typeof body?.language === 'string' ? body.language.trim() : '';

  if (!text || text.length > MAX_TEXT_LENGTH) {
    sendJson(res, 400, { error: `Texte invalide : 1 à ${MAX_TEXT_LENGTH} caractères attendus.` }, origin);
    return;
  }
  if (!voiceId) {
    sendJson(res, 400, { error: 'Identifiant de voix manquant (voice_id).' }, origin);
    return;
  }

  const requestBody = {
    model: MODEL,
    input: text,
    voice_id: voiceId,
    response_format: 'mp3',
    ...(language ? { language } : {}),
  };

  let mistralResponse;
  try {
    mistralResponse = await fetch(MISTRAL_TTS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(requestBody),
    });
  } catch {
    sendJson(res, 502, { error: 'Réseau inaccessible vers l’API Mistral. Vérifiez votre connexion.' }, origin);
    return;
  }

  const rawBody = await mistralResponse.text();

  if (!mistralResponse.ok) {
    // Journalisation limitée au code de statut : jamais la clé ni le corps sensible.
    console.warn(`[tts-proxy] erreur API Mistral : HTTP ${mistralResponse.status}`);
    sendJson(res, mistralResponse.status, { error: mistralErrorMessage(mistralResponse.status, rawBody) }, origin);
    return;
  }

  let audioBuffer;
  try {
    const parsed = JSON.parse(rawBody);
    if (typeof parsed?.audio_data !== 'string' || parsed.audio_data.length === 0) {
      throw new Error('audio_data absent');
    }
    audioBuffer = Buffer.from(parsed.audio_data, 'base64');
  } catch {
    sendJson(res, 502, { error: 'Réponse audio illisible de l’API Mistral (audio_data absent ou invalide).' }, origin);
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'audio/mpeg',
    'Content-Length': audioBuffer.length,
    ...corsHeaders(origin),
  });
  res.end(audioBuffer);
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
    sendJson(res, 200, { ok: true, model: MODEL, keyConfigured: Boolean(API_KEY) }, origin);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/tts') {
    handleTts(req, res, origin).catch(() => {
      sendJson(res, 500, { error: 'Erreur interne du proxy audio.' }, origin);
    });
    return;
  }

  sendJson(res, 404, { error: 'Route inconnue.' }, origin);
});

server.listen(PORT, HOST, () => {
  console.log(`[tts-proxy] Écoute sur http://${HOST}:${PORT} (loopback uniquement)`);
  console.log(`[tts-proxy] Modèle : ${MODEL} — clé serveur ${API_KEY ? 'configurée' : 'ABSENTE'}`);
});
