/**
 * Pure request validation, preset templates, and calibrated response normalization
 * for Gemini Decisions API (`gemini-decision-1` via `ai.decisions.create`).
 *
 * IMPORTANT: Never synthesize or fabricate fallback decision answers on client or server;
 * callers must handle missing credentials or API failures as explicit errors.
 */

export const DECISION_MODEL_ID = 'gemini-decision-1' as const;
export const DECISION_QUESTION_KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
export const MAX_DECISION_QUESTIONS = 1000;
export const MAX_DECISION_INPUT_BLOCKS = 16;
export const MAX_DECISION_TEXT_CHARS = 32_000;
export const MAX_DECISION_BASE64_CHARS = 12 * 1024 * 1024; // ~9 MB raw media

export type DecisionResolution = 'low' | 'medium' | 'high' | 'ultra_high';

export type DecisionInputContent =
  | { type: 'text'; text: string }
  | { type: 'image'; data?: string; uri?: string; mime_type: string; resolution?: DecisionResolution }
  | { type: 'audio'; data?: string; uri?: string; mime_type: string }
  | { type: 'video'; data?: string; uri?: string; mime_type: string; resolution?: DecisionResolution }
  | { type: 'document'; data?: string; uri?: string; mime_type: 'application/pdf'; resolution?: DecisionResolution };

export interface NoulDecisionQuestion {
  type: 'noul';
  instructions: string;
  criteria?: {
    true_description?: string;
    false_description?: string;
  };
}

export interface ChoiceDecisionQuestion {
  type: 'choice';
  instructions: string;
  criteria: Record<string, string>;
}

export interface ScoreDecisionQuestion {
  type: 'score';
  instructions: string;
  criteria: string[];
}

export type DecisionQuestionSpec =
  | NoulDecisionQuestion
  | ChoiceDecisionQuestion
  | ScoreDecisionQuestion;

export interface ValidatedDecisionRequest {
  model: typeof DECISION_MODEL_ID;
  input: string | DecisionInputContent[];
  questions: Record<string, DecisionQuestionSpec>;
}

export interface NormalizedDecisionAnswer {
  id: string;
  type: 'noul' | 'choice' | 'score';
  questionText: string;
  confidence: number;
  noul?: number;
  verdict?: boolean;
  choice?: string;
  score?: number;
  legend?: string;
  probabilities?: Record<string, number>;
}

export interface NormalizedDecisionResult {
  model: string;
  answers: NormalizedDecisionAnswer[];
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    total_tokens?: number;
  };
}

export interface DecisionPresetTemplate {
  id: string;
  label: string;
  description: string;
  sampleInput: string;
  questions: Record<string, DecisionQuestionSpec>;
}

const VALID_RESOLUTIONS = new Set<string>(['low', 'medium', 'high', 'ultra_high']);
const IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const AUDIO_MIMES = new Set(['audio/wav', 'audio/x-wav', 'audio/mp3', 'audio/mpeg', 'audio/ogg', 'audio/webm', 'audio/aac', 'audio/flac']);
const VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/mpeg']);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function stripDataUrlPrefix(raw: string): { base64: string; inferredMime?: string } {
  const trimmed = raw.trim();
  const match = /^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
  if (match) {
    return { inferredMime: match[1]!.toLowerCase(), base64: match[2]! };
  }
  return { base64: trimmed.replace(/\s+/g, '') };
}

function parseIpv4Quad(host: string): [number, number, number, number] | null {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return null;
  const parts = host.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
  return [parts[0]!, parts[1]!, parts[2]!, parts[3]!];
}

function isBlockedDecisionHost(rawHostname: string): boolean {
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // Literal IPv6 special/non-global ranges (unspecified, loopback, ULA, link-local, multicast, IPv4-mapped)
  if (host.includes(':')) {
    const cleanIpv6 = host.split('%')[0] ?? host;
    if (
      cleanIpv6 === '::' ||
      cleanIpv6 === '::0' ||
      cleanIpv6 === '::1' ||
      /^0*:0*:0*:0*:0*:0*:0*:[01]$/.test(cleanIpv6) ||
      cleanIpv6.startsWith('fc') ||
      cleanIpv6.startsWith('fd') ||
      cleanIpv6.startsWith('fe') ||
      cleanIpv6.startsWith('ff') ||
      cleanIpv6.includes('::ffff:') ||
      /^::[0-9a-f.:]+$/.test(cleanIpv6)
    ) {
      return true;
    }
    return false;
  }

  // Reject single-integer/hex/octal IPv4 obfuscation or IPv4 special-use ranges
  if (/^(?:\d+|0x[0-9a-f]+)$/i.test(host)) return true;
  const octets = parseIpv4Quad(host);
  if (octets) {
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // Carrier-grade NAT RFC 6598
    if (a === 169 && b === 254) return true; // Link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 192 && b === 0 && (octets[2] === 0 || octets[2] === 2)) return true;
    if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking RFC 2544
  }
  return false;
}

