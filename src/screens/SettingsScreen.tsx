import { useEffect, useRef, useState } from 'react';
import type { Conversation, MistralVoicePreference, ModelId, Settings, TtsProvider, VoicePreference } from '../types';
import { AVAILABLE_MODELS } from '../types';
import { completeChat, errorMessageFor } from '../services/mistralService';
import { pickDefaultVoice, speakEnglish, stopSpeaking } from '../services/speechSynthesisService';
import { useEnglishVoices } from '../hooks/useEnglishVoices';
import { buildExport, DEFAULT_VOICE_COMMAND, downloadExport } from '../services/storageService';
import { CONNECTION_TEST_PROMPT } from '../services/prompts';
import {
  DEFAULT_MISTRAL_VOICE,
  MISTRAL_VOICES,
  VOICE_TEST_PHRASE,
  generateSpeech,
  ttsErrorMessage,
  type MistralVoice,
} from '../services/mistralTtsService';
import { AudioPlayer } from '../services/audioPlayer';
import ErrorBanner from '../components/ErrorBanner';

interface SettingsScreenProps {
  settings: Settings;
  conversations: Conversation[];
  onSave: (settings: Settings) => void;
  onBack: () => void;
}

const VOICE_TEST_SENTENCE = 'Hello! This is a test of the selected voice. How does it sound to you?';

type MistralTestStatus = 'idle' | 'generating' | 'playing' | 'error';

