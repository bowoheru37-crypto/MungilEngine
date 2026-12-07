import { extractMetaResponseText } from './promptDirector.js';

/**
 * Optional Meta Muse (muse-wonder-1.0) provider adapter.
 * Server-side only. Credentials must never reach the client bundle.
 *
 * Follows the same safety posture as the existing Gemini path:
 * - explicit timeout
 * - bounded prompt / output size
 * - null on any failure so callers can fall back to local deterministic forge
 */

async function readBoundedText(response: Response, maxBytes: number): Promise<string | null> {
  if (!response.body) {
    const text = await response.text();
    return new TextEncoder().encode(text).byteLength <= maxBytes ? text : null;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('response size limit exceeded').catch(() => undefined);
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

const META_API_URL = 'https://api.meta.ai/v1/responses';
const DEFAULT_MODEL = 'muse-wonder-1.0';

function getMetaModel(): string {
  return process.env.META_TEXT_MODEL?.trim() || process.env.MUSE_WONDER_MODEL?.trim() || DEFAULT_MODEL;
}

export interface MetaGenerationResult {
  text: string;
  provider: 'meta-muse';
  model: string;
}

export function getMetaApiKey(): string | null {
  const key = process.env.META_MODEL_API_KEY?.trim() || process.env.META_API_KEY?.trim() || process.env.MODEL_API_KEY?.trim();
  return key && key.length > 8 && key.length <= 512 ? key : null;
}

/**
 * Call Meta muse-wonder-1.0 with strict timeout and size bounds.
 * Returns null on any failure so the caller can fall back to local forge.
 */
export async function callMetaMuse(
  prompt: string,
  options: { timeoutMs?: number; maxOutputChars?: number } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<MetaGenerationResult | null> {
  const apiKey = getMetaApiKey();
  if (!apiKey) return null;

  const timeoutMs = Math.min(20_000, Math.max(1_000, Math.floor(options.timeoutMs ?? 12_000)));
  const model = getMetaModel();
  const maxOutputChars = Math.min(4_000, Math.max(1, Math.floor(options.maxOutputChars ?? 1_200)));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const body = {
      model,
      input: [
        {
          role: 'user',
          content: [{ type: 'input_text', text: Array.from(prompt).slice(0, 800).join('') }],
        },
      ],
      stream: false,
    };

    const resp = await fetchImpl(META_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!resp.ok) return null;

    const responseText = await readBoundedText(resp, 256 * 1024);
    if (responseText === null) return null;
    let data: unknown;
    try { data = JSON.parse(responseText) as unknown; } catch { return null; }
    const rawText = extractMetaResponseText(data);
    const cleaned = Array.from(rawText.trim()).slice(0, maxOutputChars).join('');
    if (!cleaned) return null;

    return {
      text: cleaned,
      provider: 'meta-muse',
      model,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

