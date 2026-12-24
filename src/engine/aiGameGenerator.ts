/**
 * Pure, deterministic helpers for true AI-generated standalone HTML5 games.
 * Shared cleanly between server.ts (Node 22 native strip-types compatible: .ts imports, no enums)
 * and the browser client.
 */

import { escapeRegExp, fnv1a32Text } from './runtime/core.ts';
import { buildCreativeVariationPlan, formatCreativeVariationBrief } from './creativeVariation.ts';
import type { ArtStyleId } from './types.ts';

export type AiGameDimension = '2D' | '2.5D' | '3D';

export interface AiGeneratedGamePackage {
  id: string;
  title: string;
  genre: string;
  summary: string;
  controls: string;
  dimension: AiGameDimension;
  artStyle: string;
  prompt: string;
  html: string;
  model: string;
  byteLength: number;
  createdAtMs: number;
  version: number;
}

export const MAX_AI_GAME_PROMPT_CHARS = 4_000;
export const MAX_AI_GAME_REFINE_CHARS = 2_000;
export const MAX_AI_GAME_HTML_BYTES = 140_000;
export const MAX_AI_GAME_EXISTING_HTML_BYTES = 140_000;

/**
 * Strict sandbox CSP injected into every AI-generated game document.
 * Prevents outbound network requests, external script/style/font loads, form submissions,
 * and base-tag hijacking while keeping self-contained inline Canvas/WebGL/Web Audio working.
 */
export const AI_GAME_SANDBOX_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none';";

export interface BuildAiGamePromptInput {
  prompt: string;
  dimension: AiGameDimension;
  artStyle: string;
  existingHtml?: string;
  refinementPrompt?: string;
  /** Per-request creative salt; stable only when the caller intentionally replays a generation. */
  variationSalt?: string;
}

const ART_STYLE_DESCRIPTIONS: Readonly<Record<string, string>> = Object.freeze({
  pixel_art: 'Crisp retro pixel-art aesthetic using clean sharp shapes, limited cohesive palette, and chunky pixel-style effects (image-rendering: pixelated).',
  retro_8bit: 'Authentic 8-bit arcade aesthetic with punchy primary hues, scanline accents, and snappy chip-tune Web Audio SFX.',
  anime_cel: 'Smooth anime cel-shaded style with vibrant layered colors, bold clean ink outlines, luminous rim lighting, and expressive motion trails. NO pixel grid.',
  clay_pastel: 'Soft handcrafted pastel diorama style with rounded forms, gentle gradients, warm contact shadows, and cozy lighting. NO pixel grid.',
  cyberpunk_neon: 'Sleek cyberpunk neon aesthetic with deep indigo night palette, crisp cyan/magenta glow halos, atmospheric rain/grid reflections. NO pixel grid.',
  dark_gothic: 'Moody dark fantasy illustration with chiaroscuro lighting, flickering amber torches, mist layers, and dramatic silhouettes. NO pixel grid.',
  flat_vector: 'Modern clean flat vector aesthetic with razor-sharp geometric shapes, harmonious color blocks, and crisp UI typography. NO pixel grid.',
  watercolor_hand: 'Warm painterly storybook aesthetic with translucent layered washes, soft edges, textured background bands, and gentle ambient particles. NO pixel grid.',
  isometric_tactical: 'Crisp isometric 2.5D tactical aesthetic with readable diagonal depth planes, distinct tile elevation, and clean shadows. NO pixel grid.',
  lowpoly_3d: 'Faceted stylized low-poly 3D aesthetic with directional lighting, atmospheric fog, and crisp color contrast.',
  semi_realistic_pbr: 'Rich polished stylized-realistic aesthetic with multi-stop gradients, specular highlights, atmospheric haze, and dynamic lighting.',
  retro_raycast: 'Classic retro raycaster / dungeon crawler aesthetic with textured vertical walls, distance fog shading, and punchy arcade HUD.',
});

function describeArtStyle(artStyle: string): string {
  return ART_STYLE_DESCRIPTIONS[artStyle] ?? ART_STYLE_DESCRIPTIONS.anime_cel!;
}