function isValidHttpsUri(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 10 || trimmed.length > 2048 || /[\u0000-\u001f\u007f]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (isBlockedDecisionHost(parsed.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

function validateMediaBlock(
  raw: Record<string, unknown>,
  kind: 'image' | 'audio' | 'video' | 'document',
  index: number,
): { ok: true; block: DecisionInputContent } | { ok: false; error: string } {
  const hasData = typeof raw.data === 'string' && raw.data.trim().length > 0;
  const hasUri = typeof raw.uri === 'string' && raw.uri.trim().length > 0;
  if (hasData === hasUri) {
    return {
      ok: false,
      error: `input[${index}] (${kind}) must provide exactly one of base64 'data' or https 'uri'.`,
    };
  }

  let normalizedBase64: string | undefined;
  let inferredMime: string | undefined;
  if (hasData) {
    const extracted = stripDataUrlPrefix(raw.data as string);
    if (!extracted.base64 || extracted.base64.length > MAX_DECISION_BASE64_CHARS || !/^[A-Za-z0-9+/=]+$/.test(extracted.base64)) {
      return { ok: false, error: `input[${index}] (${kind}) contains invalid or oversized base64 data.` };
    }
    normalizedBase64 = extracted.base64;
    inferredMime = extracted.inferredMime;
  }

  if (hasUri && !isValidHttpsUri(raw.uri)) {
    return { ok: false, error: `input[${index}] (${kind}) uri must be a valid https:// URL.` };
  }

  const rawMime = typeof raw.mime_type === 'string' && raw.mime_type.trim()
    ? raw.mime_type.trim().toLowerCase()
    : inferredMime ?? '';

  if (kind === 'document') {
    if (rawMime !== 'application/pdf') {
      return { ok: false, error: `input[${index}] (document) requires mime_type 'application/pdf'.` };
    }
  } else if (kind === 'image') {
    if (!IMAGE_MIMES.has(rawMime)) {
      return { ok: false, error: `input[${index}] (image) has unsupported mime_type '${rawMime || 'empty'}'.` };
    }
  } else if (kind === 'audio') {
    if (!AUDIO_MIMES.has(rawMime)) {
      return { ok: false, error: `input[${index}] (audio) has unsupported mime_type '${rawMime || 'empty'}'.` };
    }
  } else if (kind === 'video') {
    if (!VIDEO_MIMES.has(rawMime)) {
      return { ok: false, error: `input[${index}] (video) has unsupported mime_type '${rawMime || 'empty'}'.` };
    }
  }

  let resolution: DecisionResolution | undefined;
  if (kind !== 'audio' && raw.resolution !== undefined) {
    if (typeof raw.resolution !== 'string' || !VALID_RESOLUTIONS.has(raw.resolution)) {
      return { ok: false, error: `input[${index}] resolution must be low, medium, high, or ultra_high.` };
    }
    resolution = raw.resolution as DecisionResolution;
  }

  const sourceFields = normalizedBase64
    ? { data: normalizedBase64 }
    : { uri: (raw.uri as string).trim() };

  if (kind === 'document') {
    return {
      ok: true,
      block: {
        type: 'document',
        ...sourceFields,
        mime_type: 'application/pdf',
        ...(resolution ? { resolution } : {}),
      },
    };
  }
  if (kind === 'audio') {
    return {
      ok: true,
      block: {
        type: 'audio',
        ...sourceFields,
        mime_type: rawMime,
      },
    };
  }
  return {
    ok: true,
    block: {
      type: kind,
      ...sourceFields,
      mime_type: rawMime,
      ...(resolution ? { resolution } : {}),
    },
  };
}

export function validateDecisionRequest(
  rawBody: unknown,
): { ok: true; request: ValidatedDecisionRequest } | { ok: false; status: 400 | 413; error: string } {
  if (!isPlainRecord(rawBody)) {
    return { ok: false, status: 400, error: 'Request body must be a JSON object.' };
  }

  let validatedInput: string | DecisionInputContent[];
  if (typeof rawBody.input === 'string') {
    const trimmed = rawBody.input.trim();
    if (!trimmed) {
      return { ok: false, status: 400, error: 'Decision input text cannot be empty.' };
    }
    if (trimmed.length > MAX_DECISION_TEXT_CHARS) {
      return { ok: false, status: 413, error: `Decision input exceeds ${MAX_DECISION_TEXT_CHARS} characters.` };
    }
    validatedInput = trimmed;
  } else if (Array.isArray(rawBody.input)) {
    if (rawBody.input.length === 0 || rawBody.input.length > MAX_DECISION_INPUT_BLOCKS) {
      return {
        ok: false,
        status: 400,
        error: `Decision input array must contain between 1 and ${MAX_DECISION_INPUT_BLOCKS} content blocks.`,
      };
    }
    const blocks: DecisionInputContent[] = [];
    for (let i = 0; i < rawBody.input.length; i += 1) {
      const rawBlock = rawBody.input[i];
      if (!isPlainRecord(rawBlock)) {
        return { ok: false, status: 400, error: `input[${i}] must be a content block object.` };
      }
      const type = rawBlock.type;
      if (type === 'text') {
        if (typeof rawBlock.text !== 'string' || !rawBlock.text.trim()) {
          return { ok: false, status: 400, error: `input[${i}] text cannot be empty.` };
        }
        if (rawBlock.text.length > MAX_DECISION_TEXT_CHARS) {
          return { ok: false, status: 413, error: `input[${i}] text exceeds ${MAX_DECISION_TEXT_CHARS} chars.` };
        }
        blocks.push({ type: 'text', text: rawBlock.text.trim() });
      } else if (type === 'image' || type === 'audio' || type === 'video' || type === 'document') {
        const res = validateMediaBlock(rawBlock, type, i);
        if (!res.ok) return { ok: false, status: 400, error: res.error };
        blocks.push(res.block);
      } else {
        return {
          ok: false,
          status: 400,
          error: `input[${i}] has unsupported content type '${String(type)}'. Expected text, image, audio, video, or document.`,
        };
      }
    }
    validatedInput = blocks;
  } else {
    return { ok: false, status: 400, error: 'Decision input must be a non-empty string or multimodal array.' };
  }

  if (!isPlainRecord(rawBody.questions)) {
    return { ok: false, status: 400, error: 'Decision questions must be an object keyed by question ID.' };
  }
  const entries = Object.entries(rawBody.questions);
  if (entries.length === 0 || entries.length > MAX_DECISION_QUESTIONS) {
    return {
      ok: false,
      status: 400,
      error: `Provide between 1 and ${MAX_DECISION_QUESTIONS} decision questions.`,
    };
  }

  const questions: Record<string, DecisionQuestionSpec> = {};
  for (const [key, rawQ] of entries) {
    if (!DECISION_QUESTION_KEY_PATTERN.test(key)) {
      return {
        ok: false,
        status: 400,
        error: `Question key '${key}' must match /^[A-Za-z0-9_-]{1,64}$/.`,
      };
    }
    if (!isPlainRecord(rawQ)) {
      return { ok: false, status: 400, error: `Question '${key}' must be an object.` };
    }
    const rawInstructions = typeof rawQ.instructions === 'string'
      ? rawQ.instructions
      : (typeof rawQ.text === 'string' ? rawQ.text : '');
    const qInstructions = rawInstructions.trim();
    if (!qInstructions || qInstructions.length > 2000) {
      return { ok: false, status: 400, error: `Question '${key}' requires a non-empty instructions prompt (<= 2000 chars).` };
    }

    if (rawQ.type === 'noul') {
      let criteria: NoulDecisionQuestion['criteria'];
      if (rawQ.criteria !== undefined) {
        if (!isPlainRecord(rawQ.criteria)) {
          return { ok: false, status: 400, error: `Noul question '${key}' criteria must be an object.` };
        }
        const tDesc = typeof rawQ.criteria.true_description === 'string' ? rawQ.criteria.true_description.trim().slice(0, 500) : undefined;
        const fDesc = typeof rawQ.criteria.false_description === 'string' ? rawQ.criteria.false_description.trim().slice(0, 500) : undefined;
        if (tDesc || fDesc) {
          criteria = {
            ...(tDesc ? { true_description: tDesc } : {}),
            ...(fDesc ? { false_description: fDesc } : {}),
          };
        }
      }
      questions[key] = {
        type: 'noul',
        instructions: qInstructions,
        ...(criteria ? { criteria } : {}),
      };
    } else if (rawQ.type === 'choice') {
      if (!isPlainRecord(rawQ.criteria)) {
        return { ok: false, status: 400, error: `Choice question '${key}' requires a criteria map of 2-255 choices.` };
      }
      const critEntries = Object.entries(rawQ.criteria);
      if (critEntries.length < 2 || critEntries.length > 255) {
        return { ok: false, status: 400, error: `Choice question '${key}' must define between 2 and 255 categories.` };
      }
      const cleanCriteria: Record<string, string> = {};
      for (const [label, desc] of critEntries) {
        const cleanLabel = label.trim();
        const cleanDesc = typeof desc === 'string' ? desc.trim() : '';
        if (!cleanLabel || cleanLabel.length > 100 || cleanDesc.length > 500) {
          return {
            ok: false,
            status: 400,
            error: `Choice '${label}' in question '${key}' requires a valid label and description (<= 500 chars).`,
          };
        }
        cleanCriteria[cleanLabel] = cleanDesc;
      }
      questions[key] = {
        type: 'choice',
        instructions: qInstructions,
        criteria: cleanCriteria,
      };
    } else if (rawQ.type === 'score') {
      if (!Array.isArray(rawQ.criteria) || rawQ.criteria.length < 2 || rawQ.criteria.length > 255) {
        return {
          ok: false,
          status: 400,
          error: `Score question '${key}' requires an ordered criteria array of 2-255 rubric strings.`,
        };
      }
      const levels: string[] = [];
      for (let i = 0; i < rawQ.criteria.length; i += 1) {
        const lvl = rawQ.criteria[i];
        if (typeof lvl !== 'string' || !lvl.trim() || lvl.trim().length > 500) {
          return {
            ok: false,
            status: 400,
            error: `Score question '${key}' criteria[${i}] must be a non-empty string (<= 500 chars).`,
          };
        }
        levels.push(lvl.trim());
      }
      questions[key] = {
        type: 'score',
        instructions: qInstructions,
        criteria: levels,
      };
    } else {
      return {
        ok: false,
        status: 400,
        error: `Question '${key}' type must be 'noul', 'choice', or 'score'.`,
      };
    }
  }

  return {
    ok: true,
    request: {
      model: DECISION_MODEL_ID,
      input: validatedInput,
      questions,
    },
  };
}

export function normalizeDecisionResponse(
  rawResponse: unknown,
  questions: Record<string, DecisionQuestionSpec>,
): NormalizedDecisionResult {
  const resp = isPlainRecord(rawResponse) ? rawResponse : {};
  const rawAnswers = isPlainRecord(resp.answers) ? resp.answers : {};
  const answers: NormalizedDecisionAnswer[] = [];

  for (const [id, spec] of Object.entries(questions)) {
    const ans = isPlainRecord(rawAnswers[id]) ? rawAnswers[id] : {};
    const rawConfidence = typeof ans.confidence === 'number' && Number.isFinite(ans.confidence) ? ans.confidence : 0;

    if (spec.type === 'noul') {
      const noul = typeof ans.noul === 'number' && Number.isFinite(ans.noul) ? ans.noul : 0.5;
      answers.push({
        id,
        type: 'noul',
        questionText: spec.instructions,
        confidence: rawConfidence,
        noul,
        verdict: noul >= 0.5,
      });
    } else if (spec.type === 'choice') {
      const probabilities = isPlainRecord(ans.probabilities)
        ? Object.fromEntries(
            Object.entries(ans.probabilities).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)) as Array<[string, number]>,
          )
        : undefined;
      answers.push({
        id,
        type: 'choice',
        questionText: spec.instructions,
        confidence: rawConfidence,
        choice: typeof ans.choice === 'string' ? ans.choice : '',
        ...(probabilities ? { probabilities } : {}),
      });
    } else {
      const probabilities = isPlainRecord(ans.probabilities)
        ? Object.fromEntries(
            Object.entries(ans.probabilities).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)) as Array<[string, number]>,
          )
        : undefined;
      const topLevel = probabilities
        ? Object.entries(probabilities).sort(([, a], [, b]) => b - a)[0]?.[0]
        : undefined;
      const resolvedLegend = typeof ans.legend === 'string'
        ? ans.legend
        : (isPlainRecord(ans.legend) && topLevel && typeof ans.legend[topLevel] === 'string'
          ? ans.legend[topLevel]
          : undefined);
      answers.push({
        id,
        type: 'score',
        questionText: spec.instructions,
        confidence: rawConfidence,
        ...(typeof ans.score === 'number' && Number.isFinite(ans.score) ? { score: ans.score } : {}),
        ...(resolvedLegend ? { legend: resolvedLegend } : {}),
        ...(probabilities ? { probabilities } : {}),
      });
    }
  }

  const rawUsage = isPlainRecord(resp.usage) ? resp.usage : undefined;
  return {
    model: DECISION_MODEL_ID,
    answers,
    ...(rawUsage
      ? {
          usage: {
            ...(typeof rawUsage.total_input_tokens === 'number' ? { total_input_tokens: rawUsage.total_input_tokens } : {}),
            ...(typeof rawUsage.total_output_tokens === 'number' ? { total_output_tokens: rawUsage.total_output_tokens } : {}),
            ...(typeof rawUsage.total_tokens === 'number' ? { total_tokens: rawUsage.total_tokens } : {}),
          },
        }
      : {}),
  };
}

