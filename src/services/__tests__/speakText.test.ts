import { describe, expect, it, vi } from 'vitest';
import type { VoicePreference } from '../../types';
import type { AudioPlayer } from '../audioPlayer';
import { LatestRequestGate } from '../requestGate';
import { TtsError } from '../mistralTtsService';
import { speakText, type BrowserSpeakHandlers, type SpeakDeps, type SpeakOptions } from '../speakText';

type GenerateFn = SpeakDeps['generate'];
type BrowserSpeakFn = SpeakDeps['browserSpeak'];

function makeFakePlayer(behavior: 'ended' | 'error' = 'ended', failAtCall = -1) {
  let callIndex = 0;
  const play = vi.fn(
    (_blob: Blob, handlers: { onPlay?: () => void; onEnded?: () => void; onError?: (m: string) => void }) => {
      handlers.onPlay?.();
      const shouldFail = behavior === 'error' && (failAtCall === -1 || callIndex === failAtCall);
      callIndex += 1;
      if (shouldFail) handlers.onError?.('lecture impossible');
      else handlers.onEnded?.();
      return Promise.resolve();
    },
  );
  const stop = vi.fn();
  const player = { play, stop, getAnalyser: () => null, dispose: vi.fn() } as unknown as AudioPlayer;
  return { player, play, stop };
}

function makeDeps() {
  const { player, play, stop } = makeFakePlayer();
  const generate = vi.fn<GenerateFn>(async () => new Blob(['audio'], { type: 'audio/mpeg' }));
  const browserSpeak = vi.fn<BrowserSpeakFn>(
    (_text: string, _options: { voice: VoicePreference | null; rate: number }, handlers: BrowserSpeakHandlers) => {
      handlers.onStart?.();
      handlers.onEnd?.();
    },
  );
  const browserStop = vi.fn();
  const deps: SpeakDeps = { generate, createPlayer: () => player, browserSpeak, browserStop };
  return { deps, player, play, stop, generate, browserSpeak, browserStop };
}

function makeOptions(overrides: Partial<SpeakOptions> = {}): SpeakOptions {
  return {
    provider: 'voxtral',
    browserVoice: null,
    speechRate: 1,
    voxtralVoiceId: 'voice_447',
    signal: new AbortController().signal,
    isCurrent: () => true,
    handlers: {},
    ...overrides,
  };
}

describe('speakText — provider browser', () => {
  it('utilise speechSynthesis, nettoie le texte et ne génère aucun audio Mistral', async () => {
    const { deps, generate, browserSpeak } = makeDeps();
    const onEnded = vi.fn();
    const onPlay = vi.fn();
    await speakText('**Hello** world 😀', makeOptions({ provider: 'browser', handlers: { onEnded, onPlay } }), deps);
    expect(generate).not.toHaveBeenCalled();
    expect(browserSpeak).toHaveBeenCalledTimes(1);
    expect(browserSpeak.mock.calls[0][0]).toBe('Hello world');
    expect(onPlay).toHaveBeenCalledWith(null);
    expect(onEnded).toHaveBeenCalledTimes(1);
  });
});