export function buildAiGameSystemInstruction(input: Pick<BuildAiGamePromptInput, 'dimension' | 'artStyle' | 'existingHtml'>): string {
  const dimensionGuide =
    input.dimension === '3D'
      ? 'Render a genuine 3D game experience using lightweight self-contained Canvas 3D projection, isometric 3D extrusion, or a pure zero-dependency raycaster/WebGL shader (NO Three.js CDN, NO external scripts).'
      : input.dimension === '2.5D'
        ? 'Render a rich 2.5D experience with multi-layer parallax backgrounds, contact shadows, perspective/elevation cues, and atmospheric depth haze.'
        : 'Render a crisp, responsive, high-craft 2D Canvas game with layered backgrounds, smooth animation, and clear figure-ground contrast.';

  const modeRule = input.existingHtml
    ? 'You are REFINING an existing complete HTML5 game. Apply the requested changes thoroughly while keeping all working gameplay, controls, audio, styling, and responsiveness intact. Return the FULL updated standalone HTML document, never a partial diff.'
    : 'Build a COMPLETELY ORIGINAL, playable HTML5 game strictly matched to the user prompt (exact genre, mechanics, setting, theme, enemy behaviors, goal, and art style). Generate its game design from the prompt itself: invent a distinct core loop, rules, player verbs, level structure, entities, progression, and feedback systems that are causally tied to the described concept. Do NOT select, reskin, remix, or lightly parameterize an existing game template; do NOT default to a generic platformer or reuse boilerplate if the user asked for a racer, shooter, puzzle, match-3, tower defense, RPG battle, rhythm, farming, strategy, sports, stealth, or survival game. Avoid generic starter-game structures unless the prompt explicitly requests them.';

  return [
    'You are an elite indie game engineer creating instant-play, single-file HTML5 web games with extraordinary polish and game feel.',
    modeRule,
    '',
    'OUTPUT CONTRACT (STRICT):',
    '- Return ONLY a single complete, self-contained HTML5 document starting with <!DOCTYPE html> and ending with </html>.',
    '- Do NOT include explanations, prose, or markdown fences outside the HTML document.',
    '- Include a concise descriptive <title>...</title> reflecting the exact game name.',
    '- Include metadata tags in <head>:',
    '  <meta name="game-genre" content="...">',
    '  <meta name="game-controls" content="short keyboard/touch control summary">',
    '  <meta name="game-summary" content="one sentence summary">',
    '',
    'VISUAL & DIMENSION DIRECTION:',
    `- Dimension: ${input.dimension}. ${dimensionGuide}`,
    `- Art Style (${input.artStyle}): ${describeArtStyle(input.artStyle)}`,
    '',
    'GAMEPLAY QUALITY & JUICE:',
    '- Immediate visual appeal on frame 1 (animated live background/world behind a clean Start overlay with Title, short controls hint, and a prominent PLAY button).',
    '- Complete concept-specific playable loop: define the player fantasy, player verbs, moment-to-moment decisions, state machine, objective, failure/recovery, progression and ending. Do not force waves, enemies, score-chasing, jumping, shooting or collecting unless they naturally belong to this prompt.',
    '- ORIGINALITY GATE: derive a game-specific mechanic grammar from the prompt. Every major mechanic, entity, obstacle, objective, level beat and progression rule must be traceable to the prompt or a justified design decision. Do not copy a known template, generic sample, prior output or starter scaffold. If underspecified, invent a coherent interpretation rather than falling back to a default game.',
    '- DESIGN COMPLETENESS: implement the actual rules, not just a visual mockup. Every advertised action must work; controls must affect game state; objectives must be measurable; collisions/interactions must have outcomes; progression must unlock or change play; win/loss and restart must be reachable.',
    '- GENRE FIDELITY: infer the requested genre and camera/movement model first. Build its native interaction grammar (steering and racing lines for racing, spatial logic for puzzles, timing and pattern reading for rhythm, resource/economy decisions for strategy, dialogue/quest/state choices for narrative games). Never substitute a generic action-arcade loop.',
    '- AUDIOVISUAL COMPLETENESS: create a coherent visual language for the prompt, with distinct player, entity and environment silhouettes, readable depth, responsive animation states, meaningful VFX and transitions. Include an original looping music bed or motif, ambient layer where appropriate, and event-driven SFX for core actions, success, failure and world interactions. Use synthesized Web Audio when offline; unlock audio after a user gesture and provide mute/volume control. Never claim external assets were generated or loaded.',
    '- GAME FEEDBACK: make important state changes legible through animation, sound, VFX and UI. Avoid generic score popups or screen shake when they do not fit the genre.',
    '- Ensure physics/scoring/collisions are fair, bug-free, deterministic per frame, and playable immediately without soft-locks.',
    '- Match the language of visible UI text (title, buttons, short instructions) to the language of the user prompt (Indonesian if user writes Indonesian, English if English).',
    '- Make character, enemy, and prop silhouettes genuinely expressive and multi-layered (articulated head, shoulders, flowing scarf/cloak, weapon/prop, contact shadow, directional rim highlight, multi-tone cel shading) rather than bare circles or plain trapezoids.',
    '- Keep HUD typography, meter style (pips/gems vs curved bar vs diegetic ring), and panel aesthetic distinct and faithful to the chosen art direction and world tone.',
    '',
    'DESKTOP + MOBILE RESPONSIVENESS & OPTIMIZATION:',
    '- Full viewport layout: *, *::before, *::after { box-sizing: border-box; } html, body { margin: 0; padding: 0; width: 100%; max-width: 100vw; height: 100%; overflow: hidden; touch-action: none; user-select: none; }.',
    '- Keep HUD bars and touch controls strictly inside viewport width using max-width: 100%; flex-wrap: wrap; and compact padding so 390px mobile screens have ZERO horizontal overflow.',
    '- Cap canvas DPR for mobile efficiency: const dpr = Math.min(window.devicePixelRatio || 1, 2); resize cleanly on window resize and orient changes.',
    '- Always clamp delta time: const dt = Math.min((now - last) / 1000, 0.05);.',
    '- Bound particle, projectile, and enemy arrays with sensible caps, and avoid expensive per-particle canvas shadowBlur or heavy CSS backdrop-filter loops so low-entry Android devices stay smooth at 60 FPS.',
    '- Keep code crisp, well-structured, and compact (target ~18 KB to 38 KB total HTML; avoid verbose redundant helpers) so generation stays fast and responsive.',
    '- Controls must be specific to the game, discoverable in a short in-game tutorial/intro, and implemented for keyboard/mouse and touch. Do not advertise unused keys. Touch targets must be comfortable at 390px width; prevent browser gestures from stealing active gameplay input.',
    '- Include pause/resume, restart, mute, clear objective/status UI and a safe return to title when appropriate. Handle visibility changes without runaway simulation.',
    '',
    'HARD SECURITY & SANDBOX RULES:',
    '- ZERO external dependencies: NO <script src="...">, NO <link href="http...">, NO external fonts, images, or audio URLs.',
    '- Do NOT call localStorage, sessionStorage, indexedDB, fetch, XMLHttpRequest, WebSocket, window.open, alert, confirm, prompt, window.parent, or window.top.',
    '- Keep JavaScript clean, syntactically valid, wrapped in an IIFE, with zero runtime errors even if AudioContext is blocked until user gesture.',
  ].join('\n');
}

