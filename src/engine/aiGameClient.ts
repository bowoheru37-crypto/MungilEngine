import { backendFetchOnce } from './backendConfig';
import type { AiGameDimension, AiGeneratedGamePackage } from './aiGameGenerator';

export interface AiGameStreamProgress {
  phase: 'generating' | 'refining' | 'validating' | 'repairing';
  message: string;
  chars: number;
  bytes: number;
  elapsedMs: number;
}

export interface RequestAiGameInput {
  prompt: string;
  dimension: AiGameDimension;
  artStyle: string;
  existingGame?: AiGeneratedGamePackage;
  refinementPrompt?: string;
  signal?: AbortSignal;
  onProgress?: (progress: AiGameStreamProgress) => void;
}

function parseSseBlock(block: string): { event: string; data: string } | null {
  const lines = block.split(/\r?\n/);
  let event = 'message';
  const dataLines: string[] = [];
  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join('\n') };
}

/**
 * Calls POST /api/ai/generate-game with SSE streaming progress so users see live build status
 * and can cancel mid-generation. Surfaces upstream errors directly without masking them.
 */
export async function requestAiGeneratedGame(
  input: RequestAiGameInput,
): Promise<AiGeneratedGamePackage> {
  const body: Record<string, unknown> = {
    prompt: input.prompt.trim(),
    dimension: input.dimension,
    artStyle: input.artStyle,
    stream: true,
  };
  if (input.existingGame && input.refinementPrompt?.trim()) {
    body.gameId = input.existingGame.id;
    body.existingHtml = input.existingGame.html;
    body.refinementPrompt = input.refinementPrompt.trim();
    body.version = input.existingGame.version;
  }

  const startedAt = Date.now();
  const response = await backendFetchOnce(
    '/api/ai/generate-game',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      },
      body: JSON.stringify(body),
      signal: input.signal,
    },
    { timeoutMs: 60_000 },
  );

  const contentType = response.headers.get('content-type') || '';
  if (!response.ok) {
    let message = `AI game generator returned HTTP ${response.status}.`;
    try {
      const payload = (await response.json()) as { error?: unknown };
      if (typeof payload.error === 'string' && payload.error.trim()) {
        message = payload.error.trim();
      }
    } catch {
      // Keep status fallback message.
    }
    throw new Error(message);
  }

  // Non-streaming JSON fallback if proxy buffered response as JSON.
  if (!contentType.includes('text/event-stream') || !response.body) {
    const payload = (await response.json()) as { game?: AiGeneratedGamePackage; error?: string };
    if (!payload.game) {
      throw new Error(payload.error || 'Server did not return a playable game package.');
    }
    return payload.game;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let currentPhase: AiGameStreamProgress['phase'] = input.existingGame ? 'refining' : 'generating';
  let currentMessage = input.existingGame
    ? 'Applying your updates to the live game…'
    : `Crafting custom ${input.dimension} game…`;
  let receivedGame: AiGeneratedGamePackage | null = null;
  let streamError: string | null = null;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';

      for (const rawBlock of blocks) {
        const evt = parseSseBlock(rawBlock);
        if (!evt) continue;
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(evt.data) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (evt.event === 'status') {
          const p = parsed.phase;
          if (p === 'generating' || p === 'refining' || p === 'validating' || p === 'repairing') {
            currentPhase = p;
          }
          if (typeof parsed.message === 'string') {
            currentMessage = parsed.message;
          }
          input.onProgress?.({
            phase: currentPhase,
            message: currentMessage,
            chars: 0,
            bytes: 0,
            elapsedMs: Date.now() - startedAt,
          });
        } else if (evt.event === 'progress') {
          input.onProgress?.({
            phase: currentPhase,
            message: currentMessage,
            chars: typeof parsed.chars === 'number' ? parsed.chars : 0,
            bytes: typeof parsed.bytes === 'number' ? parsed.bytes : 0,
            elapsedMs: typeof parsed.elapsedMs === 'number' ? parsed.elapsedMs : Date.now() - startedAt,
          });
        } else if (evt.event === 'game') {
          if (parsed.game && typeof parsed.game === 'object') {
            receivedGame = parsed.game as AiGeneratedGamePackage;
          }
        } else if (evt.event === 'error') {
          streamError = typeof parsed.error === 'string' ? parsed.error : 'AI game generation failed.';
        }
      }
    }
  } finally {
    reader.releaseLock();
  }

  if (streamError) throw new Error(streamError);
  if (!receivedGame) throw new Error('Stream finished before returning a complete game.');
  return receivedGame;
}
