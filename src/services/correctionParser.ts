import type { Correction } from '../types';

export interface ParsedReply {
  reply: string;
  correction: Correction | null;
  correctionUnavailable: boolean;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function readCorrection(obj: Record<string, unknown>): Correction | null {
  const { original, corrected, explanation_fr } = obj;
  if (
    isNonEmptyString(original) &&
    isNonEmptyString(corrected) &&
    isNonEmptyString(explanation_fr)
  ) {
    return {
      original: original.trim(),
      corrected: corrected.trim(),
      explanationFr: explanation_fr.trim(),
    };
  }
  return null;
}

/**
 * Parse la reponse structuree de l'API. En cas de JSON invalide ou incomplet,
 * la reponse conversationnelle reste exploitable et la correction est
 * signalee comme indisponible (correctionUnavailable = true).
 */
export function parseStructuredReply(raw: string): ParsedReply {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { reply: raw.trim(), correction: null, correctionUnavailable: true };
  }
  if (typeof data !== 'object' || data === null) {
    return { reply: raw.trim(), correction: null, correctionUnavailable: true };
  }
  const obj = data as Record<string, unknown>;
  const reply = isNonEmptyString(obj.reply) ? obj.reply.trim() : raw.trim();

  if (obj.hasError !== true) {
    return { reply, correction: null, correctionUnavailable: false };
  }
  const correction = readCorrection(obj);
  if (correction) {
    return { reply, correction, correctionUnavailable: false };
  }
  return { reply, correction: null, correctionUnavailable: true };
}

/**
 * Parse la reponse d'un appel de redemande de correction (schema sans "reply").
 * Retourne null si la correction est absente ou illisible.
 */
export function parseCorrectionOnly(raw: string): Correction | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null) {
    return null;
  }
  const obj = data as Record<string, unknown>;
  if (obj.hasError !== true) {
    return null;
  }
  return readCorrection(obj);
}
