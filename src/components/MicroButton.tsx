import type { MicState } from '../services/speechRecognitionService';

interface MicroButtonProps {
  state: MicState;
  onStart: () => void;
  onStop: () => void;
}

/**
 * Bouton unique de dictée en mode continu : « 🎙️ Écouter » au repos,
 * « ⏹️ Arrêter » pendant l'écoute. Seul le clic sur « Arrêter » désactive
 * le mode continu (géré dans useDictation via shouldListenRef).
 */
export default function MicroButton({ state, onStart, onStop }: MicroButtonProps) {
  if (state === 'unsupported') {
    return (
      <div className="mic-wrapper">
        <button
          className="mic-button mic-unsupported"
          disabled
          title="La reconnaissance vocale n'est pas supportée par ce navigateur. Utilisez le mode texte."
        >
          🎙️
        </button>
        <span className="mic-label">Dictée non supportée — mode texte</span>
      </div>
    );
  }

  const isListening = state === 'listening';

  return (
    <div className="mic-wrapper">
      <button
        className={`mic-button mic-${state}`}
        onClick={isListening ? onStop : onStart}
        disabled={state === 'processing'}
        title={isListening ? 'Arrêter la dictée' : 'Démarrer la dictée en continu'}
        aria-label={isListening ? 'Arrêter la dictée' : 'Démarrer la dictée en continu'}
      >
        {isListening ? '⏹️' : '🎙️'}
      </button>
      <span className="mic-label">{isListening ? 'Arrêter' : state === 'error' ? 'Réessayer' : 'Écouter'}</span>
      {isListening && (
        <span className="mic-live">
          <span className="mic-live-dot" />
          Écoute continue active
        </span>
      )}
    </div>
  );
}
