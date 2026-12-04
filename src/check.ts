import fs from 'node:fs';
import path from 'node:path';
import { parseDoc, renderDoc } from './document.js';
import { readText } from './files.js';
import { findLinks, headingSlugs, isLocalPath } from './links.js';
import { ok, type Result } from './result.js';

const fileLinkRe = /!?\[[^\]]*\]\(\s*<?([^)\s>#]+)>?(?:\s+"[^"]*")?\)/g;
const htmlLinkRe = /\b(?:src|href)="([^"#]+)"/g;

/** Local files that links and images point at, outside code fences, with their line. */
function findFileLinks(text: string): Array<{ line: number; target: string }> {
  const found: Array<{ line: number; target: string }> = [];
  let inFence = false;
  text.split('\n').forEach((line, i) => {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    for (const re of [fileLinkRe, htmlLinkRe]) {
      for (const match of line.matchAll(re))
        found.push({ line: i + 1, target: match[1] });
    }
  });
  return found;
}

/** Problems found in one file. An empty list means the file is clean. */
export function checkFile(file: string): Result<string[]> {
  const text = readText(file);
  if (!text.ok) return text;
  const problems: string[] = [];

  const doc = parseDoc(text.value);
  if (!doc.ok) return ok([doc.error]);
  if (renderDoc(doc.value) !== text.value) {
    problems.push(
      'Top menu, Back to Top links, or footer differ from the standard layout. Run `mdsect sync`.'
    );
  }

  const own = headingSlugs(text.value.replace(/\r\n/g, '\n'));
  const cache = new Map<string, Set<string> | null>();
  const slugsOf = (target: string): Set<string> | null => {
    if (!cache.has(target)) {
      const content = fs.existsSync(target) ? readText(target) : null;
      cache.set(
        target,
        content?.ok ? headingSlugs(content.value.replace(/\r\n/g, '\n')) : null
      );
    }
    return cache.get(target) ?? null;
  };

  for (const link of findLinks(text.value.replace(/\r\n/g, '\n'))) {
    if (link.target === '') {
      if (!own.has(link.slug))
        problems.push(`Line ${link.line}: no heading for #${link.slug}.`);
      continue;
    }
    if (!isLocalPath(link.target) || !link.target.toLowerCase().endsWith('.md'))
      continue;
    const target = path.resolve(path.dirname(file), link.target);
    const slugs = slugsOf(target);
    if (slugs === null)
      problems.push(`Line ${link.line}: ${link.target} not found.`);
    else if (!slugs.has(link.slug))
      problems.push(
        `Line ${link.line}: no heading for #${link.slug} in ${link.target}.`
      );
  }

  const folder = path.dirname(file);
  for (const link of findFileLinks(text.value.replace(/\r\n/g, '\n'))) {
    if (!isLocalPath(link.target) || link.target.startsWith('/')) continue;
    let decoded = link.target;
    try {
      decoded = decodeURIComponent(link.target);
    } catch {
      // Keep the raw text when it is not valid percent-encoding.
    }
    if (!fs.existsSync(path.resolve(folder, decoded)))
      problems.push(`Line ${link.line}: ${link.target} not found.`);
  }
  return ok(problems);
}
