import {
  PROMPT_DIRECTOR_JSON_SCHEMA,
  PROMPT_DIRECTOR_MODEL,
  PROMPT_DIRECTOR_SYSTEM_PROMPT,
  extractMetaResponseText,
} from './promptDirector.ts';
import {
  completeLmStudioChat,
  LM_STUDIO_DEFAULT_ENDPOINT,
  type LmStudioClientFactory,
  validateLmStudioEndpoint,
} from './lmStudioAdapter.ts';
import { isPlainRecord, readBoundedResponseText } from './runtime/core.ts';

export type AiFailureKind =
  | 'rate_limited'
  | 'schema_invalid'
  | 'budget_exceeded'
  | 'timeout'
  | 'oversized'
  | 'network_error'
  | 'auth_error'
  | 'invalid_json';

export interface StructuredPromptAttemptTelemetry {
  provider: string;
  model: string;
  durationMs: number;
  outcome: 'ok' | AiFailureKind;
  repaired?: boolean;
}

export interface StructuredPromptResult {
  provider: string;
  model: string;
  text: string;
  repaired?: boolean;
  repairAttempts?: number;
  attempts?: StructuredPromptAttemptTelemetry[];
}

export interface StructuredPromptOptions {
  diagnoseText?: (text: string) => string[];
  maxRepairAttempts?: number;
}

export type TextAiProviderId =
  | 'meta-model-api'
  | 'google-gemini'
  | 'groq'
  | 'cloudflare-workers-ai'
  | 'openrouter'
  | 'nvidia-nim'
  | 'cohere'
  | 'lm-studio';

export interface TextAiProviderOverride {
  provider: TextAiProviderId;
  apiKey?: string;
  accountId?: string;
  model?: string;
  endpointUrl?: string;
  allowPrivateNetwork?: boolean;
  lmStudioClientFactory?: LmStudioClientFactory;
}

const DEFAULT_MODEL_IDS: Record<TextAiProviderId, string> = {
  'meta-model-api': PROMPT_DIRECTOR_MODEL,
  'google-gemini': 'gemini-4-hydrogen',
  groq: 'openai/gpt-oss-120b',
  'cloudflare-workers-ai': '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  openrouter: 'openrouter/free',
  'nvidia-nim': 'openai/gpt-oss-20b',
  cohere: 'command-r7b-12-2024',
  'lm-studio': 'lm-studio-loaded',
};