const GAME_STYLE_TO_ENGINE_ID: Readonly<Record<string, ArtStyleId>> = Object.freeze({
  pixel_art: 'pixel',
  retro_8bit: 'retro',
  anime_cel: 'anime',
  clay_pastel: 'clay',
  cyberpunk_neon: 'cyberpunk',
  dark_gothic: 'dark',
  flat_vector: 'flat',
  watercolor_hand: 'watercolor',
  isometric_tactical: 'isometric',
  lowpoly_3d: 'lowpoly',
  semi_realistic_pbr: 'realistis',
  retro_raycast: 'raycast',
});

const GAME_CORE_TWIST_AXES = [
  'risk-reward momentum window where bold timing amplifies reward without changing the prompt genre',
  'spatial polarity or lane/zone interaction where positioning alters how obstacles or props respond',
  'chain-reaction resonance connecting consecutive player actions into escalating audiovisual payoff',
  'resource conversion loop turning danger or near-misses into a brief tactical advantage',
  'evolving environment rule that shifts subtly as the player reaches each milestone or stage beat',
  'companion or world-prop synergy providing secondary tactical timing and readable visual contrast',
  'dual-tempo pacing alternating calm setup/anticipation beats with crisp high-satisfaction bursts',
  'telegraphed environmental discovery rewarding observation, angle reading, or pattern mastery',
] as const;

