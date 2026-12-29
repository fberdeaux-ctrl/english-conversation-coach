export type ModelId = 'mistral-small-latest' | 'mistral-large-latest';

export const AVAILABLE_MODELS: { id: ModelId; label: string }[] = [
  { id: 'mistral-small-latest', label: 'Mistral Small (recommandé, économique)' },
  { id: 'mistral-large-latest', label: 'Mistral Large (plus puissant, plus coûteux)' },
];

export interface VoicePreference {
  voiceURI: string;
  name: string;
  lang: string;
}

export interface Settings {
  schemaVersion: 1;
  apiKey: string;
  model: ModelId;
  voice: VoicePreference | null;
  speechRate: number;
  autoSpeak: boolean;
  voiceCommand: string;
  autoResumeMic: boolean;
}

export interface Correction {
  original: string;
  corrected: string;
  explanationFr: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  correction?: Correction;
  correctionUnavailable?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: Message[];
}

export interface ExportFile {
  app: 'english-conversation-coach';
  schemaVersion: 1;
  exportedAt: string;
  settings: {
    schemaVersion: 1;
    model: ModelId;
    voice: VoicePreference | null;
    speechRate: number;
    autoSpeak: boolean;
    voiceCommand: string;
    autoResumeMic: boolean;
  };
  conversations: Conversation[];
}
