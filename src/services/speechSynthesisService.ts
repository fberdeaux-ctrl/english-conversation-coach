import type { VoicePreference } from '../types';

/**
 * Service de synthèse vocale basé sur speechSynthesis (API native, gratuite).
 *
 * LIMITATION CONNUE : speechSynthesis ne donne AUCUN accès au signal audio.
 * Impossible donc d'alimenter un analyseur Web Audio réel : le visualiseur
 * d'onde de l'application est une ANIMATION SIMULÉE, pilotée par les
 * événements onstart/onend/onerror, pas une analyse du son réel.
 *
 * autre limitation : l'événement onboundary (position mot par mot) n'est pas
 * émis de façon fiable sur tous les navigateurs/OS. La surbrillance mot par
 * mot des sous-titres n'est activée que si ces événements arrivent réellement.
 */

export interface EnglishVoice {
  voiceURI: string;
  name: string;
  lang: string;
}

export function listEnglishVoices(): EnglishVoice[] {
  if (typeof speechSynthesis === 'undefined') return [];
  return speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith('en'))
    .map((v) => ({ voiceURI: v.voiceURI, name: v.name, lang: v.lang }));
}

/**
 * Choix de la voix par défaut : Microsoft Zira (voix féminine) si disponible,
 * sinon Google US English, sinon première voix anglaise. L'API ne garantit pas
 * le genre d'une voix : l'utilisateur doit écouter le test pour confirmer.
 */
export function pickDefaultVoice(voices: EnglishVoice[]): EnglishVoice | null {
  const byName = (needle: string) =>
    voices.find((v) => v.name.toLowerCase().includes(needle.toLowerCase()));
  return byName('zira') ?? byName('google us english') ?? voices[0] ?? null;
}

export interface SpeakHandlers {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
  onBoundary?: (charIndex: number) => void;
}

/** Lit un texte en anglais. Annule toute lecture précédente avant de démarrer. */
export function speakEnglish(
  text: string,
  options: { voice: VoicePreference | null; rate: number },
  handlers: SpeakHandlers,
): void {
  if (typeof speechSynthesis === 'undefined') {
    handlers.onError?.();
    return;
  }
  speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  const matched = options.voice
    ? voices.find((v) => v.voiceURI === options.voice?.voiceURI)
    : undefined;
  if (matched) {
    utterance.voice = matched;
    utterance.lang = matched.lang;
  } else {
    utterance.lang = 'en-US';
  }
  utterance.rate = options.rate;
  utterance.onstart = () => handlers.onStart?.();
  utterance.onend = () => handlers.onEnd?.();
  utterance.onerror = () => handlers.onError?.();
  utterance.onboundary = (event) => {
    if (typeof event.charIndex === 'number') {
      handlers.onBoundary?.(event.charIndex);
    }
  };
  speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (typeof speechSynthesis !== 'undefined') {
    speechSynthesis.cancel();
  }
}

/**
 * Retourne les bornes [start, end) du mot contenant charIndex, pour la
 * surbrillance mot par mot des sous-titres. Function pure, testable.
 */
export function getWordSpan(text: string, charIndex: number): { start: number; end: number } | null {
  if (charIndex < 0 || charIndex >= text.length) return null;
  const isWordChar = (c: string) => /[A-Za-z0-9']/.test(c);
  if (!isWordChar(text[charIndex])) return null;
  let start = charIndex;
  while (start > 0 && isWordChar(text[start - 1])) start--;
  let end = charIndex;
  while (end < text.length && isWordChar(text[end])) end++;
  return { start, end };
}
