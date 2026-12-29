/**
 * Lecteur audio pour les fichiers générés par Mistral Voxtral.
 * Utilise HTMLAudioElement + Web Audio (AnalyserNode) — PAS speechSynthesis.
 *
 * Garanties :
 * - un seul audio à la fois : play() arrête le précédent ;
 * - les URLs objet sont révoquées (stop/cleanup) pour éviter les fuites ;
 * - onended ne se déclenche qu'à la fin NATURELLE : stop() neutralise les
 *   handlers avant de mettre en pause, donc un arrêt manuel ne peut pas
 *   être confondu avec une fin naturelle (important pour la reprise du micro) ;
 * - le graphe Web Audio alimente un AnalyserNode pour le visualiseur réel.
 *
 * Limite connue : la lecture automatique peut être bloquée par la politique
 * d'autoplay du navigateur si aucun geste utilisateur récent n'a eu lieu ;
 * l'erreur NotAllowedError est alors remontée clairement à l'appelant.
 */

export interface AudioPlayerHandlers {
  onPlay?: () => void;
  /** Fin NATURELLE de l'audio uniquement. */
  onEnded?: () => void;
  onError?: (message: string) => void;
}

export class AudioPlayer {
  private audio: HTMLAudioElement | null = null;
  private objectUrl: string | null = null;
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaElementAudioSourceNode | null = null;

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  private ensureGraph(audio: HTMLAudioElement): void {
    if (!this.context) {
      this.context = new AudioContext();
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.75;
    }
    const context = this.context;
    const analyser = this.analyser;
    if (!context || !analyser) return;
    if (context.state === 'suspended') {
      void context.resume();
    }
    this.source = context.createMediaElementSource(audio);
    this.source.connect(analyser);
    analyser.connect(context.destination);
  }

  async play(blob: Blob, handlers: AudioPlayerHandlers): Promise<void> {
    this.stop();
    this.objectUrl = URL.createObjectURL(blob);
    const audio = new Audio(this.objectUrl);
    this.audio = audio;

    try {
      this.ensureGraph(audio);
    } catch {
      // Web Audio indisponible : la lecture simple fonctionne quand même,
      // le visualiseur restera en mode simulé.
    }

    audio.onplay = () => handlers.onPlay?.();
    audio.onended = () => {
      this.cleanupElement();
      handlers.onEnded?.();
    };
    audio.onerror = () => {
      this.cleanupElement();
      handlers.onError?.('Erreur de lecture du fichier audio généré.');
    };

    try {
      await audio.play();
    } catch (e) {
      this.cleanupElement();
      const blocked = e instanceof DOMException && e.name === 'NotAllowedError';
      handlers.onError?.(
        blocked
          ? "Lecture bloquée par le navigateur (geste utilisateur requis). Cliquez dans la page puis réessayez."
          : 'Impossible de lire le audio généré.',
      );
    }
  }

  /** Arrêt immédiat : neutralise les handlers AVANT la pause (pas de faux « ended »). */
  stop(): void {
    if (this.audio) {
      this.audio.onplay = null;
      this.audio.onended = null;
      this.audio.onerror = null;
      this.audio.pause();
    }
    this.cleanupElement();
  }

  private cleanupElement(): void {
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // déjà déconnecté
      }
      this.source = null;
    }
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio = null;
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
  }

  dispose(): void {
    this.stop();
    if (this.context) {
      void this.context.close();
      this.context = null;
      this.analyser = null;
    }
  }
}
