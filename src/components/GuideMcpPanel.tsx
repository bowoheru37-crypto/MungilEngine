import React, { useState } from 'react';
import { backendFetch } from '../engine/backendConfig';
import { BookOpen, Bot, Compass, Send } from 'lucide-react';
import { ENGINE_FUSION_MATRIX } from '../engine/engineFusion';
import { routeWithLocalKnowledgeAi } from '../engine/mungilPluginBridge';
import { LAYER_ARCHITECTURE_12, QOLBU_LEARNING_LEVELS } from '../engine/qolbuCore';

type GuideEvidence = { id: string; kind: string; title: string; content: string; sourceUrl?: string; confidence: number };

export const GuideMcpPanel: React.FC = () => {
  const [question, setQuestion] = useState('How does Mungil Engine keep 30 FPS on Itel A70?');
  const [answer, setAnswer] = useState<string>('');
  const [mcpRoute, setMcpRoute] = useState(() => routeWithLocalKnowledgeAi('side scrolling pixel rpg'));
  const [loading, setLoading] = useState(false);
  const [evidence, setEvidence] = useState<GuideEvidence[]>([]);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = question.trim();
    if (!clean) return;
    setMcpRoute(routeWithLocalKnowledgeAi(clean));
    setEvidence([]);
    setLoading(true);
    try {
      const resp = await backendFetch('/api/ai/guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: clean }),
      });
      const data = (await resp.json()) as { answer?: string; provider?: string; error?: string; evidence?: GuideEvidence[] };
      if (!resp.ok) {
        setAnswer(data.error || 'Guide endpoint unavailable.');
        setEvidence([]);
      } else {
        setAnswer(`[${data.provider}] ${data.answer || ''}`);
        setEvidence(Array.isArray(data.evidence) ? data.evidence.slice(0, 6) : []);
      }
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : 'Unable to reach AI Guide.');
      setEvidence([]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Bot className="w-4 h-4 text-cyan-500 shrink-0" />
          <span>Qolbu AI Guide</span>
        </div>

        <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about runtime, physics, or engine architecture..."
            className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-300 dark:border-slate-700 px-3 text-sm text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{loading ? 'Thinking...' : 'Ask'}</span>
          </button>
        </form>

        {answer && (
          <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-3 text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
            {answer}
          </div>
        )}

        {evidence.length > 0 && (
          <section aria-label="Repository evidence" className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#090d16] p-3 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-cyan-600 dark:text-cyan-300">Evidence</h3>
            {evidence.map((item) => (
              <article key={item.id} className="border-t border-slate-200 dark:border-slate-800 pt-2 first:border-0 first:pt-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white">{item.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{item.content}</p>
              </article>
            ))}
          </section>
        )}

        <div className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
          <Compass className="w-4 h-4 text-amber-500 shrink-0" />
          <span className="truncate">
            Route: <strong className="text-amber-700 dark:text-amber-300">{mcpRoute.recommendedAdapter.freeReplacement}</strong> ·{' '}
            <strong className="text-cyan-700 dark:text-cyan-300">{mcpRoute.recommendedProvider.name}</strong>
          </span>
        </div>
      </div>

      <details className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <summary className="cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-amber-500" />
          <span>12-Layer Architecture ({LAYER_ARCHITECTURE_12.length})</span>
        </summary>
        <div className="mt-3 space-y-1.5">
          {LAYER_ARCHITECTURE_12.map((l) => (
            <div
              key={l.layer}
              className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
            >
              <span className="font-mono text-amber-600 dark:text-amber-300 font-bold">L{l.layer}</span>
              <span className="font-semibold text-slate-900 dark:text-white flex-1">{l.name}</span>
              <span className="text-slate-500 dark:text-slate-400 hidden sm:inline">{l.purpose}</span>
            </div>
          ))}
        </div>
      </details>

      <details className="bg-white dark:bg-[#101725] border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
        <summary className="cursor-pointer text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-cyan-500" />
          <span>Modules &amp; Learning Path ({ENGINE_FUSION_MATRIX.length + QOLBU_LEARNING_LEVELS.length})</span>
        </summary>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {ENGINE_FUSION_MATRIX.map((eng) => (
            <div key={eng.id} className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5 text-xs">
              <div className="font-bold text-cyan-700 dark:text-cyan-300">{eng.name}</div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">{eng.adoptedPattern}</div>
            </div>
          ))}
          {QOLBU_LEARNING_LEVELS.map((level) => (
            <div key={level.level} className="rounded-xl bg-slate-50 dark:bg-[#090d16] border border-slate-200 dark:border-slate-800 p-2.5 text-xs">
              <div className="font-mono font-bold text-amber-600 dark:text-amber-300">L{level.level} · {level.title}</div>
              <div className="text-slate-500 dark:text-slate-400 mt-0.5">{level.objective}</div>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
};
