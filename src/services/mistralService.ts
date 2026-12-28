import type { Message, ModelId } from '../types';

export const MISTRAL_ENDPOINT = 'https://api.mistral.ai/v1/chat/completions';

export type MistralErrorKind = 'network' | 'auth' | 'rate_limit' | 'api';

export class MistralError extends Error {
  readonly kind: MistralErrorKind;
  readonly status?: number;

  constructor(kind: MistralErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'MistralError';
    this.kind = kind;
    this.status = status;
  }
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/**
 * Appel unique au endpoint chat/completions de l'API Mistral, avec sortie
 * JSON garantie par response_format. La cle API n'est jamais logguee.
 */
export async function completeChat(
  apiKey: string,
  model: ModelId,
  messages: ChatMessage[],
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(MISTRAL_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages,
        response_format: { type: 'json_object' },
      }),
    });
  } catch {
    throw new MistralError(
      'network',
      'Réseau inaccessible : vérifiez votre connexion internet.',
    );
  }

  if (!response.ok) {
    if (response.status === 401) {
      throw new MistralError('auth', 'Clé API invalide ou manquante (HTTP 401).', response.status);
    }
    if (response.status === 429) {
      throw new MistralError(
        'rate_limit',
        'Limite de débit ou quota atteint (HTTP 429). Réessayez dans un instant.',
        response.status,
      );
    }
    throw new MistralError('api', `Erreur de l'API Mistral (HTTP ${response.status}).`, response.status);
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new MistralError('api', "Réponse illisible de l'API Mistral.");
  }
  const content = (data as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]
    ?.message?.content;
  if (typeof content !== 'string' || content.trim().length === 0) {
    throw new MistralError('api', "Réponse de l'API vide ou inattendue.");
  }
  return content;
}

/** Fenêtre glissante des 20 derniers messages pour maîtriser le coût en tokens. */
export function toApiMessages(history: Message[], systemPrompt: string): ChatMessage[] {
  const window = history.slice(-20);
  return [
    { role: 'system', content: systemPrompt },
    ...window.map((m) => ({ role: m.role, content: m.content })),
  ];
}

export function errorMessageFor(error: unknown): string {
  if (error instanceof MistralError) {
    return error.message;
  }
  return 'Une erreur inattendue est survenue. Réessayez.';
}
