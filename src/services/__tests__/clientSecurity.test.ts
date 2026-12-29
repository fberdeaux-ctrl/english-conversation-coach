import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Garde-fous de sécurité vérifiés par le code lui-même :
 * - la clé MISTRAL_API_KEY n'apparaît nulle part dans le code client ;
 * - les modules audio client n'appellent jamais l'API Mistral directement ;
 * - .env est ignoré par Git et .env.example contient une valeur VIDE.
 * Note : mistralService.ts (conversation) appelle l'API de chat avec la clé
 * saisie par l'utilisateur — architecture existante assumption, hors scope TTS.
 */

const ROOT = process.cwd();
const CLIENT_AUDIO_MODULES = ['mistralTtsService.ts', 'speakText.ts', 'audioPlayer.ts', 'speechText.ts'];

function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      // Les tests eux-mêmes citent les motifs recherchés : on les exclut.
      return entry === '__tests__' ? [] : listSourceFiles(full);
    }
    return /\.(ts|tsx)$/.test(entry) ? [full] : [];
  });
}

describe('absence de clé API dans le code client', () => {
  it('aucun fichier src ne contient MISTRAL_API_KEY ni la route audio Mistral', () => {
    const files = listSourceFiles(join(ROOT, 'src'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      expect(content, `fichier ${file}`).not.toContain('MISTRAL_API_KEY');
      expect(content, `fichier ${file}`).not.toContain('/v1/audio/speech');
    }
  });

  it('les modules audio client ne contiennent ni Authorization, ni Bearer, ni URL Mistral', () => {
    for (const name of CLIENT_AUDIO_MODULES) {
      const content = readFileSync(join(ROOT, 'src', 'services', name), 'utf-8');
      expect(content, name).not.toContain('Authorization');
      expect(content, name).not.toContain('Bearer');
      expect(content, name).not.toContain('api.mistral.ai');
    }
  });

  it('le client TTS appelle uniquement la route same-origin /api/tts', () => {
    const content = readFileSync(join(ROOT, 'src', 'services', 'mistralTtsService.ts'), 'utf-8');
    expect(content).toContain("'/api/tts'");
  });

  it('aucune variable VITE_ ne porte de secret', () => {
    const files = listSourceFiles(join(ROOT, 'src'));
    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      expect(content, `fichier ${file}`).not.toMatch(/VITE_[A-Z_]*KEY/);
      expect(content, `fichier ${file}`).not.toMatch(/VITE_[A-Z_]*SECRET/);
      expect(content, `fichier ${file}`).not.toMatch(/VITE_[A-Z_]*TOKEN/);
    }
  });
});

describe('protection du fichier .env', () => {
  it('.gitignore exclut bien .env', () => {
    const gitignore = readFileSync(join(ROOT, '.gitignore'), 'utf-8');
    expect(gitignore.split('\n').map((l) => l.trim())).toContain('.env');
  });

  it('.env.example contient MISTRAL_API_KEY avec une valeur VIDE', () => {
    const example = readFileSync(join(ROOT, '.env.example'), 'utf-8');
    expect(example).toMatch(/^MISTRAL_API_KEY=$/m);
    expect(example).not.toMatch(/^MISTRAL_API_KEY=.+$/m);
  });

  it('le proxy lit la clé uniquement depuis process.env', () => {
    const proxy = readFileSync(join(ROOT, 'server', 'tts-proxy.mjs'), 'utf-8');
    expect(proxy).toContain('process.env.MISTRAL_API_KEY');
    const core = readFileSync(join(ROOT, 'server', 'tts-core.mjs'), 'utf-8');
    expect(core).not.toContain('process.env.MISTRAL_API_KEY');
  });
});
