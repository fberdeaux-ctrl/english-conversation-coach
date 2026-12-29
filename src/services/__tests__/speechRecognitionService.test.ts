import { describe, expect, it } from 'vitest';
import {
  accumulateTranscript,
  micErrorMessage,
  type SpeechRecognitionResultsLike,
} from '../speechRecognitionService';

function makeResults(
  items: { transcript: string; isFinal: boolean }[],
): SpeechRecognitionResultsLike {
  const results = items.map((item) => ({
    isFinal: item.isFinal,
    0: { transcript: item.transcript },
  })) as unknown as SpeechRecognitionResultsLike;
  Object.defineProperty(results, 'length', { value: items.length });
  return results;
}

describe('accumulateTranscript', () => {
  it('concatène les résultats finaux au texte déjà obtenu', () => {
    const results = makeResults([
      { transcript: 'Hello ', isFinal: true },
      { transcript: 'world.', isFinal: true },
    ]);
    const update = accumulateTranscript('Previous. ', results, 0);
    expect(update.finalText).toBe('Previous. Hello world.');
    expect(update.interimText).toBe('');
  });

  it('ne retraite pas les résultats déjà finalisés avant resultIndex (pas de doublon après redémarrage)', () => {
    const results = makeResults([
      { transcript: 'Hello ', isFinal: true },
      { transcript: 'world.', isFinal: true },
      { transcript: 'How are', isFinal: false },
    ]);
    // resultIndex = 2 : les deux premiers résultats ont déjà été comptés.
    const update = accumulateTranscript('Hello world.', results, 2);
    expect(update.finalText).toBe('Hello world.');
    expect(update.interimText).toBe('How are');
  });

  it('garde le texte intermédiaire séparé du texte final', () => {
    const results = makeResults([
      { transcript: 'I think ', isFinal: true },
      { transcript: 'that it is', isFinal: false },
    ]);
    const update = accumulateTranscript('', results, 0);
    expect(update.finalText).toBe('I think ');
    expect(update.interimText).toBe('that it is');
  });

  it('préserve le texte final accumulé à travers plusieurs appels (redémarrages)', () => {
    const first = accumulateTranscript('', makeResults([{ transcript: 'First sentence. ', isFinal: true }]), 0);
    const second = accumulateTranscript(
      first.finalText,
      makeResults([{ transcript: 'Second sentence.', isFinal: true }]),
      0,
    );
    expect(second.finalText).toBe('First sentence. Second sentence.');
  });
});

describe('micErrorMessage', () => {
  it('traduit les erreurs clés en français', () => {
    expect(micErrorMessage('not-allowed')).toContain('Micro refusé');
    expect(micErrorMessage('no-speech')).toContain('Aucune parole');
    expect(micErrorMessage('network')).toContain('réseau');
    expect(micErrorMessage('aborted')).toBe('');
  });
});
