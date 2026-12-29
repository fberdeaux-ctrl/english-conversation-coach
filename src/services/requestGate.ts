/**
 * Garde anti-désordre pour les requêtes audio : chaque nouvelle action
 * (envoi, stop, changement d'écran) invalide les précédentes. Une réponse
 * audio arrivée en retard ne doit jamais démarrer après une action plus récente.
 * Pur et testable unitairement.
 */
export class LatestRequestGate {
  private current = 0;

  /** Ouvre une nouvelle requête et retourne son identifiant. */
  begin(): number {
    this.current += 1;
    return this.current;
  }

  /** Invalide toutes les requêtes en cours (stop, changement d'écran…). */
  invalidate(): void {
    this.current += 1;
  }

  isCurrent(id: number): boolean {
    return id === this.current;
  }

  get currentId(): number {
    return this.current;
  }
}
