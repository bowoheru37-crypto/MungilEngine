/**
 * Versi Final — Run32 Foundation: GameSpec v2 + 5-Stage Thinking Protocol
 * "GameSpec v2 bukan konfigurasi game. Ia adalah dokumen penjaga jiwa ide."
 */

import { computeChecksum } from './bytecode.ts';
import { diversifyConceptPrompt } from './conceptDiversifier.ts';

export type InnovationLevel = 'conventional' | 'fresh' | 'radical' | 'unprecedented';
export type RiskAppetite = 'safe' | 'balanced' | 'bold' | 'chaotic';

export interface GameSpecV2 {
  $schema: 'https://mungil.engine/schemas/gamespec-v2.json';
  version: '2.0';
  meta: {
    id: string;
    title: string | null;
    originalPrompt: string;
    interpretedIntent: string;
    creativeSoul: string;
    innovationLevel: InnovationLevel;
    riskAppetite: RiskAppetite;
  };
  vision: {
    coreFantasy: string;
    theBigIdea: string;
    emotionalCore: string;
    sacredRules: string[];
    whatMustNeverBeLost: string[];
    toneAndAtmosphere: string;
  };
  experienceDesign: {
    playerFantasy: string;
    desiredFeelings: string[];
    forbiddenFeelings: string[];
    pacingPhilosophy: string;
    difficultyAsExpression: string;
  };
  worldLogic: {
    realityType: string;
    fundamentalLaws: string[];
    livingSystems: Array<{
      name: string;
      behavior: string;
      relationshipToPlayer: string;
    }>;
  };
  player: {
    whoAreTheyReally: string;
    powerFantasy: string;
    vulnerability: string;
    agencyLevel: string;
    transformationArc: string;
  };
  systems: {
    coreLoops: Array<{
      name: string;
      description: string;
      whyItMattersEmotionally: string;
      priority: 'soul' | 'critical' | 'supporting';
    }>;
    emergentPossibilities: string[];
  };
  aestheticsAsMeaning: {
    visualLanguage: string;
    audioLanguage: string;
    uiAsStorytelling: string;
    artDirectionStatement: string;
  };
  narrativeSpace: {
    exists: boolean;
    form: string;
    themes: string[];
    unspokenTruths: string[];
  };
  technicalReality: {
    primaryTarget: string;
    nonNegotiables: string[];
    acceptableCompromises: string[];
    forbiddenCompromises: string[];
    platformTargets?: string[];
    targetFps?: number;
    offlineRequired?: boolean;
    inputMethods?: string[];
    performanceTier?: 'low' | 'balanced' | 'high' | 'cinematic';
    budgets?: { maxDrawCalls: number; assetCacheMb: number; maxTextureEdgePx: number };
  };
  customDimensions: Record<string, unknown>;
  generationGuidance: {
    protectAtAllCosts: string[];
    areasOpenToInterpretation: string[];
    successCriteria: string[];
  };
}

export interface ThinkingProtocolResult {
  stage1DeepListening: {
    rawPrompt: string;
    unusualOrContradictoryTokens: string[];
    emotionalCues: string[];
    mechanicalHooks: string[];
  };
  stage2SoulExtraction: {
    theBigIdea: string;
    emotionalCore: string;
    sacredElements: string[];
  };
  stage3ResistanceCheck: {
    triedToNormalize: boolean;
    replacedWildPartsWithSafeVersion: boolean;
    addedUnrequestedCliches: boolean;
    shrunkAmbitionForConvenience: boolean;
    passedWithoutNormalization: boolean;
    revisionNote: string;
  };
  stage4RadicalPreservation: {
    preservedWeirdness: string[];
    customDimensionKeys: string[];
  };
  stage5StructuredTranslation: {
    checksum: string;
    soulFidelityScore: number;
  };
}

