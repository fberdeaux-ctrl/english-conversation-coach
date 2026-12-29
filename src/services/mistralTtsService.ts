import type { MistralVoicePreference } from '../types';

/**
 * Client du proxy local Voxtral TTS (POST /api/tts, same-origin via Vite).
 * La clé API reste exclusivement côté serveur (variable d'environnement du
 * proxy) : elle n'arrive JAMAIS dans ce module, ni dans le bundle client.
 *
 * Contrat du proxy (imposé côté serveur, non négociable depuis le navigateur) :
 * - corps accepté : { text, voiceId } — rien d'autre (modèle, URL, clé refusés) ;
 * - le proxy impose le modèle (voxtral-mini-tts-3-0 par défaut), la langue
 *   (en), le format (mp3) et stream: false ;
 * - réponse : binaire audio/mpeg, ou JSON { error } assaini.
 */

export interface MistralVoice extends MistralVoicePreference {
  gender: 'female' | 'male';
}

/** Voix autorisées par la liste blanche du proxy (docs Mistral, page « voices »). */
export const MISTRAL_VOICES: MistralVoice[] = [
  { id: 'voice_478', name: 'Sheila', accent: 'Anglais américain (US)', gender: 'female' },
  { id: 'voice_447', name: 'Margaret', accent: 'Anglais américain (US)', gender: 'female' },
  { id: 'voice_1787', name: 'Mary', accent: 'Anglais britannique (UK)', gender: 'female' },
  { id: 'voice_1786', name: 'Sky', accent: 'Anglais britannique (UK)', gender: 'female' },
  { id: 'voice_590', name: 'Harriet', accent: 'Anglais britannique (UK)', gender: 'female' },
];

/** Valeur TEMPORAIRE par défaut, en attendant l'écoute comparative des 5 voix. */
export const DEFAULT_MISTRAL_VOICE: MistralVoicePreference = {
  id: 'voice_447',
  name: 'Margaret',
  accent: 'Anglais américain (US)',
};

export const VOICE_TEST_PHRASE =
  "Hello! I'm your English tutor. Take your time, and don't be afraid to make mistakes.";

export type TtsErrorKind =
  | 'auth'
  | 'forbidden'
  | 'not_found'
  | 'rate_limit'
  | 'timeout'
  | 'network'
  | 'generation'
  | 'config'
  | 'cancelled';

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
 * Si le proxy fournit un message { error } assaini, il est privilégié.
 * Fonction pure, testable unitairement.
 */
export function ttsErrorFromStatus(status: number, rawBody: string): TtsError {
  let proxyMessage = '';
  try {
    const parsed = JSON.parse(rawBody) as { error?: unknown };
    if (typeof parsed?.error === 'string') proxyMessage = parsed.error;
  } catch {
    // corps non JSON : message de repli
  }
  switch (status) {
    case 401:
      return new TtsError('auth', proxyMessage || 'Clé API serveur invalide ou manquante (401). Configurez la variable d’environnement du proxy dans son fichier .env.');
    case 403:
      return new TtsError('forbidden', proxyMessage || "Accès refusé (403) : vérifiez la facturation, les crédits et l'accès au modèle dans Mistral Studio.");
    case 404:
      return new TtsError('not_found', proxyMessage || 'Modèle ou voix introuvable (404).');
    case 429:
      return new TtsError('rate_limit', proxyMessage || 'Quota ou limite de débit atteint (429). Réessayez plus tard.');
    case 504:
      return new TtsError('timeout', proxyMessage || 'Délai de génération dépassé (504).');
    default:
      return new TtsError('generation', proxyMessage || `Erreur de génération audio (HTTP ${status}).`);
  }
}

export function ttsErrorMessage(error: unknown): string {
  if (error instanceof TtsError) return error.message;
  return 'Erreur audio inattendue.';
}

export interface GenerateSpeechOptions {
  signal?: AbortSignal;
}

/**
 * Génère un MP3 via le proxy local. Le frontend ne connaît ni la clé API ni
 * l'URL Mistral : il appelle seulement /api/tts avec { text, voiceId }.
 * Le signal d'annulation est transmis au fetch (AbortController).
 */
export async function generateSpeech(
  text: string,
  voiceId: string,
  options: GenerateSpeechOptions = {},
): Promise<Blob> {
  let response: Response;
  try {
    response = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voiceId }),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) {
      throw new TtsError('cancelled', 'Génération annulée.');
    }
    void error;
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
