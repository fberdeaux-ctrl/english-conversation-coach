import { describe, expect, it } from 'vitest';
import { parseCorrectionOnly, parseStructuredReply } from '../correctionParser';

describe('parseStructuredReply', () => {
  it('extrait reply et correction quand hasError est true', () => {
    const raw = JSON.stringify({
      reply: 'Nice! What did you eat?',
      hasError: true,
      original: 'Yesterday I go to the restaurant.',
      corrected: 'Yesterday I went to the restaurant.',
      explanation_fr: "Le passé simple 'went' est requis.",
    });
    const parsed = parseStructuredReply(raw);
    expect(parsed.reply).toBe('Nice! What did you eat?');
    expect(parsed.correctionUnavailable).toBe(false);
    expect(parsed.correction).toEqual({
      original: 'Yesterday I go to the restaurant.',
      corrected: 'Yesterday I went to the restaurant.',
      explanationFr: "Le passé simple 'went' est requis.",
    });
  });

  it('retourne sans correction quand hasError est false', () => {
    const raw = JSON.stringify({
      reply: 'That sounds lovely!',
      hasError: false,
      original: '',
      corrected: '',
      explanation_fr: '',
    });
    const parsed = parseStructuredReply(raw);
    expect(parsed.reply).toBe('That sounds lovely!');
    expect(parsed.correction).toBeNull();
    expect(parsed.correctionUnavailable).toBe(false);
  });

  it('garde la reply et signale la correction indisponible si le JSON est invalide', () => {
    const parsed = parseStructuredReply('This is not JSON at all');
    expect(parsed.reply).toBe('This is not JSON at all');
    expect(parsed.correction).toBeNull();
    expect(parsed.correctionUnavailable).toBe(true);
  });

  it('garde la reply et signale la correction indisponible si les champs sont incomplets', () => {
    const raw = JSON.stringify({
      reply: 'Tell me more!',
      hasError: true,
      original: 'I goed there.',
      corrected: '',
      explanation_fr: '',
    });
    const parsed = parseStructuredReply(raw);
    expect(parsed.reply).toBe('Tell me more!');
    expect(parsed.correction).toBeNull();
    expect(parsed.correctionUnavailable).toBe(true);
  });

  it('utilise le texte brut comme reply si le champ reply est absent', () => {
    const raw = JSON.stringify({ hasError: false });
    const parsed = parseStructuredReply(raw);
    expect(parsed.reply).toBe(raw);
    expect(parsed.correctionUnavailable).toBe(false);
  });
});

describe('parseCorrectionOnly', () => {
  it('extrait une correction valide', () => {
    const raw = JSON.stringify({
      hasError: true,
      original: 'I goed there.',
      corrected: 'I went there.',
      explanation_fr: "'Go' a un passé irrégulier : 'went'.",
    });
    expect(parseCorrectionOnly(raw)).toEqual({
      original: 'I goed there.',
      corrected: 'I went there.',
      explanationFr: "'Go' a un passé irrégulier : 'went'.",
    });
  });

  it('retourne null si le JSON est invalide', () => {
    expect(parseCorrectionOnly('not json')).toBeNull();
  });

  it('retourne null si hasError est false', () => {
    expect(parseCorrectionOnly(JSON.stringify({ hasError: false }))).toBeNull();
  });

  it('retourne null si les champs sont incomplets', () => {
    expect(
      parseCorrectionOnly(JSON.stringify({ hasError: true, original: 'x', corrected: '', explanation_fr: '' })),
    ).toBeNull();
  });
});
