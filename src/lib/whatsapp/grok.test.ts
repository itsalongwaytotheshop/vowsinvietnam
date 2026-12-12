import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { completeWithGrok } from './grok.ts';
import { REPLY_TOOL_NAME } from './prompt.ts';

const env = (values: Record<string, string>) => (name: string) => values[name];
const ok = (reply: string) =>
  new Response(JSON.stringify({
    choices: [{ message: { tool_calls: [{ function: { name: REPLY_TOOL_NAME, arguments: JSON.stringify({ reply, handoff: false }) } }] } }],
  }), { status: 200 });

describe('grok client', () => {
  it('defaults to a fast model with reasoning off', async () => {
    const bodies: Record<string, unknown>[] = [];
    const turn = await completeWithGrok([{ role: 'user', content: 'Hi' }], {
      timeoutMs: 5_000,
      env: env({ XAI_API_KEY: 'k' }),
      fetch: async (_url, init) => {
        bodies.push(JSON.parse(String(init?.body)));
        return ok('Hi there');
      },
    });
    assert.equal(turn.reply, 'Hi there');
    assert.equal(bodies[0].model, 'grok-4.3');
    assert.equal(bodies[0].reasoning_effort, 'none');
  });

  it('falls back to another model when the configured one is rejected', async () => {
    const models: unknown[] = [];
    const turn = await completeWithGrok([{ role: 'user', content: 'Hi' }], {
      timeoutMs: 8_000,
      env: env({ XAI_API_KEY: 'k' }),
      fetch: async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        models.push(body.model);
        return models.length === 1 ? new Response('model not found', { status: 404 }) : ok('Hello');
      },
    });
    assert.equal(turn.reply, 'Hello');
    assert.deepEqual(models, ['grok-4.3', 'grok-4.7']);
  });

  it('aborts at the deadline instead of hanging', async () => {
    const started = Date.now();
    await assert.rejects(
      completeWithGrok([{ role: 'user', content: 'Hi' }], {
        timeoutMs: 600,
        env: env({ XAI_API_KEY: 'k' }),
        fetch: (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      }),
      /grok-fetch/,
    );
    assert.ok(Date.now() - started < 1_500);
  });
});
