import { describe, expect, it } from 'vitest';
import type { Conversation, Settings } from '../../types';
import { buildExport } from '../storageService';

const settings: Settings = {
  schemaVersion: 1,
  apiKey: 'fake-test-key-never-leak',
  model: 'mistral-small-latest',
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
    expect(exported.settings).toEqual({ schemaVersion: 1, model: 'mistral-small-latest' });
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
