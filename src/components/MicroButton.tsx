import type { MicState } from '../services/speechRecognitionService';

interface MicroButtonProps {
  state: MicState;
  onStart: () => void;
  onStop: () => void;
}

const STATE_LABELS: Record<MicState, string> = {
  inactive: 'Dicter',
  listening: 'Écoute… (cliquer pour terminer)',
  processing: 'Traitement…',
  error: 'Erreur micro',
  unsupported: 'Dictée non disponible',
};

export default function MicroButton({ state, onStart, onStop }: MicroButtonProps) {
  if (state === 'unsupported') {
    return (
      <div className="mic-wrapper">
        <button className="mic-button mic-unsupported" disabled title="La reconnaissance vocale n'est pas supportée par ce navigateur. Utilisez le mode texte.">
          🎙️
        </button>
        <span className="mic-label">Dictée non supportée — mode texte</span>
      </div>
    );
  }

  const isListening = state === 'listening';
  const isBusy = state === 'processing';

  return (
    <div className="mic-wrapper">
      <button
        className={`mic-button mic-${state}`}
        onClick={isListening ? onStop : onStart}
        disabled={isBusy}
        title={STATE_LABELS[state]}
        aria-label={STATE_LABELS[state]}
      >
        {isListening ? '⏹' : isBusy ? '⏳' : '🎙️'}
      </button>
      <span className="mic-label">{STATE_LABELS[state]}</span>
    </div>
  );
}