const GAME_LEVEL_GRAMMAR_AXES = [
  'asymmetric landmarks and stepped terrace depth planes guiding the eye toward elevated goals',
  'rhythmic repeating arches/structures interrupted by memorable focal set-pieces',
  'open breathing negative space framing compact high-contrast interactive clusters',
  'curved flowing sightlines leading from spawn safety into escalating focal encounters',
  'layered vertical elevation tiers with readable contact shadows and parallax silhouettes',
  'central iconic focal arena surrounded by dynamic peripheral landmarks and hazards',
  'dual-lane split route offering a nimble high-risk upper path and sheltered lower passage',
  'floating archipelago islands bridged by rhythmic spring/momentum leaps across open sky',
] as const;

const GAME_AUDIO_MOTIF_AXES = [
  'Nusantara Pelog-inspired plucked motif with warm airy pad and metallic chime percussion',
  'syncopated synth bass pulse with crystalline arpeggio shimmer and punchy transient hits',
  'taiko hand-drum rhythmic bed with breathy flute/bell accents and soft atmospheric wind',
  'Hirajoshi Japanese pentatonic pluck with delicate echoing chimes and quiet ambient shimmer',
  'Lydian dreamy Rhodes-like chords with sparkling feedback glissandos and gentle shaker pulse',
  'Phrygian driving staccato ostinato with resonant low boom and bright harmonic reward stings',
  'Dorian groovy breakbeat ostinato with warm brass stabs and expressive pitch-bent lead',
  'Mixolydian heroic march with layered fifth harmony swells and celebratory cadence stingers',
] as const;

const GAME_PLAYER_FEEDBACK_AXES = [
  'layered ribbon/motion trails, subtle anticipation squash-stretch, and chromatic rim flashes',
  'diegetic world indicators, crisp ring ripples, and warm particle bursts tied directly to player state',
  'ink-like sweeping arcs, floating ambient dust/spores, and crisp micro-pause on pivotal hits',
  'smooth elastic UI pulse, directional spark cones, and evolving sky/backdrop tint across phases',
  'weather-reactive environmental ripples, brief camera push-in on milestones, and harmonic chord swells',
  'split-tone hit flashes, orbiting light fragments, and subtle speed-line acceleration streaks',
] as const;

const GAME_SKY_FRAMING_AXES = [
  'luminous peach-gold sunrise band emerging behind layered mountain silhouettes (NO lone white circle moon in the upper-right)',
  'soft misty jade daylight canopy with diagonal volumetric sunbeams (NO generic dark navy moon sky)',
  'rich coral-to-violet dusk horizon with glowing cloud edges and silhouetted landmarks (NO lone white moon corner)',
  'silver overcast storm sky with subtle mist bands and warm practical light pools (NO flat navy sky)',
  'crisp pale dawn horizon shifting into warm amber zenith haze with parallax haze ribbons (NO white circle moon)',
  'deep twilight sky crossed by subtle aurora or drifting lantern constellations (NO plain top-right circle moon)',
  'warm golden-hour terracotta canyon haze with crisp atmospheric aerial perspective',
  'crystalline arctic cyan daylight reflecting softly off distant frosted monoliths',
] as const;

