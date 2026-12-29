import { describe, expect, it } from 'vitest';
import { extractVoiceCommand } from '../voiceCommandService';

describe('extractVoiceCommand', () => {
  it('détecte la commande en fin de dictée et la retire du texte', () => {
    const result = extractVoiceCommand('I would like to order a coffee Stop', 'Stop');
    expect(result.detected).toBe(true);
    expect(result.textWithoutCommand).toBe('I would like to order a coffee');
  });

  it('ignore la casse et la ponctuation finale', () => {
    expect(extractVoiceCommand('Hello there stop.', 'Stop')).toEqual({
      detected: true,
      textWithoutCommand: 'Hello there',
    });
    expect(extractVoiceCommand('Hello there STOP!', 'Stop')).toEqual({
      detected: true,
      textWithoutCommand: 'Hello there',
    });
  });

  it('ne détecte pas la commande au milieu de la phrase (anti-faux-déclencheur)', () => {
    const result = extractVoiceCommand('I want to stop eating sugar', 'Stop');
    expect(result.detected).toBe(false);
    expect(result.textWithoutCommand).toBe('I want to stop eating sugar');
  });

  it('ne détecte pas la commande à l’intérieur d’un autre mot', () => {
    expect(extractVoiceCommand('I am nonstop today', 'Stop').detected).toBe(false);
    expect(extractVoiceCommand('I love stoppp', 'Stop').detected).toBe(false);
  });

  it('détecte une commande seule et retourne un texte vide', () => {
    expect(extractVoiceCommand('Stop', 'Stop')).toEqual({ detected: true, textWithoutCommand: '' });
    expect(extractVoiceCommand('stop.', 'Stop')).toEqual({ detected: true, textWithoutCommand: '' });
  });

  it('fonctionne avec une commande de plusieurs mots', () => {
    const result = extractVoiceCommand('Please send this Stop and send', 'Stop and send');
    expect(result.detected).toBe(true);
    expect(result.textWithoutCommand).toBe('Please send this');
  });

  it('ne détecte rien si la commande est vide ou absente', () => {
    expect(extractVoiceCommand('Hello Stop', '').detected).toBe(false);
    expect(extractVoiceCommand('Hello there', 'Stop').detected).toBe(false);
    expect(extractVoiceCommand('', 'Stop').detected).toBe(false);
  });

  it('gère les caractères spéciaux regex dans la commande', () => {
    const result = extractVoiceCommand('My message Stop.', 'Stop.');
    expect(result.detected).toBe(true);
    expect(result.textWithoutCommand).toBe('My message');
  });

  it('nettoie les espaces et ponctuations restantes après retrait', () => {
    const result = extractVoiceCommand('What time is it ,  Stop', 'Stop');
    expect(result.detected).toBe(true);
    expect(result.textWithoutCommand).toBe('What time is it');
  });
});
