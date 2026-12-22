import type { AiGeneratedGamePackage } from './aiGameGenerator';

const STORAGE_KEY = 'mungil_ai_games_v1';
const MAX_SAVED_GAMES = 8;
const MAX_TOTAL_BYTES = 1_100_000;

function estimateBytes(items: readonly AiGeneratedGamePackage[]): number {
  let total = 0;
  for (const item of items) {
    total += item.byteLength || item.html.length;
  }
  return total;
}

export function loadSavedAiGames(): AiGeneratedGamePackage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry): entry is AiGeneratedGamePackage => {
        if (!entry || typeof entry !== 'object') return false;
        const e = entry as Partial<AiGeneratedGamePackage>;
        return (
          typeof e.id === 'string' &&
          typeof e.title === 'string' &&
          typeof e.html === 'string' &&
          e.html.length > 0 &&
          (e.dimension === '2D' || e.dimension === '2.5D' || e.dimension === '3D')
        );
      })
      .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
      .slice(0, MAX_SAVED_GAMES);
  } catch {
    return [];
  }
}

function persistList(list: AiGeneratedGamePackage[]): AiGeneratedGamePackage[] {
  if (typeof window === 'undefined') return list;
  const bounded = [...list]
    .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0))
    .slice(0, MAX_SAVED_GAMES);

  // Evict oldest items until within strict localStorage budget.
  while (bounded.length > 1 && estimateBytes(bounded) > MAX_TOTAL_BYTES) {
    bounded.pop();
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bounded));
  } catch {
    // If quota is still tight, keep only the newest game(s).
    while (bounded.length > 0) {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bounded));
        break;
      } catch {
        bounded.pop();
      }
    }
  }
  return bounded;
}

export function saveAiGameToLibrary(game: AiGeneratedGamePackage): AiGeneratedGamePackage[] {
  const current = loadSavedAiGames().filter((item) => item.id !== game.id);
  return persistList([{ ...game, createdAtMs: Date.now() }, ...current]);
}

export function removeAiGameFromLibrary(gameId: string): AiGeneratedGamePackage[] {
  const next = loadSavedAiGames().filter((item) => item.id !== gameId);
  return persistList(next);
}

export function sanitizeDownloadFileName(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${slug || 'mungil-ai-game'}.html`;
}
