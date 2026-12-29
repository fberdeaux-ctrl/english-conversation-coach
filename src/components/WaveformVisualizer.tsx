import { useEffect, useRef } from 'react';

interface WaveformVisualizerProps {
  active: boolean;
  /** AnalyserNode du lecteur Mistral : si fourni avec realSignal, les barres suivent le VRAI signal. */
  analyser?: AnalyserNode | null;
  realSignal?: boolean;
}

const BAR_COUNT = 5;

/**
 * Visualiseur d'onde à deux modes :
 * - SIGNAL RÉEL (fourni Mistral Voxtral) : les hauteurs de barres sont calculées
 *   à chaque frame depuis un AnalyserNode (Web Audio) branché sur l'audio en
 *   cours de lecture. C'est une vraie analyse du signal.
 * - SIMULÉ (speechSynthesis navigateur, ou Web Audio indisponible) : animation
 *   CSS décorative, car speechSynthesis ne donne aucun accès au signal audio.
 * Le mode actif est TOUJOURS étiqueté sous l'animation.
 */
export default function WaveformVisualizer({ active, analyser = null, realSignal = false }: WaveformVisualizerProps) {
  const barsRef = useRef<(HTMLSpanElement | null)[]>([]);
  const useRealSignal = Boolean(active && realSignal && analyser);

  useEffect(() => {
    if (!useRealSignal || !analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    let frame = 0;
    const tick = () => {
      analyser.getByteFrequencyData(data);
      const bandSize = Math.floor(data.length / BAR_COUNT) || 1;
      for (let i = 0; i < BAR_COUNT; i++) {
        let sum = 0;
        for (let j = 0; j < bandSize; j++) sum += data[i * bandSize + j] ?? 0;
        const average = sum / bandSize / 255;
        const bar = barsRef.current[i];
        if (bar) bar.style.height = `${5 + average * 23}px`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [useRealSignal, analyser]);

  useEffect(() => {
    if (useRealSignal) return;
    for (const bar of barsRef.current) {
      if (bar) bar.style.height = '';
    }
  }, [useRealSignal]);

  return (
    <div className="waveform-wrapper">
      <div className={`waveform ${active && !useRealSignal ? 'waveform-active' : ''}`} aria-hidden="true">
        {Array.from({ length: BAR_COUNT }, (_, i) => (
          <span
            key={i}
            ref={(el) => {
              barsRef.current[i] = el;
            }}
            className="waveform-bar"
            style={{ animationDelay: `${i * 0.12}s` }}
          />
        ))}
      </div>
      <span className="waveform-note">
        {useRealSignal ? 'signal audio réel (Web Audio)' : 'animation simulée'}
      </span>
    </div>
  );
}
