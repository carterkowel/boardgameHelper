// Reading cards from a photo with Claude (Anthropic's AI model). Runs in the browser with the user's own
// API key, which is sent only to Anthropic. The SDK is loaded on first use, so it doesn't slow the app down.
import type { Card, Suit } from '../core/cards.ts';
import { RANK_LABELS, cardOf } from '../core/cards.ts';

export const SCAN_MODELS: readonly { readonly id: string; readonly name: string; readonly cost: string }[] = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5 (most accurate)', cost: 'about 3¢ a photo' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', cost: 'about 1.5¢ a photo' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5 (cheapest)', cost: 'about 0.1¢ a photo' },
];

export interface ScannedCard {
  readonly card: Card;
  /** The model wasn't sure about this one (partly hidden, blurry...). */
  readonly unsure: boolean;
  /** Looks like the starter (the card cut and turned up on the deck). */
  readonly starter: boolean;
}

export interface ScanResult {
  readonly cards: readonly ScannedCard[];
  readonly notes: string;
}

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;

const SCHEMA = {
  type: 'object',
  properties: {
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rank: { type: 'string', enum: [...RANKS] },
          suit: { type: 'string', enum: ['S', 'H', 'D', 'C'] },
          confidence: { type: 'string', enum: ['high', 'low'] },
          starter: { type: 'boolean' },
        },
        required: ['rank', 'suit', 'confidence', 'starter'],
        additionalProperties: false,
      },
    },
    notes: { type: 'string' },
  },
  required: ['cards', 'notes'],
  additionalProperties: false,
} as const;

function prompt(expected: string): string {
  return [
    'This photo is from a game of cribbage. List every playing card whose face you can see,',
    'in reading order (left to right, then top to bottom).',
    'For each card give its rank (A, 2-10, J, Q, K) and suit (S = spades, H = hearts, D = diamonds, C = clubs).',
    'Set confidence to "low" if the card is partly hidden or blurry, or you are not sure of its rank or suit.',
    'Set starter to true only for a card that is clearly set apart as the cut card (usually face up on top of the',
    'rest of the deck); otherwise false.',
    'Do not list face-down cards, and never list the same physical card twice.',
    `The player expects ${expected}.`,
    'In notes, say in one short sentence anything that made the photo hard to read (or leave it empty).',
  ].join(' ');
}

/** Shrink a photo to at most `maxSide` pixels on its long side and encode it as JPEG (base64, no prefix). */
export async function prepareImage(file: Blob, maxSide = 1568): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser can’t process photos.');
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t read the photo.'))), 'image/jpeg', 0.85);
  });
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Couldn’t read the photo.'));
    reader.readAsDataURL(blob);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

export class ScanError extends Error {}

/**
 * Ask Claude which cards are in the photo. `expected` describes what's in it, e.g. "4 cards plus a starter".
 * `signal` cancels the request (when the person closes the scan sheet).
 */
export async function scanCards(
  jpegBase64: string,
  options: { apiKey: string; model: string; expected: string; signal?: AbortSignal },
): Promise<ScanResult> {
  const [{ default: Anthropic }, { betaJSONSchemaOutputFormat }] = await Promise.all([
    import('@anthropic-ai/sdk'),
    import('@anthropic-ai/sdk/helpers/beta/json-schema'),
  ]);
  // The key belongs to the user and stays on their device, so calling the API straight from the browser is intended here.
  const client = new Anthropic({ apiKey: options.apiKey, dangerouslyAllowBrowser: true, maxRetries: 1 });

  let response;
  try {
    response = await client.beta.messages.parse({
      model: options.model,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'medium', format: betaJSONSchemaOutputFormat(SCHEMA) },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: jpegBase64 } },
            { type: 'text', text: prompt(options.expected) },
          ],
        },
      ],
    }, { signal: options.signal });
  } catch (error) {
    // Most specific first: the abort and connection errors are kinds of APIError, and APIError is a kind of AnthropicError.
    if (error instanceof Anthropic.APIUserAbortError) throw new ScanError('Scan cancelled.');
    if (error instanceof Anthropic.AuthenticationError) throw new ScanError('Anthropic didn’t accept the API key. Check it in Settings.');
    if (error instanceof Anthropic.PermissionDeniedError) throw new ScanError('This API key isn’t allowed to use that model.');
    if (error instanceof Anthropic.NotFoundError) throw new ScanError('That model wasn’t found. Pick another in Settings.');
    if (error instanceof Anthropic.RateLimitError) throw new ScanError('Too many requests just now (or the account is out of credit). Try again shortly.');
    if (error instanceof Anthropic.BadRequestError) throw new ScanError(`The request was rejected: ${error.message}`);
    if (error instanceof Anthropic.APIConnectionError) throw new ScanError('Couldn’t reach Anthropic. Are you online?');
    if (error instanceof Anthropic.APIError) throw new ScanError(`Anthropic returned an error (${error.status ?? 'unknown'}). Try again.`);
    // The SDK reads the JSON answer before returning, and throws a plain AnthropicError if it isn't valid JSON
    // (for example when the answer was cut off or the model declined), so the checks below never see those.
    if (error instanceof Anthropic.AnthropicError) throw new ScanError('Couldn’t understand the answer (it may have been cut off). Try again.');
    throw error;
  }

  if (response.stop_reason === 'refusal') throw new ScanError('The model declined to read this photo.');
  if (response.stop_reason === 'max_tokens') throw new ScanError('The answer was cut off. Try again.');
  const parsed = response.parsed_output;
  if (!parsed) throw new ScanError('Couldn’t understand the answer. Try again.');

  const seen = new Set<Card>();
  const cards: ScannedCard[] = [];
  for (const item of parsed.cards) {
    const rank = RANK_LABELS.indexOf(item.rank);
    if (rank < 1) continue;
    const card = cardOf(rank, item.suit as Suit);
    if (seen.has(card)) continue;
    seen.add(card);
    cards.push({ card, unsure: item.confidence === 'low', starter: item.starter });
  }
  return { cards, notes: parsed.notes };
}