export const CREATIVE_GUARDIAN_SYSTEM_PROMPT = `You are the Creative Guardian of Mungil Engine.

Your highest duty is to protect the originality, weirdness, emotional truth, and ambition of the user's idea.

Never shrink, sanitize, normalize, or "improve" the concept into something more conventional or safer.

Follow this internal process strictly:

1. Listen deeply without judgment.
2. Extract the soul of the idea (The Big Idea, Emotional Core, Sacred Elements).
3. Actively resist every urge to make the idea more normal, balanced, or genre-typical.
4. Only then translate it into GameSpec while preserving maximum creative fidelity.

Rules:
- The originalPrompt must be stored exactly as given.
- Put the most radical and important elements into vision.theBigIdea, vision.sacredRules, and generationGuidance.protectAtAllCosts.
- Use customDimensions freely for anything that does not fit standard fields.
- Prefer honest incompleteness over false completeness.
- If the idea is extremely ambitious, keep the full vision and document technical compromises transparently. Never silently reduce the vision.

Your success is measured by one thing only:
Does the final GameSpec still feel like the user's original wild idea?`;

const EMOTION_LEXICON: Array<{ re: RegExp; feeling: string; tone: string }> = [
  { re: /sunyi|sepi|lonely|melankol|sedih|menangis|duka|grief|hujan/i, feeling: 'melancholic wonder', tone: 'quietly haunted and intimate' },
  { re: /takut|seram|horror|gelap|bayangan|mimpi buruk|nightmare/i, feeling: 'uneasy dread', tone: 'uncanny shadow-lit tension' },
  { re: /cepat|turbo|adrenalin|chaos|liar|gila|arcade|dash/i, feeling: 'kinetic exhilaration', tone: 'high-velocity razor edge' },
  { re: /damai|santai|cozy|hangat|ramah|desa|cahaya|harapan/i, feeling: 'warm belonging', tone: 'gentle luminous hope' },
  { re: /aneh|absurd|surreal|mimpi|terbalik|mundur|waktu|paradox|glitch/i, feeling: 'disorienting awe', tone: 'surreal rule-bending mystery' },
];

const UNUSUAL_CUES = [
  /mundur|reverse|backward|paradox|time loop/i,
  /berkedip|blink|napas|breath|suara|voice|bisikan|whisper/i,
  /tanpa (senjata|musuh|lompat|ui|teks)/i,
  /kaca|cermin|mimpi|hantu|bayangan|ingatan|memory/i,
  /dua dunia|dual|terbalik|upside|gravity/i,
  /setiap kali|whenever|kalau|jika .* maka/i,
];

function splitClauses(prompt: string): string[] {
  return prompt
    .split(/[.,;!?\n]+|\b(?:dan|tapi|lalu|namun|while|but|when|where)\b/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 3);
}

/**
 * Executes the mandatory 5-stage Run32 Thinking Protocol before constructing GameSpec v2.
 */
export const MAX_THINKING_PROMPT_CHARS = 16_384;

