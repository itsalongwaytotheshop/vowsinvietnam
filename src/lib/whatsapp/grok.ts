import { serverEnv } from './env.ts';
import { replyTool, turnFromModelMessage, type AssistantTurn, type ChatMessage } from './prompt.ts';

const GROK_URL = 'https://api.x.ai/v1/chat/completions';

/**
 * Chat replies must come back fast enough to answer Twilio's webhook inline (15 s limit), so the
 * default is a fast model with reasoning off. Override with XAI_MODEL / XAI_REASONING_EFFORT.
 * If the configured model or effort is rejected (400/404/422), fall back to the flagship at low effort.
 */
const DEFAULT_MODEL = 'grok-4.3';
const DEFAULT_EFFORT = 'none';
const FALLBACK_ATTEMPT = { model: 'grok-4.7', effort: 'low' } as const;
const MIN_ATTEMPT_MS = 2_500;

export interface GrokOptions {
  /** Hard limit for all attempts together. */
  timeoutMs: number;
  /** Injectable for tests. */
  fetch?: typeof fetch;
  env?: (name: string) => string | undefined;
  now?: () => number;
}

export async function completeWithGrok(messages: ChatMessage[], options: GrokOptions): Promise<AssistantTurn> {
  const env = options.env ?? serverEnv;
  const doFetch = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const key = env('XAI_API_KEY');
  if (!key) throw new Error('missing-xai-key');

  const deadline = now() + options.timeoutMs;
  const primary = { model: env('XAI_MODEL') || DEFAULT_MODEL, effort: env('XAI_REASONING_EFFORT') || DEFAULT_EFFORT };
  const attempts = [primary];
  if (primary.model !== FALLBACK_ATTEMPT.model) attempts.push({ ...FALLBACK_ATTEMPT });

  let lastError: Error = new Error('grok-no-attempt');
  for (const attempt of attempts) {
    const remaining = deadline - now();
    if (remaining < MIN_ATTEMPT_MS && attempt !== primary) break;
    const body: Record<string, unknown> = {
      model: attempt.model,
      messages,
      tools: [replyTool()],
      tool_choice: { type: 'function', function: { name: replyTool().function.name } },
      max_tokens: 700,
    };
    if (attempt.effort && attempt.effort !== 'default') body.reasoning_effort = attempt.effort;

    let response: Response;
    try {
      response = await doFetch(GROK_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(Math.max(500, remaining)),
      });
    } catch (error) {
      // Timeout or network failure: no time left for another attempt.
      const message = error instanceof Error ? error.name + ':' + error.message : 'error';
      throw new Error(`grok-fetch-${attempt.model}-${message}`);
    }

    if (!response.ok) {
      const detail = (await response.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200);
      lastError = new Error(`grok-${response.status}-${attempt.model}`);
      console.error('whatsapp grok http error', attempt.model, response.status, detail);
      if (response.status === 400 || response.status === 404 || response.status === 422) continue;
      throw lastError;
    }

    const payload = (await response.json()) as { choices?: Array<{ message?: unknown }> };
    const turn = turnFromModelMessage(payload.choices?.[0]?.message);
    if (!turn) throw new Error(`grok-empty-${attempt.model}`);
    return turn;
  }
  throw lastError;
}
