import React from 'react';
import { ArrowRight, Compass, Gamepad2, Mountain, Sparkles } from 'lucide-react';

interface ExploreDashboardPanelProps {
  onCreate: () => void;
  onPlayStory: () => void;
  onPlaySandbox: () => void;
}

const EXPERIENCE_CARDS = [
  {
    id: 'story',
    eyebrow: '2D ACTION RPG',
    title: 'Bowo: Penjaga Cahaya',
    description: 'Play a chapter-based adventure with movement, combat, quests and collectible light shards.',
    tag: 'Built-in game',
  },
  {
    id: 'sandbox',
    eyebrow: '3D SANDBOX',
    title: 'Island Survival',
    description: 'Explore a procedural island, gather resources, craft tools and build structures.',
    tag: 'Built-in world',
  },
] as const;

export const ExploreDashboardPanel: React.FC<ExploreDashboardPanelProps> = ({
  onCreate,
  onPlayStory,
  onPlaySandbox,
}) => (
  <section className="h-full min-h-0 overflow-y-auto bg-slate-50 px-4 py-6 dark:bg-[#090d16] sm:px-6 sm:py-8" aria-labelledby="explore-heading">
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <div className="mb-2 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-amber-600 dark:text-amber-400">
            <Compass className="h-4 w-4" />
            MungilEngine Explore
          </div>
          <h1 id="explore-heading" className="text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white sm:text-3xl">
            Explore playable worlds
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            Try the built-in experiences, then create a game from your own idea. These are local engine demos, not community-published games.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreate}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-sm font-bold text-slate-950 transition hover:bg-amber-400"
        >
          <Sparkles className="h-4 w-4" />
          Create a game
          <ArrowRight className="h-4 w-4" />
        </button>
      </header>

      <div className="grid gap-4 md:grid-cols-2" aria-label="Built-in playable experiences">
        <article className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#101725]">
          <div className="relative flex h-40 items-end overflow-hidden bg-gradient-to-br from-indigo-950 via-violet-900 to-amber-700 p-5 sm:h-48">
            <div className="absolute -right-4 -top-8 h-44 w-44 rounded-full border border-white/15 bg-white/5" />
            <div className="absolute right-10 top-7 h-24 w-24 rounded-full bg-amber-300/20 blur-2xl" />
            <div className="relative flex items-center gap-3 text-white">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-white/10">
                <Gamepad2 className="h-6 w-6" />
              </div>
              <div>
                <span className="text-[10px] font-bold tracking-[0.18em] text-amber-200">{EXPERIENCE_CARDS[0].eyebrow}</span>
                <h2 className="text-lg font-extrabold">{EXPERIENCE_CARDS[0].title}</h2>
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{EXPERIENCE_CARDS[0].tag}</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">2D · Story mode</span>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{EXPERIENCE_CARDS[0].description}</p>
            <button type="button" onClick={onPlayStory} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold text-slate-900 transition hover:border-amber-500 dark:border-slate-700 dark:bg-[#090d16] dark:text-white">
              <Gamepad2 className="h-4 w-4" />
              Play experience
            </button>
          </div>
        </article>

        <article className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-[#101725]">
          <div className="relative flex h-40 items-end overflow-hidden bg-gradient-to-br from-emerald-950 via-teal-800 to-sky-700 p-5 sm:h-48">
            <div className="absolute -right-5 -top-8 h-44 w-44 rounded-full border border-white/15 bg-white/5" />
            <div className="absolute right-12 top-8 h-24 w-24 rounded-full bg-emerald-200/20 blur-2xl" />
            <div className="relative flex items-center gap-3 text-white">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/20 bg-white/10">
                <Mountain className="h-6 w-6" />
              </div>
              <div>
                <span className="text-[10px] font-bold tracking-[0.18em] text-emerald-200">{EXPERIENCE_CARDS[1].eyebrow}</span>
                <h2 className="text-lg font-extrabold">{EXPERIENCE_CARDS[1].title}</h2>
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-4 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">{EXPERIENCE_CARDS[1].tag}</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">3D · Sandbox mode</span>
            </div>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">{EXPERIENCE_CARDS[1].description}</p>
            <button type="button" onClick={onPlaySandbox} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm font-bold text-slate-900 transition hover:border-amber-500 dark:border-slate-700 dark:bg-[#090d16] dark:text-white">
              <Mountain className="h-4 w-4" />
              Play experience
            </button>
          </div>
        </article>
      </div>

      <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-4 sm:flex sm:items-center sm:justify-between sm:gap-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-950 dark:text-white">Have a different game in mind?</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">Describe your characters, world and gameplay in the Create workspace. MungilEngine will prepare the blueprint for you to build and play.</p>
          </div>
        </div>
        <button type="button" onClick={onCreate} className="mt-4 inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 transition hover:bg-amber-400 sm:mt-0">
          Start creating
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  </section>
);

export default ExploreDashboardPanel;