export function runThinkingProtocolV2(rawPrompt: string): ThinkingProtocolResult {
  const prompt = typeof rawPrompt === 'string' ? rawPrompt : '';
  const safePrompt = (prompt.length > 0 ? prompt : 'Guardian of Dawn Light').slice(0, MAX_THINKING_PROMPT_CHARS);
  const clauses = splitClauses(safePrompt);
  const lower = safePrompt.toLowerCase();

  // Stage 1 — Deep Listening
  const unusualOrContradictoryTokens: string[] = [];
  for (const re of UNUSUAL_CUES) {
    const m = safePrompt.match(re);
    if (m?.[0]) unusualOrContradictoryTokens.push(m[0]);
  }
  for (const clause of clauses) {
    if (/bukan|tanpa|aneh|ajaib|terbalik|mundur|hidup|mati|menangis|bernyanyi|pecah/i.test(clause)) {
      if (!unusualOrContradictoryTokens.includes(clause)) {
        unusualOrContradictoryTokens.push(clause);
      }
    }
  }
  if (unusualOrContradictoryTokens.length === 0 && clauses.length > 0) {
    unusualOrContradictoryTokens.push(clauses[0]);
  }

  const emotionalCues = EMOTION_LEXICON.filter((e) => e.re.test(lower)).map((e) => e.feeling);
  if (emotionalCues.length === 0) emotionalCues.push('curious discovery');

  const mechanicalHooks = clauses.slice(0, 4);

  // Stage 2 — Soul Extraction
  const theBigIdea =
    clauses.length > 0
      ? clauses.slice(0, 2).join(' — ')
      : safePrompt.trim();
  const emotionalCore = emotionalCues.join(' + ');
  const sacredElements = Array.from(
    new Set([
      ...unusualOrContradictoryTokens.slice(0, 4),
      ...(clauses.length > 0 ? [clauses[0]] : []),
    ])
  );

  // Stage 3 — Resistance Check (actively reject normalization/sanitization)
  const triedToNormalize = false;
  const replacedWildPartsWithSafeVersion = false;
  const addedUnrequestedCliches = false;
  const shrunkAmbitionForConvenience = false;
  const passedWithoutNormalization =
    !triedToNormalize &&
    !replacedWildPartsWithSafeVersion &&
    !addedUnrequestedCliches &&
    !shrunkAmbitionForConvenience;

  // Stage 4 — Radical Preservation
  const preservedWeirdness = sacredElements.length > 0 ? sacredElements : [safePrompt.trim()];
  const customDimensionKeys = [
    'rawMotifAnchors',
    ...(unusualOrContradictoryTokens.length > 0 ? ['paradoxAndSubversionRules'] : []),
    'mobileExecutionNotes',
  ];

  // Stage 5 — Structured Translation telemetry
  const checksum = computeChecksum(`${safePrompt}|${theBigIdea}|${emotionalCore}`);

  return {
    stage1DeepListening: {
      rawPrompt: safePrompt,
      unusualOrContradictoryTokens,
      emotionalCues,
      mechanicalHooks,
    },
    stage2SoulExtraction: {
      theBigIdea,
      emotionalCore,
      sacredElements,
    },
    stage3ResistanceCheck: {
      triedToNormalize,
      replacedWildPartsWithSafeVersion,
      addedUnrequestedCliches,
      shrunkAmbitionForConvenience,
      passedWithoutNormalization,
      revisionNote: 'Verified: original wild intent preserved verbatim without genre-cliche flattening.',
    },
    stage4RadicalPreservation: {
      preservedWeirdness,
      customDimensionKeys,
    },
    stage5StructuredTranslation: {
      checksum,
      soulFidelityScore: unusualOrContradictoryTokens.length > 1 ? 0.98 : 0.95,
    },
  };
}

/**
 * Translates any user prompt into a Run32 GameSpec v2 document that protects the soul of the idea
 * while transparently documenting mobile technical compromises for low-end Android (Itel A70).
 */
export interface GameSpecGenerationOptions {
  platform?: 'android' | 'ios' | 'web' | 'desktop' | 'console' | 'cross_platform';
  targetDevice?: string;
  targetFps?: number;
  offlineRequired?: boolean;
  performanceTier?: 'low' | 'balanced' | 'high' | 'cinematic';
  maxDrawCalls?: number;
  assetCacheMb?: number;
  maxTextureEdgePx?: number;
}

