import { extractMetaResponseText } from './promptDirector.ts';
import { readBoundedResponseText as readBoundedText } from './runtime/core.ts';

/**
 * Optional Meta Muse (muse-wonder-1.0) provider adapter.
 * Server-side only. Credentials must never reach the client bundle.
 *
 * Follows the same safety posture as the existing Gemini path:
 * - explicit timeout
 * - bounded prompt / output size
 * - null on any failure so callers can fall back to local deterministic forge
 */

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

export function getMetaApiKey(overrideKey?: string): string | null {
  const override = typeof overrideKey === 'string' ? overrideKey.trim() : '';
  const key = override ||
    process.env.META_MODEL_API_KEY?.trim() ||
    process.env.META_API_KEY?.trim() ||
    process.env.MODEL_API_KEY?.trim();
  if (!key || key.length <= 8 || key.length > 512 || !/^[ -~]+$/.test(key)) return null;
  return key;
}

/**
 * Call Meta muse-wonder-1.0 with strict timeout and size bounds.
 * Returns null on any failure so the caller can fall back to local forge.
 */
export async function callMetaMuse(
  prompt: string,
  options: { timeoutMs?: number; maxOutputChars?: number; apiKeyOverride?: string } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<MetaGenerationResult | null> {
  const apiKey = getMetaApiKey(options.apiKeyOverride);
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

