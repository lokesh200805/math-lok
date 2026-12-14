import React, { useEffect, useRef, useState } from 'react';

type GeometryMode = 'icosahedron' | 'tesseract' | 'torus';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

const PHI = (1 + Math.sqrt(5)) / 2;

function getIcosahedron(): { vertices: Vec3[]; edges: Array<[number, number]> } {
  const raw: Vec3[] = [
    { x: -1, y: PHI, z: 0 },
    { x: 1, y: PHI, z: 0 },
    { x: -1, y: -PHI, z: 0 },
    { x: 1, y: -PHI, z: 0 },
    { x: 0, y: -1, z: PHI },
    { x: 0, y: 1, z: PHI },
    { x: 0, y: -1, z: -PHI },
    { x: 0, y: 1, z: -PHI },
    { x: PHI, y: 0, z: -1 },
    { x: PHI, y: 0, z: 1 },
    { x: -PHI, y: 0, z: -1 },
    { x: -PHI, y: 0, z: 1 },
  ];
  const vertices = raw.map((v) => {
    const len = Math.hypot(v.x, v.y, v.z);
    return { x: v.x / len, y: v.y / len, z: v.z / len };
  });
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      const dist = Math.hypot(
        vertices[i].x - vertices[j].x,
        vertices[i].y - vertices[j].y,
        vertices[i].z - vertices[j].z
      );
      if (dist < 1.15) edges.push([i, j]);
    }
  }
  return { vertices, edges };
}

function getTesseract(angle4D: number): { vertices: Vec3[]; edges: Array<[number, number]> } {
  const verts4D: Array<[number, number, number, number]> = [];
  for (let i = 0; i < 16; i++) {
    verts4D.push([
      i & 1 ? 1 : -1,
      i & 2 ? 1 : -1,
      i & 4 ? 1 : -1,
      i & 8 ? 1 : -1,
    ]);
  }
  const cos = Math.cos(angle4D);
  const sin = Math.sin(angle4D);
  const vertices: Vec3[] = verts4D.map(([x, y, z, w]) => {
    const xw = x * cos - w * sin;
    const ww = x * sin + w * cos;
    const scale = 1.65 / (2.7 - ww);
    return { x: xw * scale, y: y * scale, z: z * scale };
  });
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < 16; i++) {
    for (let bit = 0; bit < 4; bit++) {
      const j = i ^ (1 << bit);
      if (i < j) edges.push([i, j]);
    }
  }
  return { vertices, edges };
}

function getTorusKnot(): { vertices: Vec3[]; edges: Array<[number, number]> } {
  const count = 84;
  const vertices: Vec3[] = [];
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2;
    const r = 0.62 + 0.28 * Math.cos(3 * t);
    vertices.push({
      x: r * Math.cos(2 * t),
      y: r * Math.sin(2 * t),
      z: 0.38 * Math.sin(3 * t),
    });
    edges.push([i, (i + 1) % count]);
  }
  return { vertices, edges };
}

const ICOSAHEDRON = getIcosahedron();
const TORUS = getTorusKnot();

export const Polyhedron3D: React.FC<{ className?: string }> = ({ className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [mode, setMode] = useState<GeometryMode>('icosahedron');
  const dragRef = useRef<{ active: boolean; x: number; y: number; rx: number; ry: number }>({
    active: false,
    x: 0,
    y: 0,
    rx: 0.45,
    ry: 0.65,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let t = 0;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      if (!dragRef.current.active) {
        dragRef.current.ry += 0.008;
        dragRef.current.rx += 0.003;
      }
      t += 0.015;

      const { vertices, edges } =
        mode === 'icosahedron'
          ? ICOSAHEDRON
          : mode === 'tesseract'
          ? getTesseract(t)
          : TORUS;

      const cosX = Math.cos(dragRef.current.rx);
      const sinX = Math.sin(dragRef.current.rx);
      const cosY = Math.cos(dragRef.current.ry);
      const sinY = Math.sin(dragRef.current.ry);
      const scaleBase = Math.min(width, height) * 0.34;
      const cx = width / 2;
      const cy = height / 2;

      const projected = vertices.map((v) => {
        const x1 = v.x * cosY - v.z * sinY;
        const z1 = v.x * sinY + v.z * cosY;
        const y2 = v.y * cosX - z1 * sinX;
        const z2 = v.y * sinX + z1 * cosX;
        const perspective = 3.2 / (3.2 - z2);
        return {
          x: cx + x1 * scaleBase * perspective,
          y: cy + y2 * scaleBase * perspective,
          z: z2,
        };
      });

      // Outer calibration ring
      ctx.beginPath();
      ctx.arc(cx, cy, scaleBase * 1.18, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(214, 180, 106, 0.22)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const [i, j] of edges) {
        const a = projected[i];
        const b = projected[j];
        const depthAlpha = Math.max(0.18, Math.min(0.9, (a.z + b.z + 2.5) / 4));
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle =
          mode === 'torus'
            ? `rgba(214, 180, 106, ${depthAlpha})`
            : `rgba(53, 213, 242, ${depthAlpha})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      if (mode !== 'torus') {
        for (const p of projected) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2);
          ctx.fillStyle = '#D6B46A';
          ctx.fill();
        }
      }

      ctx.restore();
      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animId);
  }, [mode]);

  return (
    <div className={`flex flex-col ${className}`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
        <span className="text-xs font-mono uppercase tracking-wider text-[#35D5F2]">
          3D Manifold Explorer
        </span>
        <div className="flex rounded-lg border border-[#35D5F2]/20 bg-slate-900/40 p-0.5 text-[11px] self-start sm:self-auto">
          {(
            [
              ['icosahedron', 'φ-Icosahedron'],
              ['tesseract', '4D Tesseract'],
              ['torus', '(2,3) Torus'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setMode(key)}
              className={`rounded-md px-2 py-1 whitespace-nowrap transition ${
                mode === key
                  ? 'bg-[#2979FF] text-white font-medium'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="relative h-52 w-full rounded-xl border border-[#35D5F2]/15 bg-slate-950/35 overflow-hidden">
        <canvas
          ref={canvasRef}
          className="h-full w-full cursor-grab active:cursor-grabbing touch-none"
          onPointerDown={(e) => {
            dragRef.current.active = true;
            dragRef.current.x = e.clientX;
            dragRef.current.y = e.clientY;
          }}
          onPointerMove={(e) => {
            if (!dragRef.current.active) return;
            const dx = e.clientX - dragRef.current.x;
            const dy = e.clientY - dragRef.current.y;
            dragRef.current.ry += dx * 0.01;
            dragRef.current.rx += dy * 0.01;
            dragRef.current.x = e.clientX;
            dragRef.current.y = e.clientY;
          }}
          onPointerUp={() => {
            dragRef.current.active = false;
          }}
          onPointerLeave={() => {
            dragRef.current.active = false;
          }}
        />
        <span className="pointer-events-none absolute bottom-2 left-3 text-[10px] font-mono text-slate-400">
          Drag to rotate geometry
        </span>
      </div>
    </div>
  );
};