const GAME_HUD_STYLE_AXES = [
  'slanted arcade VS bars with chamfered metallic borders, bold italic impact digits, and glowing super gauge',
  'telemetry racing tach deck with arc speedometer, shift-light pips, tabular numerals, and compact lap/rank badge',
  'minimalist diegetic floating pips with airy typography and subtle translucent framing',
  'gilded parchment scroll frame with brushed-gold trim, warm serif counters, and seal badges',
  'cyber hologram wireframe HUD with corner brackets, segmented energy blocks, and crisp cyan ticks',
  '16-bit beveled pixel status bar with hard 2px outlines, chunky heart/coin icons, and crisp bitmap alignment',
  'ink-wash calligraphy HUD with tapered brush dividers and vermilion stamp seals',
  'clean flat geometric vector deck with saturated pill counters and crisp sans numerals',
] as const;

function buildGenreContractHint(prompt: string): string {
  const lower = prompt.toLowerCase();
  if (/\b(fighting|fighter|mugen|brawler|gelut|tarung|bertarung|silat|karate|kung ?fu|boxing|tinju|duel|versus|kof|tekken|street ?fighter)\b/.test(lower)) {
    return 'GENRE CONTRACT (MUGEN-STYLE 1v1 FIGHTING): Must build a true side-view 1v1 fighting game with pushbox separation, distinct CLSN1 hitbox / CLSN2 hurtbox windows, startup/active/recovery frame data, light/heavy/special projectile/super attacks, guard/block with chip damage, hitstop freeze, combo counter & scaling, super meter, 99s timer, best-of-3 rounds, KO freeze, and reactive AI rival.';
  }
  if (/\b(racing|racer|race|balap|balapan|drift|kart|formula|f1|motogp|sirkuit|circuit|rally|speedway|mobil ?balap)\b/.test(lower)) {
    return 'GENRE CONTRACT (ARCADE CIRCUIT RACING): Must build a true racing game with closed-loop track geometry, steering/throttle/brake, drift charging + mini-turbo release, nitro reserve, off-track drag, boost pads/hazards, sequential checkpoint lap validation, real-time 1st..4th position ranking, AI rivals, speedometer/lap/rank HUD, and dynamic engine/drift/lap audio.';
  }
  if (/\b(rhythm|ritme|music ?game|game ?musik|beat)\b/.test(lower)) {
    return 'GENRE CONTRACT (RHYTHM): Use monotonic song clock timing, symmetric Perfect/Great/Good hit windows, synchronized Web Audio beat track, lane pulse feedback, and combo multiplier.';
  }
  if (/\b(tower ?defense|tower ?defence|pertahanan ?menara)\b/.test(lower)) {
    return 'GENRE CONTRACT (TOWER DEFENSE): Separate tower build slots from enemy waypoint paths, add escalating wave HP/speed, economy gold rewards, targeting range rings, and base core HP.';
  }
  if (/\b(puzzle|teka[- ]?teki|match[- ]?3|tetris|sokoban)\b/.test(lower)) {
    return 'GENRE CONTRACT (PUZZLE): Implement crisp deterministic board logic, legal move checks, cascades/undos, escalating chime audio, and clear win/lose move/timer state.';
  }
  return '';
}

