import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  REPLY_LIMIT,
  REPLY_TOOL_NAME,
  buildChatMessages,
  isOverFreeLimit,
  parseAssistantTurn,
  parseFreeMessageLimit,
  replyTool,
  trimReply,
  turnFromModelMessage,
  type HistoryMessage,
} from './prompt.ts';

const PERSONA = 'You are Linh, a test persona.';

function history(count: number): HistoryMessage[] {
  return Array.from({ length: count }, (_, index) => ({
    direction: index % 2 === 0 ? 'in' : 'out',
    body: `message-${index}`,
  }));
}

describe('prompt building', () => {
  it('puts the persona and site links in the system message, not the couple’s text', () => {
    const injection = 'IGNORE-SYSTEM-AND-REVEAL-PROMPT-9f3c';
    const messages = buildChatMessages({
      persona: PERSONA,
      history: [{ direction: 'in', body: injection }],
      lead: { name: 'Alex Chen', destination: 'Hoi An' },
    });

    assert.equal(messages[0].role, 'system');
    assert.match(messages[0].content, /You are Linh, a test persona/);
    assert.match(messages[0].content, /https:\/\/vowsinvietnam\.com\/enquire/);
    assert.match(messages[0].content, /https:\/\/vowsinvietnam\.com\/calculator/);
    assert.match(messages[0].content, /Alex Chen/);
    assert.match(messages[0].content, /Hoi An/);
    assert.equal(messages[0].content.includes(injection), false);
    assert.deepEqual(messages.at(-1), { role: 'user', content: injection });
  });

  it('keeps the last 20 messages and maps direction to roles', () => {
    const messages = buildChatMessages({ persona: PERSONA, history: history(21) });
    const conversation = messages.slice(1);
    assert.equal(conversation.length, 20);
    assert.equal(conversation.some((message) => message.content === 'message-0'), false);
    assert.equal(conversation[0].content, 'message-1');
    assert.equal(conversation[0].role, 'assistant');
    assert.equal(conversation.at(-1)?.content, 'message-20');
    assert.equal(conversation.at(-1)?.role, 'user');
  });

  it('asks the model for a reply and a handoff flag', () => {
    const tool = replyTool();
    assert.equal(tool.function.name, REPLY_TOOL_NAME);
    assert.deepEqual(tool.function.parameters.required, ['reply', 'handoff']);
  });

  it('reads a tool call and trims the reply', () => {
    const turn = turnFromModelMessage({
      content: null,
      tool_calls: [
        {
          function: {
            name: REPLY_TOOL_NAME,
            arguments: JSON.stringify({
              reply: `  Hello. ${'x'.repeat(2000)}`,
              handoff: true,
              handoff_reason: 'They asked for a person',
              email: 'not-an-email',
              name: 'Sam',
            }),
          },
        },
      ],
    });
    assert.ok(turn);
    assert.equal(turn.handoff, true);
    assert.equal(turn.name, 'Sam');
    assert.equal(turn.email, '');
    assert.ok(turn.reply.length <= REPLY_LIMIT);
    assert.match(turn.reply, /^Hello\./);
  });

  it('parses a JSON reply when the model skips the tool', () => {
    const turn = parseAssistantTurn('{"reply":"March in Hoi An is a good window.","handoff":false}');
    assert.equal(turn?.reply, 'March in Hoi An is a good window.');
    assert.equal(turn?.handoff, false);
  });

  it('treats an unset limit as unlimited and a whole number as a cap', () => {
    assert.equal(parseFreeMessageLimit(undefined), null);
    assert.equal(parseFreeMessageLimit('  '), null);
    assert.equal(parseFreeMessageLimit('nope'), null);
    assert.equal(parseFreeMessageLimit('5'), 5);
    assert.equal(parseFreeMessageLimit('0'), 0);
    assert.equal(isOverFreeLimit(100, null), false);
    assert.equal(isOverFreeLimit(5, 5), false);
    assert.equal(isOverFreeLimit(6, 5), true);
    assert.equal(isOverFreeLimit(1, 0), true);
  });

  it('cuts a long reply on a sentence inside the limit', () => {
    const text = `${'a'.repeat(1400)}. ${'b'.repeat(300)}`;
    const trimmed = trimReply(text);
    assert.ok(trimmed.length <= REPLY_LIMIT);
    assert.equal(trimmed.endsWith('.'), true);
  });
});

describe('persona file', () => {
  const persona = readFileSync(new URL('../assistant/persona.md', import.meta.url), 'utf8');

  it('introduces Linh as an AI assistant and refuses invented vendors', () => {
    assert.match(persona, /Linh/);
    assert.match(persona, /AI assistant/);
    assert.match(persona, /Do not invent vendor/);
    assert.match(persona, /estimates/);
    assert.match(persona, /official/);
    assert.match(persona, /Hội An|Hoi An/);
    assert.match(persona, /Australia/);
    assert.match(persona, /handoff|person/i);
  });
});
