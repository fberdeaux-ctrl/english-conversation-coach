import { useCallback, useEffect, useRef, useState } from 'react';
import type { Conversation, Message, Settings } from '../types';
import { completeChat, errorMessageFor, toApiMessages } from '../services/mistralService';
import { parseCorrectionOnly, parseStructuredReply } from '../services/correctionParser';
import { speakEnglish, stopSpeaking } from '../services/speechSynthesisService';
import { useDictation } from '../hooks/useDictation';
import { CORRECTION_RETRY_PROMPT, SYSTEM_PROMPT } from '../services/prompts';
import MessageBubble from '../components/MessageBubble';
import ErrorBanner from '../components/ErrorBanner';
import MicroButton from '../components/MicroButton';
import SubtitleBar from '../components/SubtitleBar';

interface ChatScreenProps {
  conversation: Conversation;
  settings: Settings;
  onUpdate: (conversation: Conversation) => void;
  onBack: () => void;
  onOpenSettings: () => void;
}

function titleFrom(text: string): string {
  const trimmed = text.trim();
  return trimmed.length > 40 ? `${trimmed.slice(0, 40)}…` : trimmed;
}

export default function ChatScreen({ conversation, settings, onUpdate, onBack, onOpenSettings }: ChatScreenProps) {
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [subtitleText, setSubtitleText] = useState<string | null>(null);
  const [wordCharIndex, setWordCharIndex] = useState<number | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const dictationBaseRef = useRef('');
  const sendingRef = useRef(false);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation.messages.length, isLoading]);

  const stopReading = useCallback(() => {
    stopSpeaking();
    setSpeakingId(null);
    setSubtitleText(null);
    setWordCharIndex(null);
    setIsAudioPlaying(false);
  }, []);

  const readAloud = useCallback(
    (message: Message) => {
      stopSpeaking();
      setSpeakingId(message.id);
      setSubtitleText(message.content);
      setWordCharIndex(null);
      setIsAudioPlaying(false);
      speakEnglish(
        message.content,
        { voice: settings.voice, rate: settings.speechRate },
        {
          onStart: () => setIsAudioPlaying(true),
          onEnd: () => {
            setIsAudioPlaying(false);
            setSpeakingId(null);
            setSubtitleText(null);
            setWordCharIndex(null);
          },
          onError: () => {
            setIsAudioPlaying(false);
            setSpeakingId(null);
            setSubtitleText(null);
            setWordCharIndex(null);
            setError('La lecture audio a échoué. Vérifiez les voix disponibles dans les Réglages.');
          },
          onBoundary: (charIndex) => setWordCharIndex(charIndex),
        },
      );
    },
    [settings.voice, settings.speechRate],
  );

  const send = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    // Garde-fou contre les doubles envois (double détection de commande,
    // double clic, Entrée répétée…).
    if (!text || isLoading || sendingRef.current) return;
    if (!settings.apiKey) {
      setError('Clé API manquante : configurez-la dans les Réglages.');
      return;
    }
    sendingRef.current = true;

    // Le mode continu reste actif après un envoi manuel : seul le clic sur
    // « Arrêter » (ou la commande vocale) désactive l'écoute (voir useDictation).
    stopReading();
    const userMessage: Message = {
      id: crypto.randomUUID(),
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };
    const history = [...conversation.messages, userMessage];
    const title = conversation.messages.length === 0 ? titleFrom(text) : conversation.title;
    onUpdate({
      ...conversation,
      title,
      updatedAt: new Date().toISOString(),
      messages: history,
    });
    setInput('');
    setIsLoading(true);
    setError(null);

    try {
      const raw = await completeChat(settings.apiKey, settings.model, toApiMessages(history, SYSTEM_PROMPT));
      const parsed = parseStructuredReply(raw);
      const assistantMessage: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: parsed.reply,
        createdAt: new Date().toISOString(),
      };
      const updatedMessages = history.map((m) =>
        m.id === userMessage.id
          ? {
              ...m,
              correction: parsed.correction ?? undefined,
              correctionUnavailable: parsed.correctionUnavailable,
            }
          : m,
      );
      onUpdate({
        ...conversation,
        title,
        updatedAt: new Date().toISOString(),
        messages: [...updatedMessages, assistantMessage],
      });
      // Seule la réponse de l'IA est lue : les corrections restent visibles
      // à l'écran mais ne sont jamais lues automatiquement.
      if (settings.autoSpeak) {
        readAloud(assistantMessage);
      }
    } catch (e) {
      setError(errorMessageFor(e));
    } finally {
      setIsLoading(false);
      sendingRef.current = false;
    }
  };

  const handleVoiceCommand = (textWithoutCommand: string) => {
    const cleaned = textWithoutCommand.trim();
    if (!cleaned) {
      setNotice(`Dictez d'abord votre message, puis dites « ${settings.voiceCommand} » pour l'envoyer.`);
      return;
    }
    setInput(cleaned);
    if (isLoading || sendingRef.current) {
      setNotice('Commande détectée. Message prêt : cliquez sur « Envoyer ».');
      return;
    }
    setNotice('Commande détectée, message envoyé.');
    void send(cleaned);
  };

  const { micState, start, stop, abort, resetError } = useDictation(
    {
      onTranscript: (finalText, interimText) => {
        // Texte final cumulé (qui survit aux redémarrages) + intermédiaire
        // affiché séparément. L'ensemble reste modifiable dans le champ :
        // rien n'est envoyé sans clic sur « Envoyer » ou commande vocale.
        setInput(dictationBaseRef.current + finalText + interimText);
      },
      onError: (message) => setError(message),
      onNotice: (message) => setNotice(message),
      onCommand: handleVoiceCommand,
    },
    { command: settings.voiceCommand },
  );

  // Arrêt propre de la dictée et de la lecture à la destruction du composant
  // (changement d'écran, fermeture, navigation).
  useEffect(() => {
    return () => {
      abort();
      stopSpeaking();
    };
  }, [abort]);

  const startDictation = () => {
    // Préserve le préfixe éventuellement présent dans le champ de saisie.
    dictationBaseRef.current = input.length > 0 && !input.endsWith(' ') ? `${input} ` : input;
    setError(null);
    setNotice(null);
    resetError();
    start();
  };

  const patchMessage = (messageId: string, patch: Partial<Message>): Conversation => ({
    ...conversation,
    updatedAt: new Date().toISOString(),
    messages: conversation.messages.map((m) => (m.id === messageId ? { ...m, ...patch } : m)),
  });

  const retryCorrection = async (messageId: string) => {
    const target = conversation.messages.find((m) => m.id === messageId);
    if (!target || retryingId) return;
    setRetryingId(messageId);
    setError(null);
    try {
      const raw = await completeChat(settings.apiKey, settings.model, [
        { role: 'system', content: CORRECTION_RETRY_PROMPT },
        { role: 'user', content: target.content },
      ]);
      const correction = parseCorrectionOnly(raw);
      onUpdate(
        patchMessage(messageId, {
          correction: correction ?? undefined,
          correctionUnavailable: correction ? false : true,
        }),
      );
      if (!correction) {
        setError("La correction reste indisponible pour ce message. Réessayez plus tard.");
      }
    } catch (e) {
      setError(errorMessageFor(e));
    } finally {
      setRetryingId(null);
    }
  };

  const corrections = conversation.messages.filter((m) => m.correction || m.correctionUnavailable);

  return (
    <div className="screen">
      <header className="header">
        <button className="button-secondary" onClick={onBack}>
          ← Accueil
        </button>
        <h1 className="header-title">{conversation.title}</h1>
        <button className="button-secondary" onClick={onOpenSettings}>
          Réglages
        </button>
      </header>

      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}
      {notice && (
        <div className="info-banner" role="status">
          {notice}
        </div>
      )}

      <div className="chat-layout">
        <main className="chat-main">
          <div className="message-list">
            {conversation.messages.length === 0 && (
              <p className="empty-state">
                Écrivez ou dictez votre premier message en anglais pour démarrer la conversation.
              </p>
            )}
            {conversation.messages.map((message) => (
              <MessageBubble
                key={message.id}
                message={message}
                onRetryCorrection={retryCorrection}
                retryingCorrectionId={retryingId}
                isSpeaking={speakingId === message.id}
                onListen={message.role === 'assistant' ? readAloud : undefined}
              />
            ))}
            {isLoading && <p className="loading-indicator">L'IA réfléchit…</p>}
            <div ref={bottomRef} />
          </div>

          {subtitleText !== null && (
            <SubtitleBar
              text={subtitleText}
              wordCharIndex={wordCharIndex}
              isAudioPlaying={isAudioPlaying}
              onStop={stopReading}
            />
          )}

          <div className="input-bar">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Écrivez ou dictez en anglais… (Entrée pour envoyer, Maj+Entrée pour une nouvelle ligne)"
              rows={2}
              disabled={isLoading}
            />
            <MicroButton state={micState} onStart={startDictation} onStop={stop} />
            <button className="button-primary" onClick={() => void send()} disabled={isLoading || !input.trim()}>
              Envoyer
            </button>
          </div>
        </main>

        <aside className="corrections-panel">
          <h2>Corrections ({corrections.length})</h2>
          {corrections.length === 0 ? (
            <p className="empty-state">Les corrections de vos messages apparaîtront ici.</p>
          ) : (
            corrections.map((m) => (
              <MessageBubble
                key={m.id}
                message={m}
                onRetryCorrection={retryCorrection}
                retryingCorrectionId={retryingId}
              />
            ))
          )}
        </aside>
      </div>
    </div>
  );
}
