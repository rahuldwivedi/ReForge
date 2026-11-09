import React, { useState } from 'react';

export function renderInlineMarkdown(text: string): React.ReactNode[] {
  // Regex to split by inline markdown tokens: code, bold, italic, links, strikethrough
  const inlineRegex = /(`[^`]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|\*[^*]+\*|~~[^~]+~~)/g;
  const parts = text.split(inlineRegex);

  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code key={idx} className="md-inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return <strong key={idx}>{renderInlineMarkdown(part.slice(2, -2))}</strong>;
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return <em key={idx}>{renderInlineMarkdown(part.slice(1, -1))}</em>;
    }
    if (part.startsWith('~~') && part.endsWith('~~') && part.length >= 4) {
      return <del key={idx}>{renderInlineMarkdown(part.slice(2, -2))}</del>;
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      return (
        <a key={idx} href={linkMatch[2]} target="_blank" rel="noopener noreferrer" className="md-link">
          {linkMatch[1]}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function parseTableCells(rowStr: string): string[] {
  let trimmed = rowStr.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map(c => c.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.startsWith('|-')) return false;
  return /^[|\s-:]+$/.test(trimmed) && trimmed.includes('-');
}

export function parseMarkdownToBlocks(content: string): React.ReactNode[] {
  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 1. Fenced Code Block
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // Skip closing ```
      const codeText = codeLines.join('\n');
      elements.push(
        <div key={`code-${i}`} className="md-code-block-wrapper">
          {lang && <div className="md-code-header">{lang}</div>}
          <pre className="md-code-block">
            <code>{codeText}</code>
          </pre>
        </div>
      );
      continue;
    }

    // 2. Horizontal Rule (---, ***, ___)
    if (/^(\s*[-*_]\s*){3,}$/.test(line.trim())) {
      elements.push(<hr key={`hr-${i}`} className="md-hr" />);
      i++;
      continue;
    }

    // 3. Headings (# through ######)
    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const parsed = renderInlineMarkdown(headingText);
      switch (level) {
        case 1: elements.push(<h1 key={`h-${i}`} className="md-h1">{parsed}</h1>); break;
        case 2: elements.push(<h2 key={`h-${i}`} className="md-h2">{parsed}</h2>); break;
        case 3: elements.push(<h3 key={`h-${i}`} className="md-h3">{parsed}</h3>); break;
        case 4: elements.push(<h4 key={`h-${i}`} className="md-h4">{parsed}</h4>); break;
        case 5: elements.push(<h5 key={`h-${i}`} className="md-h5">{parsed}</h5>); break;
        case 6: elements.push(<h6 key={`h-${i}`} className="md-h6">{parsed}</h6>); break;
      }
      i++;
      continue;
    }

    // 4. Blockquote (> ...)
    if (line.trim().startsWith('>')) {
      const bqLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        bqLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      elements.push(
        <blockquote key={`bq-${i}`} className="md-blockquote">
          {bqLines.map((bql, bqIdx) => (
            <p key={bqIdx}>{renderInlineMarkdown(bql)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // 5. Table (starts with |, next line is separator)
    if (line.trim().startsWith('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableCells(line);
      i += 2; // skip header and separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseTableCells(lines[i]));
        i++;
      }
      elements.push(
        <div key={`table-${i}`} className="md-table-wrapper">
          <table className="md-table">
            <thead>
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi}>{renderInlineMarkdown(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci}>{renderInlineMarkdown(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // 6. Ordered List (1. ...)
    if (/^\s*\d+\.\s+(.*)$/.test(line)) {
      const olItems: React.ReactNode[] = [];
      while (i < lines.length && /^\s*\d+\.\s+(.*)$/.test(lines[i])) {
        const itemText = lines[i].replace(/^\s*\d+\.\s+/, '');
        olItems.push(
          <li key={`ol-item-${i}`} className="md-list-item">
            {renderInlineMarkdown(itemText)}
          </li>
        );
        i++;
      }
      elements.push(
        <ol key={`ol-${i}`} className="md-ol">
          {olItems}
        </ol>
      );
      continue;
    }

    // 7. Unordered List (- ... or * ... or + ...)
    if (/^\s*[-*+]\s+(.*)$/.test(line)) {
      const ulItems: React.ReactNode[] = [];
      while (i < lines.length && /^\s*[-*+]\s+(.*)$/.test(lines[i])) {
        let itemText = lines[i].replace(/^\s*[-*+]\s+/, '');
        const isChecklist = /^\[([ xX])\]\s+(.*)$/.exec(itemText);
        if (isChecklist) {
          const checked = isChecklist[1].toLowerCase() === 'x';
          ulItems.push(
            <li key={`ul-item-${i}`} className="md-checklist-item">
              <input type="checkbox" readOnly checked={checked} className="md-checkbox" />
              <span>{renderInlineMarkdown(isChecklist[2])}</span>
            </li>
          );
        } else {
          ulItems.push(
            <li key={`ul-item-${i}`} className="md-list-item">
              {renderInlineMarkdown(itemText)}
            </li>
          );
        }
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="md-ul">
          {ulItems}
        </ul>
      );
      continue;
    }

    // 8. Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // 9. Standard Paragraph (consume contiguous non-empty lines)
    const pLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('```') &&
      !lines[i].trim().startsWith('>') &&
      !lines[i].trim().startsWith('|') &&
      !/^(\s*[-*_]\s*){3,}$/.test(lines[i].trim()) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      pLines.push(lines[i]);
      i++;
    }

    if (pLines.length > 0) {
      elements.push(
        <p key={`p-${i}`} className="md-paragraph">
          {pLines.map((pl, plIdx) => (
            <React.Fragment key={plIdx}>
              {plIdx > 0 && ' '}
              {renderInlineMarkdown(pl)}
            </React.Fragment>
          ))}
        </p>
      );
    }
  }

  return elements;
}

interface MarkdownViewerProps {
  content: string;
  docPath?: string;
}

export const MarkdownViewer: React.FC<MarkdownViewerProps> = ({ content, docPath }) => {
  const [viewMode, setViewMode] = useState<'rendered' | 'raw'>('rendered');
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleDownload = () => {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const filename = docPath ? docPath.split('/').pop() || 'document.md' : 'document.md';
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="md-viewer-container">
      <div className="md-viewer-header">
        <div className="md-viewer-title">
          <code>{docPath || 'Document'}</code>
        </div>
        <div className="md-viewer-controls">
          <div className="btn-group">
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'rendered' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setViewMode('rendered')}
            >
              Formatted
            </button>
            <button
              type="button"
              className={`btn btn-sm ${viewMode === 'raw' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setViewMode('raw')}
            >
              Raw Source
            </button>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleCopy}
            title="Copy document content"
          >
            {copied ? '✓ Copied' : '📋 Copy'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleDownload}
            title="Download document as .md file"
          >
            ⬇️ Download
          </button>
        </div>
      </div>

      <div className="md-viewer-body">
        {viewMode === 'rendered' ? (
          <article className="markdown-rendered-content">
            {parseMarkdownToBlocks(content)}
          </article>
        ) : (
          <pre className="markdown-raw-content">
            <code>{content}</code>
          </pre>
        )}
      </div>
    </div>
  );
};
