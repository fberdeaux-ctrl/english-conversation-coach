import { getWordSpan } from '../services/speechSynthesisService';
import WaveformVisualizer from './WaveformVisualizer';

interface SubtitleBarProps {
  text: string;
  /** Position du caractère courant issue des événements boundary, ou null si absents/non fiables. */
  wordCharIndex: number | null;
  /** Pilote le visualiseur : true pendant la lecture (navigateur ou Mistral). */
  isAudioPlaying: boolean;
  analyser?: AnalyserNode | null;
  realSignal?: boolean;
  onStop: () => void;
}

/**
 * Sous-titre de la réponse en cours de lecture. La surbrillance mot par mot
 * n'est appliquée que si des événements boundary ont réellement été reçus ;
 * sinon le sous-titre complet reste affiché pendant toute la lecture.
 * Le parent ne rend ce composant que pendant une lecture en cours.
 */
export default function SubtitleBar({ text, wordCharIndex, isAudioPlaying, analyser = null, realSignal = false, onStop }: SubtitleBarProps) {
  const span = wordCharIndex !== null ? getWordSpan(text, wordCharIndex) : null;

  return (
    <div className="subtitle-bar" aria-live="polite">
      <WaveformVisualizer active={isAudioPlaying} analyser={analyser} realSignal={realSignal} />
      <p className="subtitle-text">
        {span ? (
          <>
            {text.slice(0, span.start)}
            <mark className="subtitle-word">{text.slice(span.start, span.end)}</mark>
            {text.slice(span.end)}
          </>
        ) : (
          text
        )}
      </p>
      <button className="button-secondary subtitle-stop" onClick={onStop}>
        Arrêter la lecture
      </button>
    </div>
  );
}
