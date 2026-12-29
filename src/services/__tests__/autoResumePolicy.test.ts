import { describe, expect, it } from 'vitest';
import { canAutoResume, type AutoResumeContext } from '../autoResumePolicy';

const eligible: AutoResumeContext = {
  settingEnabled: true,
  voiceFlowActive: true,
  mounted: true,
  pageVisible: true,
  responseIdCurrent: true,
  inTurn: true,
};

describe('canAutoResume', () => {
  it('autorise la reprise quand toutes les conditions sont réunies', () => {
    expect(canAutoResume(eligible)).toBe(true);
  });

  it('refuse si le réglage est désactivé', () => {
    expect(canAutoResume({ ...eligible, settingEnabled: false })).toBe(false);
  });

  it('refuse si le flux vocal n’était pas actif avant l’envoi', () => {
    expect(canAutoResume({ ...eligible, voiceFlowActive: false })).toBe(false);
  });

  it('refuse après destruction du composant (changement d’écran)', () => {
    expect(canAutoResume({ ...eligible, mounted: false })).toBe(false);
  });

  it('refuse si la page est en arrière-plan', () => {
    expect(canAutoResume({ ...eligible, pageVisible: false })).toBe(false);
  });

  it('refuse si une réponse plus récente est arrivée (ancienne utterance)', () => {
    expect(canAutoResume({ ...eligible, responseIdCurrent: false })).toBe(false);
  });

  it('refuse hors tour de l’IA (arrêt manuel déjà effectué)', () => {
    expect(canAutoResume({ ...eligible, inTurn: false })).toBe(false);
  });
});
