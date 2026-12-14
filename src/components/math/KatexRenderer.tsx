import React, { useMemo } from 'react';
import { renderLatexToHtml, renderMarkdownWithLatex } from '../../lib/latex';

export const KatexBlock: React.FC<{
  latex: string;
  displayMode?: boolean;
  className?: string;
}> = React.memo(({ latex, displayMode = false, className = '' }) => {
  const html = useMemo(() => renderLatexToHtml(latex, displayMode), [latex, displayMode]);
  return (
    <span
      className={className}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

export const MathMarkdown: React.FC<{
  content: string;
  className?: string;
}> = React.memo(({ content, className = '' }) => {
  const html = useMemo(() => renderMarkdownWithLatex(content), [content]);
  return (
    <div
      className={`math-prose ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
