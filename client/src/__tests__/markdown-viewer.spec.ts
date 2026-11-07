import { describe, it, expect } from 'vitest';
import { renderInlineMarkdown, parseMarkdownToBlocks } from '../components/MarkdownViewer';

describe('MarkdownViewer & Parser', () => {
  it('parses inline markdown tokens properly', () => {
    const inlineNodes = renderInlineMarkdown('Hello **bold** and *italic* with `code` and [link](https://example.com)');
    expect(inlineNodes).toBeDefined();
    expect(inlineNodes.length).toBeGreaterThan(0);
  });

  it('parses markdown headings correctly', () => {
    const content = '# Heading 1\n## Heading 2\n### Heading 3';
    const blocks = parseMarkdownToBlocks(content);
    expect(blocks).toHaveLength(3);
  });

  it('parses blockquotes and horizontal rules', () => {
    const content = '> This is a quote\n\n---\n\nRegular text';
    const blocks = parseMarkdownToBlocks(content);
    expect(blocks.length).toBeGreaterThanOrEqual(3);
  });

  it('parses fenced code blocks', () => {
    const content = '```typescript\nconst a = 1;\nconsole.log(a);\n```';
    const blocks = parseMarkdownToBlocks(content);
    expect(blocks).toHaveLength(1);
  });

  it('parses unordered lists and checklist items', () => {
    const content = '- [x] Completed task\n- [ ] Pending task\n- Regular bullet';
    const blocks = parseMarkdownToBlocks(content);
    expect(blocks).toHaveLength(1); // One <ul> containing list items
  });

  it('parses tables properly', () => {
    const content = '| Name | Role |\n| --- | --- |\n| Alice | Admin |\n| Bob | User |';
    const blocks = parseMarkdownToBlocks(content);
    expect(blocks).toHaveLength(1); // One table wrapper
  });
});
