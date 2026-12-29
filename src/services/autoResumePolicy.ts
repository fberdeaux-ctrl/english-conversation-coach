/**
 * Politique de reprise automatique du micro après la réponse de l'IA.
 * Fonction pure et testable : chaque condition d'interdiction y est explicite.
 *
 * La reprise n'a lieu QUE si toutes les conditions sont réunies :
 * - le réglage « Reprendre automatiquement le micro » est activé ;
 * - le flux conversation vocale était actif avant l'envoi (micro allumé) ;
 * - le composant est toujours monté (pas de changement d'écran) ;
 * - la page est visible (pas en arrière-plan) ;
 * - la réponse concernée est bien la plus récente (identifiant à jour) ;
 * - on est toujours dans le tour de l'IA (waitingForAI ou aiSpeaking).
 */

export interface AutoResumeContext {
  settingEnabled: boolean;
  voiceFlowActive: boolean;
  mounted: boolean;
  pageVisible: boolean;
  responseIdCurrent: boolean;
  inTurn: boolean;
}

export function canAutoResume(context: AutoResumeContext): boolean {
  return (
    context.settingEnabled &&
    context.voiceFlowActive &&
    context.mounted &&
    context.pageVisible &&
    context.responseIdCurrent &&
    context.inTurn
  );
}
