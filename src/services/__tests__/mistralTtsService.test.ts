import { describe, expect, it } from 'vitest';
import {
  MISTRAL_VOICES,
  TtsError,
  ttsErrorFromStatus,
  ttsErrorMessage,
} from '../mistralTtsService';

describe('catalogue des voix Mistral', () => {
  it('contient les trois voix documentées avec leurs identifiants exacts', () => {
    const ids = MISTRAL_VOICES.map((v) => v.id);
    expect(ids).toContain('voice_478'); // Sheila
    expect(ids).toContain('voice_447'); // Margaret
    expect(ids).toContain('voice_1787'); // Mary
    expect(MISTRAL_VOICES.find((v) => v.id === 'voice_478')?.name).toBe('Sheila');
    expect(MISTRAL_VOICES.find((v) => v.id === 'voice_1787')?.accent).toContain('britannique');
  });
});

describe('ttsErrorFromStatus', () => {
  it('privilégie le message français fourni par le proxy', () => {
    const error = ttsErrorFromStatus(401, JSON.stringify({ error: 'Message du proxy.' }));
    expect(error.kind).toBe('auth');
    expect(error.message).toBe('Message du proxy.');
  });

  it('utilise un message de repli si le corps est vide ou invalide', () => {
    expect(ttsErrorFromStatus(403, '').kind).toBe('forbidden');
    expect(ttsErrorFromStatus(403, 'not json').message).toContain('403');
    expect(ttsErrorFromStatus(404, '').kind).toBe('not_found');
    expect(ttsErrorFromStatus(429, '').kind).toBe('rate_limit');
  });

  it('mappe les erreurs serveur en erreur de génération', () => {
    const error = ttsErrorFromStatus(500, JSON.stringify({ error: 'Erreur interne.' }));
    expect(error.kind).toBe('generation');
    expect(error.message).toBe('Erreur interne.');
    expect(ttsErrorFromStatus(502, '').message).toContain('502');
  });
});

describe('ttsErrorMessage', () => {
  it('retourne le message des TtsError et un repli pour les erreurs inconnues', () => {
    expect(ttsErrorMessage(new TtsError('network', 'Proxy injoignable.'))).toBe('Proxy injoignable.');
    expect(ttsErrorMessage(new Error('autre'))).toBe('Erreur audio inattendue.');
  });
});