const FREE_ONLY_MODEL_IDS: Partial<Record<TextAiProviderId, readonly string[]>> = {
  'google-gemini': ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-4-neon'],
  groq: ['openai/gpt-oss-120b'],
  'cloudflare-workers-ai': ['@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
  openrouter: ['openrouter/free'],
  'nvidia-nim': ['openai/gpt-oss-20b'],
  cohere: ['command-r7b-12-2024'],
  'lm-studio': ['lm-studio-loaded'],
};

const SAFE_SERVER_MODEL_OVERRIDES: Record<TextAiProviderId, readonly string[]> = {
  'meta-model-api': ['muse-wonder-1.0'],
  'google-gemini': ['gemini-4-hydrogen', 'gemini-3.5-flash-lite', 'gemini-4-neon'],
  groq: ['openai/gpt-oss-120b'],
  'cloudflare-workers-ai': ['@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
  openrouter: ['openrouter/free'],
  'nvidia-nim': ['openai/gpt-oss-20b'],
  cohere: ['command-r7b-12-2024'],
  'lm-studio': ['lm-studio-loaded'],
};

type ProviderAttempt =
  | {
      kind: 'http';
      provider: string;
      model: string;
      url: string;
      apiKey: string;
      buildBody: (repairInstruction?: string) => unknown;
      readText: (payload: unknown) => string;
      headers?: Record<string, string>;
    }
  | {
      kind: 'lm-studio';
      provider: 'lm-studio';
      model: string;
      endpointUrl: string;
      apiKey?: string;
      allowPrivateNetwork?: boolean;
      serializedInput: string;
      clientFactory?: LmStudioClientFactory;
    };

const isRecord = isPlainRecord;

function openAiText(payload: unknown): string {
  if (!isRecord(payload) || !Array.isArray(payload.choices)) return '';
  const first = payload.choices[0];
  if (!isRecord(first) || !isRecord(first.message)) return '';
  const content = first.message.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content.flatMap((part) => isRecord(part) && typeof part.text === 'string' ? [part.text] : []).join('\n').trim();
  }
  return '';
}

function geminiText(payload: unknown): string {
  if (!isRecord(payload) || !Array.isArray(payload.candidates)) return '';
  const candidate = payload.candidates[0];
  if (!isRecord(candidate) || !isRecord(candidate.content) || !Array.isArray(candidate.content.parts)) return '';
  return candidate.content.parts.flatMap((part) => isRecord(part) && typeof part.text === 'string' ? [part.text] : []).join('\n').trim();
}

function cohereText(payload: unknown): string {
  if (!isRecord(payload) || !isRecord(payload.message) || !Array.isArray(payload.message.content)) return '';
  return payload.message.content.flatMap((part) => isRecord(part) && part.type === 'text' && typeof part.text === 'string' ? [part.text] : []).join('\n').trim();
}

const readBoundedResponse = readBoundedResponseText;

function buildAttempts(input: unknown, env: Record<string, string | undefined>, override?: TextAiProviderOverride): ProviderAttempt[] {
  let effectiveEnv = env;
  if (override) {
    const scopedEnv: Record<string, string | undefined> = { ...env };
    for (const key of [
      'META_MODEL_API_KEY', 'META_API_KEY', 'MODEL_API_KEY', 'GEMINI_API_KEY',
      'GROQ_API_KEY', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID',
      'OPENROUTER_API_KEY', 'NVIDIA_API_KEY', 'COHERE_API_KEY',
      'LM_STUDIO_WS_URL', 'LM_STUDIO_BASE_URL', 'LM_STUDIO_API_TOKEN',
    ]) scopedEnv[key] = undefined;
    const keyMap: Record<TextAiProviderId, string> = {
      'meta-model-api': 'META_MODEL_API_KEY',
      'google-gemini': 'GEMINI_API_KEY',
      groq: 'GROQ_API_KEY',
      'cloudflare-workers-ai': 'CLOUDFLARE_API_TOKEN',
      openrouter: 'OPENROUTER_API_KEY',
      'nvidia-nim': 'NVIDIA_API_KEY',
      cohere: 'COHERE_API_KEY',
      'lm-studio': 'LM_STUDIO_API_TOKEN',
    };
    const modelMap: Record<TextAiProviderId, string> = {
      'meta-model-api': 'META_TEXT_MODEL',
      'google-gemini': 'GEMINI_TEXT_MODEL',
      groq: 'GROQ_TEXT_MODEL',
      'cloudflare-workers-ai': 'CLOUDFLARE_TEXT_MODEL',
      openrouter: 'OPENROUTER_FREE_MODEL',
      'nvidia-nim': 'NVIDIA_TEXT_MODEL',
      cohere: 'COHERE_TEXT_MODEL',
      'lm-studio': 'LM_STUDIO_MODEL',
    };
    const sessionKey = override.apiKey?.trim();
    const serverKey = override.provider === 'meta-model-api'
      ? env.META_MODEL_API_KEY?.trim() || env.META_API_KEY?.trim() || env.MODEL_API_KEY?.trim()
      : env[keyMap[override.provider]]?.trim();
    const requestedModel = override.model?.trim();
    const configuredModel = override.provider === 'meta-model-api'
      ? env.META_TEXT_MODEL?.trim() || env.MUSE_WONDER_MODEL?.trim() || DEFAULT_MODEL_IDS['meta-model-api']
      : env[modelMap[override.provider]]?.trim() || DEFAULT_MODEL_IDS[override.provider];
    if (requestedModel && !sessionKey && serverKey
      && requestedModel !== configuredModel
      && !SAFE_SERVER_MODEL_OVERRIDES[override.provider].includes(requestedModel)) {
      return [];
    }
    scopedEnv[keyMap[override.provider]] = sessionKey || serverKey;
    if (override.provider === 'cloudflare-workers-ai') {
      scopedEnv.CLOUDFLARE_ACCOUNT_ID = override.accountId?.trim() || env.CLOUDFLARE_ACCOUNT_ID;
    }
    if (override.provider === 'lm-studio') {
      const candidateEndpoint = override.endpointUrl?.trim()
        || env.LM_STUDIO_WS_URL?.trim()
        || env.LM_STUDIO_BASE_URL?.trim()
        || LM_STUDIO_DEFAULT_ENDPOINT;
      scopedEnv.LM_STUDIO_BASE_URL = candidateEndpoint;
    }
    if (override.model?.trim()) scopedEnv[modelMap[override.provider]] = override.model.trim();
    effectiveEnv = scopedEnv;
  }

  const serialized = JSON.stringify(input) ?? 'null';
  const attempts: ProviderAttempt[] = [];
  const metaKeyCandidate = effectiveEnv.META_MODEL_API_KEY?.trim() || effectiveEnv.META_API_KEY?.trim() || effectiveEnv.MODEL_API_KEY?.trim();
  const metaKey = metaKeyCandidate && metaKeyCandidate.length > 8 && metaKeyCandidate.length <= 512 ? metaKeyCandidate : undefined;
  if (metaKey) {
    const metaModel = effectiveEnv.META_TEXT_MODEL?.trim() || effectiveEnv.MUSE_WONDER_MODEL?.trim() || DEFAULT_MODEL_IDS['meta-model-api'];
    attempts.push({
      kind: 'http',
      provider: 'meta-model-api',
      model: metaModel,
      url: 'https://api.meta.ai/v1/responses',
      apiKey: metaKey,
      headers: {},
      buildBody: (repairInstruction?: string) => ({
        model: metaModel,
        reasoning: { effort: 'high' },
        max_output_tokens: 6500,
        stream: false,
        text: { format: { type: 'json_schema', name: 'mungil_game_prompt_package', strict: true, schema: PROMPT_DIRECTOR_JSON_SCHEMA } },
        input: [
          { role: 'developer', content: [{ type: 'input_text', text: PROMPT_DIRECTOR_SYSTEM_PROMPT }] },
          { role: 'user', content: [{ type: 'input_text', text: repairInstruction ?? serialized }] },
        ],
      }),
      readText: extractMetaResponseText,
    });
  }

  const lmEndpointCandidate = effectiveEnv.LM_STUDIO_WS_URL?.trim() || effectiveEnv.LM_STUDIO_BASE_URL?.trim();
  if (lmEndpointCandidate) {
    try {
      validateLmStudioEndpoint(lmEndpointCandidate, {
        allowPrivateNetwork: override?.allowPrivateNetwork,
        env: effectiveEnv,
      });
      const lmModel = effectiveEnv.LM_STUDIO_MODEL?.trim() || DEFAULT_MODEL_IDS['lm-studio'];
      attempts.push({
        kind: 'lm-studio',
        provider: 'lm-studio',
        model: lmModel,
        endpointUrl: lmEndpointCandidate,
        apiKey: effectiveEnv.LM_STUDIO_API_TOKEN?.trim() || undefined,
        allowPrivateNetwork: override?.allowPrivateNetwork,
        serializedInput: serialized,
        clientFactory: override?.lmStudioClientFactory,
      });
    } catch {
      // Invalid or disallowed LM Studio endpoint is skipped cleanly.
    }
  }

  const geminiKey = effectiveEnv.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    attempts.push({
      kind: 'http',
      provider: 'google-gemini',
      model: effectiveEnv.GEMINI_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS['google-gemini'],
      url: 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(effectiveEnv.GEMINI_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS['google-gemini']) + ':generateContent',
      apiKey: geminiKey,
      headers: { 'x-goog-api-key': geminiKey },
      buildBody: (repairInstruction?: string) => ({
        systemInstruction: { parts: [{ text: PROMPT_DIRECTOR_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: repairInstruction ?? serialized }] }],
        generationConfig: { responseMimeType: 'application/json', responseJsonSchema: PROMPT_DIRECTOR_JSON_SCHEMA, maxOutputTokens: 6500 },
      }),
      readText: geminiText,
    });
  }

  const groqKey = effectiveEnv.GROQ_API_KEY?.trim();
  if (groqKey) {
    attempts.push({
      kind: 'http',
      provider: 'groq',
      model: effectiveEnv.GROQ_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS.groq,
      url: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: groqKey,
      buildBody: (repairInstruction?: string) => ({
        model: effectiveEnv.GROQ_TEXT_MODEL?.trim() || 'openai/gpt-oss-120b',
        temperature: 0.6,
        max_tokens: 6500,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: PROMPT_DIRECTOR_SYSTEM_PROMPT },
          { role: 'user', content: repairInstruction ?? serialized },
        ],
      }),
      readText: openAiText,
    });
  }

  const nvidiaKey = effectiveEnv.NVIDIA_API_KEY?.trim();
  if (nvidiaKey) {
    const model = effectiveEnv.NVIDIA_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS['nvidia-nim'];
    attempts.push({
      kind: 'http',
      provider: 'nvidia-nim',
      model,
      url: 'https://integrate.api.nvidia.com/v1/chat/completions',
      apiKey: nvidiaKey,
      buildBody: (repairInstruction?: string) => ({
        model,
        temperature: 0.6,
        max_tokens: 6500,
        response_format: { type: 'json_object' },
        stream: false,
        messages: [
          { role: 'system', content: PROMPT_DIRECTOR_SYSTEM_PROMPT },
          { role: 'user', content: repairInstruction ?? serialized },
        ],
      }),
      readText: openAiText,
    });
  }

  const cohereKey = effectiveEnv.COHERE_API_KEY?.trim();
  if (cohereKey) {
    const model = effectiveEnv.COHERE_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS.cohere;
    attempts.push({
      kind: 'http',
      provider: 'cohere',
      model,
      url: 'https://api.cohere.com/v2/chat',
      apiKey: cohereKey,
      buildBody: (repairInstruction?: string) => ({
        model,
        stream: false,
        temperature: 0.6,
        max_tokens: 6500,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: PROMPT_DIRECTOR_SYSTEM_PROMPT },
          { role: 'user', content: repairInstruction ?? serialized },
        ],
      }),
      readText: cohereText,
    });
  }

  const cloudflareToken = effectiveEnv.CLOUDFLARE_API_TOKEN?.trim();
  const cloudflareAccount = effectiveEnv.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (cloudflareToken && cloudflareAccount) {
    const model = effectiveEnv.CLOUDFLARE_TEXT_MODEL?.trim() || DEFAULT_MODEL_IDS['cloudflare-workers-ai'];
    attempts.push({
      kind: 'http',
      provider: 'cloudflare-workers-ai',
      model,
      url: 'https://api.cloudflare.com/client/v4/accounts/' + encodeURIComponent(cloudflareAccount) + '/ai/v1/chat/completions',
      apiKey: cloudflareToken,
      buildBody: (repairInstruction?: string) => ({
        model,
        temperature: 0.6,
        max_tokens: 6500,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: PROMPT_DIRECTOR_SYSTEM_PROMPT },
          { role: 'user', content: repairInstruction ?? serialized },
        ],
      }),
      readText: openAiText,
    });
  }

  const openRouterKey = effectiveEnv.OPENROUTER_API_KEY?.trim();
  if (openRouterKey) {
    const model = effectiveEnv.OPENROUTER_FREE_MODEL?.trim() || DEFAULT_MODEL_IDS.openrouter;
    attempts.push({
      kind: 'http',
      provider: 'openrouter',
      model,
      url: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: openRouterKey,
      buildBody: (repairInstruction?: string) => ({
        model,
        temperature: 0.6,
        max_tokens: 6500,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: PROMPT_DIRECTOR_SYSTEM_PROMPT },
          { role: 'user', content: repairInstruction ?? serialized },
        ],
      }),
      readText: openAiText,
    });
  }
  const priority: Record<string, number> = { 'meta-model-api': 10, 'lm-studio': 15, 'google-gemini': 20, groq: 30, 'nvidia-nim': 35, cohere: 40, 'cloudflare-workers-ai': 45, openrouter: 50 };
  const freeOnly = env.MUNGIL_AI_FREE_ONLY?.trim().toLowerCase() !== 'false';
  const eligibleAttempts = freeOnly
    ? attempts.filter((attempt) => attempt.provider !== 'meta-model-api' &&
        (attempt.kind === 'lm-studio' || (FREE_ONLY_MODEL_IDS[attempt.provider as TextAiProviderId] ?? []).includes(attempt.model)))
    : attempts;
  return eligibleAttempts.sort((a, b) => (priority[a.provider] ?? 100) - (priority[b.provider] ?? 100));
}