describe('speakText — provider voxtral', () => {
  it('génère via le proxy puis joue le segment, sans fallback', async () => {
    const { deps, play, generate } = makeDeps();
    const onGenerating = vi.fn();
    const onEnded = vi.fn();
    const onPlay = vi.fn();
    await speakText('Hello there.', makeOptions({ handlers: { onGenerating, onEnded, onPlay } }), deps);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate.mock.calls[0][0]).toBe('Hello there.');
    expect(generate.mock.calls[0][1]).toBe('voice_447');
    expect(generate.mock.calls[0][2]?.signal).toBeInstanceOf(AbortSignal);
    expect(play).toHaveBeenCalledTimes(1);
    expect(onGenerating).toHaveBeenCalledTimes(1);
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(deps.browserSpeak).not.toHaveBeenCalled();
  });

  it('nettoie le texte avant génération (Markdown, emojis)', async () => {
    const { deps, generate } = makeDeps();
    await speakText('**Bold** move 😀 `code`', makeOptions(), deps);
    expect(generate.mock.calls[0][0]).toBe('Bold move code');
  });

  it('enchaîne les segments dans l’ordre pour une réponse longue, sans troncature', async () => {
    const { deps, play, generate } = makeDeps();
    const longText = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} with several words inside.`).join(' ');
    const onEnded = vi.fn();
    await speakText(longText, makeOptions({ handlers: { onEnded } }), deps);
    const callCount = generate.mock.calls.length;
    expect(callCount).toBeGreaterThan(1);
    expect(play).toHaveBeenCalledTimes(callCount);
    const generated = generate.mock.calls.map((c) => c[0]).join(' ');
    expect(generated).toBe(longText);
    expect(generate.mock.calls[0][0].startsWith('Sentence number 0')).toBe(true);
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it('repli AUTOMATIQUE et discret vers speechSynthesis en cas d’erreur voxtral', async () => {
    const { deps, browserSpeak } = makeDeps();
    const failingGenerate = vi.fn<GenerateFn>(async () => {
      throw new TtsError('network', 'Proxy injoignable.');
    });
    deps.generate = failingGenerate;
    const onNotice = vi.fn();
    const onError = vi.fn();
    const onEnded = vi.fn();
    await speakText('Hello fallback.', makeOptions({ handlers: { onNotice, onError, onEnded } }), deps);
    expect(onNotice).toHaveBeenCalledTimes(1);
    expect(onNotice.mock.calls[0][0]).toContain('Proxy injoignable.');
    expect(onNotice.mock.calls[0][0]).toContain('navigateur');
    expect(browserSpeak).toHaveBeenCalledTimes(1);
    expect(browserSpeak.mock.calls[0][0]).toBe('Hello fallback.');
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('erreur de LECTURE d’un segment : repli sur le texte restant uniquement', async () => {
    const { deps, browserSpeak } = makeDeps();
    // Le 1er segment est joué, le 2e échoue : le repli ne doit reprendre
    // qu’à partir du 2e segment (pas de double lecture du début).
    const { player } = makeFakePlayer('error', 1);
    deps.createPlayer = () => player;
    const longText = Array.from({ length: 60 }, (_, i) => `Segment phrase ${i} avec des mots.`).join(' ');
    const onNotice = vi.fn();
    await speakText(longText, makeOptions({ handlers: { onNotice } }), deps);
    expect(onNotice).toHaveBeenCalled();
    expect(browserSpeak).toHaveBeenCalledTimes(1);
    const remaining = browserSpeak.mock.calls[0][0];
    expect(remaining.length).toBeLessThan(longText.length);
    expect(remaining.length).toBeGreaterThan(0);
    expect(longText.endsWith(remaining)).toBe(true);
    expect(remaining.startsWith('Segment phrase 0')).toBe(false);
  });

  it('annulation pendant la génération : silence, pas de repli, pas d’erreur', async () => {
    const controller = new AbortController();
    const { deps, browserSpeak, stop } = makeDeps();
    deps.generate = vi.fn<GenerateFn>(
      (_text, _voiceId, options) =>
        new Promise<Blob>((_resolve, reject) => {
          options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );
    const onError = vi.fn();
    const onNotice = vi.fn();
    const onEnded = vi.fn();
    const promise = speakText(
      'Hello cancel.',
      makeOptions({ signal: controller.signal, handlers: { onError, onNotice, onEnded } }),
      deps,
    );
    controller.abort();
    await promise;
    expect(onError).not.toHaveBeenCalled();
    expect(onNotice).not.toHaveBeenCalled();
    expect(onEnded).not.toHaveBeenCalled();
    expect(browserSpeak).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();
  });

  it('réponse arrivée dans le désordre : une requête dépassée ne joue rien', async () => {
    const gate = new LatestRequestGate();
    const staleId = gate.begin();
    gate.begin(); // action plus récente
    const { deps, generate } = makeDeps();
    const onPlay = vi.fn();
    const onEnded = vi.fn();
    await speakText(
      'Stale audio.',
      makeOptions({ isCurrent: () => gate.isCurrent(staleId), handlers: { onPlay, onEnded } }),
      deps,
    );
    expect(generate).not.toHaveBeenCalled();
    expect(onPlay).not.toHaveBeenCalled();
    expect(onEnded).not.toHaveBeenCalled();
  });

  it('ne vocalise rien si le texte nettoyé est vide', async () => {
    const { deps, generate, browserSpeak } = makeDeps();
    await speakText('😀😀😀', makeOptions(), deps);
    expect(generate).not.toHaveBeenCalled();
    expect(browserSpeak).not.toHaveBeenCalled();
  });
});
