import { describe, expect, it, vi } from 'vitest';
import {
  ALLOWED_VOICES,
  DEFAULT_MODEL,
  MISTRAL_TTS_URL,
  sanitizedErrorForStatus,
  synthesizeSpeech,
  validateTtsRequest,
} from './tts-core.mjs';

const API_KEY = 'test-key-that-must-never-leak';
const AUDIO_BYTES = Buffer.from('ID3-fake-mp3-bytes');

function okFetch(audioBase64 = AUDIO_BYTES.toString('base64')) {
  return vi.fn(async () => ({
    ok: true,
    status: 200,
    json: async () => ({ audio_data: audioBase64 }),
  }));
}

describe('validateTtsRequest', () => {
  it('accepte un corps valide { text, voiceId }', () => {
    const result = validateTtsRequest({ text: 'Hello there.', voiceId: 'voice_447' });
    expect(result.ok).toBe(true);
    expect(result.value).toEqual({ text: 'Hello there.', voiceId: 'voice_447' });
  });

  it('refuse les voix hors liste blanche', () => {
    for (const voiceId of ['voice_999', 'gb_jane_neutral', '']) {
      const result = validateTtsRequest({ text: 'Hi', voiceId });
      expect(result.ok).toBe(false);
      expect(result.status).toBe(400);
    }
    expect(ALLOWED_VOICES).toEqual(['voice_478', 'voice_447', 'voice_1787', 'voice_1786', 'voice_590']);
  });

  it('refuse les champs modèle, URL ou clé venant du navigateur', () => {
    for (const forbidden of [{ model: 'x' }, { url: 'http://evil' }, { apiKey: 'x' }, { endpoint: 'x' }]) {
      const result = validateTtsRequest({ text: 'Hi', voiceId: 'voice_447', ...forbidden });
      expect(result.ok).toBe(false);
      expect(result.status).toBe(400);
    }
  });

  it('refuse un texte vide, trop long ou un corps invalide', () => {
    expect(validateTtsRequest({ text: '   ', voiceId: 'voice_447' }).status).toBe(400);
    expect(validateTtsRequest({ text: 'a'.repeat(4001), voiceId: 'voice_447' }).status).toBe(413);
    expect(validateTtsRequest(null).status).toBe(400);
    expect(validateTtsRequest(['text']).status).toBe(400);
    expect(validateTtsRequest({ text: 'Hi' }).status).toBe(400);
  });
});

describe('synthesizeSpeech — corps exact envoyé à Mistral', () => {
  it('envoie modèle, input, voice_id, language, response_format et stream imposés', async () => {
    const fetchImpl = okFetch();
    const result = await synthesizeSpeech(
      { text: 'Hello world.', voiceId: 'voice_447' },
      { fetchImpl, apiKey: API_KEY },
    );
    expect(result.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe(MISTRAL_TTS_URL);
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe(`Bearer ${API_KEY}`);
    expect(options.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(options.body)).toEqual({
      model: DEFAULT_MODEL,
      input: 'Hello world.',
      voice_id: 'voice_447',
      language: 'en',
      response_format: 'mp3',
      stream: false,
    });
    expect(DEFAULT_MODEL).toBe('voxtral-mini-tts-3-0');
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it('décode le base64 et retourne les octets audio avec le bon content-type', async () => {
    const result = await synthesizeSpeech(
      { text: 'Hi', voiceId: 'voice_478' },
      { fetchImpl: okFetch(), apiKey: API_KEY },
    );
    expect(result.ok).toBe(true);
    expect(result.contentType).toBe('audio/mpeg');
    expect(Buffer.compare(result.audio, AUDIO_BYTES)).toBe(0);
    expect(result.status).toBe(200);
  });
});

describe('synthesizeSpeech — erreurs assainies', () => {
  it.each([401, 403, 404, 429])('mappe HTTP %i sans fuiter de détail sensible', async (status) => {
    const fetchImpl = vi.fn(async () => ({
      ok: false,
      status,
      json: async () => ({ message: `détail brut sensible ${API_KEY}` }),
    }));
    const result = await synthesizeSpeech({ text: 'Hi', voiceId: 'voice_447' }, { fetchImpl, apiKey: API_KEY });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(status);
    expect(result.error).toBe(sanitizedErrorForStatus(status));
    expect(result.error).not.toContain(API_KEY);
    expect(result.error).not.toContain('détail brut');
  });

  it('rejette une réponse JSON invalide ou sans audio_data', async () => {
    const invalidJson = vi.fn(async () => ({ ok: true, status: 200, json: async () => { throw new Error('bad json'); } }));
    expect((await synthesizeSpeech({ text: 'Hi', voiceId: 'voice_447' }, { fetchImpl: invalidJson, apiKey: API_KEY })).status).toBe(502);
    const noAudio = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    expect((await synthesizeSpeech({ text: 'Hi', voiceId: 'voice_447' }, { fetchImpl: noAudio, apiKey: API_KEY })).status).toBe(502);
    const emptyAudio = okFetch('');
    expect((await synthesizeSpeech({ text: 'Hi', voiceId: 'voice_447' }, { fetchImpl: emptyAudio, apiKey: API_KEY })).status).toBe(502);
  });
});

describe('synthesizeSpeech — timeout et annulation', () => {
  const neverResolvingFetch = vi.fn((url, options) =>
    new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }),
  );

  it('timeout : abort après timeoutMs et erreur 504 assainie', async () => {
    const result = await synthesizeSpeech(
      { text: 'Hi', voiceId: 'voice_447' },
      { fetchImpl: neverResolvingFetch, apiKey: API_KEY, timeoutMs: 15 },
    );
    expect(result.ok).toBe(false);
    expect(result.status).toBe(504);
    expect(result.timedOut).toBe(true);
    expect(result.error).toBe('Délai de génération dépassé.');
  });

  it('annulation par le client : le signal est transmis et le résultat est marqué annulé', async () => {
    const parent = new AbortController();
    const promise = synthesizeSpeech(
      { text: 'Hi', voiceId: 'voice_447' },
      { fetchImpl: neverResolvingFetch, apiKey: API_KEY, timeoutMs: 60000, signal: parent.signal },
    );
    parent.abort();
    const result = await promise;
    expect(result.ok).toBe(false);
    expect(result.cancelled).toBe(true);
    expect(result.timedOut).toBe(false);
    expect(neverResolvingFetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
});

describe('synthesizeSpeech — journalisation minimale', () => {
  it('logue requestId, voix, caractères, latence, statut — jamais la clé ni le texte', async () => {
    const logs = [];
    const secretText = 'My private conversation content';
    await synthesizeSpeech(
      { text: secretText, voiceId: 'voice_447' },
      { fetchImpl: okFetch(), apiKey: API_KEY, log: (entry) => logs.push(entry) },
    );
    expect(logs).toHaveLength(1);
    const entry = logs[0];
    expect(entry.requestId).toBeTruthy();
    expect(entry.voice).toBe('voice_447');
    expect(entry.chars).toBe(secretText.length);
    expect(typeof entry.latencyMs).toBe('number');
    expect(entry.status).toBe(200);
    const serialized = JSON.stringify(entry);
    expect(serialized).not.toContain(API_KEY);
    expect(serialized).not.toContain(secretText);
  });
});
