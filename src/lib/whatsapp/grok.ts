import { serverEnv } from './env';
import { replyTool, turnFromModelMessage, type AssistantTurn, type ChatMessage } from './prompt';

const GROK_URL = 'https://api.x.ai/v1/chat/completions';

export async function completeWithGrok(messages: ChatMessage[]): Promise<AssistantTurn> {
  const key = serverEnv('XAI_API_KEY');
  if (!key) throw new Error('missing-xai-key');

  const response = await fetch(GROK_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: serverEnv('XAI_MODEL') || 'grok-4',
      messages,
      tools: [replyTool()],
      tool_choice: { type: 'function', function: { name: replyTool().function.name } },
      temperature: 0.4,
      max_tokens: 900,
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) throw new Error(`grok-${response.status}`);

  const payload = (await response.json()) as {
    choices?: Array<{ message?: unknown }>;
  };
  const turn = turnFromModelMessage(payload.choices?.[0]?.message);
  if (!turn) throw new Error('grok-empty');
  return turn;
}
