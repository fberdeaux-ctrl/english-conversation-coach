import { useEffect, useState } from 'react';
import { listEnglishVoices, type EnglishVoice } from '../services/speechSynthesisService';

/**
 * Charge les voix anglaises disponibles et les actualise sur l'événement
 * voiceschanged (les voix sont chargées de façon asynchrone par le navigateur).
 */
export function useEnglishVoices(): EnglishVoice[] {
  const [voices, setVoices] = useState<EnglishVoice[]>([]);

  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return;
    const refresh = () => setVoices(listEnglishVoices());
    refresh();
    speechSynthesis.addEventListener('voiceschanged', refresh);
    return () => speechSynthesis.removeEventListener('voiceschanged', refresh);
  }, []);

  return voices;
}
