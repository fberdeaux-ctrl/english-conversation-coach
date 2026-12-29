import { useCallback, useEffect, useRef, useState } from 'react';
import {
  accumulateTranscript,
  createSpeechRecognition,
  isSpeechRecognitionSupported,
  micErrorMessage,
  type MicState,
  type SpeechRecognitionLike,
} from '../services/speechRecognitionService';
import { extractVoiceCommand } from '../services/voiceCommandService';

interface DictationHandlers {
  /** Texte final cumulé de la session + texte intermédiaire courant, transmis séparément. */
  onTranscript: (finalText: string, interimText: string) => void;
  onError: (message: string) => void;
  /** Notice informative (ex. relance automatique après interruption navigateur). null pour effacer. */
  onNotice?: (message: string | null) => void;
  /** Commande vocale détectée dans un résultat final : texte nettoyé restant à envoyer. */
  onCommand?: (textWithoutCommand: string) => void;
}

interface DictationOptions {
  /** Commande vocale d'envoi (ex. « Stop », configurable dans les Réglages). */
  command: string;
}

const RESTART_DELAY_MS = 300;
const MAX_RESTARTS_IN_WINDOW = 5;
const RESTART_WINDOW_MS = 10_000;

/**
 * Dictée en mode continu.
 *
 * Mécanisme :
 * - shouldListenRef mémorise l'ININTENTION de l'utilisateur : true au clic
 *   « Écouter », false uniquement au clic « Arrêter » ou à la destruction
 *   du composant. Les pauses et les onend involontaires ne la touchent pas.
 * - Après un onend involontaire (silence, hésitation), la reconnaissance est
 *   relancée automatiquement après un court délai, avec garde-fous : un seul
 *   timer à la fois, une seule instance active (recognitionRef), et un
 *   coupe-circuit si les relances sont trop fréquentes (boucle trop rapide).
 * - Pas de relance après un arrêt volontaire, un micro refusé ou une erreur
 *   non récupérable (réseau, audio-capture…) : shouldListenRef passe à false.
 * - no-speech et aborted ne désactivent PAS le mode continu.
 * - La transcription finale est cumulée dans finalTranscriptRef et survit
 *   aux redémarrages ; l'intermédiaire est affiché séparément.
 */
