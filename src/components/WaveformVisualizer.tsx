interface WaveformVisualizerProps {
  active: boolean;
}

/**
 * ANIMATION SIMULÉE — ce n'est PAS une analyse du signal audio réel :
 * speechSynthesis ne donne aucun accès au flux audio (impossible de brancher
 * un analyseur Web Audio dessus). Les barres sont animées en CSS, démarrées
 * par onstart et arrêtées par onend/onerror de la synthèse vocale.
 */
export default function WaveformVisualizer({ active }: WaveformVisualizerProps) {
  return (
    <div className="waveform-wrapper">
      <div className={`waveform ${active ? 'waveform-active' : ''}`} aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="waveform-bar" style={{ animationDelay: `${i * 0.12}s` }} />
        ))}
      </div>
      <span className="waveform-note">animation simulée</span>
    </div>
  );
}
