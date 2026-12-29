import type { TtsProvider, VoicePreference } from '../types';
import { generateSpeech, TtsError, ttsErrorMessage } from './mistralTtsService';
import { AudioPlayer } from './audioPlayer';
import { speakEnglish, stopSpeaking } from './speechSynthesisService';
import { sanitizeTextForSpeech, splitIntoSegments } from './speechText';

/**
 * Service audio central : UN point d'entrée pour vocaliser une réponse.
 *
 * - provider « browser » : speechSynthesis (voix système, événements boundary) ;
 * - provider « voxtral » : MP3 via /api/tts puis HTMLAudioElement + Web Audio.
 *   Les réponses longues sont découpées en segments enchaînés dans l'ordre,
 *   sans troncature silencieuse.
 * - En cas d'erreur réseau, timeout, quota ou réponse invalide du provider
 *   voxtral : message DISCRET puis repli AUTOMATIQUE sur speechSynthesis pour
 *   le texte restant. Pas de boucle de nouvelles tentatives.
 * - Annulation (signal AbortSignal) ou requête dépassée (isCurrent faux) :
 *   arrêt immédiat, sans repli et sans erreur affichée.
 *
 * Les dépendances sont injectables pour les tests (fetch, player, TTS navigateur
 * simulés). La clé API n'existe pas dans ce module : elle reste au proxy.
 */

export interface SpeakHandlers {
  onGenerating?: () => void;
  onPlay?: (analyser: AnalyserNode | null) => void;
  /** Fin NATURELLE de toute la lecture (tous segments). */
  onEnded?: () => void;
  onError?: (message: string) => void;
  /** Message discret, ex. repli automatique vers la voix du navigateur. */
  onNotice?: (message: string) => void;
  /** Uniquement provider browser (événements boundary de speechSynthesis). */
  onBoundary?: (charIndex: number) => void;
}

export interface SpeakOptions {
  provider: TtsProvider;
  browserVoice: VoicePreference | null;
  speechRate: number;
  voxtralVoiceId: string;
  signal: AbortSignal;
  isCurrent: () => boolean;
  handlers: SpeakHandlers;
}

export interface BrowserSpeakHandlers {
  onStart?: () => void;
  onEnd?: () => void;
  onError?: () => void;
  onBoundary?: (charIndex: number) => void;
}

export interface SpeakDeps {
  generate: (text: string, voiceId: string, options: { signal?: AbortSignal }) => Promise<Blob>;
  createPlayer: () => AudioPlayer;
  browserSpeak: (
    text: string,
    options: { voice: VoicePreference | null; rate: number },
    handlers: BrowserSpeakHandlers,
  ) => void;
  browserStop: () => void;
}

export const defaultSpeakDeps: SpeakDeps = {
  generate: generateSpeech,
  createPlayer: () => new AudioPlayer(),
  browserSpeak: speakEnglish,
  browserStop: stopSpeaking,
};

type SegmentResult = 'ended' | 'stopped' | 'error';

/** Joue un segment et résout sur fin naturelle, stop ou erreur. */
function playSegment(player: AudioPlayer, blob: Blob, options: SpeakOptions): Promise<SegmentResult> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (result: SegmentResult) => {
      if (settled) return;
      settled = true;
      options.signal.removeEventListener('abort', onAbort);
      resolve(result);
    };
    const onAbort = () => {
      player.stop();
      done('stopped');
    };
    options.signal.addEventListener('abort', onAbort, { once: true });
    void player.play(blob, {
      onPlay: () => {
        if (!settled) options.handlers.onPlay?.(player.getAnalyser());
      },
      onEnded: () => done('ended'),
      onError: () => done('error'),
    });
    if (options.signal.aborted) onAbort();
  });
}

/** Provider navigateur : speechSynthesis, avec annulation et fin naturelle. */
function speakBrowser(text: string, options: SpeakOptions, deps: SpeakDeps): Promise<void> {
  return new Promise((resolve) => {
    if (options.signal.aborted || !options.isCurrent()) {
      resolve();
      return;
    }
    let finished = false;
    const finish = (natural: boolean) => {
      if (finished) return;
      finished = true;
      options.signal.removeEventListener('abort', onAbort);
      if (natural) options.handlers.onEnded?.();
      resolve();
    };
    const onAbort = () => {
      deps.browserStop();
      finish(false);
    };
    options.signal.addEventListener('abort', onAbort, { once: true });
    deps.browserSpeak(
      text,
      { voice: options.browserVoice, rate: options.speechRate },
      {
        onStart: () => {
          if (!finished) options.handlers.onPlay?.(null);
        },
        onEnd: () => finish(true),
        onError: () => {
          if (finished) return;
          finish(false);
          options.handlers.onError?.('La lecture audio a échoué.');
        },
        onBoundary: (charIndex) => {
          if (!finished) options.handlers.onBoundary?.(charIndex);
        },
      },
    );
    if (options.signal.aborted) onAbort();
  });
}

export async function speakText(
  rawText: string,
  options: SpeakOptions,
  deps: SpeakDeps = defaultSpeakDeps,
): Promise<void> {
  const text = sanitizeTextForSpeech(rawText);
  if (!text || options.signal.aborted || !options.isCurrent()) return;

  if (options.provider === 'browser') {
    await speakBrowser(text, options, deps);
    return;
  }

  // Provider voxtral : segments enchaînés dans l'ordre, repli discret sur
  // speechSynthesis en cas d'erreur (réseau, timeout, quota, réponse invalide).
  const segments = splitIntoSegments(text);
  const player = deps.createPlayer();
  let segmentIndex = 0;

  try {
    for (; segmentIndex < segments.length; segmentIndex++) {
      if (options.signal.aborted || !options.isCurrent()) {
        player.stop();
        return;
      }
      if (segmentIndex === 0) options.handlers.onGenerating?.();
      const blob = await deps.generate(segments[segmentIndex], options.voxtralVoiceId, {
        signal: options.signal,
      });
      if (options.signal.aborted || !options.isCurrent()) {
        player.stop();
        return;
      }
      const result = await playSegment(player, blob, options);
      if (result === 'stopped') return;
      if (result === 'error') {
        throw new TtsError('generation', 'Lecture du audio généré impossible.');
      }
    }
    options.handlers.onEnded?.();
  } catch (error) {
    player.stop();
    if (options.signal.aborted || !options.isCurrent()) return; // annulation volontaire : silence
    const remaining = segments.slice(segmentIndex).join(' ') || text;
    options.handlers.onNotice?.(
      `${ttsErrorMessage(error)} Retour automatique à la voix du navigateur.`,
    );
    await speakBrowser(remaining, options, deps);
  }
}
