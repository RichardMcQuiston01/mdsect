import { fail, ok, type Result } from './result.js';
import { outline, trimBlankLines } from './outline.js';

export interface Section {
  heading: string;
  /** Section text without its heading and without the Back to Top line. */
  body: string;
}

export interface Doc {
  /** Anything above the `# Title` line (usually empty). */
  lead: string;
  title: string;
  /** Heading text of a `## Table of Contents` section that holds the menu (README style), or null. */
  toc: string | null;
  /** Link target of the Back to <label> links, such as `./README.md`, or null. */
  backTarget: string | null;
  backLabel: string;
  /** Text between the back link and the top menu. */
  introBefore: string;
  /** Text between the top menu and the first section (inside the contents section in README style). */
  introAfter: string;
  sections: Section[];
  eol: '\n' | '\r\n';
}

const backRe = /^\[Back to (?!Top\])(.+?)\]\((.+?)\)\s*$/;
const topRe = /^\[Back to Top\]\(#.*\)\s*$/i;
const navRe = /^\|(?:\s*\[[^\]]+\]\(#[^)]+\)\s*\|)+\s*$/;
const fenceRe = /^\s*(```|~~~)/;
const h1Re = /^# (.+?)\s*#*\s*$/;
const h2Re = /^## (.+?)\s*#*\s*$/;

/** Indexes of lines matching `re` that are not inside a code fence. */
export function headingIndexes(lines: string[], re: RegExp): number[] {
  const found: number[] = [];
  let inFence = false;
  lines.forEach((line, i) => {
    if (fenceRe.test(line)) {
      inFence = !inFence;
    } else if (!inFence && re.test(line)) {
      found.push(i);
    }
  });
  return found;
}

/** True when text has a top-level `## ` heading outside code fences. */
export function hasSectionHeading(text: string): boolean {
  return headingIndexes(text.split('\n'), h2Re).length > 0;
}

export function parseDoc(text: string): Result<Doc> {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.replace(/\r\n/g, '\n').split('\n');

  const titleIdx = headingIndexes(lines, h1Re)[0];
  if (titleIdx === undefined) {
    return fail('No "# Title" heading found.');
  }
  const title = (h1Re.exec(lines[titleIdx]) as RegExpExecArray)[1];

  // Footer: `---`, blank line, `[Back to X](target)` at the very end.
  let end = lines.length;
  while (end > 0 && lines[end - 1].trim() === '') end--;
  let footerBack: RegExpExecArray | null = null;
  if (end - 1 > titleIdx) {
    const match = backRe.exec(lines[end - 1]);
    let rule = end - 2;
    while (rule > titleIdx && lines[rule].trim() === '') rule--;
    if (match && rule > titleIdx && lines[rule].trim() === '---') {
      footerBack = match;
      end = rule;
    }
  }

  const sectionIdx = headingIndexes(lines, h2Re).filter(
    (i) => i > titleIdx && i < end
  );
  const preambleEnd = sectionIdx[0] ?? end;
  const preamble = lines.slice(titleIdx + 1, preambleEnd);

  const navAt = preamble.findIndex((line) => navRe.test(line));
  const backAt = preamble.findIndex((line) => backRe.test(line));
  const headerBack = backAt >= 0 ? backRe.exec(preamble[backAt]) : null;
  const back = headerBack ?? footerBack;

  const keep = (from: number, to: number): string =>
    trimBlankLines(
      preamble
        .slice(from, to)
        .filter((_, i) => from + i !== backAt)
        .join('\n')
    );
  const introBefore = keep(0, navAt >= 0 ? navAt : preamble.length);
  const introAfter = navAt >= 0 ? keep(navAt + 1, preamble.length) : '';

  const allSections: Section[] = sectionIdx.map((start, n) => {
    const stop = sectionIdx[n + 1] ?? end;
    let body = trimBlankLines(lines.slice(start + 1, stop).join('\n'));
    const bodyLines = body.split('\n');
    if (topRe.test(bodyLines[bodyLines.length - 1])) {
      bodyLines.pop();
      body = trimBlankLines(bodyLines.join('\n'));
    }
    return { heading: (h2Re.exec(lines[start]) as RegExpExecArray)[1], body };
  });

  // README style: the first section is `## Table of Contents` and holds the menu.
  const first = allSections[0];
  const hasToc =
    first !== undefined && /^table of contents$/i.test(first.heading);
  const sections = hasToc ? allSections.slice(1) : allSections;
  let tocText = '';
  if (hasToc) {
    const tocLines = first.body.split('\n');
    const tocNav = tocLines.findIndex((line) => navRe.test(line));
    tocText = trimBlankLines(
      tocLines.filter((_, i) => i !== tocNav).join('\n')
    );
  }

  return ok({
    lead: trimBlankLines(lines.slice(0, titleIdx).join('\n')),
    title,
    toc: hasToc ? first.heading : null,
    backTarget: back ? back[2] : null,
    backLabel: back ? back[1] : 'README',
    introBefore,
    introAfter: hasToc ? tocText : introAfter,
    sections,
    eol,
  });
}

const row = (cells: string[]): string => `| ${cells.join(' | ')} |`;

/** Rebuilds the optional row of H3 links under an H2 (six or more subsections). */
function syncSubNav(body: string, cells: string[]): string {
  const lines = body.split('\n');
  const rest = navRe.test(lines[0])
    ? trimBlankLines(lines.slice(1).join('\n'))
    : body;
  if (cells.length < 6) return rest;
  return rest === '' ? row(cells) : `${row(cells)}\n\n${rest}`;
}

/** Canonical text: menus and Back to Top links always match the headings. */
export function renderDoc(doc: Doc): string {
  const heads = outline(doc);
  const link = (h: { text: string; slug: string }): string =>
    `[${h.text}](#${h.slug})`;
  const navCells = heads
    .filter((h) => h.section >= 0 && h.level === 2)
    .map(link);
  const back = doc.backTarget
    ? `[Back to ${doc.backLabel}](${doc.backTarget})`
    : null;
  const top = `[Back to Top](#${heads[doc.toc !== null ? 1 : 0].slug})`;
  const out: string[] = [];

  if (doc.lead) out.push(doc.lead, '');
  out.push(`# ${doc.title}`, '');
  if (back) out.push(back, '');
  if (doc.introBefore) out.push(doc.introBefore, '');
  if (doc.toc !== null) out.push(`## ${doc.toc}`, '');
  if (doc.sections.length > 0) out.push(row(navCells), '');
  if (doc.introAfter) out.push(doc.introAfter, '');
  doc.sections.forEach((section, i) => {
    const subs = heads
      .filter((h) => h.section === i && h.level === 3)
      .map(link);
    const body = syncSubNav(section.body, subs);
    out.push(`## ${section.heading}`, '');
    if (body) out.push(body, '');
    out.push(top, '');
  });
  if (back && doc.sections.length > 0) out.push('---', '', back);

  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out.join('\n').replace(/\n/g, doc.eol) + doc.eol;
}
