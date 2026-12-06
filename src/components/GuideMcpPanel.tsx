import React, { useState } from 'react';
import { backendFetch } from '../engine/backendConfig';
import { BookOpen, Bot, Compass, Send } from 'lucide-react';
import { ENGINE_FUSION_MATRIX } from '../engine/engineFusion';
import { routeWithLocalKnowledgeAi } from '../engine/mungilPluginBridge';
import { LAYER_ARCHITECTURE_12 } from '../engine/qolbuCore';

export const GuideMcpPanel: React.FC = () => {
  const [question, setQuestion] = useState('How does Mungil Engine keep 30 FPS on Itel A70?');
  const [answer, setAnswer] = useState<string>(
    'Ask Qolbu AI Guide about Zero-GC SoA pools, MPAK7 300MB LRU caching, Physics Presets, or Multi-Agent game generation.'
  );
  const [mcpRoute, setMcpRoute] = useState(() => routeWithLocalKnowledgeAi('side scrolling pixel rpg'));
  const [loading, setLoading] = useState(false);

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = question.trim();
    if (!clean) return;
    setMcpRoute(routeWithLocalKnowledgeAi(clean));
    setLoading(true);
    try {
      const resp = await backendFetch('/api/ai/guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: clean }),
      });
      const data = (await resp.json()) as { answer?: string; provider?: string; error?: string };
      if (!resp.ok) {
        setAnswer(data.error || 'Guide endpoint unavailable.');
      } else {
        setAnswer(`[${data.provider}] ${data.answer || ''}`);
      }
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : 'Unable to reach AI Guide.');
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
        <div className="rounded-xl bg-[#080c14] border border-slate-800 p-3 text-sm text-slate-200 leading-relaxed">
          {answer}
        </div>
        <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 text-xs text-slate-300 flex flex-wrap items-center gap-2">
          <Compass className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            MCP Connector Route: <strong className="text-amber-300">{mcpRoute.recommendedAdapter.freeReplacement}</strong> (
            {mcpRoute.recommendedAdapter.handle}) · Provider:{' '}
            <strong className="text-cyan-300">{mcpRoute.recommendedProvider.name}</strong>
          </span>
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
    </div>
  );
};
