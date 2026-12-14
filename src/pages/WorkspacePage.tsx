import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { compile, derivative } from 'mathjs';
import {
  ArrowUpRight,
  BookmarkPlus,
  Circle,
  Compass,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FolderPlus,
  Grid,
  Highlighter,
  Minus,
  PenTool,
  Plus,
  RotateCcw,
  Save,
  Square,
  Trash2,
  Triangle,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useStorage } from '../context/StorageContext';
import { useToast } from '../context/ToastContext';
import { logActivity, sanitizeFilename } from '../lib/activity';
import { uploadFileWithProgress } from '../lib/storage';
import type { CanvasShape, PlotItem, WorkspaceSession } from '../types/database';
import { KatexBlock } from '../components/math/KatexRenderer';

type WorkspaceTab = 'equation' | 'graph' | 'drawing' | 'whiteboard';

const LATEX_SYMBOLS = [
  ['\\frac{a}{b}', 'a/b'],
  ['\\sqrt{x}', '√x'],
  ['x^{n}', 'xⁿ'],
  ['x_{i}', 'xᵢ'],
  ['\\int_{a}^{b}', '∫'],
  ['\\sum_{n=1}^{\\infty}', '∑'],
  ['\\prod_{i=1}^{n}', '∏'],
  ['\\lim_{x \\to \\infty}', 'lim'],
  ['\\frac{d}{dx}', 'd/dx'],
  ['\\partial', '∂'],
  ['\\nabla', '∇'],
  ['\\infty', '∞'],
  ['\\pi', 'π'],
  ['\\varphi', 'φ'],
  ['\\theta', 'θ'],
  ['\\lambda', 'λ'],
  ['\\alpha', 'α'],
  ['\\beta', 'β'],
  ['\\Delta', 'Δ'],
  ['\\le', '≤'],
  ['\\ge', '≥'],
  ['\\neq', '≠'],
  ['\\approx', '≈'],
  ['\\implies', '⇒'],
  ['\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}', '[M]'],
] as const;

const PLOT_COLORS = ['#35D5F2', '#D6B46A', '#2979FF', '#10B981', '#F472B6', '#F97316'];

function drawCanvasShapes(
  ctx: CanvasRenderingContext2D,
  strokes: CanvasShape[],
  width: number,
  height: number,
  showGrid: boolean,
  showAxes: boolean,
  darkBg: boolean
) {
  ctx.fillStyle = darkBg ? '#071426' : '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  if (showGrid) {
    ctx.strokeStyle = darkBg ? 'rgba(53, 213, 242, 0.1)' : 'rgba(41, 121, 255, 0.1)';
    ctx.lineWidth = 1;
    const step = 28;
    for (let x = 0; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  }

  if (showAxes) {
    const cx = width / 2;
    const cy = height / 2;
    ctx.strokeStyle = darkBg ? 'rgba(214, 180, 106, 0.45)' : 'rgba(15, 42, 74, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(width, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, height);
    ctx.stroke();
  }

  for (const s of strokes) {
    if (s.points.length === 0) continue;
    ctx.save();
    ctx.strokeStyle = s.tool === 'eraser' ? (darkBg ? '#071426' : '#FFFFFF') : s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = s.tool === 'highlighter' ? s.width * 3 : s.tool === 'eraser' ? s.width * 4 : s.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.tool === 'highlighter') ctx.globalAlpha = 0.35;

    const p0 = s.points[0];
    const pLast = s.points[s.points.length - 1];

    if (s.tool === 'pen' || s.tool === 'highlighter' || s.tool === 'eraser') {
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      ctx.stroke();
    } else if (s.tool === 'line' || s.tool === 'arrow') {
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(pLast.x, pLast.y);
      ctx.stroke();
      if (s.tool === 'arrow') {
        const angle = Math.atan2(pLast.y - p0.y, pLast.x - p0.x);
        const head = 12;
        ctx.beginPath();
        ctx.moveTo(pLast.x, pLast.y);
        ctx.lineTo(pLast.x - head * Math.cos(angle - Math.PI / 6), pLast.y - head * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(pLast.x, pLast.y);
        ctx.lineTo(pLast.x - head * Math.cos(angle + Math.PI / 6), pLast.y - head * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      }
    } else if (s.tool === 'rect') {
      ctx.strokeRect(p0.x, p0.y, pLast.x - p0.x, pLast.y - p0.y);
    } else if (s.tool === 'circle') {
      const r = Math.hypot(pLast.x - p0.x, pLast.y - p0.y);
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, r, 0, Math.PI * 2);
      ctx.stroke();
    } else if (s.tool === 'triangle') {
      const topX = (p0.x + pLast.x) / 2;
      ctx.beginPath();
      ctx.moveTo(topX, p0.y);
      ctx.lineTo(pLast.x, pLast.y);
      ctx.lineTo(p0.x, pLast.y);
      ctx.closePath();
      ctx.stroke();
    } else if (s.tool === 'text' && s.text) {
      ctx.font = '600 15px "JetBrains Mono", monospace';
      ctx.fillText(s.text, p0.x, p0.y);
    }
    ctx.restore();
  }
}

