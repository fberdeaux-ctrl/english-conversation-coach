import type { TtsProvider } from '../types';

/**
 * Feature flag du fournisseur audio par défaut.
 * VITE_TTS_PROVIDER=browser|voxtral — en l'absence de configuration, « browser»
 * est conservé pour ne pas casser la version stable. Ce flag ne contient
 * JAMAIS de clé API (seul un nom de provider y est lu).
 * Le choix sauvegardé dans les Réglages reste prioritaire sur ce défaut.
 */
export function defaultTtsProvider(): TtsProvider {
  return import.meta.env.VITE_TTS_PROVIDER === 'voxtral' ? 'voxtral' : 'browser';
}
