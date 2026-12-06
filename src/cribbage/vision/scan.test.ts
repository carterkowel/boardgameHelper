// Card scanning through the real Anthropic SDK, with the network faked: no API key or credit needed.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ScanError, scanCards } from './scan.ts';

function reply(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function message(text: string, stopReason = 'end_turn') {
  return {
    id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5',
    content: [{ type: 'text', text }], stop_reason: stopReason, stop_sequence: null,
    usage: { input_tokens: 10, output_tokens: 10 },
  };
}

const options = { apiKey: 'test-key', model: 'claude-opus-5-5', expected: '4 cards plus a starter' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('scanning cards', () => {
  it('reads the cards from the answer, dropping repeats', async () => {
    const answer = {
      cards: [
        { rank: '5', suit: 'H', confidence: 'high', starter: false },
        { rank: 'J', suit: 'S', confidence: 'low', starter: true },
        { rank: '5', suit: 'H', confidence: 'high', starter: false },
      ],
      notes: '',
    };
    vi.stubGlobal('fetch', vi.fn(async () => reply(message(JSON.stringify(answer)))));
    const result = await scanCards('AAAA', options);
    expect(result.cards.map((c) => [c.card.rank, c.card.suit, c.unsure, c.starter])).toEqual([
      [5, 'H', false, false],
      [11, 'S', true, true],
    ]);
  });

  it('explains a cut-off answer instead of showing a parse error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(message('{"cards": [{"rank": "5"', 'max_tokens'))));
    const scan = scanCards('AAAA', options);
    await expect(scan).rejects.toBeInstanceOf(ScanError);
    await expect(scan).rejects.toThrow(/Couldn’t understand the answer/);
  });

  it('explains a rejected key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401)));
    await expect(scanCards('AAAA', options)).rejects.toThrow(/didn’t accept the API key/);
  });

  it('stops when the scan is cancelled', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(message('{}'))));
    const controller = new AbortController();
    controller.abort();
    await expect(scanCards('AAAA', { ...options, signal: controller.signal })).rejects.toThrow(/cancelled/);
  });
});