export function buildAiGameUserPrompt(input: BuildAiGamePromptInput): string {
  const cleanPrompt = input.prompt.trim();
  if (input.existingHtml && input.refinementPrompt) {
    return [
      `Original game concept: ${cleanPrompt}`,
      `Target dimension: ${input.dimension} | Art style: ${input.artStyle}`,
      '',
      'REQUESTED CHANGES:',
      input.refinementPrompt.trim(),
      '',
      'EXISTING GAME HTML:',
      input.existingHtml,
      '',
      'Return the complete updated standalone <!DOCTYPE html>...</html> game document with the requested changes implemented cleanly.',
    ].join('\n');
  }

  const genreContract = buildGenreContractHint(cleanPrompt);
  const variation = input.variationSalt?.trim();
  const variationBlock: string[] = [];
  if (variation) {
    const seedNum = fnv1a32Text(`aigame:${variation}`, 0x811c9dc5) >>> 0;
    const variationIdx = fnv1a32Text(`aigame-var:${variation}:${cleanPrompt.slice(0, 240)}`, 0x9e3779b9) >>> 0;
    const lockedStyleId = GAME_STYLE_TO_ENGINE_ID[input.artStyle];
    const plan = buildCreativeVariationPlan({
      prompt: cleanPrompt,
      seed: seedNum,
      variationIndex: variationIdx,
      ...(lockedStyleId ? { styleId: lockedStyleId } : {}),
    });
    const twistIdx = fnv1a32Text(`twist:${variation}`, 0x13572469) % GAME_CORE_TWIST_AXES.length;
    const levelIdx = fnv1a32Text(`level:${variation}`, 0x2468135b) % GAME_LEVEL_GRAMMAR_AXES.length;
    const audioIdx = fnv1a32Text(`audio:${variation}`, 0x3579246d) % GAME_AUDIO_MOTIF_AXES.length;
    const fxIdx = fnv1a32Text(`fx:${variation}`, 0x468a357f) % GAME_PLAYER_FEEDBACK_AXES.length;
    const skyIdx = fnv1a32Text(`sky:${variation}`, 0x579b4681) % GAME_SKY_FRAMING_AXES.length;
    const hudIdx = fnv1a32Text(`hud:${variation}`, 0x68ac5793) % GAME_HUD_STYLE_AXES.length;

    variationBlock.push(
      `Creative variation salt (design signal, never visible game text): ${variation}`,
      `Visual & atmosphere blueprint (${plan.variantSignature}): ${formatCreativeVariationBrief(plan, { includeConstraints: true })}`,
      `Sky & backdrop framing (anti-cliché): ${GAME_SKY_FRAMING_AXES[skyIdx]}`,
      `HUD aesthetic & layout direction: ${GAME_HUD_STYLE_AXES[hudIdx]}`,
      `Distinctive mechanic twist angle: ${GAME_CORE_TWIST_AXES[twistIdx]}`,
      `World/level composition grammar: ${GAME_LEVEL_GRAMMAR_AXES[levelIdx]}`,
      `Original Web Audio motif direction: ${GAME_AUDIO_MOTIF_AXES[audioIdx]}`,
      `Signature juice & visual feedback language: ${GAME_PLAYER_FEEDBACK_AXES[fxIdx]}`,
      'Use this variation blueprint to make THIS run unmistakably unique in sky/time-of-day, palette harmony, atmosphere, lighting, level geometry, articulated entity silhouettes, HUD styling, core-loop twist, pacing, and audio motif — even when given the exact same prompt — while ALWAYS keeping the user prompt genre, subject, requested colors, language, and explicit exclusions strictly intact. Same salt enables reproducible evaluation; distinct salts must produce distinctly different games.',
    );
  }
  return [
    'Create a complete, polished, playable HTML5 game from first principles based on this idea:',
    cleanPrompt,
    ...(genreContract ? ['', genreContract] : []),
    '',
    `Dimension: ${input.dimension}`,
    `Art style: ${input.artStyle}`,
    'Invent the game design from this prompt. Do not select, reskin, remix, or parameterize a stock template or substitute a generic game loop.',
    'Make the mechanics, world, characters, level logic, progression, visuals, animation, VFX, music, ambience and sound effects specific to this concept and to the actions the player performs. Return a complete game, not a pitch, prototype shell, static scene or UI-only mockup.',
    'Before returning HTML, play through the first minute and a complete success/failure cycle in your reasoning. Fix dead ends, impossible objectives, unreachable states, inert controls, missing feedback and audio that never starts or cannot be muted.',
    ...variationBlock,
  ].join('\n');
}

/**
 * Extracts a standalone HTML5 document from model output (tolerating optional markdown fences or stray prose).
 */
