import React, { useState } from 'react';
import { backendFetch } from '../engine/backendConfig';
import { BookOpen, Bot, Compass, Send } from 'lucide-react';
import { ENGINE_FUSION_MATRIX } from '../engine/engineFusion';
import { routeWithLocalKnowledgeAi } from '../engine/mungilPluginBridge';
import { LAYER_ARCHITECTURE_12, QOLBU_LEARNING_LEVELS } from '../engine/qolbuCore';

type GuideEvidence = { id: string; kind: string; title: string; content: string; sourceUrl?: string; confidence: number };

export const GuideMcpPanel: React.FC = () => {
  const [question, setQuestion] = useState('How does Mungil Engine keep 30 FPS on Itel A70?');
  const [answer, setAnswer] = useState<string>(
    'Ask Qolbu AI Guide about Zero-GC SoA pools, MPAK7 300MB LRU caching, Physics Presets, or Multi-Agent game generation.'
  );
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
    <div className="h-full overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-6 max-w-6xl mx-auto space-y-5">
      <div className="min-w-0">
        <h2 className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-2">
          <Bot className="w-5 h-5 text-cyan-400 shrink-0" />
          <span>Qolbu AI Guide, MCP Connector &amp; 12-Layer Architecture</span>
        </h2>
        <p className="text-sm text-slate-400">
          Interactive engine mentor explaining the Zero-GC runtime, MPAK7 binary pipeline, and fused ecosystem patterns
        </p>
      </div>

      {/* Interactive Guide Query */}
      <div className="bg-[#0f1623] border border-slate-800 rounded-2xl p-4 space-y-3">
        <form onSubmit={handleAsk} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about Itel A70 optimization, Physics Presets, or GenerationContext..."
            className="flex-1 min-h-[44px] rounded-xl bg-[#080c14] border border-slate-700 px-3 text-sm text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={loading}
            className="min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{loading ? 'Thinking...' : 'Ask Qolbu AI'}</span>
          </button>
        </form>
        <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3 text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
          {answer}
        </div>
        {evidence.length > 0 && (
          <section aria-label="Repository evidence" className="rounded-xl border border-slate-800 bg-[#080c14] p-3 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-cyan-300">Repository evidence</h3>
            {evidence.map((item) => (
              <article key={item.id} className="border-t border-slate-800 pt-2 first:border-0 first:pt-0">
                <div className="text-sm font-semibold text-white">{item.title}</div>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{item.content}</p>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                  <span>{item.kind} · editorial weight {Math.round(item.confidence * 100)}/100</span>
                  {item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="text-cyan-400 underline">Open source</a>}
                </div>
              </article>
            ))}
          </section>
        )}
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 text-xs text-slate-300 flex flex-wrap items-center gap-2">
          <Compass className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            Adapter suggestion: <strong className="text-amber-300">{mcpRoute.recommendedAdapter.freeReplacement}</strong> (
            {mcpRoute.recommendedAdapter.handle}) · Provider:{' '}
            <strong className="text-cyan-300">{mcpRoute.recommendedProvider.name}</strong>
          </span>
          <span className="w-full text-[11px] text-slate-500">Knowledge retrieval reuses the existing in-process MCP tool dispatcher: mungil.explain_engine (no separate MCP session is opened).</span>
        </div>
      </div>

      {/* 12-Layer Architecture & Fused Engine Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#0f1623] border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-amber-400" />
            <span>12-Layer Unified Architecture</span>
          </h3>
          <div className="space-y-1.5">
            {LAYER_ARCHITECTURE_12.map((l) => (
              <div
                key={l.layer}
                className="rounded-xl bg-[#080c14] border border-slate-800 px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-mono text-amber-300 font-bold">L{l.layer}</span>
                <span className="font-semibold text-white flex-1">{l.name}</span>
                <span className="text-slate-400 hidden sm:inline">{l.purpose}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#0f1623] border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-sm font-bold text-white">Fused Engine Capabilities (Zero-Bloat Native Modules)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {ENGINE_FUSION_MATRIX.map((eng) => (
              <div key={eng.id} className="rounded-xl bg-[#080c14] border border-slate-800 p-2.5 text-xs">
                <div className="font-bold text-cyan-300">{eng.name}</div>
                <div className="text-slate-400 mt-0.5">{eng.adoptedPattern}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <section className="bg-[#0f1623] border border-slate-800 rounded-2xl p-4 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-cyan-400" />
          <span>Structured Learning Path</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {QOLBU_LEARNING_LEVELS.map((level) => (
            <article key={level.level} className="rounded-xl bg-[#080c14] border border-slate-800 p-3">
              <div className="text-xs font-mono font-bold text-amber-300">LEVEL {level.level}</div>
              <div className="mt-1 text-sm font-semibold text-white">{level.title}</div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{level.objective}</p>
            </article>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">Complete lesson content, source references and research standards: <a href="https://github.com/bowoheru37-crypto/MungilEngine/blob/main/docs/QOLBU_AI_ACADEMY.md" target="_blank" rel="noreferrer" className="text-cyan-400 underline">Open Qolbu AI Academy</a></p>
      </section>
    </div>
  );
};
