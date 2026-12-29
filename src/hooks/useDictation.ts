import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createSpeechRecognition,
  isSpeechRecognitionSupported,
  micErrorMessage,
  type MicState,
  type SpeechRecognitionLike,
} from '../services/speechRecognitionService';

interface DictationHandlers {
  /** Appelé à chaque résultat (intermédiaire ou final) avec le texte cumulé de la dictée en cours. */
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (message: string) => void;
}

/**
 * Machine à états de la dictée : inactive | listening | processing | error | unsupported.
 * - Les résultats intermédiaires sont transmis au fur et à mesure (onTranscript).
 * - stop() demande le résultat final ; abort() annule sans résultat (cleanup).
 * - La reconnaissance est arrêtée proprement à la destruction du composant.
 */
export function useDictation(handlers: DictationHandlers) {
  const [micState, setMicState] = useState<MicState>(
    isSpeechRecognitionSupported() ? 'inactive' : 'unsupported',
  );
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const abort = useCallback(() => {
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    setMicState((s) => (s === 'unsupported' ? s : 'inactive'));
  }, []);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      recognitionRef.current = null;
    };
  }, []);

  const stop = useCallback(() => {
    if (recognitionRef.current && micState === 'listening') {
      setMicState('processing');
      recognitionRef.current.stop();
    }
  }, [micState]);

  const start = useCallback(() => {
    if (!isSpeechRecognitionSupported()) {
      setMicState('unsupported');
      return;
    }
    // Arrête proprement une éventuelle session précédente.
    recognitionRef.current?.abort();
    const recognition = createSpeechRecognition();
    if (!recognition) {
      setMicState('unsupported');
      return;
    }
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      let transcript = '';
      let isFinal = false;
      for (let i = 0; i < event.results.length; i++) {
        const result = event.results[i];
        transcript += result[0].transcript;
        if (result.isFinal) isFinal = true;
      }
      handlersRef.current.onTranscript(transcript, isFinal);
      if (isFinal) setMicState('processing');
    };

    recognition.onerror = (event) => {
      const message = micErrorMessage(event.error);
      recognitionRef.current = null;
      if (event.error === 'aborted') {
        setMicState('inactive');
        return;
      }
      setMicState('error');
      if (message) handlersRef.current.onError(message);
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setMicState((s) => (s === 'error' || s === 'unsupported' ? s : 'inactive'));
    };

    try {
      recognition.start();
      setMicState('listening');
    } catch {
      setMicState('error');
      handlersRef.current.onError("Impossible de démarrer la dictée. Réessayez ou utilisez le mode texte.");
    }
  }, []);

  const resetError = useCallback(() => {
    setMicState((s) => (s === 'error' ? 'inactive' : s));
  }, []);

  return { micState, start, stop, abort, resetError };
}
