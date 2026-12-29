/**
 * Noyau métier du proxy Voxtral TTS — SANS dépendance HTTP, testable avec un
 * fetch injecté (mocks). La couche HTTP est dans tts-proxy.mjs.
 *
 * Sécurité :
 * - la clé API vient exclusivement des deps (variable d'environnement côté
 *   serveur) ; elle n'apparaît ni dans les erreurs ni dans les logs ;
 * - le navigateur ne peut imposer ni modèle, ni URL, ni clé (champs refusés) ;
 * - seules les voix de la liste blanche sont acceptées ;
 * - le modèle, la langue et le format sont imposés ici, pas par le client ;
 * - timeout et annulation via AbortController ;
 * - erreurs assainies : aucun détail brut de l'API Mistral n'est renvoyé ;
 * - logs limités à requestId, voix, nombre de caractères, latence, statut.
 */

export const ALLOWED_VOICES = ['voice_478', 'voice_447', 'voice_1787', 'voice_1786', 'voice_590'];
export const DEFAULT_MODEL = 'voxtral-mini-tts-3-0';
export const MAX_TEXT_LENGTH = 4000;
export const DEFAULT_TIMEOUT_MS = 30000;
export const MISTRAL_TTS_URL = 'https://api.mistral.ai/v1/audio/speech';

/** Valide le corps reçu du navigateur. Ne fait aucun appel réseau. */
export function validateTtsRequest(body) {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'Corps JSON invalide.' };
  }
  // Le navigateur ne doit jamais imposer de modèle, d'URL ou de clé.
  for (const forbidden of ['model', 'url', 'apiKey', 'api_key', 'authorization', 'endpoint']) {
    if (forbidden in body) {
      return { ok: false, status: 400, error: 'Champ non autorisé dans la requête.' };
    }
  }
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const voiceId = typeof body.voiceId === 'string' ? body.voiceId.trim() : '';
  if (!text) return { ok: false, status: 400, error: 'Texte manquant.' };
  if (text.length > MAX_TEXT_LENGTH) {
    return { ok: false, status: 413, error: `Texte trop long (maximum ${MAX_TEXT_LENGTH} caractères).` };
  }
  if (!voiceId) return { ok: false, status: 400, error: 'Voix manquante (voiceId).' };
  if (!ALLOWED_VOICES.includes(voiceId)) {
    return { ok: false, status: 400, error: 'Voix non autorisée.' };
  }
  return { ok: true, value: { text, voiceId } };
}

/** Messages d'erreur assainis : aucun détail brut de l'API n'est repris. */
export function sanitizedErrorForStatus(status) {
  switch (status) {
    case 401:
      return 'Clé API serveur invalide ou manquante.';
    case 403:
      return 'Accès refusé par le service de synthèse (facturation, crédits ou modèle).';
    case 404:
      return 'Modèle ou voix introuvable côté service de synthèse.';
    case 429:
      return 'Quota ou limite de débit atteint. Réessayez plus tard.';
    default:
      return 'Erreur du service de synthèse vocale.';
  }
}

/**
 * Appelle l'API Mistral et décode l'audio base64.
 * deps : { fetchImpl, apiKey, model?, timeoutMs?, signal?, log? }
 * Retourne toujours un résultat structuré, jamais une exception.
 */
export async function synthesizeSpeech({ text, voiceId }, deps) {
  const {
    fetchImpl,
    apiKey,
    model = DEFAULT_MODEL,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal: parentSignal,
    log = () => {},
  } = deps;

  const requestId = crypto.randomUUID();
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) controller.abort();
    else parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  let status = 500;

  try {
    const response = await fetchImpl(MISTRAL_TTS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        input: text,
        voice_id: voiceId,
        language: 'en',
        response_format: 'mp3',
        stream: false,
      }),
      signal: controller.signal,
    });
    status = response.status;

    if (!response.ok) {
      return { ok: false, status, error: sanitizedErrorForStatus(status), requestId, latencyMs: Date.now() - startedAt };
    }

    let data;
    try {
      data = await response.json();
    } catch {
      status = 502;
      return { ok: false, status, error: 'Réponse invalide du service de synthèse.', requestId, latencyMs: Date.now() - startedAt };
    }
    if (typeof data?.audio_data !== 'string' || data.audio_data.length === 0) {
      status = 502;
      return { ok: false, status, error: 'Réponse invalide du service de synthèse.', requestId, latencyMs: Date.now() - startedAt };
    }

    const audio = Buffer.from(data.audio_data, 'base64');
    if (audio.length === 0) {
      status = 502;
      return { ok: false, status, error: 'Audio vide reçu du service de synthèse.', requestId, latencyMs: Date.now() - startedAt };
    }
    status = 200;
    return { ok: true, audio, contentType: 'audio/mpeg', status, requestId, latencyMs: Date.now() - startedAt };
  } catch {
    const cancelled = controller.signal.aborted;
    const timedOut = cancelled && !parentSignal?.aborted;
    status = timedOut ? 504 : 499; // 499 : client déconnecté (usage interne au proxy)
    return {
      ok: false,
      status,
      error: timedOut ? 'Délai de génération dépassé.' : 'Requête annulée.',
      cancelled,
      timedOut,
      requestId,
      latencyMs: Date.now() - startedAt,
    };
  } finally {
    clearTimeout(timer);
    if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
    // Journalisation minimale : jamais la clé, jamais le contenu des conversations.
    log({ requestId, voice: voiceId, chars: text.length, latencyMs: Date.now() - startedAt, status });
  }
}
