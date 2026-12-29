import type { MistralVoicePreference } from '../types';

/**
 * Client du proxy local Voxtral TTS (POST /api/tts).
 * La clé API reste côté serveur (variable d'environnement du proxy) :
 * elle n'arrive JAMAIS dans ce module, ni dans le bundle client.
 *
 * Modèle et schéma vérifiés dans la documentation officielle :
 * - modèle : voxtral-mini-tts-3-1 (configurable côté proxy via TTS_MODEL)
 * - endpoint : POST https://api.mistral.ai/v1/audio/speech (appelé par le proxy)
 * - requête : { model, input, voice_id, response_format: "mp3", language? }
 * - réponse API : JSON { audio_data: base64 } -> le proxy décode et retourne
 *   un binaire audio/mpeg au frontend.
 */

export interface MistralVoice extends MistralVoicePreference {
  gender: 'female' | 'male';
}

/** Voix présidentielles documentées (docs.mistral.ai/studio/audio/text-to-speech/voices). */
export const MISTRAL_VOICES: MistralVoice[] = [
  { id: 'voice_478', name: 'Sheila', accent: 'Anglais américain (US)', gender: 'female' },
  { id: 'voice_447', name: 'Margaret', accent: 'Anglais américain (US)', gender: 'female' },
  { id: 'voice_1787', name: 'Mary', accent: 'Anglais britannique (UK)', gender: 'female' },
];

export const VOICE_TEST_PHRASE =
  "Hello François! Let's practice English together. Take your time, and tell me about your day.";

export type TtsErrorKind = 'auth' | 'forbidden' | 'not_found' | 'rate_limit' | 'network' | 'generation' | 'config';

export class TtsError extends Error {
  readonly kind: TtsErrorKind;
  constructor(kind: TtsErrorKind, message: string) {
    super(message);
    this.name = 'TtsError';
    this.kind = kind;
  }
}

/**
 * Traduit un statut HTTP du proxy en erreur typée avec message français.
 * Si le proxy fourni un message { error }, il est privilégié.
 * Fonction pure, testable unitairement.
 */
export function ttsErrorFromStatus(status: number, rawBody: string): TtsError {
  let proxyMessage = '';
  try {
    const parsed = JSON.parse(rawBody) as { error?: unknown };
    if (typeof parsed?.error === 'string') proxyMessage = parsed.error;
  } catch {
    // corps non JSON : on utilise le message de repli
  }
  switch (status) {
    case 401:
      return new TtsError('auth', proxyMessage || 'Clé API serveur invalide ou manquante (401). Configurez MISTRAL_API_KEY dans le .env du proxy.');
    case 403:
      return new TtsError('forbidden', proxyMessage || "Accès refusé (403) : vérifiez la facturation, les crédits et l'accès au modèle dans Mistral Studio.");
    case 404:
      return new TtsError('not_found', proxyMessage || 'Modèle ou voix introuvable (404). Vérifiez la voix choisie et TTS_MODEL.');
    case 429:
      return new TtsError('rate_limit', proxyMessage || 'Quota ou limite de débit atteint (429). Réessayez plus tard.');
    default:
      return new TtsError('generation', proxyMessage || `Erreur de génération audio (HTTP ${status}).`);
  }
}

export function ttsErrorMessage(error: unknown): string {
  if (error instanceof TtsError) return error.message;
  return 'Erreur audio inattendue.';
}

/**
 * Génère un MP3 via le proxy local. Le frontend ne connaît ni la clé API
 * ni l'URL Mistral : il appelle seulement /api/tts (relayé par Vite en dev).
 */
export async function generateSpeech(text: string, voiceId: string, language = 'en'): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice_id: voiceId, language }),
    });
  } catch {
    throw new TtsError(
      'network',
      'Proxy audio injoignable. Lancez « npm run proxy » dans un second terminal, puis réessayez.',
    );
  }
  if (!response.ok) {
    const raw = await response.text().catch(() => '');
    throw ttsErrorFromStatus(response.status, raw);
  }
  const blob = await response.blob();
  if (blob.size === 0) {
    throw new TtsError('generation', 'Audio vide retourné par le proxy.');
  }
  return blob;
}