export const WorkspacePage: React.FC = () => {
  const { user, profile } = useAuth();
  const { refreshStorage } = useStorage();
  const { notify } = useToast();
  const [searchParams] = useSearchParams();

  const [tab, setTab] = useState<WorkspaceTab>('graph');
  const [sessions, setSessions] = useState<WorkspaceSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sessionTitle, setSessionTitle] = useState('Harmonic Exploration #1');

  // A. Equation Editor
  const [equationLatex, setEquationLatex] = useState(
    searchParams.get('latex') ?? '\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}'
  );

  // B & C. Graph Plotter & Coordinate Plane
  const [plots, setPlots] = useState<PlotItem[]>([
    { id: 'p1', expression: 'sin(x) * cos(x / 2)', color: '#35D5F2', visible: true, showDerivative: false },
    { id: 'p2', expression: '0.2 * x^2 - 1', color: '#D6B46A', visible: true, showDerivative: false },
  ]);
  const [newPlotExpr, setNewPlotExpr] = useState('cos(x)');
  const [graphScale, setGraphScale] = useState(48); // pixels per unit
  const [graphOffset, setGraphOffset] = useState({ x: 0, y: 0 });
  const [hoverCoord, setHoverCoord] = useState<{ x: number; y: number } | null>(null);
  const [evalX, setEvalX] = useState('1');
  const graphCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const graphDragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });

  // D. Mathematical Drawing Board & E. Whiteboard
  const [drawTool, setDrawTool] = useState<CanvasShape['tool']>('line');
  const [drawColor, setDrawColor] = useState('#35D5F2');
  const [drawWidth, setDrawWidth] = useState(2.5);
  const [showBoardGrid, setShowBoardGrid] = useState(true);
  const [showBoardAxes, setShowBoardAxes] = useState(true);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [drawingStrokes, setDrawingStrokes] = useState<CanvasShape[]>([]);
  const [whiteboardStrokes, setWhiteboardStrokes] = useState<CanvasShape[]>([]);
  const [textAnnotation, setTextAnnotation] = useState('P(x, y)');

  const boardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<CanvasShape | null>(null);
  const isDrawingRef = useRef(false);

  const loadSessions = useCallback(async () => {
    if (!user) return;
    const { data } = await supabase
      .from('workspace_sessions')
      .select('*')
      .eq('user_id', user.id)
      .is('deleted_at', null)
      .order('updated_at', { ascending: false });
    if (data) setSessions(data as WorkspaceSession[]);
  }, [user]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    const incomingLatex = searchParams.get('latex');
    if (incomingLatex) {
      setEquationLatex(incomingLatex);
      setTab('equation');
    }
  }, [searchParams]);

  const handleSaveSession = async () => {
    if (!user) return;
    const payload = {
      user_id: user.id,
      title: sessionTitle.trim() || 'Untitled Workspace',
      equation_latex: equationLatex,
      plots,
      drawing_data: { strokes: drawingStrokes },
      whiteboard_data: { strokes: whiteboardStrokes },
    };

    if (activeSessionId) {
      const { data, error } = await supabase
        .from('workspace_sessions')
        .update(payload)
        .eq('id', activeSessionId)
        .eq('user_id', user.id)
        .select()
        .single();
      if (error || !data) {
        notify('Save failed', error?.message ?? 'Error', 'error');
        return;
      }
      setSessions((prev) => prev.map((s) => (s.id === activeSessionId ? (data as WorkspaceSession) : s)));
      notify('Workspace saved', 'Session updated in PostgreSQL.', 'success');
    } else {
      const { data, error } = await supabase
        .from('workspace_sessions')
        .insert(payload)
        .select()
        .single();
      if (error || !data) {
        notify('Save failed', error?.message ?? 'Error', 'error');
        return;
      }
      const created = data as WorkspaceSession;
      setActiveSessionId(created.id);
      setSessions((prev) => [created, ...prev]);
      await logActivity({
        userId: user.id,
        action: 'created',
        entityType: 'workspace',
        entityId: created.id,
        entityTitle: created.title,
      });
      notify('Workspace created', `"${created.title}" saved to cloud.`, 'success');
    }
  };

  const loadSession = (sess: WorkspaceSession) => {
    setActiveSessionId(sess.id);
    setSessionTitle(sess.title);
    setEquationLatex(sess.equation_latex || '');
    setPlots(Array.isArray(sess.plots) ? sess.plots : []);
    setDrawingStrokes(sess.drawing_data?.strokes ?? []);
    setWhiteboardStrokes(sess.whiteboard_data?.strokes ?? []);
    notify('Session loaded', `Opened "${sess.title}".`, 'info');
  };

  // Save Equation directly to Formula Collection
  const saveEquationToVault = async () => {
    if (!user || !equationLatex.trim()) return;
    const { data, error } = await supabase
      .from('formulas')
      .insert({
        user_id: user.id,
        name: sessionTitle.trim() || 'Workspace Formula',
        latex: equationLatex.trim(),
        explanation: 'Created in Mathematical Workspace Equation Editor.',
        subject: 'Calculus',
        tags: ['workspace'],
      })
      .select('id')
      .single();

    if (error || !data) {
      notify('Could not save formula', error?.message ?? 'Error', 'error');
      return;
    }
    await logActivity({
      userId: user.id,
      action: 'created',
      entityType: 'formula',
      entityId: data.id,
      entityTitle: sessionTitle.trim() || 'Workspace Formula',
    });
    notify('Saved to Formula Vault', 'Equation added to Formula Collection.', 'success');
  };

  // Graph Renderer
  useEffect(() => {
    if (tab !== 'graph') return;
    const canvas = graphCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    ctx.save();
    ctx.scale(dpr, dpr);

    const isDark = profile?.theme !== 'light';
    ctx.fillStyle = isDark ? '#071426' : '#FFFFFF';
    ctx.fillRect(0, 0, width, height);

    const cx = width / 2 + graphOffset.x;
    const cy = height / 2 + graphOffset.y;

    // Grid lines
    const step = graphScale;
    const minorStep = step / 4;

    ctx.strokeStyle = isDark ? 'rgba(53, 213, 242, 0.06)' : 'rgba(41, 121, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let x = ((cx % minorStep) + minorStep) % minorStep; x < width; x += minorStep) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = ((cy % minorStep) + minorStep) % minorStep; y < height; y += minorStep) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    ctx.strokeStyle = isDark ? 'rgba(53, 213, 242, 0.16)' : 'rgba(41, 121, 255, 0.18)';
    for (let x = ((cx % step) + step) % step; x < width; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = ((cy % step) + step) % step; y < height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Main X / Y Coordinate Axes
    ctx.strokeStyle = isDark ? 'rgba(214, 180, 106, 0.7)' : 'rgba(11, 31, 54, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(width, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, height);
    ctx.stroke();

    // Axis ticks & labels
    ctx.fillStyle = isDark ? '#94A3B8' : '#475569';
    ctx.font = '11px "JetBrains Mono", monospace';
    const minUnitX = Math.floor(-cx / step);
    const maxUnitX = Math.ceil((width - cx) / step);
    for (let u = minUnitX; u <= maxUnitX; u++) {
      if (u === 0) continue;
      const px = cx + u * step;
      ctx.fillText(String(u), px - 4, Math.min(height - 8, Math.max(14, cy + 14)));
    }
    const minUnitY = Math.floor(-(height - cy) / step);
    const maxUnitY = Math.ceil(cy / step);
    for (let u = minUnitY; u <= maxUnitY; u++) {
      if (u === 0) continue;
      const py = cy - u * step;
      ctx.fillText(String(u), Math.min(width - 24, Math.max(6, cx + 6)), py + 4);
    }

    // Plot Functions
    const drawCurve = (evaluateFn: (x: number) => number, color: string, dashed = false) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = dashed ? 1.5 : 2.3;
      if (dashed) ctx.setLineDash([5, 5]);
      ctx.beginPath();
      let started = false;
      let prevPy = 0;

      for (let px = 0; px <= width; px += 1.5) {
        const mathX = (px - cx) / step;
        try {
          const mathY = evaluateFn(mathX);
          if (typeof mathY !== 'number' || !Number.isFinite(mathY)) {
            started = false;
            continue;
          }
          const py = cy - mathY * step;
          if (Math.abs(py - prevPy) > height * 1.2) {
            started = false;
          }
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
          prevPy = py;
        } catch {
          started = false;
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    for (const p of plots) {
      if (!p.visible || !p.expression.trim()) continue;
      try {
        const compiled = compile(p.expression);
        drawCurve((x) => Number(compiled.evaluate({ x })), p.color, false);
        if (p.showDerivative) {
          const derivExpr = derivative(p.expression, 'x').toString();
          const compiledDeriv = compile(derivExpr);
          drawCurve((x) => Number(compiledDeriv.evaluate({ x })), p.color, true);
        }
      } catch {
        // Invalid syntax skipped safely
      }
    }

    // Crosshair
    if (hoverCoord) {
      const px = cx + hoverCoord.x * step;
      const py = cy - hoverCoord.y * step;
      ctx.strokeStyle = 'rgba(53, 213, 242, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }, [tab, plots, graphScale, graphOffset, hoverCoord, profile?.theme]);

  // Drawing / Whiteboard Renderer
  const currentStrokes = tab === 'drawing' ? drawingStrokes : whiteboardStrokes;
  const setCurrentStrokes = tab === 'drawing' ? setDrawingStrokes : setWhiteboardStrokes;

  useEffect(() => {
    if (tab !== 'drawing' && tab !== 'whiteboard') return;
    const canvas = boardCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;

    ctx.save();
    ctx.scale(dpr, dpr);
    const all = activeStrokeRef.current ? [...currentStrokes, activeStrokeRef.current] : currentStrokes;
    drawCanvasShapes(
      ctx,
      all,
      width,
      height,
      tab === 'drawing' ? showBoardGrid : false,
      tab === 'drawing' ? showBoardAxes : false,
      profile?.theme !== 'light'
    );
    ctx.restore();
  }, [tab, currentStrokes, showBoardGrid, showBoardAxes, profile?.theme]);

  const getBoardPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    let x = e.clientX - rect.left;
    let y = e.clientY - rect.top;
    if (tab === 'drawing' && snapToGrid && drawTool !== 'pen' && drawTool !== 'highlighter') {
      const step = 28;
      x = Math.round(x / step) * step;
      y = Math.round(y / step) * step;
    }
    return { x, y };
  };

  const handleBoardPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getBoardPoint(e);
    if (drawTool === 'text') {
      const label = textAnnotation.trim() || 'A';
      setCurrentStrokes((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          tool: 'text',
          color: drawColor,
          width: drawWidth,
          points: [pt],
          text: label,
        },
      ]);
      return;
    }

    isDrawingRef.current = true;
    activeStrokeRef.current = {
      id: crypto.randomUUID(),
      tool: tab === 'whiteboard' && !['pen', 'highlighter', 'eraser'].includes(drawTool) ? 'pen' : drawTool,
      color: drawColor,
      width: drawWidth,
      points: [pt],
    };
  };

  const handleBoardPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    const pt = getBoardPoint(e);
    const tool = activeStrokeRef.current.tool;
    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      activeStrokeRef.current.points.push(pt);
    } else {
      activeStrokeRef.current.points = [activeStrokeRef.current.points[0], pt];
    }

    const canvas = boardCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        ctx.save();
        ctx.scale(dpr, dpr);
        drawCanvasShapes(
          ctx,
          [...currentStrokes, activeStrokeRef.current],
          canvas.clientWidth,
          canvas.clientHeight,
          tab === 'drawing' ? showBoardGrid : false,
          tab === 'drawing' ? showBoardAxes : false,
          profile?.theme !== 'light'
        );
        ctx.restore();
      }
    }
  };

  const handleBoardPointerUp = () => {
    if (!isDrawingRef.current || !activeStrokeRef.current) return;
    isDrawingRef.current = false;
    const finalized = activeStrokeRef.current;
    activeStrokeRef.current = null;
    setCurrentStrokes((prev) => [...prev, finalized]);
  };

  const exportCanvasPng = async (saveToCloud: boolean) => {
    const canvas = tab === 'graph' ? graphCanvasRef.current : boardCanvasRef.current;
    if (!canvas) return;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return;

    const fileName = `${sanitizeFilename(sessionTitle || 'mathlok-canvas')}-${tab}.png`;

    if (!saveToCloud) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Exported PNG', `${fileName} downloaded.`, 'success');
      return;
    }

    if (!user) return;
    try {
      const file = new File([blob], fileName, { type: 'image/png' });
      const { storagePath, provider, bucket, etag } = await uploadFileWithProgress({
        bucket: 'vault-files',
        userId: user.id,
        file,
        uploadKind: 'vault',
      });
      await supabase.from('files').insert({
        user_id: user.id,
        name: fileName,
        original_name: fileName,
        storage_path: storagePath,
        storage_provider: provider,
        storage_bucket: bucket,
        object_etag: etag,
        mime_type: 'image/png',
        extension: 'png',
        size_bytes: file.size,
        description: `Exported from Mathematical Workspace (${tab})`,
      });
      await refreshStorage();
      notify('Saved to My Files', `"${fileName}" stored in cloud archive.`, 'success');
    } catch (err) {
      notify('Cloud export failed', err instanceof Error ? err.message : 'Error', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Session Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Compass className="h-6 w-6 text-[#35D5F2]" />
            Mathematical Workspace
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Equation Editor • Function Graph Plotter • Coordinate Plane • Geometric Drawing Board • Whiteboard
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={sessionTitle}
            onChange={(e) => setSessionTitle(e.target.value)}
            placeholder="Session name..."
            className="rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3 py-1.5 text-xs sm:text-sm focus:outline-none w-44 sm:w-52"
          />
          {sessions.length > 0 && (
            <select
              value={activeSessionId ?? ''}
              onChange={(e) => {
                const found = sessions.find((s) => s.id === e.target.value);
                if (found) loadSession(found);
              }}
              className="rounded-xl border border-[#35D5F2]/25 bg-slate-950/75 px-2.5 py-1.5 text-xs max-w-[160px]"
            >
              <option value="">Load Saved Session...</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>{s.title}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={handleSaveSession}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2979FF] px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white hover:bg-blue-500"
          >
            <Save className="h-3.5 w-3.5" />
            Save Session
          </button>
        </div>
      </div>

      {/* Mode Switcher Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 math-card rounded-2xl p-1.5">
        {(
          [
            ['equation', 'Equation Editor', Type],
            ['graph', 'Graph & Plane', Grid],
            ['drawing', 'Drawing Board', Triangle],
            ['whiteboard', 'Whiteboard', PenTool],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              if (key === 'whiteboard') setDrawTool('pen');
              if (key === 'drawing' && drawTool === 'pen') setDrawTool('line');
            }}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 px-3 text-xs sm:text-sm font-medium transition ${
              tab === key
                ? 'bg-gradient-to-r from-[#2979FF] to-[#35D5F2] text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* A. EQUATION EDITOR */}
      {tab === 'equation' && (
        <div className="math-card rounded-3xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-mono uppercase tracking-wider text-[#35D5F2]">
              LaTeX Symbol Keypad & Live Renderer
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(equationLatex);
                  notify('Copied', 'LaTeX copied to clipboard.', 'info');
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-[#35D5F2]/25 px-3 py-1.5 text-xs hover:bg-[#2979FF]/15"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy LaTeX
              </button>
              <button
                type="button"
                onClick={saveEquationToVault}
                className="inline-flex items-center gap-1 rounded-xl bg-[#D6B46A] px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:brightness-110"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                Save to Formula Vault
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {LATEX_SYMBOLS.map(([snippet, label]) => (
              <button
                key={snippet}
                type="button"
                onClick={() => setEquationLatex((prev) => `${prev} ${snippet}`.trim())}
                className="rounded-lg border border-[#35D5F2]/20 bg-slate-950/50 px-2.5 py-1.5 text-xs font-mono hover:border-[#35D5F2] hover:text-[#35D5F2] transition"
              >
                {label}
              </button>
            ))}
          </div>

          <textarea
            rows={4}
            value={equationLatex}
            onChange={(e) => setEquationLatex(e.target.value)}
            placeholder="Type LaTeX equation..."
            className="w-full rounded-2xl border border-[#35D5F2]/25 bg-slate-950/55 p-4 text-sm font-mono focus:border-[#35D5F2] focus:outline-none"
          />

          <div className="rounded-2xl border border-[#D6B46A]/30 bg-slate-950/60 p-6 min-h-[120px] flex items-center justify-center overflow-x-auto text-xl">
            <KatexBlock latex={equationLatex || '\\text{Enter LaTeX above...}'} displayMode />
          </div>
        </div>
      )}

      {/* B & C. GRAPH PLOTTER + COORDINATE PLANE */}
      {tab === 'graph' && (
        <div className="grid lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4 math-card rounded-2xl p-4 space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newPlotExpr.trim()) return;
                setPlots((prev) => [
                  ...prev,
                  {
                    id: crypto.randomUUID(),
                    expression: newPlotExpr.trim(),
                    color: PLOT_COLORS[prev.length % PLOT_COLORS.length],
                    visible: true,
                    showDerivative: false,
                  },
                ]);
                setNewPlotExpr('');
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newPlotExpr}
                onChange={(e) => setNewPlotExpr(e.target.value)}
                placeholder="f(x) e.g. x^3 - 2*x"
                className="flex-1 rounded-xl border border-[#35D5F2]/25 bg-slate-950/50 px-3 py-2 text-xs font-mono focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#2979FF] px-3 py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-4 w-4" />
              </button>
            </form>

            <div className="space-y-2">
              {plots.map((p) => {
                let evaluated = '';
                try {
                  const val = compile(p.expression).evaluate({ x: Number(evalX) || 0 });
                  if (typeof val === 'number' && Number.isFinite(val)) {
                    evaluated = val.toFixed(3);
                  }
                } catch {
                  evaluated = 'err';
                }

                return (
                  <div
                    key={p.id}
                    className="rounded-xl border border-[#35D5F2]/15 bg-slate-950/45 p-2.5 space-y-2"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <input
                        type="text"
                        value={p.expression}
                        onChange={(e) =>
                          setPlots((prev) =>
                            prev.map((item) =>
                              item.id === p.id ? { ...item, expression: e.target.value } : item
                            )
                          )
                        }
                        className="flex-1 bg-transparent font-mono text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        title="Toggle visibility"
                        onClick={() =>
                          setPlots((prev) =>
                            prev.map((item) =>
                              item.id === p.id ? { ...item, visible: !item.visible } : item
                            )
                          )
                        }
                        className="text-slate-400 hover:text-white"
                      >
                        {p.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPlots((prev) => prev.filter((item) => item.id !== p.id))}
                        className="text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(p.showDerivative)}
                          onChange={() =>
                            setPlots((prev) =>
                              prev.map((item) =>
                                item.id === p.id
                                  ? { ...item, showDerivative: !item.showDerivative }
                                  : item
                              )
                            )
                          }
                        />
                        Plot f'(x)
                      </label>
                      <span>f({evalX || 0}) = {evaluated || '—'}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-[#35D5F2]/15 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-400 font-mono">Evaluate at x =</span>
              <input
                type="number"
                step="0.1"
                value={evalX}
                onChange={(e) => setEvalX(e.target.value)}
                className="w-24 rounded-lg border border-[#35D5F2]/25 bg-slate-950/50 px-2 py-1 font-mono text-xs"
              />
            </div>
          </div>

          <div className="lg:col-span-8 math-card rounded-2xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-mono text-[#35D5F2]">
                {hoverCoord
                  ? `x = ${hoverCoord.x.toFixed(2)}, y = ${hoverCoord.y.toFixed(2)}`
                  : 'Drag to pan • Scroll or tap zoom controls'}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setGraphScale((s) => Math.min(180, s * 1.2))}
                  className="rounded-lg border border-[#35D5F2]/25 p-1.5"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setGraphScale((s) => Math.max(16, s / 1.2))}
                  className="rounded-lg border border-[#35D5F2]/25 p-1.5"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGraphScale(48);
                    setGraphOffset({ x: 0, y: 0 });
                  }}
                  className="rounded-lg border border-[#35D5F2]/25 px-2 py-1 text-[11px]"
                >
                  Origin
                </button>
                <button
                  type="button"
                  onClick={() => exportCanvasPng(false)}
                  className="rounded-lg border border-[#35D5F2]/25 px-2 py-1 text-[11px]"
                >
                  PNG
                </button>
                <button
                  type="button"
                  onClick={() => exportCanvasPng(true)}
                  className="rounded-lg bg-[#D6B46A] text-slate-950 font-semibold px-2.5 py-1 text-[11px]"
                >
                  Save to Files
                </button>
              </div>
            </div>

            <div className="h-[360px] sm:h-[440px] w-full rounded-xl overflow-hidden border border-[#35D5F2]/20">
              <canvas
                ref={graphCanvasRef}
                className="h-full w-full cursor-crosshair touch-none"
                onWheel={(e) => {
                  e.preventDefault();
                  setGraphScale((s) =>
                    e.deltaY < 0 ? Math.min(180, s * 1.1) : Math.max(16, s / 1.1)
                  );
                }}
                onPointerDown={(e) => {
                  graphDragRef.current = { active: true, x: e.clientX, y: e.clientY };
                }}
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const cx = rect.width / 2 + graphOffset.x;
                  const cy = rect.height / 2 + graphOffset.y;
                  setHoverCoord({
                    x: (e.clientX - rect.left - cx) / graphScale,
                    y: (cy - (e.clientY - rect.top)) / graphScale,
                  });
                  if (graphDragRef.current.active) {
                    const dx = e.clientX - graphDragRef.current.x;
                    const dy = e.clientY - graphDragRef.current.y;
                    setGraphOffset((o) => ({ x: o.x + dx, y: o.y + dy }));
                    graphDragRef.current.x = e.clientX;
                    graphDragRef.current.y = e.clientY;
                  }
                }}
                onPointerUp={() => {
                  graphDragRef.current.active = false;
                }}
                onPointerLeave={() => {
                  graphDragRef.current.active = false;
                  setHoverCoord(null);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* D & E. MATHEMATICAL DRAWING BOARD & WHITEBOARD */}
      {(tab === 'drawing' || tab === 'whiteboard') && (
        <div className="math-card rounded-2xl p-3 sm:p-4 space-y-3">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-[#35D5F2]/15">
            {(tab === 'drawing'
              ? ([
                  ['pen', 'Freehand', PenTool],
                  ['line', 'Line', Minus],
                  ['arrow', 'Vector', ArrowUpRight],
                  ['circle', 'Circle', Circle],
                  ['rect', 'Rect', Square],
                  ['triangle', 'Triangle', Triangle],
                  ['text', 'Label', Type],
                  ['eraser', 'Eraser', Eraser],
                ] as const)
              : ([
                  ['pen', 'Pen', PenTool],
                  ['highlighter', 'Highlight', Highlighter],
                  ['eraser', 'Eraser', Eraser],
                ] as const)
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDrawTool(key)}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium border transition ${
                  drawTool === key
                    ? 'bg-[#2979FF] border-[#35D5F2] text-white'
                    : 'border-[#35D5F2]/20 text-slate-300 hover:border-[#35D5F2]/45'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
              </button>
            ))}

            {drawTool === 'text' && tab === 'drawing' && (
              <input
                type="text"
                value={textAnnotation}
                onChange={(e) => setTextAnnotation(e.target.value)}
                placeholder="Label text..."
                className="w-28 rounded-lg border border-[#35D5F2]/25 bg-slate-950/50 px-2 py-1 text-xs font-mono"
              />
            )}

            <div className="flex items-center gap-1 ml-1">
              {['#35D5F2', '#D6B46A', '#2979FF', '#F8FAFC', '#10B981', '#F43F5E'].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDrawColor(c)}
                  className={`h-5 w-5 rounded-full border-2 ${
                    drawColor === c ? 'border-white scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>

            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={drawWidth}
              onChange={(e) => setDrawWidth(Number(e.target.value))}
              title="Stroke width"
              className="w-20 accent-[#35D5F2]"
            />

            {tab === 'drawing' && (
              <div className="flex items-center gap-2 text-xs">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showBoardGrid}
                    onChange={(e) => setShowBoardGrid(e.target.checked)}
                  />
                  Grid
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showBoardAxes}
                    onChange={(e) => setShowBoardAxes(e.target.checked)}
                  />
                  Axes
                </label>
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={snapToGrid}
                    onChange={(e) => setSnapToGrid(e.target.checked)}
                  />
                  Snap
                </label>
              </div>
            )}

            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentStrokes((prev) => prev.slice(0, -1))}
                className="inline-flex items-center gap-1 rounded-xl border border-[#35D5F2]/25 px-2.5 py-1.5 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Undo
              </button>
              <button
                type="button"
                onClick={() => setCurrentStrokes([])}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 px-2.5 py-1.5 text-xs text-rose-400"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => exportCanvasPng(false)}
                className="inline-flex items-center gap-1 rounded-xl border border-[#35D5F2]/25 px-2.5 py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                PNG
              </button>
              <button
                type="button"
                onClick={() => exportCanvasPng(true)}
                className="inline-flex items-center gap-1 rounded-xl bg-[#D6B46A] px-2.5 py-1.5 text-xs font-semibold text-slate-950"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Save to My Files
              </button>
            </div>
          </div>

          <div className="h-[380px] sm:h-[460px] w-full rounded-xl overflow-hidden border border-[#35D5F2]/20">
            <canvas
              ref={boardCanvasRef}
              className="h-full w-full cursor-crosshair touch-none"
              onPointerDown={handleBoardPointerDown}
              onPointerMove={handleBoardPointerMove}
              onPointerUp={handleBoardPointerUp}
              onPointerLeave={handleBoardPointerUp}
            />
          </div>
        </div>
      )}
    </div>
  );
};
