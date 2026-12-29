import { describe, expect, it } from 'vitest';
import { LatestRequestGate } from '../requestGate';

describe('LatestRequestGate', () => {
  it('distingue la requête courante des anciennes (réponses dans le désordre)', () => {
    const gate = new LatestRequestGate();
    const first = gate.begin();
    const second = gate.begin();
    const third = gate.begin();
    expect(gate.isCurrent(first)).toBe(false);
    expect(gate.isCurrent(second)).toBe(false);
    expect(gate.isCurrent(third)).toBe(true);
    // Une ancienne réponse audio arrivant tardivement est ignorée.
    expect(gate.isCurrent(first)).toBe(false);
  });

  it('invalidate interdit toute reprise d’une requête précédente', () => {
    const gate = new LatestRequestGate();
    const id = gate.begin();
    expect(gate.isCurrent(id)).toBe(true);
    gate.invalidate();
    expect(gate.isCurrent(id)).toBe(false);
    expect(gate.currentId).not.toBe(id);
  });

  it('begin après invalidate réautorise uniquement la nouvelle requête', () => {
    const gate = new LatestRequestGate();
    gate.begin();
    gate.invalidate();
    const fresh = gate.begin();
    expect(gate.isCurrent(fresh)).toBe(true);
    expect(gate.isCurrent(fresh - 1)).toBe(false);
  });
});
