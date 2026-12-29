import { useEffect, useRef, useState } from 'react';
import type { Conversation, Message, Settings } from '../types';
import { completeChat, errorMessageFor, toApiMessages } from '../services/mistralService';
import { parseCorrectionOnly, parseStructuredReply } from '../services/correctionParser';
import { speakEnglish, stopSpeaking } from '../services/speechSynthesisService';
import { generateSpeech, ttsErrorMessage } from '../services/mistralTtsService';
import { AudioPlayer } from '../services/audioPlayer';
import { canAutoResume } from '../services/autoResumePolicy';
import type { MicState } from '../services/speechRecognitionService';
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

/**
 * Machine à états de la conversation vocale :
 * - idle         : pas de tour de l'IA en cours (micro à l'arrêt ou en écoute) ;
 * - waitingForAI : message envoyé, l'IA génère (micro suspendu) ;
 * - aiSpeaking   : l'IA lit sa réponse (micro suspendu, résultats ignorés).
 * Combinée à micState (inactive / listening / error / unsupported) du hook
 * useDictation, elle produit les états affichés : « À vous, micro en écoute »,
 * « L'IA réfléchit », « L'IA parle, micro temporairement coupé »,
 * « Micro coupé manuellement ».
 */
type ConversationPhase = 'idle' | 'waitingForAI' | 'aiSpeaking';