function classifyHttpFailure(status: number): AiFailureKind {
  if (status === 429) return 'rate_limited';
  if (status === 401 || status === 403) return 'auth_error';
  if (status === 402 || status === 409) return 'budget_exceeded';
  return 'network_error';
}

function buildRepairMessage(rawInput: unknown, brokenOutput: string, issues: string[]): string {
  const inputExcerpt = (JSON.stringify(rawInput) ?? '{}').slice(0, 1_500);
  const brokenExcerpt = brokenOutput.slice(0, 3_500);
  const issueList = issues.slice(0, 8).map((item, idx) => `${idx + 1}. ${item}`).join('\n');
  return [
    'REPAIR TASK: The previous JSON output failed local schema validation.',
    'Fix ONLY the failing fields while keeping all valid creative intent intact. Return strictly valid JSON matching the schema.',
    `Validation errors:\n${issueList || 'Output did not satisfy schema constraints.'}`,
    `Original request:\n${inputExcerpt}`,
    `Previous invalid output:\n${brokenExcerpt}`,
  ].join('\n\n');
}

/**
 * Routes one structured prompt request through configured text providers in priority order.
 * Supports a bounded 1-turn diagnostic schema repair loop before falling through to the next provider.
 * No secret is returned.
 */
export async function generateStructuredPrompt(
  input: unknown,
  validateText: (text: string) => boolean,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  providerOverride?: TextAiProviderOverride,
  options?: StructuredPromptOptions,
): Promise<StructuredPromptResult | null> {
  const deadline = Date.now() + 24_000;
  const attempts = buildAttempts(input, env, providerOverride);
  const telemetry: StructuredPromptAttemptTelemetry[] = [];
  const maxRepairs = Math.max(0, Math.min(1, Math.floor(options?.maxRepairAttempts ?? (options?.diagnoseText ? 1 : 0))));
  let totalRepairAttempts = 0;

  for (let attemptIndex = 0; attemptIndex < attempts.length; attemptIndex += 1) {
    const attempt = attempts[attemptIndex];
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) break;
    const remainingAttempts = attempts.length - attemptIndex;
    const timeoutMs = Math.min(20_000, remainingMs, Math.max(2_000, Math.floor(remainingMs / remainingAttempts)));
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const attemptStart = Date.now();

    const recordAttempt = (outcome: 'ok' | AiFailureKind, model: string, repaired = false) => {
      telemetry.push({
        provider: attempt.provider,
        model,
        durationMs: Math.max(0, Date.now() - attemptStart),
        outcome,
        ...(repaired ? { repaired } : {}),
      });
    };

    try {
      if (attempt.kind === 'lm-studio') {
        const result = await completeLmStudioChat({
          endpointUrl: attempt.endpointUrl,
          apiToken: attempt.apiKey,
          model: attempt.model === DEFAULT_MODEL_IDS['lm-studio'] ? undefined : attempt.model,
          allowPrivateNetwork: attempt.allowPrivateNetwork,
          messages: [
            { role: 'system', content: PROMPT_DIRECTOR_SYSTEM_PROMPT },
            { role: 'user', content: attempt.serializedInput },
          ],
          structuredSchema: PROMPT_DIRECTOR_JSON_SCHEMA as unknown as Record<string, unknown>,
          schemaName: 'mungil_game_prompt_package',
          maxTokens: 6_500,
          temperature: 0.4,
          timeoutMs,
          signal: controller.signal,
          env,
          fetchImpl,
          clientFactory: attempt.clientFactory,
        });
        const resolvedModel = result.model || attempt.model;
        if (result.text && validateText(result.text)) {
          recordAttempt('ok', resolvedModel, false);
          return {
            provider: 'lm-studio',
            model: resolvedModel,
            text: result.text,
            repairAttempts: totalRepairAttempts,
            attempts: telemetry,
          };
        }
        if (result.text && maxRepairs > 0 && options?.diagnoseText && deadline - Date.now() > 2_500) {
          const issues = options.diagnoseText(result.text);
          if (issues.length > 0) {
            totalRepairAttempts += 1;
            const repairResult = await completeLmStudioChat({
              endpointUrl: attempt.endpointUrl,
              apiToken: attempt.apiKey,
              model: attempt.model === DEFAULT_MODEL_IDS['lm-studio'] ? undefined : attempt.model,
              allowPrivateNetwork: attempt.allowPrivateNetwork,
              messages: [
                { role: 'system', content: PROMPT_DIRECTOR_SYSTEM_PROMPT },
                { role: 'user', content: buildRepairMessage(input, result.text, issues) },
              ],
              structuredSchema: PROMPT_DIRECTOR_JSON_SCHEMA as unknown as Record<string, unknown>,
              schemaName: 'mungil_game_prompt_package',
              maxTokens: 6_500,
              temperature: 0.2,
              timeoutMs: Math.max(1_500, deadline - Date.now()),
              signal: controller.signal,
              env,
              fetchImpl,
              clientFactory: attempt.clientFactory,
            });
            if (repairResult.text && validateText(repairResult.text)) {
              recordAttempt('ok', repairResult.model || resolvedModel, true);
              return {
                provider: 'lm-studio',
                model: repairResult.model || resolvedModel,
                text: repairResult.text,
                repaired: true,
                repairAttempts: totalRepairAttempts,
                attempts: telemetry,
              };
            }
          }
        }
        recordAttempt('schema_invalid', resolvedModel, false);
        continue;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + attempt.apiKey,
        ...(attempt.headers ?? {}),
      };
      // Gemini's native generateContent endpoint uses x-goog-api-key, not Bearer auth.
      if (attempt.provider === 'google-gemini') delete headers.Authorization;
      const response = await fetchImpl(attempt.url, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify(attempt.buildBody()),
      });
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        recordAttempt(classifyHttpFailure(response.status), attempt.model, false);
        continue;
      }
      const responseText = await readBoundedResponse(response, 256 * 1024);
      if (responseText === null) {
        recordAttempt('oversized', attempt.model, false);
        continue;
      }
      let payload: unknown;
      try { payload = JSON.parse(responseText) as unknown; } catch {
        recordAttempt('invalid_json', attempt.model, false);
        continue;
      }
      const text = attempt.readText(payload);
      if (text && validateText(text)) {
        recordAttempt('ok', attempt.model, false);
        return {
          provider: attempt.provider,
          model: attempt.model,
          text,
          repairAttempts: totalRepairAttempts,
          attempts: telemetry,
        };
      }

      if (text && maxRepairs > 0 && options?.diagnoseText && deadline - Date.now() > 2_500) {
        const issues = options.diagnoseText(text);
        if (issues.length > 0) {
          totalRepairAttempts += 1;
          const repairRes = await fetchImpl(attempt.url, {
            method: 'POST',
            headers,
            signal: controller.signal,
            body: JSON.stringify(attempt.buildBody(buildRepairMessage(input, text, issues))),
          });
          if (repairRes.ok) {
            const repairRaw = await readBoundedResponse(repairRes, 256 * 1024);
            if (repairRaw !== null) {
              try {
                const repairPayload = JSON.parse(repairRaw) as unknown;
                const repairedText = attempt.readText(repairPayload);
                if (repairedText && validateText(repairedText)) {
                  recordAttempt('ok', attempt.model, true);
                  return {
                    provider: attempt.provider,
                    model: attempt.model,
                    text: repairedText,
                    repaired: true,
                    repairAttempts: totalRepairAttempts,
                    attempts: telemetry,
                  };
                }
              } catch {
                // Fall through to next provider
              }
            }
          } else {
            await repairRes.body?.cancel().catch(() => undefined);
          }
        }
      }
      recordAttempt('schema_invalid', attempt.model, false);
    } catch (error) {
      const isTimeout = error instanceof Error && error.name === 'AbortError';
      recordAttempt(isTimeout ? 'timeout' : 'network_error', attempt.model, false);
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
}
