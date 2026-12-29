import type { Message } from '../types';

/**
 * Préparation du texte avant synthèse vocale. Fonctions pures, testées.
 *
 * Règles :
 * - on ne vocalise QUE le texte anglais de la réponse assistant prévue pour
 *   être lue (getSpeakableText) : jamais les corrections pédagogiques, les
 *   explications en français, les libellés, les thèmes, l'historique ou la
 *   transcription de l'utilisateur ;
 * - nettoyage : Markdown, HTML, emojis et blocs de code retirés, espaces
 *   normalisés, ponctuation utile conservée ;
 * - aucune troncature silencieuse : les réponses longues sont découpées en
 *   segments (phrases puis mots) qui seront enchaînés dans l'ordre.
 */

export function sanitizeTextForSpeech(input: string): string {
  let text = input;
  text = text.replace(/```[\s\S]*?```/g, ' '); // blocs de code
  text = text.replace(/`([^`]+)`/g, '$1'); // code inline : on garde le texte
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' '); // images Markdown
  text = text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'); // liens Markdown : on garde le libellé
  text = text.replace(/<[^>]+>/g, ' '); // balises HTML
  text = text.replace(/[*_#>|~]/g, ''); // marqueurs Markdown restants (gras, titres, citations)
  text = text.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}]/gu, ''); // emojis et pictogrammes
  text = text.replace(/\s+/g, ' ').trim(); // espaces normalisés
  return text;
}

/**
 * Découpe un texte long en segments ordonnés de au plus maxChars, sans rien
 * tronquer : d'abord par phrases (ponctuation conservée), puis par mots pour
 * les phrases elles-mêmes trop longues.
 */
export function splitIntoSegments(text: string, maxChars = 1200): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const sentences = clean.match(/[^.!?…]+[.!?…]+["'»”]?(?:\s+|$)|[^.!?…]+$/g) ?? [clean];
  const segments: string[] = [];
  let current = '';

  const pushWord = (word: string) => {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxChars && current) {
      segments.push(current);
      current = word;
    } else {
      current = candidate;
    }
  };

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if (sentence.length > maxChars) {
      for (const word of sentence.split(/\s+/)) pushWord(word);
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxChars && current) {
      segments.push(current);
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current.trim()) segments.push(current.trim());
  return segments;
}

/**
 * Texte vocalisable d'un message : uniquement le contenu d'une réponse
 * ASSISTANT, nettoyé. Les corrections (champ séparé) ne sont jamais lues ici.
 */
export function getSpeakableText(message: Pick<Message, 'role' | 'content'>): string | null {
  if (message.role !== 'assistant') return null;
  const clean = sanitizeTextForSpeech(message.content);
  return clean.length > 0 ? clean : null;
}
