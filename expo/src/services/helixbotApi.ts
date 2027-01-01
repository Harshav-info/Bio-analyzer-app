import { supabase } from '../lib/supabase';
import {
  type BioAnalyzerContextSnapshot,
  type ContextAvailability,
  type ResolvedHelixBotContext,
  type ToolKey,
} from '../context/BioAnalyzerContext';

export const HELIXBOT_REQUEST_TIMEOUT_MS = 35_000;
export const HELIXBOT_MAX_MESSAGE_CHARS = 1500;
export const HELIXBOT_MAX_HISTORY_TURNS = 12;

export type HelixBotApiErrorKind =
  | 'config'
  | 'auth'
  | 'validation'
  | 'rate_limit'
  | 'timeout'
  | 'unavailable'
  | 'server'
  | 'cancelled';

export class HelixBotApiError extends Error {
  readonly kind: HelixBotApiErrorKind;
  readonly status?: number;

  constructor(kind: HelixBotApiErrorKind, message: string, status?: number) {
    super(message);
    this.name = 'HelixBotApiError';
    this.kind = kind;
    this.status = status;
  }
}

export interface HelixBotHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface HelixBotContextEnvelope {
  active_tab: ToolKey;
  availability: ContextAvailability;
  active_snapshot: BioAnalyzerContextSnapshot | null;
  preserved_snapshot: BioAnalyzerContextSnapshot | null;
}

export interface HelixBotChatRequestPayload {
  message: string;
  history: HelixBotHistoryTurn[];
  context?: HelixBotContextEnvelope | null;
}

export interface HelixBotChatResponse {
  status: 'ok';
  reply: string;
  model: string;
  context_used: {
    tool_key: ToolKey | null;
    availability: ContextAvailability;
    analysis_id: string | null;
  };
  usage: {
    input_tokens: number | null;
    output_tokens: number | null;
  };
  latency_ms: number;
  disclaimer: string;
}

export function getHelixBotApiBaseUrl(rawUrl?: string): string {
  const configured = (rawUrl ?? process.env.EXPO_PUBLIC_API_URL ?? '').trim().replace(/\/+$/, '');
  if (!configured) {
    throw new HelixBotApiError(
      'config',
      'HelixBot backend URL is not configured (EXPO_PUBLIC_API_URL is missing).'
    );
  }
  if (!/^https?:\/\/.+/i.test(configured)) {
    throw new HelixBotApiError(
      'config',
      'EXPO_PUBLIC_API_URL must start with http:// or https://.'
    );
  }
  return configured;
}

export function buildHelixBotContextEnvelope(
  resolved: ResolvedHelixBotContext | null | undefined
): HelixBotContextEnvelope | null {
  if (!resolved) return null;
  return {
    active_tab: resolved.activeTab,
    availability: resolved.availability,
    active_snapshot: resolved.activeSnapshot ?? null,
    preserved_snapshot: resolved.preservedSnapshot ?? null,
  };
}

export function buildHelixBotChatRequest(params: {
  message: string;
  history?: HelixBotHistoryTurn[];
  resolvedContext?: ResolvedHelixBotContext | null;
}): HelixBotChatRequestPayload {
  const trimmed = params.message.trim();
  if (!trimmed) {
    throw new HelixBotApiError('validation', 'Please enter a question before sending.');
  }
  if (trimmed.length > HELIXBOT_MAX_MESSAGE_CHARS) {
    throw new HelixBotApiError(
      'validation',
      `Message is too long (maximum ${HELIXBOT_MAX_MESSAGE_CHARS} characters).`
    );
  }

  const sanitizedHistory = (params.history ?? [])
    .filter((t) => t.content && t.content.trim().length > 0)
    .slice(-HELIXBOT_MAX_HISTORY_TURNS)
    .map((t) => ({
      role: t.role,
      content: t.content.trim().slice(0, 2000),
    }));

  return {
    message: trimmed,
    history: sanitizedHistory,
    context: buildHelixBotContextEnvelope(params.resolvedContext),
  };
}