export default function SettingsScreen({ settings, conversations, onSave, onBack }: SettingsScreenProps) {
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [model, setModel] = useState<ModelId>(settings.model);
  const [voice, setVoice] = useState<VoicePreference | null>(settings.voice);
  const [speechRate, setSpeechRate] = useState(settings.speechRate);
  const [autoSpeak, setAutoSpeak] = useState(settings.autoSpeak);
  const [voiceCommand, setVoiceCommand] = useState(settings.voiceCommand);
  const [autoResumeMic, setAutoResumeMic] = useState(settings.autoResumeMic);
  const [ttsProvider, setTtsProvider] = useState<TtsProvider>(settings.ttsProvider);
  const [mistralVoice, setMistralVoice] = useState<MistralVoicePreference | null>(settings.mistralVoice);
  const [mistralTestStatus, setMistralTestStatus] = useState<MistralTestStatus>('idle');
  const [mistralTestError, setMistralTestError] = useState<string | null>(null);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [testState, setTestState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const voices = useEnglishVoices();
  const mistralTestPlayerRef = useRef<AudioPlayer | null>(null);

  const getMistralTestPlayer = () => {
    if (!mistralTestPlayerRef.current) mistralTestPlayerRef.current = new AudioPlayer();
    return mistralTestPlayerRef.current;
  };

  useEffect(() => {
    return () => {
      mistralTestPlayerRef.current?.dispose();
      mistralTestPlayerRef.current = null;
    };
  }, []);

  const selectedVoiceURI = voice?.voiceURI ?? pickDefaultVoice(voices)?.voiceURI ?? null;
  // Voix Voxtral par défaut TEMPORAIRE (Margaret), en attendant l'écoute comparative.
  const selectedMistralVoiceId = mistralVoice?.id ?? DEFAULT_MISTRAL_VOICE.id;

  const selectVoice = (voiceURI: string) => {
    const found = voices.find((v) => v.voiceURI === voiceURI);
    if (found) {
      setVoice({ voiceURI: found.voiceURI, name: found.name, lang: found.lang });
      setSaved(false);
    }
  };

  const selectMistralVoice = (v: MistralVoice) => {
    setMistralVoice({ id: v.id, name: v.name, accent: v.accent });
    setSaved(false);
  };

  /** Écoute de la phrase de test avec une voix Voxtral, via le proxy local. */
  const testMistralVoice = async (v: MistralVoice) => {
    const player = getMistralTestPlayer();
    player.stop();
    setMistralTestError(null);
    setLastLatencyMs(null);
    setMistralTestStatus('generating');
    const startedAt = performance.now();
    try {
      const blob = await generateSpeech(VOICE_TEST_PHRASE, v.id);
      // Latence mesurée entre la requête et la réception de l'audio.
      setLastLatencyMs(Math.round(performance.now() - startedAt));
      await player.play(blob, {
        onPlay: () => setMistralTestStatus('playing'),
        onEnded: () => setMistralTestStatus('idle'),
        onError: (message) => {
          setMistralTestStatus('error');
          setMistralTestError(message);
        },
      });
    } catch (e) {
      setMistralTestStatus('error');
      setMistralTestError(ttsErrorMessage(e));
    }
  };

  const stopMistralTest = () => {
    mistralTestPlayerRef.current?.stop();
    setMistralTestStatus('idle');
  };

  const save = () => {
    const effectiveVoice =
      voice ??
      (selectedVoiceURI
        ? (() => {
            const found = voices.find((v) => v.voiceURI === selectedVoiceURI);
            return found ? { voiceURI: found.voiceURI, name: found.name, lang: found.lang } : null;
          })()
        : null);
    onSave({
      schemaVersion: 1,
      apiKey: apiKey.trim(),
      model,
      voice: effectiveVoice,
      speechRate,
      autoSpeak,
      voiceCommand: voiceCommand.trim() || DEFAULT_VOICE_COMMAND,
      autoResumeMic,
      ttsProvider,
      mistralVoice,
    });
    setSaved(true);
    setError(null);
  };

  const testConnection = async () => {
    if (!apiKey.trim()) {
      setError('Saisissez une clé API avant de tester.');
      return;
    }
    setTestState('loading');
    setError(null);
    try {
      await completeChat(apiKey.trim(), model, [{ role: 'user', content: CONNECTION_TEST_PROMPT }]);
      setTestState('success');
    } catch (e) {
      setTestState('idle');
      setError(errorMessageFor(e));
    }
  };

  const testVoice = () => {
    const found = voices.find((v) => v.voiceURI === selectedVoiceURI) ?? null;
    speakEnglish(
      VOICE_TEST_SENTENCE,
      {
        voice: found ? { voiceURI: found.voiceURI, name: found.name, lang: found.lang } : null,
        rate: speechRate,
      },
      {
        onError: () => setError("La lecture de test a échoué. Vérifiez que des voix anglaises sont installées sur votre système."),
      },
    );
  };

  const exportData = () => {
    downloadExport(
      buildExport(
        {
          schemaVersion: 1,
          apiKey,
          model,
          voice,
          speechRate,
          autoSpeak,
          voiceCommand,
          autoResumeMic,
          ttsProvider,
          mistralVoice,
        },
        conversations,
      ),
    );
  };

  const goBack = () => {
    stopSpeaking();
    mistralTestPlayerRef.current?.stop();
    onBack();
  };

  return (
    <div className="screen">
      <header className="header">
        <button className="button-secondary" onClick={goBack}>
          ← Accueil
        </button>
        <h1>Réglages</h1>
      </header>

      <main className="content content-narrow">
        {error && <ErrorBanner message={error} onClose={() => setError(null)} />}
        {saved && <div className="success-banner">Réglages enregistrés.</div>}
        {testState === 'success' && <div className="success-banner">Connexion à l'API Mistral réussie.</div>}

        <section className="settings-section">
          <h2>API Mistral</h2>
          <p className="settings-help">
            La clé est stockée uniquement dans le localStorage de ce navigateur. Elle n'est jamais incluse
            dans le code source ni dans les exports JSON. Ne partagez pas cette application telle quelle :
            toute personne y accédant pourrait utiliser votre clé.
          </p>
          <label className="field">
            <span>Clé API</span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                setSaved(false);
                setTestState('idle');
              }}
              placeholder="Collez votre clé API Mistral"
              autoComplete="off"
            />
          </label>
          <label className="field">
            <span>Modèle</span>
            <select value={model} onChange={(e) => setModel(e.target.value as ModelId)}>
              {AVAILABLE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <div className="button-row">
            <button className="button-primary" onClick={save}>
              Enregistrer
            </button>
            <button className="button-secondary" onClick={() => void testConnection()} disabled={testState === 'loading'}>
              {testState === 'loading' ? 'Test en cours…' : 'Tester la connexion'}
            </button>
          </div>
        </section>

        <section className="settings-section">
          <h2>Fournisseur audio (lecture des réponses)</h2>
          <div className="voice-list" role="radiogroup" aria-label="Fournisseur audio">
            <label className="voice-item">
              <input
                type="radio"
                name="ttsProvider"
                checked={ttsProvider === 'browser'}
                onChange={() => {
                  setTtsProvider('browser');
                  setSaved(false);
                }}
              />
              <span className="voice-name">Navigateur (speechSynthesis)</span>
              <span className="voice-lang">repli, aucune configuration</span>
            </label>
            <label className="voice-item">
              <input
                type="radio"
                name="ttsProvider"
                checked={ttsProvider === 'voxtral'}
                onChange={() => {
                  setTtsProvider('voxtral');
                  setSaved(false);
                }}
              />
              <span className="voice-name">Mistral Voxtral (MP3 généré par l'API)</span>
              <span className="voice-lang">nécessite le proxy local</span>
            </label>
          </div>
          <p className="settings-help">
            Avec « Mistral Voxtral », l'audio est généré par l'API Mistral via le proxy local
            (« npm run proxy » dans un second terminal). La clé API du proxy reste côté serveur
            (variable d'environnement) : elle n'est jamais dans le navigateur, le bundle ou les exports.
            En cas d'erreur (réseau, timeout, quota, réponse invalide), un message discret s'affiche et
            la lecture bascule automatiquement sur speechSynthesis. Le fournisseur par défaut hors
            configuration est « Navigateur » (feature flag VITE_TTS_PROVIDER=browser|voxtral).
          </p>

          {ttsProvider === 'voxtral' && (
            <div className="mistral-voices">
              <h3>Comparaison des voix Voxtral</h3>
              <p className="settings-help">
                Phrase identique pour toutes les voix :<br />
                <em>« {VOICE_TEST_PHRASE} »</em>
              </p>
              <div className="voice-list" role="radiogroup" aria-label="Voix Voxtral">
                {MISTRAL_VOICES.map((v) => (
                  <div key={v.id} className="voice-item">
                    <input
                      type="radio"
                      name="mistralVoice"
                      checked={selectedMistralVoiceId === v.id}
                      onChange={() => selectMistralVoice(v)}
                      aria-label={`Choisir ${v.name}`}
                    />
                    <span className="voice-name">
                      {v.name} <span className="voice-lang">{v.accent}</span>
                      <br />
                      <span className="voice-lang">ID : {v.id}</span>
                    </span>
                    <button
                      className="button-secondary"
                      onClick={() => void testMistralVoice(v)}
                      disabled={mistralTestStatus === 'generating'}
                    >
                      🔊 Écouter
                    </button>
                  </div>
                ))}
              </div>
              <div className="button-row">
                {(mistralTestStatus === 'generating' || mistralTestStatus === 'playing') && (
                  <button className="button-secondary" onClick={stopMistralTest}>
                    ⏹️ Stop
                  </button>
                )}
                {lastLatencyMs !== null && (
                  <span className="settings-help">Latence requête → audio : {lastLatencyMs} ms</span>
                )}
              </div>
              {mistralTestStatus === 'generating' && <p className="settings-help">Génération…</p>}
              {mistralTestStatus === 'playing' && <p className="settings-help">Lecture…</p>}
              {mistralTestStatus === 'error' && (
                <p className="settings-help mistral-test-error">
                  Erreur{mistralTestError ? ` : ${mistralTestError}` : ''}
                </p>
              )}
              <p className="settings-help">
                Voix par défaut temporaire : Margaret (voice_447), en attendant votre écoute comparative.
                Sélectionnez votre voix préférée avec le bouton radio puis enregistrez : seul le choix de
                la voix et l'activation du provider sont sauvegardés, jamais de clé API.
              </p>
            </div>
          )}
        </section>

        <section className="settings-section">
          <h2>Voix navigateur (fournisseur « Navigateur »)</h2>
          <p className="settings-help">
            Ces réglages s'appliquent lorsque le fournisseur « Navigateur » est sélectionné.
            L'API ne garantit pas le genre d'une voix : écoutez le bouton « Tester la voix » pour confirmer
            que la voix vous convient. Microsoft Zira est proposée par défaut si elle est disponible, sinon
            Google US English.
          </p>
          {voices.length === 0 ? (
            <p className="settings-help">Aucune voix anglaise détectée sur ce système.</p>
          ) : (
            <div className="voice-list" role="radiogroup" aria-label="Voix anglaises">
              {voices.map((v) => (
                <label key={v.voiceURI} className="voice-item">
                  <input
                    type="radio"
                    name="voice"
                    value={v.voiceURI}
                    checked={selectedVoiceURI === v.voiceURI}
                    onChange={() => selectVoice(v.voiceURI)}
                  />
                  <span className="voice-name">{v.name}</span>
                  <span className="voice-lang">{v.lang}</span>
                </label>
              ))}
            </div>
          )}
          <div className="button-row">
            <button className="button-secondary" onClick={testVoice} disabled={voices.length === 0}>
              🔊 Tester la voix
            </button>
          </div>
          <label className="field">
            <span>Vitesse de lecture : {speechRate.toFixed(1)}×</span>
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.1}
              value={speechRate}
              onChange={(e) => setSpeechRate(Number(e.target.value))}
            />
          </label>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={autoSpeak}
              onChange={(e) => setAutoSpeak(e.target.checked)}
            />
            <span>Lire automatiquement les réponses de l'IA (les corrections ne sont jamais lues)</span>
          </label>
        </section>

        <section className="settings-section">
          <h2>Dictée vocale</h2>
          <p className="settings-help">
            Commande prononcée en fin de dictée pour arrêter le micro et envoyer le message à l'IA.
            « Stop » est un mot courant : un faux déclencheur est possible si vous terminez une phrase
            par ce mot. Pour l'éviter, choisissez une commande plus longue, par exemple « Stop and send ».
            La commande n'est détectée que dans les résultats finaux, jamais pendant que vous parlez.
          </p>
          <label className="field">
            <span>Commande vocale d'envoi</span>
            <input
              type="text"
              value={voiceCommand}
              onChange={(e) => {
                setVoiceCommand(e.target.value);
                setSaved(false);
              }}
              placeholder="Stop"
            />
          </label>
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={autoResumeMic}
              onChange={(e) => {
                setAutoResumeMic(e.target.checked);
                setSaved(false);
              }}
            />
            <span>Reprendre automatiquement le micro après la réponse de l'IA</span>
          </label>
          <p className="settings-help">
            Quand ce réglage est actif, le micro se rallume tout seul après la lecture de la réponse
            (si le flux vocal était actif). Un clic sur « Arrêter » reste prioritaire : il coupe le
            micro durablement, sans reprise automatique.
          </p>
        </section>

        <section className="settings-section">
          <h2>Données</h2>
          <p className="settings-help">
            {conversations.length} conversation{conversations.length > 1 ? 's' : ''} stockée
            {conversations.length > 1 ? 's' : ''} localement. L'export JSON contient les conversations, les
            corrections et les réglages non sensibles (modèle, voix, fournisseur audio) — jamais la clé API.
          </p>
          <button className="button-secondary" onClick={exportData} disabled={conversations.length === 0}>
            Exporter les données (JSON)
          </button>
        </section>

        <div className="button-row">
          <button className="button-primary" onClick={save}>
            Enregistrer les réglages
          </button>
        </div>
      </main>
    </div>
  );
}
