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

export interface MetaGenerationResult {
  text: string;
  provider: 'meta-muse';
  model: string;
}

export function getMetaApiKey(): string | null {
  const key = process.env.META_API_KEY?.trim();
  return key && key.length > 8 ? key : null;
}

/**
 * Call Meta muse-wonder-1.0 with strict timeout and size bounds.
 * Returns null on any failure so the caller can fall back to local forge.
 */
export async function callMetaMuse(
  prompt: string,
  options: { timeoutMs?: number; maxOutputChars?: number } = {}
): Promise<MetaGenerationResult | null> {
  const apiKey = getMetaApiKey();
  if (!apiKey) return null;

  const timeoutMs = options.timeoutMs ?? 12_000;
  const maxOutputChars = options.maxOutputChars ?? 1200;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const body = {
      model: DEFAULT_MODEL,
      input: [
        {
          role: 'user',
          content: [{ type: 'input_text', text: prompt.slice(0, 800) }],
        },
      ],
      stream: false,
    };

    const resp = await fetch(META_API_URL, {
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

    const data = (await resp.json()) as Record<string, unknown>;

    // Flexible extraction – response shape may vary across Meta endpoints
    const rawText =
      (typeof data.output_text === 'string' && data.output_text) ||
      (typeof (data as any).text === 'string' && (data as any).text) ||
      extractNestedText(data);

    const cleaned = String(rawText ?? '').trim().slice(0, maxOutputChars);
    if (!cleaned) return null;

    return {
      text: cleaned,
      provider: 'meta-muse',
      model: DEFAULT_MODEL,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractNestedText(data: Record<string, unknown>): string {
  // Best-effort walk for common response shapes
  const choices = (data as any).choices;
  if (Array.isArray(choices) && choices[0]?.message?.content) {
    return String(choices[0].message.content);
  }
  const content = (data as any).content;
  if (Array.isArray(content) && content[0]?.text) {
    return String(content[0].text);
  }
  if (Array.isArray(content) && typeof content[0] === 'string') {
    return content[0];
  }
  return '';
}
