import type { MicState } from '../services/speechRecognitionService';

interface MicroButtonProps {
  state: MicState;
  onStart: () => void;
  onStop: () => void;
  /** Force l'affichage « Arrêter » pendant les tours de l'IA : le bouton reste accessible. */
  forceStop?: boolean;
}

/**
 * Bouton unique de dictée en mode continu : « 🎙️ Écouter » au repos,
 * « ⏹️ Arrêter » pendant l'écoute. Seul le clic sur « Arrêter » désactive
 * le mode continu (géré dans useDictation via shouldListenRef).
 */
export default function MicroButton({ state, onStart, onStop, forceStop = false }: MicroButtonProps) {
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

  const showStop = state === 'listening' || forceStop;
  const visualState = forceStop && state !== 'listening' ? 'listening' : state;

  return (
    <div className="mic-wrapper">
      <button
        className={`mic-button mic-${visualState}`}
        onClick={showStop ? onStop : onStart}
        disabled={state === 'processing'}
        title={showStop ? 'Arrêter la dictée' : 'Démarrer la dictée en continu'}
        aria-label={showStop ? 'Arrêter la dictée' : 'Démarrer la dictée en continu'}
      >
        {showStop ? '⏹️' : '🎙️'}
      </button>
      <span className="mic-label">{showStop ? 'Arrêter' : state === 'error' ? 'Réessayer' : 'Écouter'}</span>
      {state === 'listening' && (
        <span className="mic-live">
          <span className="mic-live-dot" />
          Écoute continue active
        </span>
      )}
    </div>
  );
}
