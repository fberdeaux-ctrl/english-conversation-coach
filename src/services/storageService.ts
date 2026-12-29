import type { Conversation, ExportFile, Settings } from '../types';
import { defaultTtsProvider } from './ttsConfig';

const SETTINGS_KEY = 'ecc:settings';
const CONVERSATIONS_KEY = 'ecc:conversations';

export const DEFAULT_SPEECH_RATE = 0.9;
export const DEFAULT_VOICE_COMMAND = 'Stop';

export const DEFAULT_SETTINGS: Settings = {
  schemaVersion: 1,
  apiKey: '',
  model: 'mistral-small-latest',
  voice: null,
  speechRate: DEFAULT_SPEECH_RATE,
  autoSpeak: true,
  voiceCommand: DEFAULT_VOICE_COMMAND,
  autoResumeMic: true,
  ttsProvider: defaultTtsProvider(),
  mistralVoice: null,
};

function sanitizeMistralVoice(value: unknown): Settings['mistralVoice'] {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.id === 'string' && typeof v.name === 'string' && typeof v.accent === 'string') {
    return { id: v.id, name: v.name, accent: v.accent };
  }
  return null;
}

function sanitizeVoice(value: unknown): Settings['voice'] {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.voiceURI === 'string' &&
    typeof v.name === 'string' &&
    typeof v.lang === 'string'
  ) {
    return { voiceURI: v.voiceURI, name: v.name, lang: v.lang };
  }
  return null;
}

function sanitizeRate(value: unknown): number {
  if (typeof value === 'number' && value >= 0.5 && value <= 2) return value;
  return DEFAULT_SPEECH_RATE;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const rawProvider = (parsed as { ttsProvider?: unknown }).ttsProvider;
    return {
      schemaVersion: 1,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model: parsed.model === 'mistral-large-latest' ? 'mistral-large-latest' : 'mistral-small-latest',
      voice: sanitizeVoice(parsed.voice),
      speechRate: sanitizeRate(parsed.speechRate),
      autoSpeak: typeof parsed.autoSpeak === 'boolean' ? parsed.autoSpeak : true,
      voiceCommand:
        typeof parsed.voiceCommand === 'string' && parsed.voiceCommand.trim().length > 0
          ? parsed.voiceCommand
          : DEFAULT_VOICE_COMMAND,
      autoResumeMic: typeof parsed.autoResumeMic === 'boolean' ? parsed.autoResumeMic : true,
      // Migration : l'ancienne valeur « mistral » devient « voxtral » ; sans
      // choix sauvegardé, le feature flag VITE_TTS_PROVIDER fait foi (défaut browser).
      ttsProvider:
        rawProvider === 'voxtral' || rawProvider === 'mistral'
          ? 'voxtral'
          : rawProvider === 'browser'
            ? 'browser'
            : defaultTtsProvider(),
      mistralVoice: sanitizeMistralVoice(parsed.mistralVoice),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Conversation[]) : [];
  } catch {
    return [];
  }
}

export function saveConversations(conversations: Conversation[]): void {
  localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations));
}

/**
 * Construit l'export JSON. La cle API est EXCLUE dans tous les cas :
 * seuls les reglages non sensibles (modele) sont inclus.
 */
export function buildExport(settings: Settings, conversations: Conversation[]): ExportFile {
  return {
    app: 'english-conversation-coach',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    settings: {
      schemaVersion: 1,
      model: settings.model,
      voice: settings.voice,
      speechRate: settings.speechRate,
      autoSpeak: settings.autoSpeak,
      voiceCommand: settings.voiceCommand,
      autoResumeMic: settings.autoResumeMic,
      ttsProvider: settings.ttsProvider,
      mistralVoice: settings.mistralVoice,
    },
    conversations,
  };
}

export function downloadExport(exportFile: ExportFile): void {
  const blob = new Blob([JSON.stringify(exportFile, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `english-conversation-coach-export-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}
