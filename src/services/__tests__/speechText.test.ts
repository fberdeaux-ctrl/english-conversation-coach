import { describe, expect, it } from 'vitest';
import { getSpeakableText, sanitizeTextForSpeech, splitIntoSegments } from '../speechText';

describe('sanitizeTextForSpeech', () => {
  it('retire Markdown, HTML, emojis et blocs de code', () => {
    const dirty = '**Hello** # title\n```js\nconst x = 1;\n```\n<p>Paragraph</p> 😀🎉 [a link](https://example.com) and `inline code`.';
    const clean = sanitizeTextForSpeech(dirty);
    expect(clean).not.toContain('**');
    expect(clean).not.toContain('#');
    expect(clean).not.toContain('const x');
    expect(clean).not.toContain('<p>');
    expect(clean).not.toContain('😀');
    expect(clean).not.toContain('https://example.com');
    expect(clean).toContain('Hello');
    expect(clean).toContain('a link');
    expect(clean).toContain('inline code');
  });

  it('normalise les espaces et conserve la ponctuation utile', () => {
    expect(sanitizeTextForSpeech('  Hello   world !  How\tare \nyou?  ')).toBe('Hello world ! How are you?');
    expect(sanitizeTextForSpeech('a well-known, simple; test: yes… really')).toBe('a well-known, simple; test: yes… really');
  });
});

describe('splitIntoSegments', () => {
  it('retourne un seul segment pour un texte court', () => {
    expect(splitIntoSegments('Short sentence.', 1200)).toEqual(['Short sentence.']);
    expect(splitIntoSegments('   ', 1200)).toEqual([]);
  });

  it('découpe un texte long en segments ordonnés sans rien perdre', () => {
    const sentences = Array.from({ length: 40 }, (_, i) => `This is sentence number ${i} with some words.`);
    const text = sentences.join(' ');
    const segments = splitIntoSegments(text, 200);
    expect(segments.length).toBeGreaterThan(1);
    for (const segment of segments) {
      expect(segment.length).toBeLessThanOrEqual(200);
    }
    // Aucun contenu perdu, ordre préservé.
    expect(segments.join(' ')).toBe(text);
    expect(segments[0].startsWith('This is sentence number 0')).toBe(true);
    expect(segments[segments.length - 1].endsWith('number 39 with some words.')).toBe(true);
  });

  it('découpe une phrase très longue par mots sans tronquer', () => {
    const longSentence = Array.from({ length: 100 }, (_, i) => `word${i}`).join(' ');
    const segments = splitIntoSegments(longSentence, 50);
    expect(segments.length).toBeGreaterThan(1);
    expect(segments.join(' ')).toBe(longSentence);
    for (const segment of segments) expect(segment.length).toBeLessThanOrEqual(50);
  });
});

describe('getSpeakableText', () => {
  it("ne vocalise jamais le message de l'utilisateur", () => {
    expect(getSpeakableText({ role: 'user', content: 'My dictated sentence' })).toBeNull();
  });

  it('retourne le texte nettoyé de la réponse assistant', () => {
    expect(getSpeakableText({ role: 'assistant', content: '**Great** job! 😀' })).toBe('Great job!');
  });

  it('ne vocalise jamais les corrections pédagogiques (champ séparé)', () => {
    const message = {
      role: 'assistant' as const,
      content: 'Nice sentence!',
      correction: {
        original: 'I goed there.',
        corrected: 'I went there.',
        explanationFr: "Le passé de 'go' est 'went'.",
      },
    };
    const speakable = getSpeakableText(message);
    expect(speakable).toBe('Nice sentence!');
    expect(speakable).not.toContain('goed');
    expect(speakable).not.toContain('went there');
    expect(speakable).not.toContain('passé');
  });
});
