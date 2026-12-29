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

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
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
  recognition.interimResults = true;
  recognition.continuous = false;
  return recognition;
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