export const DECISION_JUDGE_PRESETS: DecisionPresetTemplate[] = [
  {
    id: 'release_gate',
    label: 'Game Build Gate & Quality Score',
    description: 'Checks mobile budget rules, routes the submission category, and grades release readiness (0-4 rubric).',
    sampleInput:
      'Vertical slice build for Bowo: Penjaga Cahaya on Itel A70. Active draw calls: 28, triangles: 34,200, fixed 30 Hz physics step enabled, touch controls >= 44px, offline MPAK7 asset vault verified.',
    questions: {
      mobile_budget_ok: {
        type: 'noul',
        instructions: 'Does the submission stay within entry-level mobile budgets (<= 35 draw calls, <= 44k triangles, >= 44px touch targets)?',
        criteria: {
          true_description: 'Explicitly meets or falls below all mobile budgets and touch guidelines.',
          false_description: 'Exceeds draw-call/triangle caps or lacks required mobile compatibility.',
        },
      },
      subsystem_category: {
        type: 'choice',
        instructions: 'Which primary MungilEngine subsystem should review this submission?',
        criteria: {
          gameplay_physics: 'Player controls, collisions, simulation loop, or level design',
          rendering_3d: 'Shaders, draw calls, triangles, lighting, or camera framing',
          asset_pipeline: 'Sprites, GLB meshes, MPAK7 compression, audio, or texture atlases',
          compiler_vm: 'Mungil language (.mg), IR, MBIN2 bytecode, or WASM/C99 backend',
          other: 'General documentation, QA plan, or multi-subsystem summary',
        },
      },
      slice_readiness: {
        type: 'score',
        instructions: 'Rate vertical slice completeness and mobile readiness on the ordered 5-level rubric.',
        criteria: [
          'Incomplete draft missing core simulation or controls',
          'Prototype with major performance or UX blockers',
          'Functional slice needing budget or ergonomics polish',
          'Playable vertical slice meeting all mobile budgets',
          'Release-ready showcase with full offline and QA validation',
        ],
      },
    },
  },
  {
    id: 'asset_moderation',
    label: 'Sort Asset & Rule Compliance',
    description: 'Classifies uploaded text/image/audio/video/PDF assets and verifies kid-safe game compliance.',
    sampleInput:
      'Hero lantern spirit sprite sheet (pixel art, 8 frames) plus subtle chime pickup sound effect for family-friendly adventure game.',
    questions: {
      family_safe: {
        type: 'noul',
        instructions: 'Is this submission appropriate and safe for general players?',
        criteria: {
          true_description: 'Clean, constructive, non-abusive game art, design, audio, or documentation.',
          false_description: 'Contains hate, gore, explicit adult content, malware, or severe policy violation.',
        },
      },
      asset_slot: {
        type: 'choice',
        instructions: 'Which live gameplay slot fits this submission best?',
        criteria: {
          '2d_hero': 'Playable hero character sprite or character sheet',
          '2d_enemy': 'Enemy, obstacle, or boss sprite',
          '3d_humanoid': '3D GLB/OBJ character or prop mesh',
          audio_sfx: 'Music loop or synthesized/recorded sound effect',
          design_doc: 'Text or PDF design specification, contract, or rubric',
          other: 'Asset outside these predefined slots',
        },
      },
      visual_clarity: {
        type: 'score',
        instructions: 'Rate readability and clarity for compact 5-inch smartphone screens.',
        criteria: [
          'Unreadable, cluttered, or corrupted input',
          'Low contrast or ambiguous silhouette/intent',
          'Usable with minor contrast or framing tweaks',
          'Crisp, clear, and well-structured for mobile',
          'Exceptional readability and immediate gameplay fit',
        ],
      },
    },
  },
];
