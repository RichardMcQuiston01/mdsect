import type { Doc } from './document.js';
import { uniqueSlugs } from './slug.js';

const fenceRe = /^\s*(```|~~~)/;
const headRe = /^(#{1,6}) (.+?)\s*#*\s*$/;

export interface ScannedHeading {
  level: number;
  text: string;
  /** Line index inside the scanned text. */
  line: number;
}

export interface HeadingInfo {
  text: string;
  level: number;
  /** GitHub anchor, unique across the whole document. */
  slug: string;
  /** Section index, -1 for the contents heading, -2 for the title. */
  section: number;
  /** Line index inside the section body, or -1 for the heading line itself. */
  line: number;
}

/** Headings in a block of text, outside code fences. */
export function scanHeadings(text: string): ScannedHeading[] {
  const found: ScannedHeading[] = [];
  let inFence = false;
  text.split('\n').forEach((line, i) => {
    if (fenceRe.test(line)) {
      inFence = !inFence;
      return;
    }
    const match = inFence ? null : headRe.exec(line);
    if (match) found.push({ level: match[1].length, text: match[2], line: i });
  });
  return found;
}

/** Every heading in page order, with the anchor GitHub gives it. */
export function outline(doc: Doc): HeadingInfo[] {
  const raw: Array<Omit<HeadingInfo, 'slug'>> = [
    { text: doc.title, level: 1, section: -2, line: -1 },
  ];
  if (doc.toc !== null)
    raw.push({ text: doc.toc, level: 2, section: -1, line: -1 });
  doc.sections.forEach((section, i) => {
    raw.push({ text: section.heading, level: 2, section: i, line: -1 });
    for (const h of scanHeadings(section.body))
      raw.push({ text: h.text, level: h.level, section: i, line: h.line });
  });
  const slugs = uniqueSlugs(raw.map((r) => r.text));
  return raw.map((r, i) => ({ ...r, slug: slugs[i] }));
}

/** Lines `[start, end)` of the level-3 subsection with this heading text, or undefined. */
export function findSubsection(
  body: string,
  text: string
): { start: number; end: number } | undefined {
  const heads = scanHeadings(body);
  const at = heads.findIndex(
    (h) => h.level === 3 && h.text.toLowerCase() === text.trim().toLowerCase()
  );
  if (at < 0) return undefined;
  const next = heads.slice(at + 1).find((h) => h.level <= 3);
  return {
    start: heads[at].line,
    end: next ? next.line : body.split('\n').length,
  };
}

/** Moves every heading outside code fences by `delta` levels (kept between 1 and 6). */
export function shiftHeadings(text: string, delta: number): string {
  let inFence = false;
  return text
    .split('\n')
    .map((line) => {
      if (fenceRe.test(line)) {
        inFence = !inFence;
        return line;
      }
      const match = inFence ? null : headRe.exec(line);
      if (!match) return line;
      const level = Math.min(6, Math.max(1, match[1].length + delta));
      return `${'#'.repeat(level)} ${match[2]}`;
    })
    .join('\n');
}

export function trimBlankLines(text: string): string {
  return text.replace(/^(?:[ \t]*\n)+/, '').replace(/(?:\n[ \t]*)+$/, '');
}
