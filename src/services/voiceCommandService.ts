/**
 * Détection de la commande vocale d'envoi (ex. « Stop ») dans la transcription.
 *
 * Règles anti-faux-déclencheurs :
 * - la commande n'est recherchée qu'à la FIN du texte final accumulé ;
 * - mot complet : elle doit être précédée du début du texte ou d'une espace,
 *   et suivie uniquement d'espaces ou de ponctuation finale ;
 * - casse ignorée, ponctuation finale tolérée (« stop. », « Stop! »…) ;
 * - jamais détectée dans les résultats intermédiaires (le hook ne l'appelle
 *   que lorsqu'un résultat final vient d'arriver).
 *
 * « Stop » reste un mot courant : un faux déclencheur est possible si vous
 * terminez une phrase par ce mot. La commande est configurable dans les
 * Réglages (ex. « Stop and send »).
 */

export interface VoiceCommandResult {
  detected: boolean;
  textWithoutCommand: string;
}

const TRAILING_PUNCTUATION = '[\\s.,!?;:\'"»””-]';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractVoiceCommand(finalText: string, command: string): VoiceCommandResult {
  const trimmedCommand = command.trim();
  if (!trimmedCommand || !finalText.trim()) {
    return { detected: false, textWithoutCommand: finalText };
  }
  const pattern = new RegExp(
    `(^|\\s)${escapeRegExp(trimmedCommand)}${TRAILING_PUNCTUATION}*$`,
    'i',
  );
  const match = finalText.match(pattern);
  if (!match || match.index === undefined) {
    return { detected: false, textWithoutCommand: finalText };
  }
  const cleaned = finalText
    .slice(0, match.index)
    .replace(new RegExp(`${TRAILING_PUNCTUATION}+$`), '')
    .trim();
  return { detected: true, textWithoutCommand: cleaned };
}