export function useDictation(handlers: DictationHandlers, options: DictationOptions) {
  const [micState, setMicState] = useState<MicState>(
    isSpeechRecognitionSupported() ? 'inactive' : 'unsupported',
  );
  const shouldListenRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartTimesRef = useRef<number[]>([]);
  const sessionIdRef = useRef(0);
  const finalTranscriptRef = useRef('');
  const commandRef = useRef(options.command);
  commandRef.current = options.command;
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  const clearRestartTimer = useCallback(() => {
    if (restartTimerRef.current !== null) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  }, []);

  const startSession = useCallback((): boolean => {
    // Garde-fou : jamais deux instances actives en même temps.
    if (!shouldListenRef.current) return false;
    if (recognitionRef.current) return true; // instance déjà active
    const recognition = createSpeechRecognition();
    if (!recognition) {
      shouldListenRef.current = false;
      setMicState('unsupported');
      return false;
    }
    recognitionRef.current = recognition;
    const sessionId = ++sessionIdRef.current;

    recognition.onresult = (event) => {
      if (sessionId !== sessionIdRef.current) return;
      const update = accumulateTranscript(
        finalTranscriptRef.current,
        event.results,
        event.resultIndex,
      );
      finalTranscriptRef.current = update.finalText;
      handlersRef.current.onTranscript(update.finalText, update.interimText);
      handlersRef.current.onNotice?.(null);

      // Commande vocale : détectée UNIQUEMENT si un résultat final vient
      // d'arriver (jamais sur les résultats intermédiaires).
      let hasFinalResult = false;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          hasFinalResult = true;
          break;
        }
      }
      if (!hasFinalResult) return;
      const { detected, textWithoutCommand } = extractVoiceCommand(
        finalTranscriptRef.current,
        commandRef.current,
      );
      if (!detected) return;

      // Arrêt immédiat du micro AVANT toute autre action :
      // 1) l'intention d'écoute passe à false (block tout redémarrage) ;
      // 2) le timer de relance éventuel est annulé ;
      // 3) la session est invalidée (onend/onresult ultérieurs ignorés) ;
      // 4) la reconnaissance est abortée.
      shouldListenRef.current = false;
      clearRestartTimer();
      sessionIdRef.current++;
      const current = recognitionRef.current;
      recognitionRef.current = null;
      if (current) {
        try {
          current.abort();
        } catch {
          // Instance déjà libérée.
        }
      }
      setMicState('inactive');
      handlersRef.current.onNotice?.(null);
      handlersRef.current.onCommand?.(textWithoutCommand);
    };

    recognition.onerror = (event) => {
      if (sessionId !== sessionIdRef.current) return;
      const code = event.error;
      if (code === 'aborted' || code === 'no-speech') {
        // Non fatal : onend suivra et décidera d'une éventuelle relance.
        // no-speech ne désactive jamais le mode continu.
        return;
      }
      // Toute autre erreur (micro refusé, réseau, audio-capture…) est traitée
      // comme non récupérable : sortie du mode continu, sans redémarrage.
      shouldListenRef.current = false;
      clearRestartTimer();
      sessionIdRef.current++;
      recognitionRef.current = null;
      setMicState('error');
      handlersRef.current.onError(micErrorMessage(code));
    };

    recognition.onend = () => {
      if (sessionId !== sessionIdRef.current) return;
      recognitionRef.current = null;
      if (!shouldListenRef.current) {
        setMicState((s) => (s === 'error' || s === 'unsupported' ? s : 'inactive'));
        return;
      }
      // Arrêt involontaire (silence, hésitation) : relance automatique.
      const now = Date.now();
      restartTimesRef.current = restartTimesRef.current.filter((t) => now - t < RESTART_WINDOW_MS);
      restartTimesRef.current.push(now);
      if (restartTimesRef.current.length > MAX_RESTARTS_IN_WINDOW) {
        // Coupe-circuit anti-boucle : trop de relances en peu de temps.
        shouldListenRef.current = false;
        setMicState('error');
        handlersRef.current.onError(
          'La reconnaissance est interrompue plusieurs fois de suite. Cliquez sur « Écouter » pour réessayer, ou utilisez le mode texte.',
        );
        return;
      }
      handlersRef.current.onNotice?.(
        'Écoute interrompue par le navigateur (pause ou silence) — relance automatique…',
      );
      clearRestartTimer();
      restartTimerRef.current = setTimeout(() => {
        restartTimerRef.current = null;
        if (!shouldListenRef.current || recognitionRef.current) return;
        startSession();
      }, RESTART_DELAY_MS);
    };

    try {
      recognition.start();
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'InvalidStateError') {
        // Instance déjà démarrée : on la conserve, pas de double instance.
        return true;
      }
      recognitionRef.current = null;
      shouldListenRef.current = false;
      setMicState('error');
      handlersRef.current.onError(
        'Impossible de démarrer la dictée. Réessayez ou utilisez le mode texte.',
      );
      return false;
    }
  }, [clearRestartTimer]);

  const start = useCallback(() => {
    if (!isSpeechRecognitionSupported()) {
      setMicState('unsupported');
      return;
    }
    shouldListenRef.current = true;
    finalTranscriptRef.current = '';
    restartTimesRef.current = [];
    setMicState('listening');
    handlersRef.current.onNotice?.(null);
    startSession();
  }, [startSession]);

  const stop = useCallback(() => {
    // Arrêt volontaire : interdit tout redémarrage ultérieur.
    shouldListenRef.current = false;
    clearRestartTimer();
    const recognition = recognitionRef.current;
    setMicState('inactive');
    handlersRef.current.onNotice?.(null);
    if (recognition) {
      try {
        // stop() laisse arriver le dernier résultat final éventuel ;
        // onend ne relancera pas (shouldListenRef est false).
        recognition.stop();
      } catch {
        recognitionRef.current = null;
      }
    }
  }, [clearRestartTimer]);

  const abort = useCallback(() => {
    shouldListenRef.current = false;
    clearRestartTimer();
    sessionIdRef.current++;
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      try {
        recognition.abort();
      } catch {
        // Instance déjà libérée.
      }
    }
    setMicState((s) => (s === 'unsupported' ? s : 'inactive'));
    handlersRef.current.onNotice?.(null);
  }, [clearRestartTimer]);

  /**
   * Suspension TEMPORAIRE du micro (tour de l'IA : génération + lecture).
   * Contrairement à stop() (arrêt volontaire), elle ne préjuge pas de la
   * reprise : c'est l'appelant qui décidera de rappeler resume() selon sa
   * politique. Efface la transcription en cours pour que le prochain tour
   * reparte de zéro (pas de duplication dans le nouveau message).
   */
  const suspend = useCallback(() => {
    shouldListenRef.current = false;
    clearRestartTimer();
    sessionIdRef.current++;
    const current = recognitionRef.current;
    recognitionRef.current = null;
    if (current) {
      try {
        current.abort();
      } catch {
        // Instance déjà libérée.
      }
    }
    finalTranscriptRef.current = '';
    setMicState((s) => (s === 'unsupported' ? s : 'inactive'));
    handlersRef.current.onNotice?.(null);
  }, [clearRestartTimer]);

  /**
   * Reprise du micro pour un nouveau tour. Réactive shouldListenRef uniquement
   * quand l'appelant l'autorise. Retourne false si le démarrage échoue
   * synchroniquement (ex. navigateur refusant la reprise sans geste
   * utilisateur) : l'appelant affiche alors le bouton « Reprendre le micro »
   * sans boucle de tentatives.
   */
  const resume = useCallback((): boolean => {
    if (!isSpeechRecognitionSupported()) {
      setMicState('unsupported');
      return false;
    }
    if (shouldListenRef.current && recognitionRef.current) return true; // déjà en écoute
    shouldListenRef.current = true;
    finalTranscriptRef.current = '';
    restartTimesRef.current = [];
    setMicState('listening');
    handlersRef.current.onNotice?.(null);
    return startSession();
  }, [startSession]);

  // Libération complète à la destruction du composant (changement d'écran…).
  useEffect(() => {
    return () => {
      shouldListenRef.current = false;
      clearRestartTimer();
      sessionIdRef.current++;
      const recognition = recognitionRef.current;
      recognitionRef.current = null;
      if (recognition) {
        try {
          recognition.abort();
        } catch {
          // Instance déjà libérée.
        }
      }
    };
  }, [clearRestartTimer]);

  const resetError = useCallback(() => {
    setMicState((s) => (s === 'error' ? 'inactive' : s));
  }, []);

  return { micState, start, stop, abort, suspend, resume, resetError };
}
