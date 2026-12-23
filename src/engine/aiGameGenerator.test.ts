import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AI_GAME_SANDBOX_CSP,
  MAX_AI_GAME_HTML_BYTES,
  buildAiGamePackage,
  buildAiGameSystemInstruction,
  buildAiGameUserPrompt,
  extractGameMetadataFromHtml,
  extractHtmlDocument,
  injectSandboxCspAndHardening,
  validateGeneratedGameHtml,
} from './aiGameGenerator.ts';

const SAMPLE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <title>Neon Drift Racer</title>
  <meta name="game-genre" content="Arcade Racing">
  <meta name="game-controls" content="Arrows / A-D to steer, Space boost, Touch buttons">
  <meta name="game-summary" content="High-speed cyberpunk highway drift racing with neon boost trails.">
  <style>body{margin:0;overflow:hidden}</style>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    const c = document.getElementById('c');
    const ctx = c.getContext('2d');
    const linkText = "<script src='https://cdn.example/not-a-tag.js'>";
    void linkText;
    requestAnimationFrame(() => ctx && ctx.clearRect(0, 0, 10, 10));
  </script>
</body>
</html>`;

test('extractHtmlDocument unwraps markdown code fences and trims surrounding prose', () => {
  const raw = `Here is your game!\n\`\`\`html\n${SAMPLE_HTML}\n\`\`\`\nEnjoy playing!`;
  const extracted = extractHtmlDocument(raw);
  assert.ok(extracted.startsWith('<!DOCTYPE html>'));
  assert.ok(extracted.endsWith('</html>'));
  assert.equal(extracted.includes('Here is your game'), false);
});

test('injectSandboxCspAndHardening strips external scripts/links/iframes while preserving inline game code', () => {
  const hostile = SAMPLE_HTML
    .replace('<head>', `<head>\n<script src="https://evil.example/x.js"></script>\n<link rel="stylesheet" href="https://evil.example/s.css">\n<base href="https://evil.example/">\n<meta http-equiv="refresh" content="0;url=https://evil.example">`)
    .replace('</body>', '<iframe src="https://evil.example"></iframe><object data="x"></object></body>');

  const hardened = injectSandboxCspAndHardening(hostile);
  assert.ok(hardened.includes(AI_GAME_SANDBOX_CSP));
  assert.equal(hardened.includes('https://evil.example/x.js'), false);
  const withoutInlineScriptBodies = hardened.replace(
    /<script\b([^>]*)>[\s\S]*?<\/script\s*>/gi,
    (_full, attrs: string) => `<script${attrs}></script>`,
  );
  assert.equal(/<script\b[^>]*\bsrc=/i.test(withoutInlineScriptBodies), false);
  assert.equal(/<link\b/i.test(hardened), false);
  assert.equal(/<base\b/i.test(hardened), false);
  assert.equal(/http-equiv="refresh"/i.test(hardened), false);
  assert.equal(/<iframe\b/i.test(hardened), false);
  assert.equal(/<object\b/i.test(hardened), false);
  // Inline script body must stay completely intact, including literal strings containing `$` or `<script src=...>` text.
  assert.ok(hardened.includes('const linkText ='));
  assert.ok(hardened.includes('requestAnimationFrame'));
});

test('validateGeneratedGameHtml accepts valid standalone HTML5 games and rejects incomplete/oversized output', () => {
  const hardened = injectSandboxCspAndHardening(SAMPLE_HTML);
  const okRes = validateGeneratedGameHtml(hardened);
  assert.equal(okRes.ok, true);
  assert.deepEqual(okRes.issues, []);

  const missingScript = validateGeneratedGameHtml('<!DOCTYPE html><html><body><canvas></canvas></body></html>');
  assert.equal(missingScript.ok, false);
  assert.ok(missingScript.issues.includes('MISSING_INLINE_SCRIPT'));

  const huge = hardened.replace('</body>', `${' '.repeat(MAX_AI_GAME_HTML_BYTES + 10)}</body>`);
  const tooBig = validateGeneratedGameHtml(huge);
  assert.equal(tooBig.ok, false);
  assert.ok(tooBig.issues.some((i) => i.startsWith('HTML_TOO_LARGE:')));

  const truncated = validateGeneratedGameHtml('<!DOCTYPE html><html><head></head><body><canvas></canvas><script>const x=1;');
  assert.equal(truncated.ok, false);
  assert.ok(truncated.issues.includes('INCOMPLETE_HTML_DOCUMENT'));

  const missingMetadata = validateGeneratedGameHtml(hardened.replace(/<meta name="game-(?:genre|controls|summary)"[^>]*>\n?/g, ''));
  assert.equal(missingMetadata.ok, false);
  assert.ok(missingMetadata.issues.includes('MISSING_GAME_GENRE_METADATA'));
  assert.ok(missingMetadata.issues.includes('MISSING_GAME_CONTROLS_METADATA'));
  assert.ok(missingMetadata.issues.includes('MISSING_GAME_SUMMARY_METADATA'));
});

