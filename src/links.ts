import path from 'node:path';
import { uniqueSlugs } from './slug.js';

const linkRe = /\]\(([^)#\s]*)#([^)\s]+)\)/g;
const fenceRe = /^\s*(```|~~~)/;
const headingRe = /^#{1,6} (.+?)\s*#*\s*$/;

export function isLocalPath(target: string): boolean {
  return !/^[a-z][a-z0-9+.-]*:/i.test(target) && !target.startsWith('//');
}

/** Link text like `./FEATURES.md` from one file to another, using forward slashes. */
export function relativeLink(fromFile: string, toFile: string): string {
  const rel = path
    .relative(path.dirname(fromFile), toFile)
    .split(path.sep)
    .join('/');
  return rel.startsWith('.') ? rel : `./${rel}`;
}

/**
 * Rewrites `](target#slug)` links outside code fences.
 * `rewrite` returns the new `target#slug`, or undefined to leave the link alone.
 */
export function mapLinks(
  text: string,
  rewrite: (target: string, slug: string) => string | undefined
): string {
  let inFence = false;
  return text
    .split('\n')
    .map((line) => {
      if (fenceRe.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return line.replace(linkRe, (match, target: string, slug: string) => {
        const replacement = rewrite(target, slug);
        return replacement === undefined ? match : `](${replacement})`;
      });
    })
    .join('\n');
}

export interface FoundLink {
  line: number;
  target: string;
  slug: string;
}

export function findLinks(text: string): FoundLink[] {
  const found: FoundLink[] = [];
  let inFence = false;
  text.split('\n').forEach((line, i) => {
    if (fenceRe.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    for (const match of line.matchAll(linkRe)) {
      found.push({ line: i + 1, target: match[1], slug: match[2] });
    }
  });
  return found;
}

/** Anchors for every heading (any level) outside code fences. */
export function headingSlugs(text: string): Set<string> {
  const headings: string[] = [];
  let inFence = false;
  for (const line of text.split('\n')) {
    if (fenceRe.test(line)) {
      inFence = !inFence;
      continue;
    }
    const match = inFence ? null : headingRe.exec(line);
    if (match) headings.push(match[1]);
  }
  return new Set(uniqueSlugs(headings));
}