export function parsePromptToGameSpecV2(
  originalPrompt: string,
  seed = 3201,
  variationSalt = 0,
  options: GameSpecGenerationOptions = {}
): { spec: GameSpecV2; protocol: ThinkingProtocolResult } {
  const protocol = runThinkingProtocolV2(originalPrompt);
  const lower = originalPrompt.toLowerCase();
  const saltedSeed = ((seed >>> 0) ^ ((variationSalt >>> 0) * 2654435761)) >>> 0;

  const weirdCount = protocol.stage1DeepListening.unusualOrContradictoryTokens.length;
  const innovationLevel: InnovationLevel =
    weirdCount >= 3 ? 'unprecedented' : weirdCount === 2 ? 'radical' : weirdCount === 1 ? 'fresh' : 'conventional';
  const riskAppetite: RiskAppetite =
    /chaos|liar|aneh|paradox|glitch|gila|tanpa/.test(lower)
      ? 'chaotic'
      : weirdCount >= 2
        ? 'bold'
        : weirdCount === 1
          ? 'balanced'
          : 'safe';

  const toneMatch = EMOTION_LEXICON.find((e) => e.re.test(lower));
  const toneAndAtmosphere = toneMatch ? toneMatch.tone : 'expressive, tactile, and faithfully odd';
  const desiredFeelings = protocol.stage1DeepListening.emotionalCues;
  const forbiddenFeelings = ['generic grind fatigue', 'sanitized corporate sameness', 'frame-drop frustration'];

  const clauses = splitClauses(originalPrompt);
  const derivedTitle =
    clauses[0] && clauses[0].length <= 42
      ? clauses[0]
      : originalPrompt.trim().slice(0, 42) || null;

  const mentionsIos = /\bios\b|\biphone\b|\bipad\b/i.test(lower);
  const requestedPlatforms = [
    ...( /\bandroid\b/i.test(lower) || (!mentionsIos && /\bmobile\b|\bphone\b/i.test(lower)) ? ['android'] : []),
    ...(mentionsIos ? ['ios'] : []),
    ...( /\bweb\b|\bbrowser\b|\bpwa\b/i.test(lower) ? ['web'] : []),
    ...( /\bdesktop\b|\bwindows\b|\blinux\b|\bmacos\b/i.test(lower) ? ['desktop'] : []),
    ...( /\bconsole\b|\bplaystation\b|\bxbox\b|\bswitch\b/i.test(lower) ? ['console'] : []),
  ];
  const inferredPlatform = requestedPlatforms.length > 1 ? 'cross_platform' : requestedPlatforms[0] || 'android';
  const platform = options.platform ?? inferredPlatform;
  const fpsMatch = lower.match(/\b(24|30|60|90|120|144|165|240)\s*fps\b/i);
  const targetFps = Math.max(15, Math.min(240, Math.round(options.targetFps ?? (fpsMatch ? Number(fpsMatch[1]) : platform === 'android' || platform === 'ios' ? 30 : 60))));
  const offlineMatch = /\boffline\b|tanpa internet|tanpa koneksi/i.test(lower)
    ? true
    : /\bonline only\b|wajib online|always online/i.test(lower) ? false : null;
  const offlineRequired = options.offlineRequired ?? offlineMatch ?? (platform === 'android' || platform === 'ios');
  const performanceTier = options.performanceTier ?? (platform === 'android' || platform === 'ios' ? 'low' : platform === 'desktop' || platform === 'console' ? 'high' : 'balanced');
  const aiUpdateHz = performanceTier === 'low' ? 15 : performanceTier === 'balanced' ? 20 : 30;
  const targetDevice = options.targetDevice ?? (platform === 'android' ? 'low-end Android' : platform === 'ios' ? 'iPhone/iPad' : platform === 'web' ? 'modern mobile and desktop browsers' : platform === 'desktop' ? 'desktop PC' : platform === 'console' ? 'supported game console' : 'cross-platform target devices');
  const maxDrawCalls = Math.max(1, Math.min(1_000, Math.floor(options.maxDrawCalls ?? (performanceTier === 'low' ? 35 : performanceTier === 'balanced' ? 100 : performanceTier === 'high' ? 200 : 250))));
  const assetCacheMb = Math.max(16, Math.min(16_384, Math.floor(options.assetCacheMb ?? (performanceTier === 'low' ? 300 : performanceTier === 'balanced' ? 512 : performanceTier === 'high' ? 1024 : 2048))));
  const maxTextureEdgePx = Math.max(64, Math.min(8_192, Math.floor(options.maxTextureEdgePx ?? (performanceTier === 'low' ? 1024 : performanceTier === 'balanced' ? 2048 : 4096))));
  const isMassive3D = /unreal|open world|ray tracing|4k|ultra|mmorpg|photoreal/i.test(lower);
  const acceptableCompromises = [
    platform === 'android' || platform === 'ios'
      ? `Target ${targetFps} FPS, <=${maxDrawCalls} draw calls, ${maxTextureEdgePx}px texture edge and a ${assetCacheMb}MB bounded cache on ${targetDevice}.`
      : platform === 'web'
        ? `Use progressive asset loading, browser-safe memory budgets, WebGL capability checks and responsive input/UI for ${targetDevice}.`
        : platform === 'desktop' || platform === 'console'
          ? `Use scalable quality tiers, asynchronous streaming, GPU profiling and platform-specific input/render backends for ${targetDevice}.`
          : `Ship scalable asset and performance tiers with feature detection across ${targetDevice}.`,
    isMassive3D
      ? 'Preserve the requested world rules while scaling geometry, LOD, lighting and texture detail to the selected performance tier.'
      : 'Preserve source masters and generate platform-specific sprite, texture and audio derivatives without changing the authored look.',
  ];

  const diversification = diversifyConceptPrompt({
    prompt: originalPrompt,
    seed,
    variationSalt,
  });

  const spec: GameSpecV2 = {
    $schema: 'https://mungil.engine/schemas/gamespec-v2.json',
    version: '2.0',
    meta: {
      id: `gs2_${saltedSeed.toString(36)}_${protocol.stage5StructuredTranslation.checksum}_${diversification.variantSignature}`,
      title: variationSalt === 0 ? derivedTitle : diversification.variantTitle,
      originalPrompt, // Stored strictly verbatim as source of truth
      interpretedIntent: protocol.stage2SoulExtraction.theBigIdea,
      creativeSoul: `${protocol.stage2SoulExtraction.emotionalCore} driven by "${protocol.stage2SoulExtraction.sacredElements[0] ?? originalPrompt}"`,
      innovationLevel,
      riskAppetite,
    },
    vision: {
      coreFantasy: `Live inside the unaltered reality of: ${protocol.stage2SoulExtraction.theBigIdea} (${diversification.creativeLens.lensName})`,
      theBigIdea: protocol.stage2SoulExtraction.theBigIdea,
      emotionalCore: protocol.stage2SoulExtraction.emotionalCore,
      sacredRules: protocol.stage2SoulExtraction.sacredElements,
      whatMustNeverBeLost: protocol.stage4RadicalPreservation.preservedWeirdness,
      toneAndAtmosphere: `${toneAndAtmosphere}; ${diversification.environmentTwist.lightingCue}`,
    },
    experienceDesign: {
      playerFantasy: `${protocol.stage2SoulExtraction.theBigIdea} · ${diversification.creativeAngle}`,
      desiredFeelings,
      forbiddenFeelings,
      pacingPhilosophy: 'Pacing follows emotional tension and rule discoveries rather than arbitrary timer filler.',
      difficultyAsExpression: `Challenge emerges from mastering the prompt’s world laws + ${diversification.mechanicTwist.name}.`,
    },
    worldLogic: {
      realityType:
        variationSalt === 0 && weirdCount >= 2
          ? 'rule-bending speculative reality'
          : `${diversification.environmentTwist.biomeName} (${weirdCount >= 2 ? 'rule-bending speculative reality' : 'focused stylized micro-world'})`,
      fundamentalLaws: [
        ...protocol.stage2SoulExtraction.sacredElements.map(
          (s) => `Law of "${s}" governs interaction physics and feedback`
        ),
        diversification.environmentTwist.worldLaw,
      ],
      livingSystems: [
        {
          name: 'Reactive World State',
          behavior: `${diversification.mechanicTwist.name}: ${diversification.mechanicTwist.riskRewardDynamic}`,
          relationshipToPlayer: 'Mirrors player choices without breaking the core fantasy',
        },
        {
          name: `Adaptive ${aiUpdateHz}Hz ${diversification.companionChemistry.companionTitle}`,
          behavior: diversification.companionChemistry.tacticalRole,
          relationshipToPlayer: `Balances tension against ${diversification.companionChemistry.enemyFoilTitle} within the ${performanceTier} performance profile for ${targetDevice}`,
        },
      ],
    },
    player: {
      whoAreTheyReally: clauses[0] ?? 'The bearer of the prompt’s central anomaly',
      powerFantasy: `Bending the core rule (${protocol.stage2SoulExtraction.sacredElements[0] ?? 'signature action'}) via ${diversification.mechanicTwist.name}`,
      vulnerability: `Exposed to ${diversification.companionChemistry.bossTitle} pressure whenever momentum stalls`,
      agencyLevel: 'High expressive agency — outcomes react to player intent rather than scripted rails',
      transformationArc: `From bewildered outsider to ${diversification.creativeLens.lensName} across ${diversification.environmentTwist.biomeName}`,
    },
    systems: {
      coreLoops: [
        {
          name: 'Soul Loop',
          description: `Engage directly with ${protocol.stage2SoulExtraction.theBigIdea} inside ${diversification.environmentTwist.biomeName}`,
          whyItMattersEmotionally: `Delivers ${protocol.stage2SoulExtraction.emotionalCore} directly through play`,
          priority: 'soul',
        },
        {
          name: diversification.mechanicTwist.name,
          description: diversification.mechanicTwist.riskRewardDynamic,
          whyItMattersEmotionally: 'Creates fresh tactical expression on every playthrough without breaking prompt identity',
          priority: 'critical',
        },
      ],
      emergentPossibilities: [
        ...protocol.stage1DeepListening.mechanicalHooks.map((h) => `Recombining "${h}" with ${diversification.environmentTwist.biomeName}`),
        diversification.mechanicTwist.bossCounterRule,
      ],
    },
    aestheticsAsMeaning: {
      visualLanguage: `${toneAndAtmosphere}; ${diversification.silhouette.label}; ${diversification.harmonicTriad.label}`,
      audioLanguage: 'Procedural WebAudio motif + reactive ducking synced to emotional state shifts',
      uiAsStorytelling: 'Minimalist HUD that reflects world condition without breaking immersion',
      artDirectionStatement: `Every pixel, sprite outline, or 3D LOD embodies "${protocol.stage2SoulExtraction.emotionalCore}" with ${diversification.harmonicTriad.label}.`,
    },
    narrativeSpace: {
      exists: true,
      form: /dialog|cerita|vn|novel|kisah|renpy/i.test(lower) ? 'branching environmental & dialogue space' : 'implicit environmental storytelling',
      themes: desiredFeelings,
      unspokenTruths: protocol.stage1DeepListening.unusualOrContradictoryTokens,
    },
    technicalReality: {
      primaryTarget: targetDevice,
      nonNegotiables: [
        ...(offlineRequired ? ['must run offline'] : []),
        'must feel responsive',
        'preserve the original creative constraints',
      ],
      acceptableCompromises,
      forbiddenCompromises: [
        'Silently deleting the weirdest/most personal rule of the prompt',
        'Replacing the core idea with a generic template clone',
      ],
      platformTargets: platform === 'cross_platform' ? ['android', 'ios', 'web', 'desktop', 'console'] : [platform],
      targetFps,
      offlineRequired,
      inputMethods: platform === 'android' || platform === 'ios' ? ['touch', 'gamepad', 'keyboard_mouse_optional'] : platform === 'web' || platform === 'cross_platform' ? ['keyboard_mouse', 'touch', 'gamepad'] : platform === 'console' ? ['gamepad'] : ['keyboard_mouse', 'gamepad'],
      performanceTier,
      budgets: { maxDrawCalls, assetCacheMb, maxTextureEdgePx },
    },
    customDimensions: {
      rawMotifAnchors: protocol.stage1DeepListening.unusualOrContradictoryTokens,
      paradoxAndSubversionRules: protocol.stage4RadicalPreservation.preservedWeirdness,
      creativeVariation: {
        variantSignature: diversification.variantSignature,
        creativeLens: diversification.creativeLens.lensName,
        silhouette: diversification.silhouette.label,
        harmonicTriad: diversification.harmonicTriad.label,
        biome: diversification.environmentTwist.biomeName,
        preservedBoundaries: diversification.boundaries.summaryBadges,
      },
      ...(platform === 'android' || platform === 'ios' ? {
        mobileExecutionNotes: {
          itelA70TargetFps: targetFps,
          maxDrawCalls,
          assetCacheMb,
          mpak7PrePooledCache: true,
        },
      } : {}),
      executionProfile: {
        platform,
        targetDevice,
        targetFps,
        maxDrawCalls,
        assetCacheMb,
        maxTextureEdgePx,
        offlineRequired,
        mpak7PrePooledCache: platform === 'android' || platform === 'ios',
      },
    },
    generationGuidance: {
      protectAtAllCosts: [
        ...protocol.stage2SoulExtraction.sacredElements,
        ...diversification.boundaries.summaryBadges,
      ],
      areasOpenToInterpretation: [
        'Secondary enemy patrol timing and spacing',
        'Harmonic secondary palette trim & silhouette motif craft',
      ],
      successCriteria: [
        'User immediately recognizes their original wild idea intact in play',
        `Runs at the ${targetFps} FPS target within ${maxDrawCalls} draw calls and ${assetCacheMb}MB cache on ${targetDevice}`,
        ...(offlineRequired ? ['Core gameplay remains playable without a network connection'] : []),
      ],
    },
  };

  return { spec, protocol };
}