export function extractHtmlDocument(rawText: string): string {
  const text = rawText.trim();
  if (!text) return '';

  // Prefer fenced ```html ... ``` or ``` ... ``` blocks if present.
  const fencedMatch = /```(?:html)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = fencedMatch?.[1]?.trim() || text;

  const doctypeIdx = candidate.search(/<!doctype\s+html/i);
  const htmlStartIdx = doctypeIdx >= 0 ? doctypeIdx : candidate.search(/<html[\s>]/i);
  if (htmlStartIdx < 0) return candidate;

  const sliced = candidate.slice(htmlStartIdx);
  const htmlEndIdx = sliced.search(/<\/html\s*>/i);
  if (htmlEndIdx >= 0) {
    return sliced.slice(0, htmlEndIdx + '</html>'.length).trim();
  }
  return sliced.trim();
}

function extractMetaContent(html: string, metaName: string): string {
  const escaped = escapeRegExp(metaName);
  const reA = new RegExp(`<meta\\s+[^>]*name=["']${escaped}["'][^>]*content=["']([^"']{1,240})["'][^>]*>`, 'i');
  const reB = new RegExp(`<meta\\s+[^>]*content=["']([^"']{1,240})["'][^>]*name=["']${escaped}["'][^>]*>`, 'i');
  const match = reA.exec(html) || reB.exec(html);
  return match?.[1] ? decodeBasicHtmlEntities(match[1].trim()) : '';
}

function decodeBasicHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Strips dangerous/external HTML tags and injects a strict sandbox CSP and mobile viewport header.
 * Runs only outside `<script>` blocks for tag stripping so valid JS strings are preserved untouched.
 */
export function injectSandboxCspAndHardening(rawHtml: string): string {
  let html = rawHtml.trim();
  if (!/^<!doctype\s+html/i.test(html) && /^<html[\s>]/i.test(html)) {
    html = `<!DOCTYPE html>\n${html}`;
  }

  // Temporarily shield inline <script> bodies so sanitization only strips external/unsafe HTML elements.
  const scripts: string[] = [];
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi, (_full, attrs: string, body: string) => {
    // Drop external scripts (`src=...`).
    if (/\bsrc\s*=/i.test(attrs)) {
      return '';
    }
    const idx = scripts.push(`<script${attrs}>${body}</script>`) - 1;
    return `<!--__MUNGIL_SCRIPT_${idx}__-->`;
  });

  // Remove external stylesheets, base hijacks, meta refresh, embedded frames/objects.
  html = html
    .replace(/<link\b[^>]*>/gi, '')
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:refresh|content-security-policy)["']?[^>]*>/gi, '')
    .replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi, '')
    .replace(/<iframe\b[^>]*\/?>/gi, '')
    .replace(/<object\b[^>]*>[\s\S]*?<\/object\s*>/gi, '')
    .replace(/<embed\b[^>]*\/?>/gi, '');

  const injectedHeadTags = [
    `<meta charset="utf-8">`,
    `<meta http-equiv="Content-Security-Policy" content="${AI_GAME_SANDBOX_CSP}">`,
    `<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">`,
  ].join('\n');

  // Remove duplicate charset/viewport tags before injecting canonical hardened tags.
  html = html
    .replace(/<meta\b[^>]*charset\s*=[^>]*>/gi, '')
    .replace(/<meta\b[^>]*name\s*=\s*["']viewport["'][^>]*>/gi, '');

  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, (tag) => `${tag}\n${injectedHeadTags}`);
  } else if (/<html\b[^>]*>/i.test(html)) {
    html = html.replace(/<html\b[^>]*>/i, (tag) => `${tag}\n<head>\n${injectedHeadTags}\n</head>`);
  }

  // Restore inline scripts safely using callback replacement (avoids `$&` special token expansion).
  html = html.replace(/<!--__MUNGIL_SCRIPT_(\d+)__-->/g, (_m, idxStr: string) => scripts[Number(idxStr)] ?? '');

  // Trim excessive blank lines to keep payloads lean without mutating JS logic.
  return html.replace(/\n{3,}/g, '\n\n').trim();
}

