import type { Message } from '../types';
import CorrectionCard from './CorrectionCard';

interface MessageBubbleProps {
  message: Message;
  onRetryCorrection?: (messageId: string) => void;
  retryingCorrectionId?: string | null;
  isSpeaking?: boolean;
  onListen?: (message: Message) => void;
}

export default function MessageBubble({
  message,
  onRetryCorrection,
  retryingCorrectionId,
  isSpeaking = false,
  onListen,
}: MessageBubbleProps) {
  const isUser = message.role === 'user';
  return (
    <div className={isUser ? 'message-row message-row-user' : 'message-row message-row-assistant'}>
      <div
        className={
          isUser
            ? 'bubble bubble-user'
            : `bubble bubble-assistant${isSpeaking ? ' bubble-speaking' : ''}`
        }
      >
        <p className="bubble-content">{message.content}</p>
        <span className="bubble-date">
          {new Date(message.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
        </span>
        {!isUser && onListen && (
          <button className="listen-button" onClick={() => onListen(message)} title="Écouter cette réponse">
            🔊 Écouter
          </button>
        )}
      </div>
      {isUser && (message.correction || message.correctionUnavailable) && (
        <CorrectionCard
          correction={message.correction}
          unavailable={message.correctionUnavailable}
          onRetry={onRetryCorrection ? () => onRetryCorrection(message.id) : undefined}
          retrying={retryingCorrectionId === message.id}
        />
      )}
    </div>
  );
}
