import type { Correction } from '../types';

interface CorrectionCardProps {
  correction?: Correction;
  unavailable?: boolean;
  onRetry?: () => void;
  retrying?: boolean;
}

export default function CorrectionCard({ correction, unavailable, onRetry, retrying }: CorrectionCardProps) {
  if (correction) {
    return (
      <div className="correction-card">
        <div className="correction-card-title">Correction</div>
        <p className="correction-original">{correction.original}</p>
        <p className="correction-corrected">{correction.corrected}</p>
        <p className="correction-explanation">{correction.explanationFr}</p>
      </div>
    );
  }
  if (unavailable) {
    return (
      <div className="correction-card correction-card-unavailable">
        <div className="correction-card-title">Correction indisponible</div>
        <p>La correction n'a pas pu être générée pour ce message. La conversation continue normalement.</p>
        {onRetry && (
          <button className="button-secondary" onClick={onRetry} disabled={retrying}>
            {retrying ? 'Redemande en cours…' : 'Redemander la correction'}
          </button>
        )}
      </div>
    );
  }
  return null;
}
