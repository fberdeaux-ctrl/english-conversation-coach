import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_MISTRAL_VOICE,
  MISTRAL_VOICES,
  TtsError,
  VOICE_TEST_PHRASE,
  generateSpeech,
  ttsErrorFromStatus,
  ttsErrorMessage,
} from '../mistralTtsService';

describe('catalogue des voix et valeurs par défaut', () => {
  it('contient les cinq voix de la liste blanche avec leurs identifiants exacts', () => {
    expect(MISTRAL_VOICES.map((v) => v.id)).toEqual([
      'voice_478',
      'voice_447',
      'voice_1787',
      'voice_1786',
      'voice_590',
    ]);
    expect(MISTRAL_VOICES.map((v) => v.name)).toEqual(['Sheila', 'Margaret', 'Mary', 'Sky', 'Harriet']);
  });

  it('définit Margaret (voice_447) comme valeur temporaire par défaut', () => {
    expect(DEFAULT_MISTRAL_VOICE.id).toBe('voice_447');
    expect(DEFAULT_MISTRAL_VOICE.name).toBe('Margaret');
  });

  it('utilise la phrase de comparaison demandée', () => {
    expect(VOICE_TEST_PHRASE).toBe(
      "Hello! I'm your English tutor. Take your time, and don't be afraid to make mistakes.",
    );
  });
});

describe('ttsErrorFromStatus', () => {
  it('privilégie le message assaini fourni par le proxy', () => {
    const error = ttsErrorFromStatus(401, JSON.stringify({ error: 'Message du proxy.' }));
    expect(error.kind).toBe('auth');
    expect(error.message).toBe('Message du proxy.');
  });

  it('utilise des messages de repli français sinon', () => {
    expect(ttsErrorFromStatus(403, '').kind).toBe('forbidden');
    expect(ttsErrorFromStatus(404, '').kind).toBe('not_found');
    expect(ttsErrorFromStatus(429, '').kind).toBe('rate_limit');
    expect(ttsErrorFromStatus(504, '').kind).toBe('timeout');
    expect(ttsErrorFromStatus(500, '').kind).toBe('generation');
    expect(ttsErrorFromStatus(502, 'not json').message).toContain('502');
  });
});

describe('ttsErrorMessage', () => {
  it('retourne le message des TtsError et un repli pour les erreurs inconnues', () => {
    expect(ttsErrorMessage(new TtsError('network', 'Proxy injoignable.'))).toBe('Proxy injoignable.');
    expect(ttsErrorMessage(new Error('autre'))).toBe('Erreur audio inattendue.');
  });
});

describe('generateSpeech — contrat same-origin', () => {
  it('appelle /api/tts avec { text, voiceId }, sans modèle ni clé, et transmet le signal', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      blob: async () => new Blob(['audio'], { type: 'audio/mpeg' }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    const blob = await generateSpeech('Hello world.', 'voice_447', { signal: controller.signal });
    expect(blob.size).toBeGreaterThan(0);
    const [url, options] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/tts');
    expect(options.method).toBe('POST');
    expect(JSON.parse(String(options.body))).toEqual({ text: 'Hello world.', voiceId: 'voice_447' });
    expect(String(options.body)).not.toContain('model');
    expect(String(options.body)).not.toContain('MISTRAL_API_KEY');
    expect(options.signal).toBe(controller.signal);
    vi.unstubAllGlobals();
  });

  it('rejette avec le message assaini du proxy en cas d’erreur HTTP', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 401,
        text: async () => JSON.stringify({ error: 'Clé serveur invalide.' }),
      })),
    );
    await expect(generateSpeech('Hi', 'voice_447')).rejects.toMatchObject({
      kind: 'auth',
      message: 'Clé serveur invalide.',
    });
    vi.unstubAllGlobals();
  });

  it('distingue erreur réseau et annulation volontaire', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('fetch failed'))));
    await expect(generateSpeech('Hi', 'voice_447')).rejects.toMatchObject({ kind: 'network' });

    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new DOMException('Aborted', 'AbortError'))));
    await expect(generateSpeech('Hi', 'voice_447', { signal: controller.signal })).rejects.toMatchObject({
      kind: 'cancelled',
    });
    vi.unstubAllGlobals();
  });

  it('rejette un audio vide', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, blob: async () => new Blob([]) })),
    );
    await expect(generateSpeech('Hi', 'voice_447')).rejects.toMatchObject({ kind: 'generation' });
    vi.unstubAllGlobals();
  });
});
