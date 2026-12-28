import type { Conversation } from '../types';

interface HomeScreenProps {
  conversations: Conversation[];
  hasApiKey: boolean;
  onCreateConversation: () => void;
  onOpenConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onOpenSettings: () => void;
}

export default function HomeScreen({
  conversations,
  hasApiKey,
  onCreateConversation,
  onOpenConversation,
  onDeleteConversation,
  onOpenSettings,
}: HomeScreenProps) {
  const sorted = [...conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <div className="screen">
      <header className="header">
        <h1>English Conversation Coach</h1>
        <button className="button-secondary" onClick={onOpenSettings}>
          Réglages
        </button>
      </header>

      <main className="content">
        {!hasApiKey && (
          <div className="warning-banner">
            Clé API non configurée. Ouvrez les <button className="link-button" onClick={onOpenSettings}>Réglages</button> pour
            saisir votre clé Mistral avant de converser.
          </div>
        )}

        <button className="button-primary" onClick={onCreateConversation}>
          + Nouvelle conversation
        </button>

        <h2>Conversations précédentes</h2>
        {sorted.length === 0 ? (
          <p className="empty-state">Aucune conversation pour le moment. Lancez-vous !</p>
        ) : (
          <ul className="conversation-list">
            {sorted.map((conversation) => (
              <li key={conversation.id} className="conversation-item">
                <button className="conversation-open" onClick={() => onOpenConversation(conversation.id)}>
                  <span className="conversation-title">{conversation.title}</span>
                  <span className="conversation-meta">
                    {new Date(conversation.updatedAt).toLocaleDateString('fr-FR')} ·{' '}
                    {conversation.messages.length} message{conversation.messages.length > 1 ? 's' : ''}
                  </span>
                </button>
                <button
                  className="button-danger"
                  onClick={() => onDeleteConversation(conversation.id)}
                  aria-label={`Supprimer ${conversation.title}`}
                >
                  Supprimer
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
