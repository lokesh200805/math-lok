import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, GitBranch, Link2, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { EntityType, KnowledgeLink } from '../types/database';

interface GraphNode {
  key: string; // `${type}:${id}`
  id: string;
  type: EntityType;
  label: string;
  tags: string[];
  subject?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface GraphEdge {
  source: string;
  target: string;
  label: string;
  explicitId?: string;
}

const NODE_COLORS: Record<EntityType, string> = {
  story: '#35D5F2',
  file: '#2979FF',
  note: '#10B981',
  formula: '#D6B46A',
  math_entry: '#A78BFA',
};

export const KnowledgeGraphPage: React.FC = () => {
  const { user, profile } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [explicitLinks, setExplicitLinks] = useState<KnowledgeLink[]>([]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [linkSourceKey, setLinkSourceKey] = useState('');
  const [linkTargetKey, setLinkTargetKey] = useState('');
  const [linkLabel, setLinkLabel] = useState('relates to');
  const [loading, setLoading] = useState(true);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simNodesRef = useRef<GraphNode[]>([]);

  const loadGraph = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const [stories, files, notes, formulas, math, links] = await Promise.all([
      supabase.from('stories').select('id, title, tags').eq('user_id', user.id).is('deleted_at', null),
      supabase.from('files').select('id, name, tags').eq('user_id', user.id).is('deleted_at', null),
      supabase.from('notes').select('id, title, tags').eq('user_id', user.id).is('deleted_at', null),
      supabase.from('formulas').select('id, name, subject, tags').eq('user_id', user.id).is('deleted_at', null),
      supabase.from('math_entries').select('id, title, subject, tags').eq('user_id', user.id).is('deleted_at', null),
      supabase.from('knowledge_links').select('*').eq('user_id', user.id),
    ]);

    const rawNodes: Array<Omit<GraphNode, 'x' | 'y' | 'vx' | 'vy'>> = [
      ...(stories.data ?? []).map((s) => ({ key: `story:${s.id}`, id: s.id, type: 'story' as const, label: s.title, tags: s.tags ?? [] })),
      ...(files.data ?? []).map((f) => ({ key: `file:${f.id}`, id: f.id, type: 'file' as const, label: f.name, tags: f.tags ?? [] })),
      ...(notes.data ?? []).map((n) => ({ key: `note:${n.id}`, id: n.id, type: 'note' as const, label: n.title, tags: n.tags ?? [] })),
      ...(formulas.data ?? []).map((fm) => ({ key: `formula:${fm.id}`, id: fm.id, type: 'formula' as const, label: fm.name, subject: fm.subject, tags: fm.tags ?? [] })),
      ...(math.data ?? []).map((m) => ({ key: `math_entry:${m.id}`, id: m.id, type: 'math_entry' as const, label: m.title, subject: m.subject, tags: m.tags ?? [] })),
    ];

    const positioned: GraphNode[] = rawNodes.map((n, idx) => {
      const angle = (idx / Math.max(1, rawNodes.length)) * Math.PI * 2;
      const radius = 120 + (idx % 3) * 45;
      return {
        ...n,
        x: 340 + Math.cos(angle) * radius,
        y: 230 + Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
      };
    });

    setNodes(positioned);
    simNodesRef.current = positioned.map((n) => ({ ...n }));
    setExplicitLinks((links.data ?? []) as KnowledgeLink[]);
    if (positioned[0]) {
      setLinkSourceKey(positioned[0].key);
      if (positioned[1]) setLinkTargetKey(positioned[1].key);
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  const edges = useMemo(() => {
    const result: GraphEdge[] = [];
    const seenPairs = new Set<string>();

    // Explicit user connections
    for (const link of explicitLinks) {
      const sKey = `${link.source_type}:${link.source_id}`;
      const tKey = `${link.target_type}:${link.target_id}`;
      seenPairs.add([sKey, tKey].sort().join('|'));
      result.push({ source: sKey, target: tKey, label: link.relation_label, explicitId: link.id });
    }

    // Automatic connections via shared tags or shared subject
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        const pairKey = [a.key, b.key].sort().join('|');
        if (seenPairs.has(pairKey)) continue;

        const sharedTag = a.tags.find((t) => b.tags.includes(t));
        const sharedSubj = a.subject && b.subject && a.subject === b.subject ? a.subject : null;
        if (sharedTag || sharedSubj) {
          seenPairs.add(pairKey);
          result.push({
            source: a.key,
            target: b.key,
            label: sharedTag ? `#${sharedTag}` : sharedSubj!,
          });
        }
      }
    }

    return result;
  }, [nodes, explicitLinks]);

  // Force simulation & canvas rendering
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || nodes.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const isDark = profile?.theme !== 'light';

    const tick = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      const sim = simNodesRef.current;
      const byKey = new Map(sim.map((n) => [n.key, n]));

      // Gentle center attraction + node repulsion
      for (let i = 0; i < sim.length; i++) {
        const a = sim[i];
        a.vx += (width / 2 - a.x) * 0.002;
        a.vy += (height / 2 - a.y) * 0.002;
        for (let j = i + 1; j < sim.length; j++) {
          const b = sim[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.max(24, Math.hypot(dx, dy));
          const repulse = 520 / (dist * dist);
          a.vx += (dx / dist) * repulse;
          a.vy += (dy / dist) * repulse;
          b.vx -= (dx / dist) * repulse;
          b.vy -= (dy / dist) * repulse;
        }
      }

      // Spring forces along edges
      for (const edge of edges) {
        const a = byKey.get(edge.source);
        const b = byKey.get(edge.target);
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.max(1, Math.hypot(dx, dy));
        const targetDist = 115;
        const force = (dist - targetDist) * 0.008;
        a.vx += (dx / dist) * force;
        a.vy += (dy / dist) * force;
        b.vx -= (dx / dist) * force;
        b.vy -= (dy / dist) * force;
      }

      for (const n of sim) {
        n.vx *= 0.84;
        n.vy *= 0.84;
        n.x = Math.max(40, Math.min(width - 40, n.x + n.vx));
        n.y = Math.max(35, Math.min(height - 35, n.y + n.vy));
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = isDark ? '#071426' : '#F8FAFC';
      ctx.fillRect(0, 0, width, height);

      // Draw edges
      for (const edge of edges) {
        const a = byKey.get(edge.source);
        const b = byKey.get(edge.target);
        if (!a || !b) continue;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = edge.explicitId
          ? 'rgba(214, 180, 106, 0.7)'
          : 'rgba(53, 213, 242, 0.28)';
        ctx.lineWidth = edge.explicitId ? 2 : 1.2;
        ctx.stroke();
      }

      // Draw nodes
      for (const n of sim) {
        const isSel = selectedKey === n.key;
        const color = NODE_COLORS[n.type];
        ctx.beginPath();
        ctx.arc(n.x, n.y, isSel ? 11 : 7.5, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        if (isSel) {
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }
        ctx.fillStyle = isDark ? '#E2E8F0' : '#0F172A';
        ctx.font = '11px Inter, sans-serif';
        ctx.fillText(n.label.slice(0, 22), n.x + 12, n.y + 4);
      }

      ctx.restore();
      animId = requestAnimationFrame(tick);
    };

    animId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animId);
  }, [nodes, edges, selectedKey, profile?.theme]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let best: GraphNode | null = null;
    let bestDist = 24;
    for (const n of simNodesRef.current) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bestDist) {
        best = n;
        bestDist = d;
      }
    }
    setSelectedKey(best ? best.key : null);
  };

  const handleCreateLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !linkSourceKey || !linkTargetKey || linkSourceKey === linkTargetKey) return;
    const [source_type, source_id] = linkSourceKey.split(':') as [EntityType, string];
    const [target_type, target_id] = linkTargetKey.split(':') as [EntityType, string];

    const { data, error } = await supabase
      .from('knowledge_links')
      .insert({
        user_id: user.id,
        source_type,
        source_id,
        target_type,
        target_id,
        relation_label: linkLabel.trim() || 'connected',
      })
      .select()
      .single();

    if (error || !data) {
      notify('Could not connect nodes', error?.message ?? 'Already connected', 'error');
      return;
    }
    setExplicitLinks((prev) => [...prev, data as KnowledgeLink]);
    notify('Knowledge link created', 'Nodes connected in your Knowledge Graph.', 'success');
  };

  const selectedNode = nodes.find((n) => n.key === selectedKey) ?? null;

  const openNode = (node: GraphNode) => {
    if (node.type === 'story') navigate(`/stories?open=${node.id}`);
    else if (node.type === 'file') navigate(`/files?preview=${node.id}`);
    else if (node.type === 'note') navigate(`/notes?open=${node.id}`);
    else if (node.type === 'formula') navigate(`/formulas?q=${encodeURIComponent(node.label)}`);
    else navigate(`/math-library?open=${node.id}`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold flex items-center gap-2">
          <GitBranch className="h-6 w-6 text-[#D6B46A]" />
          Knowledge Graph
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Interactive constellation linking Stories, Notes, Files, Formulas, and Mathematical Concepts
        </p>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-3 text-xs">
        {(
          [
            ['story', 'Stories'],
            ['file', 'Files'],
            ['note', 'Notes'],
            ['formula', 'Formulas'],
            ['math_entry', 'Math Library'],
          ] as const
        ).map(([t, label]) => (
          <span key={t} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: NODE_COLORS[t] }} />
            <span>{label}</span>
          </span>
        ))}
      </div>

      <div className="grid lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-8 math-card rounded-2xl p-3">
          {loading ? (
            <div className="h-[420px] flex items-center justify-center text-sm text-slate-400">
              Mapping constellation...
            </div>
          ) : nodes.length === 0 ? (
            <div className="h-[420px] flex items-center justify-center text-sm text-slate-400">
              Create stories, notes, formulas, or files to populate your Knowledge Graph.
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              onClick={handleCanvasClick}
              className="w-full h-[420px] sm:h-[480px] rounded-xl cursor-pointer border border-[#35D5F2]/20"
            />
          )}
        </div>

        <div className="lg:col-span-4 space-y-4">
          {/* Selected Node Inspector */}
          <div className="math-card rounded-2xl p-4 space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-[#35D5F2]">
              Node Inspector
            </div>
            {selectedNode ? (
              <div className="space-y-2.5">
                <div className="font-display font-semibold text-base">{selectedNode.label}</div>
                <div className="text-xs text-slate-400 capitalize">
                  Type: {selectedNode.type.replace('_', ' ')}
                </div>
                {selectedNode.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {selectedNode.tags.map((t) => (
                      <span key={t} className="rounded bg-[#2979FF]/15 px-2 py-0.5 text-[10px] text-[#35D5F2]">
                        #{t}
                      </span>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => openNode(selectedNode)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2979FF] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Open Item <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Tap any node in the graph to inspect and jump to it.</p>
            )}
          </div>

          {/* Connect Any Two Items */}
          <form onSubmit={handleCreateLink} className="math-card rounded-2xl p-4 space-y-3">
            <div className="text-xs font-mono uppercase tracking-wider text-[#D6B46A] flex items-center gap-1.5">
              <Link2 className="h-3.5 w-3.5" />
              Connect Knowledge Nodes
            </div>
            <select
              value={linkSourceKey}
              onChange={(e) => setLinkSourceKey(e.target.value)}
              className="w-full rounded-xl border border-[#35D5F2]/20 bg-slate-950/75 px-3 py-2 text-xs"
            >
              {nodes.map((n) => (
                <option key={n.key} value={n.key}>
                  [{n.type}] {n.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={linkLabel}
              onChange={(e) => setLinkLabel(e.target.value)}
              placeholder="Relation (e.g. proves, inspires)"
              className="w-full rounded-xl border border-[#35D5F2]/20 bg-slate-950/50 px-3 py-2 text-xs focus:outline-none"
            />
            <select
              value={linkTargetKey}
              onChange={(e) => setLinkTargetKey(e.target.value)}
              className="w-full rounded-xl border border-[#35D5F2]/20 bg-slate-950/75 px-3 py-2 text-xs"
            >
              {nodes.map((n) => (
                <option key={n.key} value={n.key}>
                  [{n.type}] {n.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D6B46A] px-3 py-2 text-xs font-semibold text-slate-950"
            >
              <Plus className="h-3.5 w-3.5" />
              Link Nodes
            </button>
          </form>

          {explicitLinks.length > 0 && (
            <div className="math-card rounded-2xl p-4 space-y-2">
              <div className="text-xs font-mono text-slate-400">Custom Links ({explicitLinks.length})</div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {explicitLinks.map((lnk) => {
                  const s = nodes.find((n) => n.key === `${lnk.source_type}:${lnk.source_id}`);
                  const t = nodes.find((n) => n.key === `${lnk.target_type}:${lnk.target_id}`);
                  return (
                    <div key={lnk.id} className="flex items-center justify-between text-xs gap-2">
                      <span className="truncate">
                        {s?.label ?? 'Item'} → <em className="text-[#D6B46A]">{lnk.relation_label}</em> → {t?.label ?? 'Item'}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await supabase.from('knowledge_links').delete().eq('id', lnk.id);
                          setExplicitLinks((prev) => prev.filter((x) => x.id !== lnk.id));
                        }}
                        className="text-rose-400 shrink-0"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
