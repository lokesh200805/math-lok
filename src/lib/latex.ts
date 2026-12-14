import katex from 'katex';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

export function renderLatexToHtml(expression: string, displayMode = false): string {
  const trimmed = expression.trim();
  if (!trimmed) return '';
  try {
    return katex.renderToString(trimmed, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return `<code>${escapeHtml(trimmed)}</code>`;
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderMarkdownWithLatex(markdown: string): string {
  if (!markdown) return '';

  const mathTokens: Array<{ token: string; html: string }> = [];
  let index = 0;

  const stashMath = (expr: string, displayMode: boolean): string => {
    const token = `MATHLOKTOKEN${index++}ENDTOKEN`;
    mathTokens.push({
      token,
      html: renderLatexToHtml(expr, displayMode),
    });
    return token;
  };

  // Protect fenced code blocks first so $ inside code blocks stays literal
  const codeTokens: Array<{ token: string; raw: string }> = [];
  let codeIndex = 0;
  let working = markdown.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
    const token = `MATHLOKCODE${codeIndex++}ENDCODE`;
    codeTokens.push({ token, raw: match });
    return token;
  });

  // Display math $$...$$ and \[...\]
  working = working.replace(/\$\$([\s\S]+?)\$\$/g, (_, expr: string) => stashMath(expr, true));
  working = working.replace(/\\\[([\s\S]+?)\\\]/g, (_, expr: string) => stashMath(expr, true));

  // Inline math $...$ and \(...\)
  working = working.replace(/(?<!\\)\$([^$\n]+?)\$/g, (_, expr: string) => stashMath(expr, false));
  working = working.replace(/\\\((.+?)\\\)/g, (_, expr: string) => stashMath(expr, false));

  // Restore code snippets before Markdown parsing
  for (const item of codeTokens) {
    working = working.replace(item.token, item.raw);
  }

  const parsedHtml = marked.parse(working, { async: false, breaks: true, gfm: true }) as string;
  let sanitized = DOMPurify.sanitize(parsedHtml);

  for (const item of mathTokens) {
    sanitized = sanitized.split(item.token).join(item.html);
  }

  return sanitized;
}
