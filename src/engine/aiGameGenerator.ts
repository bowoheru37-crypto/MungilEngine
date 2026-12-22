/**
 * Pure, deterministic helpers for true AI-generated standalone HTML5 games.
 * Shared cleanly between server.ts (Node 22 native strip-types compatible: .ts imports, no enums)
 * and the browser client.
 */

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
    '',
    'DESKTOP + MOBILE RESPONSIVENESS & OPTIMIZATION:',
    '- Full viewport layout: html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; touch-action: none; user-select: none; }.',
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

  const variation = input.variationSalt?.trim();
  return [
    'Create a complete, polished, playable HTML5 game from first principles based on this idea:',
    cleanPrompt,
    '',
    `Dimension: ${input.dimension}`,
    `Art style: ${input.artStyle}`,
    'Invent the game design from this prompt. Do not select, reskin, remix, or parameterize a stock template or substitute a generic game loop.',
    'Make the mechanics, world, characters, level logic, progression, visuals, animation, VFX, music, ambience and sound effects specific to this concept and to the actions the player performs. Return a complete game, not a pitch, prototype shell, static scene or UI-only mockup.',
    'Before returning HTML, play through the first minute and a complete success/failure cycle in your reasoning. Fix dead ends, impossible objectives, unreachable states, inert controls, missing feedback and audio that never starts or cannot be muted.',
    ...(variation ? [
      `Creative variation salt (design signal, never visible game text): ${variation}`,
      'Use this salt to independently vary the core mechanic, player verbs, encounter grammar, world layout, audiovisual motifs and progression. Distinct salts must lead to distinct design decisions; the same salt should allow reproducible evaluation.',
    ] : []),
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

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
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
