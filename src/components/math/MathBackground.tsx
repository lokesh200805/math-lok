import React from 'react';

export const MathBackground: React.FC = React.memo(() => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden math-grid-bg"
    >
      {/* Radial Cosmic Glows */}
      <div
        className="absolute -top-40 -left-40 h-[480px] w-[480px] rounded-full blur-3xl opacity-20"
        style={{ background: 'radial-gradient(circle, #2979FF 0%, transparent 70%)' }}
      />
      <div
        className="absolute -bottom-48 -right-40 h-[520px] w-[520px] rounded-full blur-3xl opacity-15"
        style={{ background: 'radial-gradient(circle, #35D5F2 0%, transparent 70%)' }}
      />
      <div
        className="absolute top-1/3 right-1/4 h-[340px] w-[340px] rounded-full blur-3xl opacity-10"
        style={{ background: 'radial-gradient(circle, #D6B46A 0%, transparent 70%)' }}
      />

      {/* Golden Ratio & Fibonacci Geometric Overlay */}
      <svg
        className="absolute right-0 top-0 h-[620px] w-[620px] opacity-[0.06] text-[#35D5F2]"
        viewBox="0 0 600 600"
        fill="none"
      >
        <circle cx="380" cy="220" r="190" stroke="currentColor" strokeWidth="1" strokeDasharray="6 6" />
        <circle cx="380" cy="220" r="117" stroke="#D6B46A" strokeWidth="1" />
        <circle cx="380" cy="220" r="72" stroke="currentColor" strokeWidth="0.8" />
        <path
          d="M 570 220 A 190 190 0 0 1 380 410 A 117 117 0 0 1 263 293 A 72 72 0 0 1 335 221 A 44 44 0 0 1 379 265 A 27 27 0 0 1 352 292"
          stroke="#D6B46A"
          strokeWidth="1.4"
        />
        <line x1="120" y1="220" x2="580" y2="220" stroke="currentColor" strokeWidth="0.7" />
        <line x1="380" y1="20" x2="380" y2="480" stroke="currentColor" strokeWidth="0.7" />
      </svg>

      {/* Subtle Mathematical Equations Watermark */}
      <div className="hidden md:block absolute left-10 bottom-14 font-mono text-xs tracking-widest opacity-[0.065] select-none space-y-2">
        <div>e^(iπ) + 1 = 0</div>
        <div>φ = (1 + √5) / 2 ≈ 1.6180339</div>
        <div>∫₋∞^∞ e^(-x²) dx = √π</div>
      </div>
      <div className="hidden lg:block absolute right-12 bottom-10 font-mono text-xs tracking-wider opacity-[0.06] select-none text-right space-y-1.5">
        <div>ζ(s) = ∑ n^(-s)</div>
        <div>∇ · E = ρ / ε₀</div>
      </div>
    </div>
  );
});