const RESUME_DELAY_MS = 400;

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
  const [phase, setPhase] = useState<ConversationPhase>('idle');
  const [showResumeButton, setShowResumeButton] = useState(false);
  const [manuallyStopped, setManuallyStopped] = useState(false);
  const [ttsStatus, setTtsStatus] = useState<'idle' | 'generating' | 'playing' | 'error'>('idle');
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const dictationBaseRef = useRef('');
  const sendingRef = useRef(false);
  // Flux conversation vocale : true si le micro était allumé (ou si l'envoi
  // vient de la commande vocale) au moment de l'envoi. Conditionne la reprise
  // automatique après la réponse de l'IA.
  const voiceFlowRef = useRef(false);
  // Identifiant de la réponse la plus récente : une ancienne utterance
  // (annulée ou terminée tardivement) ne peut pas relancer le micro.
  const responseIdRef = useRef(0);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const phaseRef = useRef<ConversationPhase>('idle');
  phaseRef.current = phase;
  const micStateRef = useRef<MicState>('inactive');
  // Références vers les fonctions du hook (initialisées après son appel) :
  // évite tout problème d'ordre de déclaration dans les closures.
  const suspendRef = useRef<() => void>(() => {});
  const resumeRef = useRef<() => boolean>(() => false);
  const audioPlayerRef = useRef<AudioPlayer | null>(null);
  const getAudioPlayer = () => {
    if (!audioPlayerRef.current) audioPlayerRef.current = new AudioPlayer();
    return audioPlayerRef.current;
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation.messages.length, isLoading]);

  const clearResumeTimer = () => {
    if (resumeTimerRef.current !== null) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  };

  const stopReading = () => {
    // Invalide les reprises en attente liées à la lecture en cours.
    responseIdRef.current++;
    clearResumeTimer();
    stopSpeaking();
    audioPlayerRef.current?.stop();
    setTtsStatus('idle');
    setAnalyser(null);
    setSpeakingId(null);
    setSubtitleText(null);
    setWordCharIndex(null);
    setIsAudioPlaying(false);
  };

  /**
   * Planifie la reprise du micro après la fin d'un tour de l'IA (délai de
   * 400 ms pour laisser l'audio se terminer complètement). La politique
   * canAutoResume vérifie : réglage activé, flux vocal actif, composant
   * monté, page visible, réponse à jour, tour de l'IA toujours en cours.
   * En cas de refus du navigateur : bouton « Reprendre le micro », sans boucle.
   */
  const scheduleAutoResume = (responseId: number) => {
    clearResumeTimer();
    resumeTimerRef.current = setTimeout(() => {
      resumeTimerRef.current = null;
      if (!mountedRef.current || responseId !== responseIdRef.current) return;
      const stillInTurn = phaseRef.current === 'waitingForAI' || phaseRef.current === 'aiSpeaking';
      setPhase('idle');
      const allowed = canAutoResume({
        settingEnabled: settings.autoResumeMic,
        voiceFlowActive: voiceFlowRef.current,
        mounted: mountedRef.current,
        pageVisible: document.visibilityState === 'visible',
        responseIdCurrent: responseId === responseIdRef.current,
        inTurn: stillInTurn,
      });
      if (!allowed) return;
      const ok = resumeRef.current();
      if (ok) {
        setShowResumeButton(false);
        setManuallyStopped(false);
        setNotice(null);
      } else {
        setShowResumeButton(true);
        setNotice('Reprise automatique bloquée par le navigateur. Cliquez sur « Reprendre le micro ».');
      }
    }, RESUME_DELAY_MS);
  };

  /**
   * Lecture d'une réponse selon le fournisseur audio choisi.
   * responseId n'est fourni que pour les réponses du tour en cours (pas pour
   * une réécoute manuelle) : seule une lecture à jour peut déclencher la
   * reprise automatique du micro.
   */
  const readAloud = (message: Message, responseId?: number) => {
    if (settings.ttsProvider === 'mistral') {
      void readAloudMistral(message, responseId);
      return;
    }
    // Fournisseur « Navigateur » : speechSynthesis (chemin historique).
    stopSpeaking();
    audioPlayerRef.current?.stop();
    setTtsStatus('idle');
    setAnalyser(null);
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
          if (responseId !== undefined && responseId === responseIdRef.current) {
            scheduleAutoResume(responseId);
          }
        },
        onError: () => {
          setIsAudioPlaying(false);
          setSpeakingId(null);
          setSubtitleText(null);
          setWordCharIndex(null);
          setError('La lecture audio a échoué. Vérifiez les voix disponibles dans les Réglages.');
          if (responseId !== undefined && responseId === responseIdRef.current) {
            scheduleAutoResume(responseId);
          }
        },
        onBoundary: (charIndex) => setWordCharIndex(charIndex),
      },
    );
  };

  /**
   * Fournisseur « Mistral Voxtral » : MP3 généré par l'API via le proxy local,
   * lu avec HTMLAudioElement + Web Audio (jamais speechSynthesis).
   * - L'API ne fourni pas de timestamps : pas de surbrillance mot à mot,
   *   le sous-titre complet reste affiché pendant toute la lecture.
   * - Seule la fin NATURELLE (onEnded) peut planifier la reprise du micro.
   * - Erreur ou annulation : message clair, proposal explicite de retour au
   *   fournisseur « Navigateur », aucune reprise automatique, aucun basculement
   *   silencieux et aucune boucle de nouvelles tentatives.
   */
  const readAloudMistral = async (message: Message, responseId?: number) => {
    if (!settings.mistralVoice) {
      setPhase('idle');
      setError('Aucune voix Mistral sélectionnée : choisissez une voix dans les Réglages, ou repassez au fournisseur « Navigateur ».');
      if (voiceFlowRef.current) setShowResumeButton(true);
      return;
    }
    const player = getAudioPlayer();
    player.stop(); // arrête l'audio précédent avant d'en commencer un nouveau
    stopSpeaking();
    setSpeakingId(message.id);
    setSubtitleText(message.content);
    setWordCharIndex(null);
    setIsAudioPlaying(false);
    setAnalyser(null);
    setTtsStatus('generating');
    setError(null);
    try {
      const blob = await generateSpeech(message.content, settings.mistralVoice.id, 'en');
      // Une réponse plus récente est arrivée pendant la génération : on abandonne.
      if (!mountedRef.current || (responseId !== undefined && responseId !== responseIdRef.current)) return;
      await player.play(blob, {
        onPlay: () => {
          setTtsStatus('playing');
          setIsAudioPlaying(true);
          setAnalyser(player.getAnalyser());
        },
        onEnded: () => {
          // Fin NATURELLE de l'audio : seul événement qui planifie la reprise.
          setTtsStatus('idle');
          setIsAudioPlaying(false);
          setAnalyser(null);
          setSpeakingId(null);
          setSubtitleText(null);
          if (responseId !== undefined && responseId === responseIdRef.current) {
            scheduleAutoResume(responseId);
          }
        },
        onError: (msg) => {
          setTtsStatus('error');
          setIsAudioPlaying(false);
          setAnalyser(null);
          setSpeakingId(null);
          setSubtitleText(null);
          setPhase('idle');
          setError(`${msg} Vous pouvez repasser au fournisseur « Navigateur » dans les Réglages.`);
          if (voiceFlowRef.current) setShowResumeButton(true); // reprise MANUELLE uniquement
        },
      });
    } catch (e) {
      if (!mountedRef.current || (responseId !== undefined && responseId !== responseIdRef.current)) return;
      setTtsStatus('error');
      setIsAudioPlaying(false);
      setSpeakingId(null);
      setSubtitleText(null);
      setPhase('idle');
      setError(`${ttsErrorMessage(e)} Basculez sur le fournisseur « Navigateur » dans les Réglages pour continuer.`);
      if (voiceFlowRef.current) setShowResumeButton(true);
    }
  };

  const send = async (textOverride?: string, options?: { voiceFlow?: boolean }) => {
    const text = (textOverride ?? input).trim();
    // Garde-fou contre les doubles envois (double détection de commande,
    // double clic, Entrée répétée…).
    if (!text || isLoading || sendingRef.current) return;
    if (!settings.apiKey) {
      setError('Clé API manquante : configurez-la dans les Réglages.');
      return;
    }
    sendingRef.current = true;

    // Suspension du micro pendant le tour de l'IA (génération + lecture) :
    // évite que la voix de l'IA soit retranscrite. La reprise automatique
    // n'aura lieu que si le flux conversation était actif avant l'envoi.
    const wasListening = micStateRef.current === 'listening';
    voiceFlowRef.current = options?.voiceFlow === true || wasListening;
    if (wasListening || options?.voiceFlow === true) {
      suspendRef.current();
    }
    setShowResumeButton(false);
    setManuallyStopped(false);
    setPhase('waitingForAI');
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
    setNotice(null);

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
      const responseId = ++responseIdRef.current;
      if (settings.autoSpeak) {
        setPhase('aiSpeaking');
        readAloud(assistantMessage, responseId);
      } else {
        // Pas de lecture audio : reprise automatique courte si autorisée.
        scheduleAutoResume(responseId);
      }
    } catch (e) {
      setError(errorMessageFor(e));
      // Erreur API : message clair, et une SEULE tentative de reprise du micro
      // si le flux vocal était actif (pas de boucle).
      scheduleAutoResume(responseIdRef.current);
    } finally {
      setIsLoading(false);
      sendingRef.current = false;
    }
  };

  const handleVoiceCommand = (textWithoutCommand: string) => {
    // Pendant un tour de l'IA, on ignore les commandes (et les résultats).
    if (phaseRef.current !== 'idle') return;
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
    // L'envoi par commande vocale active le flux conversation : la reprise
    // automatique du micro sera autorisée après la réponse de l'IA.
    void send(cleaned, { voiceFlow: true });
  };

  const { micState, start, stop, abort, suspend, resume, resetError } = useDictation(
    {
      onTranscript: (finalText, interimText) => {
        // Pendant un tour de l'IA, les résultats de reconnaissance sont ignorés.
        if (phaseRef.current !== 'idle') return;
        setInput(dictationBaseRef.current + finalText + interimText);
      },
      onError: (message) => {
        setError(message);
        // Échec d'une reprise automatique : proposer la reprise manuelle.
        if (voiceFlowRef.current) setShowResumeButton(true);
      },
      onNotice: (message) => setNotice(message),
      onCommand: handleVoiceCommand,
    },
    { command: settings.voiceCommand },
  );
  micStateRef.current = micState;
  suspendRef.current = suspend;
  resumeRef.current = resume;

  // Destruction du composant (changement d'écran, de conversation, fermeture) :
  // micro libéré et aucune reprise automatique possible ensuite.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      voiceFlowRef.current = false;
      responseIdRef.current++;
      clearResumeTimer();
      abort();
      stopSpeaking();
      audioPlayerRef.current?.dispose();
      audioPlayerRef.current = null;
    };
  }, [abort]);

  // Page en arrière-plan : micro coupé, reprise automatique annulée.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'hidden') return;
      const wasActive = voiceFlowRef.current || micStateRef.current === 'listening';
      voiceFlowRef.current = false;
      responseIdRef.current++;
      clearResumeTimer();
      abort();
      setPhase('idle');
      if (wasActive) {
        setShowResumeButton(true);
        setNotice('Micro coupé (page en arrière-plan). Cliquez sur « Reprendre le micro » pour continuer.');
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [abort]);

  const startDictation = () => {
    dictationBaseRef.current = input.length > 0 && !input.endsWith(' ') ? `${input} ` : input;
    setError(null);
    setNotice(null);
    setShowResumeButton(false);
    setManuallyStopped(false);
    setPhase('idle');
    voiceFlowRef.current = true; // mode conversation activé manuellement
    resetError();
    start();
  };

  // Arrêt VOLONTAIRE : accessible dans toutes les phases, il interdit toute
  // reprise automatique ultérieure (même après une réponse de l'IA).
  const handleManualStop = () => {
    voiceFlowRef.current = false;
    responseIdRef.current++;
    clearResumeTimer();
    stop();
    setPhase('idle');
    setManuallyStopped(true);
    setShowResumeButton(false);
    setNotice(null);
  };

  const handleManualResume = () => {
    dictationBaseRef.current = input.length > 0 && !input.endsWith(' ') ? `${input} ` : input;
    voiceFlowRef.current = true;
    const ok = resume();
    if (ok) {
      setShowResumeButton(false);
      setManuallyStopped(false);
      setNotice(null);
      setPhase('idle');
    } else {
      setNotice('Le navigateur refuse la reprise du micro. Vérifiez les permissions ou réessayez.');
    }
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

  const statusLabel =
    micState === 'error'
      ? 'Erreur micro — réessayez ou utilisez le texte'
      : ttsStatus === 'generating'
        ? 'Génération audio Mistral…'
        : phase === 'waitingForAI'
        ? "L'IA réfléchit"
        : phase === 'aiSpeaking'
          ? "L'IA parle, micro temporairement coupé"
          : micState === 'listening'
            ? 'À vous, micro en écoute'
            : manuallyStopped
              ? 'Micro coupé manuellement'
              : null;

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
                onListen={message.role === 'assistant' ? () => readAloud(message) : undefined}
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
              analyser={analyser}
              realSignal={settings.ttsProvider === 'mistral' && ttsStatus === 'playing'}
              onStop={stopReading}
            />
          )}

          {(statusLabel !== null || showResumeButton) && (
            <div className="conversation-status" role="status">
              {statusLabel !== null && <span className="conversation-status-label">{statusLabel}</span>}
              {showResumeButton && (
                <button className="button-primary" onClick={handleManualResume}>
                  🎙️ Reprendre le micro
                </button>
              )}
            </div>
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
            <MicroButton
              state={micState}
              onStart={startDictation}
              onStop={handleManualStop}
              forceStop={phase !== 'idle'}
            />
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