function mapHelixBotHttpError(status: number, detail: string): HelixBotApiError {
  if (status === 401 || status === 403) {
    return new HelixBotApiError('auth', 'Your session expired. Please sign in again to use HelixBot.', status);
  }
  if (status === 400 || status === 413 || status === 422) {
    return new HelixBotApiError('validation', detail || 'Invalid HelixBot request.', status);
  }
  if (status === 429) {
    return new HelixBotApiError(
      'rate_limit',
      detail || 'Too many HelixBot requests. Please wait a moment and try again.',
      429
    );
  }
  if (status === 504) {
    return new HelixBotApiError('timeout', detail || 'HelixBot timed out waiting for the AI provider.', 504);
  }
  if (status === 503) {
    return new HelixBotApiError(
      'unavailable',
      detail || 'HelixBot AI service is temporarily unavailable on the backend.',
      503
    );
  }
  return new HelixBotApiError('server', detail || 'HelixBot encountered a server error.', status);
}

async function getAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (!error && data.session?.access_token) {
    return data.session.access_token;
  }
  const refreshed = await supabase.auth.refreshSession();
  if (!refreshed.error && refreshed.data.session?.access_token) {
    return refreshed.data.session.access_token;
  }
  throw new HelixBotApiError('auth', 'Authentication required. Please sign in to use HelixBot.', 401);
}

export async function sendHelixBotMessage(params: {
  message: string;
  history?: HelixBotHistoryTurn[];
  resolvedContext?: ResolvedHelixBotContext | null;
  signal?: AbortSignal;
  baseUrlOverride?: string;
  accessTokenOverride?: string;
  fetchImpl?: typeof fetch;
}): Promise<HelixBotChatResponse> {
  const baseUrl = getHelixBotApiBaseUrl(params.baseUrlOverride);
  const payload = buildHelixBotChatRequest({
    message: params.message,
    history: params.history,
    resolvedContext: params.resolvedContext,
  });
  const token = params.accessTokenOverride ?? (await getAccessToken());
  const fetchFn = params.fetchImpl ?? fetch;

  const controller = new AbortController();
  let timedOut = false;
  let userAborted = false;

  const onExternalAbort = () => {
    userAborted = true;
    controller.abort();
  };

  if (params.signal) {
    if (params.signal.aborted) {
      throw new HelixBotApiError('cancelled', 'HelixBot request was cancelled.');
    }
    params.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, HELIXBOT_REQUEST_TIMEOUT_MS);

  try {
    const resp = await fetchFn(`${baseUrl}/api/v1/helixbot/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    let parsed: unknown = null;
    try {
      parsed = await resp.json();
    } catch {
      parsed = null;
    }

    if (!resp.ok) {
      const detail =
        parsed && typeof parsed === 'object' && typeof (parsed as { detail?: unknown }).detail === 'string'
          ? (parsed as { detail: string }).detail
          : '';
      throw mapHelixBotHttpError(resp.status, detail);
    }

    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (parsed as { status?: unknown }).status !== 'ok' ||
      typeof (parsed as { reply?: unknown }).reply !== 'string'
    ) {
      throw new HelixBotApiError('server', 'Unexpected empty or malformed response from HelixBot.');
    }

    return parsed as HelixBotChatResponse;
  } catch (err: unknown) {
    if (err instanceof HelixBotApiError) throw err;
    if (timedOut) {
      throw new HelixBotApiError('timeout', 'HelixBot request timed out. Please retry.');
    }
    if (userAborted || (err instanceof Error && err.name === 'AbortError')) {
      throw new HelixBotApiError('cancelled', 'HelixBot request was cancelled.');
    }
    throw new HelixBotApiError(
      'unavailable',
      'Could not reach the BioAnalyzer backend for HelixBot. Check that FastAPI is running.'
    );
  } finally {
    clearTimeout(timer);
    if (params.signal) {
      params.signal.removeEventListener('abort', onExternalAbort);
    }
  }
}