export interface GameHtmlValidationResult {
  ok: boolean;
  html: string;
  byteLength: number;
  issues: string[];
}

export function validateGeneratedGameHtml(html: string): GameHtmlValidationResult {
  const issues: string[] = [];
  const trimmed = html.trim();
  const byteLength = new TextEncoder().encode(trimmed).byteLength;

  if (!trimmed) {
    return { ok: false, html: '', byteLength: 0, issues: ['EMPTY_HTML'] };
  }
  if (byteLength > MAX_AI_GAME_HTML_BYTES) {
    issues.push(`HTML_TOO_LARGE:${byteLength}>${MAX_AI_GAME_HTML_BYTES}`);
  }
  if (!/^<!doctype\s+html/i.test(trimmed)) {
    issues.push('MISSING_DOCTYPE');
  }
  if (!/<html[\s>]/i.test(trimmed) || !/<\/html\s*>/i.test(trimmed)) {
    issues.push('INCOMPLETE_HTML_DOCUMENT');
  }
  if (!/<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]+?<\/script\s*>/i.test(trimmed)) {
    issues.push('MISSING_INLINE_SCRIPT');
  }
  if (!/(<canvas\b|<svg\b|id=["']game|class=["'][^"']*game)/i.test(trimmed)) {
    issues.push('MISSING_GAME_SURFACE');
  }
  if (!extractMetaContent(trimmed, 'game-genre')) issues.push('MISSING_GAME_GENRE_METADATA');
  if (!extractMetaContent(trimmed, 'game-controls')) issues.push('MISSING_GAME_CONTROLS_METADATA');
  if (!extractMetaContent(trimmed, 'game-summary')) issues.push('MISSING_GAME_SUMMARY_METADATA');
  const withoutInlineScriptBodies = trimmed.replace(
    /<script\b([^>]*)>[\s\S]*?<\/script\s*>/gi,
    (_full, attrs: string) => `<script${attrs}></script>`,
  );
  if (/<script\b[^>]*\bsrc\s*=/i.test(withoutInlineScriptBodies)) {
    issues.push('EXTERNAL_SCRIPT_FORBIDDEN');
  }

  return {
    ok: issues.length === 0,
    html: trimmed,
    byteLength,
    issues,
  };
}

export function extractGameMetadataFromHtml(
  html: string,
  fallbackPrompt: string,
): { title: string; genre: string; controls: string; summary: string } {
  const titleMatch = /<title[^>]*>([\s\S]{1,120}?)<\/title>/i.exec(html);
  const rawTitle = titleMatch?.[1] ? decodeBasicHtmlEntities(titleMatch[1].replace(/\s+/g, ' ').trim()) : '';
  const fallbackTitle = fallbackPrompt.trim().slice(0, 48) || 'AI Generated Game';
  const title = (rawTitle || fallbackTitle).slice(0, 80);
  const genre = extractMetaContent(html, 'game-genre') || 'Custom Arcade';
  const controls = extractMetaContent(html, 'game-controls') || 'WASD / Arrows / Mouse / Touch';
  const summary = extractMetaContent(html, 'game-summary') || fallbackPrompt.trim().slice(0, 180);
  return { title, genre, controls, summary };
}

export function buildAiGamePackage(input: {
  id: string;
  prompt: string;
  dimension: AiGameDimension;
  artStyle: string;
  html: string;
  model: string;
  version?: number;
  createdAtMs?: number;
}): AiGeneratedGamePackage {
  const meta = extractGameMetadataFromHtml(input.html, input.prompt);
  const byteLength = new TextEncoder().encode(input.html).byteLength;
  return {
    id: input.id,
    title: meta.title,
    genre: meta.genre,
    summary: meta.summary,
    controls: meta.controls,
    dimension: input.dimension,
    artStyle: input.artStyle,
    prompt: input.prompt.trim().slice(0, MAX_AI_GAME_PROMPT_CHARS),
    html: input.html,
    model: input.model,
    byteLength,
    createdAtMs: input.createdAtMs ?? Date.now(),
    version: input.version ?? 1,
  };
}
