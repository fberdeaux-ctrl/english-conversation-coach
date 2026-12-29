import { describe, expect, it } from 'vitest';
import { getWordSpan, pickDefaultVoice, type EnglishVoice } from '../speechSynthesisService';

const zira: EnglishVoice = { voiceURI: 'uri-zira', name: 'Microsoft Zira - English (United States)', lang: 'en-US' };
const mark: EnglishVoice = { voiceURI: 'uri-mark', name: 'Microsoft Mark - English (United States)', lang: 'en-US' };
const googleUs: EnglishVoice = { voiceURI: 'uri-gus', name: 'Google US English', lang: 'en-US' };
const googleUk: EnglishVoice = { voiceURI: 'uri-guk', name: 'Google UK English Female', lang: 'en-GB' };

describe('pickDefaultVoice', () => {
  it('préfère Microsoft Zira si disponible', () => {
    expect(pickDefaultVoice([mark, googleUs, zira])?.voiceURI).toBe('uri-zira');
  });

  it('replie sur Google US English si Zira est absente', () => {
    expect(pickDefaultVoice([mark, googleUk, googleUs])?.voiceURI).toBe('uri-gus');
  });

  it('replie sur la première voix anglaise si ni Zira ni Google US English', () => {
    expect(pickDefaultVoice([mark, googleUk])?.voiceURI).toBe('uri-mark');
  });

  it('retourne null sans voix anglaise', () => {
    expect(pickDefaultVoice([])).toBeNull();
  });
});

describe('getWordSpan', () => {
  it('trouve les bornes du mot contenant le caractère', () => {
    expect(getWordSpan('Hello world', 1)).toEqual({ start: 0, end: 5 });
    expect(getWordSpan('Hello world', 7)).toEqual({ start: 6, end: 11 });
  });

  it('gère les apostrophes comme partie du mot', () => {
    expect(getWordSpan("I don't know", 3)).toEqual({ start: 2, end: 7 });
  });

  it('retourne null sur une espace ou hors limite', () => {
    expect(getWordSpan('Hello world', 5)).toBeNull();
    expect(getWordSpan('Hello', 10)).toBeNull();
    expect(getWordSpan('Hello', -1)).toBeNull();
  });
});
