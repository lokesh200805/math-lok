import React from 'react';
import { BookOpen, X } from 'lucide-react';
import DOMPurify from 'dompurify';
import { MathMarkdown } from '../math/KatexRenderer';

interface ReadingModeOverlayProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  htmlContent?: string;
  markdownContent?: string;
}

export const ReadingModeOverlay: React.FC<ReadingModeOverlayProps> = ({
  open,
  onClose,
  title,
  subtitle,
  htmlContent,
  markdownContent,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[95] bg-[var(--bg-primary)] overflow-y-auto">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#35D5F2]/15 math-panel px-4 sm:px-8 py-3">
        <div className="flex items-center gap-2 text-xs font-mono text-[#35D5F2]">
          <BookOpen className="h-4 w-4" />
          <span>DISTRACTION-FREE READING MODE</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#35D5F2]/30 px-3 py-1.5 text-xs font-medium hover:bg-[#2979FF]/20"
        >
          <X className="h-4 w-4" />
          Exit Reading Mode
        </button>
      </div>

      <article className="mx-auto max-w-3xl px-5 sm:px-8 py-10 sm:py-14">
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-2 text-sm text-slate-400 font-mono">{subtitle}</p>
        )}
        <div className="my-6 h-px bg-gradient-to-r from-[#35D5F2]/40 via-[#D6B46A]/30 to-transparent" />

        {htmlContent !== undefined ? (
          <div
            className="ProseMirror text-base sm:text-lg leading-relaxed"
            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(htmlContent) }}
          />
        ) : markdownContent !== undefined ? (
          <MathMarkdown content={markdownContent} className="text-base sm:text-lg" />
        ) : null}
      </article>
    </div>
  );
};
