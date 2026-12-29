/**
 * Service de reconnaissance vocale basé sur la Web Speech API.
 * Chrome/Edge desktop sont les cibles prioritaires ; l'API est préfixée
 * (webkitSpeechRecognition) selon les navigateurs. Aucun service payant :
 * on utilise uniquement l'API native du navigateur.
 */

export type MicState = 'inactive' | 'listening' | 'processing' | 'error' | 'unsupported';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionResultsLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultsLike;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
  message: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getConstructor(): SpeechRecognitionConstructor | null {
  const w = window as unknown as Record<string, unknown>;
  const ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as SpeechRecognitionConstructor | undefined;
  return ctor ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getConstructor() !== null;
}

export function createSpeechRecognition(): SpeechRecognitionLike | null {
  const Ctor = getConstructor();
  if (!Ctor) return null;
  const recognition = new Ctor();
  recognition.lang = 'en-US';
  // Mode continu : la session reste ouverte pendant les hésitations et les
  // pauses. Chrome peut malgré tout terminer la session (onend) après un
  // silence : le hook useDictation gère la relance automatique.
  recognition.continuous = true;
  recognition.interimResults = true;
  return recognition;
}

export interface TranscriptUpdate {
  finalText: string;
  interimText: string;
}

/**
 * Accumule la transcription d'une session de dictée, sans doublon ni perte :
 * - seuls les résultats à partir de resultIndex sont traités (les résultats
 *   déjà finalisés avant ne sont jamais recomptés) ;
 * - les résultats finaux sont concaténés au texte final déjà obtenu ;
 * - les résultats intermédiaires sont retournés séparément.
 * Function pure, testable unitairement.
 */
export function accumulateTranscript(
  previousFinal: string,
  results: SpeechRecognitionResultsLike,
  resultIndex: number,
): TranscriptUpdate {
  let finalText = previousFinal;
  let interimText = '';
  for (let i = resultIndex; i < results.length; i++) {
    const result = results[i];
    if (result.isFinal) {
      finalText += result[0].transcript;
    } else {
      interimText += result[0].transcript;
    }
  }
  return { finalText, interimText };
}

/** Traduit les codes d'erreur de la Web Speech API en messages clairs (FR). */
export function micErrorMessage(errorCode: string): string {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return "Micro refusé : autorisez l'accès au microphone dans les réglages de votre navigateur, puis réessayez.";
    case 'no-speech':
      return 'Aucune parole détectée. Parlez plus près du micro et réessayez.';
    case 'network':
      return 'Erreur réseau : la reconnaissance vocale de ce navigateur nécessite une connexion internet.';
    case 'audio-capture':
      return 'Aucun micro détecté. Vérifiez qu’un microphone est connecté.';
    case 'aborted':
      return '';
    default:
      return `Erreur de reconnaissance vocale (${errorCode}). Vous pouvez utiliser le mode texte.`;
  }
}
