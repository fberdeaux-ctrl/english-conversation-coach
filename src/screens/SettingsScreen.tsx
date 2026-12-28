import { useState } from 'react';
import type { Conversation, ModelId, Settings } from '../types';
import { AVAILABLE_MODELS } from '../types';
import { completeChat, errorMessageFor } from '../services/mistralService';
import { buildExport, downloadExport } from '../services/storageService';
import { CONNECTION_TEST_PROMPT } from '../services/prompts';
import ErrorBanner from '../components/ErrorBanner';

interface SettingsScreenProps {
  settings: Settings;
  conversations: Conversation[];
  onSave: (settings: Settings) => void;
  onBack: () => void;
}

export default function SettingsScreen({ settings, conversations, onSave, onBack }: SettingsScreenProps) {
  const [apiKey, setApiKey] = useState(settings.apiKey);
  const [model, setModel] = useState<ModelId>(settings.model);
  const [testState, setTestState] = useState<'idle' | 'loading' | 'success'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const save = () => {
    onSave({ schemaVersion: 1, apiKey: apiKey.trim(), model });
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

  const exportData = () => {
    downloadExport(buildExport({ schemaVersion: 1, apiKey, model }, conversations));
  };

  return (
    <div className="screen">
      <header className="header">
        <button className="button-secondary" onClick={onBack}>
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
          <h2>Données</h2>
          <p className="settings-help">
            {conversations.length} conversation{conversations.length > 1 ? 's' : ''} stockée
            {conversations.length > 1 ? 's' : ''} localement. L'export JSON contient les conversations, les
            corrections et le modèle choisi — jamais la clé API.
          </p>
          <button className="button-secondary" onClick={exportData} disabled={conversations.length === 0}>
            Exporter les données (JSON)
          </button>
        </section>
      </main>
    </div>
  );
}
