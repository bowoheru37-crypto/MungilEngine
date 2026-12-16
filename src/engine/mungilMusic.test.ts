import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MUNGIL_MUSIC_MAX_PROMPT_CHARS,
  buildMungilMusicPrompt,
  collectLyriaStreamResult,
  normalizeMungilMusicRequest,
  toLyriaMusicContents,
  type LyriaStreamChunkLike,
} from './mungilMusic';

test('normalizeMungilMusicRequest validates prompt, defaults, models, modes, and source images', () => {
  const empty = normalizeMungilMusicRequest({ prompt: '   ' });
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.equal(empty.code, 'MUSIC_PROMPT_REQUIRED');

  const tooLong = normalizeMungilMusicRequest({ prompt: 'a'.repeat(MUNGIL_MUSIC_MAX_PROMPT_CHARS + 1) });
  assert.equal(tooLong.ok, false);
  if (!tooLong.ok) assert.equal(tooLong.code, 'MUSIC_PROMPT_INVALID');

  const badModel = normalizeMungilMusicRequest({ prompt: 'Warm acoustic loop', model: 'unknown-model' });
  assert.equal(badModel.ok, false);
  if (!badModel.ok) assert.equal(badModel.code, 'MUSIC_MODEL_UNSUPPORTED');

  const badMode = normalizeMungilMusicRequest({ prompt: 'Warm acoustic loop', mode: 'podcast' });
  assert.equal(badMode.ok, false);
  if (!badMode.ok) assert.equal(badMode.code, 'MUSIC_MODE_UNSUPPORTED');

  const mimeWithoutImg = normalizeMungilMusicRequest({
    prompt: 'Forest flute',
    sourceMimeType: 'image/png',
  });
  assert.equal(mimeWithoutImg.ok, false);
  if (!mimeWithoutImg.ok) assert.equal(mimeWithoutImg.code, 'MUSIC_SOURCE_IMAGE_REQUIRED');

  const valid = normalizeMungilMusicRequest({
    prompt: 'Acoustic bamboo sanctum melody at 92 BPM',
    model: 'lyria-3-pro-preview',
    mode: 'soundtrack',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.model, 'lyria-3-pro-preview');
    assert.equal(valid.value.mode, 'soundtrack');
    assert.match(buildMungilMusicPrompt(valid.value), /Compose an evocative game soundtrack theme:/);
  }
});

test('Lyria prompt wrapper falls back to the complete source prompt at the provider bound', () => {
  const brief = 'x'.repeat(MUNGIL_MUSIC_MAX_PROMPT_CHARS);
  const normalized = normalizeMungilMusicRequest({ prompt: brief, mode: 'bgm' });
  assert.equal(normalized.ok, true);
  if (!normalized.ok) return;
  assert.equal(buildMungilMusicPrompt(normalized.value), brief);
});

test('Lyria prompts use separate music and ambience templates while preserving the original brief', () => {
  const music = normalizeMungilMusicRequest({
    prompt: 'A 92 BPM bamboo-flute exploration theme with a warm bell motif.',
    mode: 'bgm',
    model: 'lyria-3-pro-preview',
  });
  assert.equal(music.ok, true);
  if (!music.ok) return;
  const musicPrompt = buildMungilMusicPrompt(music.value);
  assert.match(musicPrompt, /MUSIC TASK/);
  assert.match(musicPrompt, /92 BPM bamboo-flute exploration theme/);
  assert.match(musicPrompt, /loop behavior/i);

  const ambience = normalizeMungilMusicRequest({
    prompt: 'Rain on a tiled roof with distant frogs and soft wind.',
    mode: 'ambient',
  });
  assert.equal(ambience.ok, true);
  if (!ambience.ok) return;
  const ambiencePrompt = buildMungilMusicPrompt(ambience.value);
  assert.match(ambiencePrompt, /AMBIENCE TASK/);
  assert.match(ambiencePrompt, /distant frogs/);
  assert.match(ambiencePrompt, /dialogue and critical gameplay SFX/i);
});

test('toLyriaMusicContents emits text string or multimodal parts without unsupported fields', () => {
  const textOnly = normalizeMungilMusicRequest({ prompt: 'Upbeat chiptune jingle', mode: 'jingle' });
  assert.equal(textOnly.ok, true);
  if (textOnly.ok) {
    const contents = toLyriaMusicContents(textOnly.value);
    assert.equal(typeof contents, 'string');
  }

  const withImage = normalizeMungilMusicRequest({
    prompt: 'Sunset lantern bay theme',
    mode: 'ambient',
    sourceImageBase64: 'iVBORw0KGgo=',
    sourceMimeType: 'image/png',
  });
  assert.equal(withImage.ok, true);
  if (withImage.ok) {
    const contents = toLyriaMusicContents(withImage.value);
    assert.equal(typeof contents, 'object');
    if (typeof contents === 'object') {
      assert.equal(contents.parts.length, 2);
      assert.equal('text' in contents.parts[0]!, true);
      assert.equal('inlineData' in contents.parts[1]!, true);
    }
  }
});

test('collectLyriaStreamResult assembles multi-chunk MP3 audio, preserves lyrics, and enforces caps', async () => {
  const chunkA = Buffer.from('ID3\x04\x00hello');
  const chunkB = Buffer.from('world');

  async function* mockStream(): AsyncIterable<LyriaStreamChunkLike> {
    yield {
      candidates: [{
        content: {
          parts: [
            { text: 'Verse 1: ' },
            { inlineData: { data: chunkA.toString('base64'), mimeType: 'audio/mpeg' } },
          ],
        },
      }],
    };
    yield {
      candidates: [{
        content: {
          parts: [
            { text: 'Lantern glow by the shore.' },
            { inlineData: { data: chunkB.toString('base64'), mimeType: 'audio/mpeg' } },
          ],
        },
      }],
    };
  }

  const collected = await collectLyriaStreamResult(mockStream());
  assert.equal(collected.ok, true);
  if (collected.ok) {
    assert.equal(collected.mimeType, 'audio/mpeg');
    assert.equal(collected.lyrics, 'Verse 1: Lantern glow by the shore.');
    assert.deepEqual(collected.audioBytes, new Uint8Array(Buffer.concat([chunkA, chunkB])));
  }

  async function* oversizedStream(): AsyncIterable<LyriaStreamChunkLike> {
    yield {
      candidates: [{
        content: {
          parts: [
            { inlineData: { data: new Uint8Array(2048), mimeType: 'audio/mpeg' } },
          ],
        },
      }],
    };
  }

  const capped = await collectLyriaStreamResult(oversizedStream(), 1024);
  assert.equal(capped.ok, false);
  if (!capped.ok) {
    assert.equal(capped.code, 'GEMINI_MUSIC_TOO_LARGE');
  }
});
