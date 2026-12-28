import { useEffect, useState } from 'react';
import type { Conversation, Settings } from './types';
import { loadConversations, loadSettings, saveConversations, saveSettings } from './services/storageService';
import HomeScreen from './screens/HomeScreen';
import ChatScreen from './screens/ChatScreen';
import SettingsScreen from './screens/SettingsScreen';

type View = { name: 'home' } | { name: 'chat'; conversationId: string } | { name: 'settings' };

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [conversations, setConversations] = useState<Conversation[]>(loadConversations);
  const [view, setView] = useState<View>({ name: 'home' });

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  const createConversation = () => {
    const now = new Date().toISOString();
    const conversation: Conversation = {
      id: crypto.randomUUID(),
      title: 'Nouvelle conversation',
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    setConversations((prev) => [conversation, ...prev]);
    setView({ name: 'chat', conversationId: conversation.id });
  };

  const updateConversation = (updated: Conversation) => {
    setConversations((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const deleteConversation = (id: string) => {
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (view.name === 'chat' && view.conversationId === id) {
      setView({ name: 'home' });
    }
  };

  if (view.name === 'settings') {
    return (
      <SettingsScreen
        settings={settings}
        conversations={conversations}
        onSave={setSettings}
        onBack={() => setView({ name: 'home' })}
      />
    );
  }

  if (view.name === 'chat') {
    const conversation = conversations.find((c) => c.id === view.conversationId);
    if (!conversation) {
      return (
        <HomeScreen
          conversations={conversations}
          hasApiKey={settings.apiKey.length > 0}
          onCreateConversation={createConversation}
          onOpenConversation={(id) => setView({ name: 'chat', conversationId: id })}
          onDeleteConversation={deleteConversation}
          onOpenSettings={() => setView({ name: 'settings' })}
        />
      );
    }
    return (
      <ChatScreen
        conversation={conversation}
        settings={settings}
        onUpdate={updateConversation}
        onBack={() => setView({ name: 'home' })}
        onOpenSettings={() => setView({ name: 'settings' })}
      />
    );
  }

  return (
    <HomeScreen
      conversations={conversations}
      hasApiKey={settings.apiKey.length > 0}
      onCreateConversation={createConversation}
      onOpenConversation={(id) => setView({ name: 'chat', conversationId: id })}
      onDeleteConversation={deleteConversation}
      onOpenSettings={() => setView({ name: 'settings' })}
    />
  );
}