test('extractGameMetadataFromHtml and buildAiGamePackage extract clean title, genre, controls, and summary', () => {
  const hardened = injectSandboxCspAndHardening(SAMPLE_HTML);
  const meta = extractGameMetadataFromHtml(hardened, 'Fallback racing game');
  assert.equal(meta.title, 'Neon Drift Racer');
  assert.equal(meta.genre, 'Arcade Racing');
  assert.match(meta.controls, /Arrows/);
  assert.match(meta.summary, /cyberpunk/i);

  const pkg = buildAiGamePackage({
    id: 'game_1',
    prompt: 'Cyberpunk highway drift racer',
    dimension: '2.5D',
    artStyle: 'cyberpunk_neon',
    html: hardened,
    model: 'gemini-helium',
    version: 2,
  });
  assert.equal(pkg.version, 2);
  assert.equal(pkg.dimension, '2.5D');
  assert.ok(pkg.byteLength > 200);
});

test('prompt builders separate initial creation from iterative refinement and include NO pixel grid for non-pixel styles', () => {
  const sysInitial = buildAiGameSystemInstruction({ dimension: '3D', artStyle: 'anime_cel' });
  assert.match(sysInitial, /COMPLETELY ORIGINAL/i);
  assert.match(sysInitial, /Do NOT select, reskin, remix/i);
  assert.match(sysInitial, /ORIGINALITY GATE/i);
  assert.match(sysInitial, /DESIGN COMPLETENESS/i);
  assert.match(sysInitial, /GENRE FIDELITY/i);
  assert.match(sysInitial, /AUDIOVISUAL COMPLETENESS/i);
  assert.match(sysInitial, /pause\/resume/i);
  assert.match(sysInitial, /3D/);
  assert.match(sysInitial, /NO pixel grid/i);
  assert.match(sysInitial, /ZERO external dependencies/i);

  const sysRefine = buildAiGameSystemInstruction({ dimension: '2D', artStyle: 'pixel_art', existingHtml: SAMPLE_HTML });
  assert.match(sysRefine, /REFINING/i);

  const userRefine = buildAiGameUserPrompt({
    prompt: 'Cyberpunk racer',
    dimension: '2.5D',
    artStyle: 'cyberpunk_neon',
    existingHtml: SAMPLE_HTML,
    refinementPrompt: 'Add nitro boost pads and rain streaks',
  });
  assert.match(userRefine, /Add nitro boost pads/);
  assert.match(userRefine, /EXISTING GAME HTML/);

  const originalA = buildAiGameUserPrompt({
    prompt: 'A courier pilots a magnetic submarine through a flooded archive to recover lost memories.',
    dimension: '2.5D',
    artStyle: 'watercolor_hand',
    variationSalt: 'creative-run-a',
  });
  const originalB = buildAiGameUserPrompt({
    prompt: 'A courier pilots a magnetic submarine through a flooded archive to recover lost memories.',
    dimension: '2.5D',
    artStyle: 'watercolor_hand',
    variationSalt: 'creative-run-b',
  });
  assert.match(originalA, /from first principles/i);
  assert.match(originalA, /do not select, reskin, remix.*stock template/i);
  assert.match(originalA, /creative-run-a/);
  assert.match(originalB, /creative-run-b/);
  assert.match(originalA, /Visual & atmosphere blueprint \(CV-[0-9A-F]{8}\)/);
  assert.match(originalA, /Sky & backdrop framing \(anti-cliché\):/);
  assert.match(originalA, /Distinctive mechanic twist angle:/);
  assert.match(originalA, /World\/level composition grammar:/);
  assert.match(originalA, /Original Web Audio motif direction:/);
  assert.match(originalA, /Signature juice & visual feedback language:/);
  assert.match(sysInitial, /ZERO horizontal overflow/i);
  assert.match(sysInitial, /articulated head, shoulders/i);
  assert.notEqual(originalA, originalB);

  const replayA = buildAiGameUserPrompt({
    prompt: 'A courier pilots a magnetic submarine through a flooded archive to recover lost memories.',
    dimension: '2.5D',
    artStyle: 'watercolor_hand',
    variationSalt: 'creative-run-a',
  });
  assert.equal(originalA, replayA);
});
