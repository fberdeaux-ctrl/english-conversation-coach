import { describe, expect, it, vi } from 'vitest';
import type { Conversation, Settings } from '../../types';
import { buildExport, loadSettings } from '../storageService';

const settings: Settings = {
  schemaVersion: 1,
  apiKey: 'fake-test-key-never-leak',
  model: 'mistral-small-latest',
  voice: { voiceURI: 'uri-zira', name: 'Microsoft Zira', lang: 'en-US' },
  speechRate: 0.9,
  autoSpeak: true,
  voiceCommand: 'Stop',
  autoResumeMic: true,
  ttsProvider: 'voxtral',
  mistralVoice: { id: 'voice_478', name: 'Sheila', accent: 'Anglais américain (US)' },
};

const conversations: Conversation[] = [
  {
    id: 'conv-1',
    title: 'Restaurant',
    createdAt: '2026-01-01T10:00:00.000Z',
    updatedAt: '2026-01-01T10:05:00.000Z',
    messages: [
      {
        id: 'msg-1',
        role: 'user',
        content: 'Yesterday I go to the restaurant.',
        createdAt: '2026-01-01T10:01:00.000Z',
        correction: {
          original: 'Yesterday I go to the restaurant.',
          corrected: 'Yesterday I went to the restaurant.',
          explanationFr: "Passé simple requis.",
        },
      },
    ],
  },
];

describe('buildExport', () => {
  it('exclut la cle API de l\'export', () => {
    const exported = buildExport(settings, conversations);
    expect(exported.settings).toEqual({
      schemaVersion: 1,
      model: 'mistral-small-latest',
      voice: { voiceURI: 'uri-zira', name: 'Microsoft Zira', lang: 'en-US' },
      speechRate: 0.9,
      autoSpeak: true,
      voiceCommand: 'Stop',
      autoResumeMic: true,
      ttsProvider: 'voxtral',
      mistralVoice: { id: 'voice_478', name: 'Sheila', accent: 'Anglais américain (US)' },
    });
    expect(JSON.stringify(exported)).not.toContain(settings.apiKey);
    expect(JSON.stringify(exported)).not.toContain('apiKey');
  });

  it('inclut les conversations et leurs corrections', () => {
    const exported = buildExport(settings, conversations);
    expect(exported.conversations).toHaveLength(1);
    expect(exported.conversations[0].messages[0].correction?.corrected).toBe(
      'Yesterday I went to the restaurant.',
    );
  });

  it('porte un horodatage et un identifiant d\'application', () => {
    const exported = buildExport(settings, conversations);
    expect(exported.app).toBe('english-conversation-coach');
    expect(exported.schemaVersion).toBe(1);
    expect(Number.isNaN(Date.parse(exported.exportedAt))).toBe(false);
  });
});

describe('loadSettings (migration des reglages Phase 2 vers Phase 3)', () => {
  const stubLocalStorage = (initial: Record<string, string>) => {
    const store = new Map<string, string>(Object.entries(initial));
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
  };

  it('applique les valeurs par defaut Phase 3 aux anciens reglages', () => {
    stubLocalStorage({
      'ecc:settings': JSON.stringify({ schemaVersion: 1, apiKey: 'k', model: 'mistral-large-latest' }),
    });
    const s = loadSettings();
    expect(s.speechRate).toBe(0.9);
    expect(s.autoSpeak).toBe(true);
    expect(s.voice).toBeNull();
    expect(s.voiceCommand).toBe('Stop');
    expect(s.autoResumeMic).toBe(true);
    expect(s.ttsProvider).toBe('browser');
    expect(s.mistralVoice).toBeNull();
    expect(s.model).toBe('mistral-large-latest');
    expect(s.apiKey).toBe('k');
    vi.unstubAllGlobals();
  });

  it('remplace une vitesse invalide par la valeur par defaut 0.9', () => {
    stubLocalStorage({
      'ecc:settings': JSON.stringify({ schemaVersion: 1, apiKey: '', model: 'mistral-small-latest', speechRate: 99 }),
    });
    expect(loadSettings().speechRate).toBe(0.9);
    vi.unstubAllGlobals();
  });

  it('conserve une voix et une vitesse valides', () => {
    stubLocalStorage({
      'ecc:settings': JSON.stringify({
        schemaVersion: 1,
        apiKey: '',
        model: 'mistral-small-latest',
        voice: { voiceURI: 'u', name: 'Microsoft Zira', lang: 'en-US' },
        speechRate: 1.2,
        autoSpeak: false,
      }),
    });
    const s = loadSettings();
    expect(s.voice?.name).toBe('Microsoft Zira');
    expect(s.speechRate).toBe(1.2);
    expect(s.autoSpeak).toBe(false);
    vi.unstubAllGlobals();
  });

  it('migre l’ancienne valeur de provider « mistral » vers « voxtral »', () => {
    stubLocalStorage({
      'ecc:settings': JSON.stringify({ schemaVersion: 1, apiKey: '', model: 'mistral-small-latest', ttsProvider: 'mistral' }),
    });
    expect(loadSettings().ttsProvider).toBe('voxtral');
    vi.unstubAllGlobals();
  });
});
