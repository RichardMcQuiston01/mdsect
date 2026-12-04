import { hasSectionHeading, type Doc, type Section } from './document.js';
import { scanHeadings } from './outline.js';
import { fail, ok, type Result } from './result.js';
import { slugify, uniqueSlugs } from './slug.js';

export interface Placement {
  after?: string;
  before?: string;
}

/** Finds a section by heading text (any case) or by its anchor slug. */
export function findSection(doc: Doc, query: string): Result<number> {
  const wanted = query.trim().toLowerCase();
  const byHeading = doc.sections.findIndex(
    (s) => s.heading.toLowerCase() === wanted
  );
  if (byHeading >= 0) return ok(byHeading);

  const slug = wanted.replace(/^#+/, '');
  const bySlug = uniqueSlugs(doc.sections.map((s) => s.heading)).indexOf(slug);
  if (bySlug >= 0) return ok(bySlug);

  const known = doc.sections.map((s) => `"${s.heading}"`).join(', ') || 'none';
  return fail(`No section matches "${query}". Sections: ${known}.`);
}

/** Cleans pasted section text: LF endings, no outer blank lines, no Back to Top line. */
export function normalizeBody(raw: string): Result<string> {
  const lines = raw.replace(/\r\n/g, '\n').trim().split('\n');
  if (/^\[Back to Top\]\(#.*\)\s*$/.test(lines[lines.length - 1] ?? ''))
    lines.pop();
  const body = lines.join('\n').trim();
  if (hasSectionHeading(body)) {
    return fail(
      'The body contains a "## " heading. Use "###" inside a section, or add sections one at a time.'
    );
  }
  return ok(body);
}

function insertionIndex(doc: Doc, placement: Placement): Result<number> {
  if (placement.after !== undefined && placement.before !== undefined) {
    return fail('Use only one of --after and --before.');
  }
  const anchor = placement.after ?? placement.before;
  if (anchor === undefined) return ok(doc.sections.length);
  const found = findSection(doc, anchor);
  if (!found.ok) return found;
  return ok(placement.after !== undefined ? found.value + 1 : found.value);
}

/** Inserts sections in order. Fails without changing the doc on a duplicate heading. */
export function insertSections(
  doc: Doc,
  sections: Section[],
  placement: Placement
): Result<number> {
  const index = insertionIndex(doc, placement);
  if (!index.ok) return index;

  const taken = new Set(doc.sections.map((s) => s.heading.toLowerCase()));
  for (const section of sections) {
    const key = section.heading.toLowerCase();
    if (taken.has(key))
      return fail(`A section named "${section.heading}" already exists.`);
    taken.add(key);
  }
  doc.sections.splice(index.value, 0, ...sections);
  return ok(index.value);
}

export function addSection(
  doc: Doc,
  heading: string,
  rawBody: string,
  placement: Placement
): Result<number> {
  const clean = heading.trim().replace(/^#+\s*/, '');
  if (clean === '' || slugify(clean) === '')
    return fail('The heading needs at least one letter or number.');
  const body = normalizeBody(rawBody);
  if (!body.ok) return body;
  return insertSections(doc, [{ heading: clean, body: body.value }], placement);
}

/** Removes the matched sections and returns them in the order given. */
export function removeSections(doc: Doc, queries: string[]): Result<Section[]> {
  const indexes: number[] = [];
  for (const query of queries) {
    const found = findSection(doc, query);
    if (!found.ok) return found;
    if (!indexes.includes(found.value)) indexes.push(found.value);
  }
  const removed = indexes.map((i) => doc.sections[i]);
  doc.sections = doc.sections.filter((_, i) => !indexes.includes(i));
  return ok(removed);
}

/** Splits "Parent > Child" into its two parts. A plain heading has no child. */
export function splitSelector(query: string): [string, string | undefined] {
  const at = query.indexOf('>');
  if (at < 0) return [query.trim(), undefined];
  return [query.slice(0, at).trim(), query.slice(at + 1).trim()];
}

/** Replaces the text of one section and keeps its heading. */
export function setBody(
  doc: Doc,
  query: string,
  rawBody: string
): Result<number> {
  const found = findSection(doc, query);
  if (!found.ok) return found;
  const body = normalizeBody(rawBody);
  if (!body.ok) return body;
  doc.sections[found.value].body = body.value;
  return ok(found.value);
}

export interface RestyleOptions {
  /** Link target for Back to <label>, such as `./README.md`. */
  back?: { target: string; label: string };
  /** Put the menu in a `## Table of Contents` section (README style). */
  toc?: boolean;
}

const oldBackRe =
  /^\[(?:Return|Go back|Back)(?: to)? (?!top\b)(.+?)\]\((.+?)\)\s*$/i;
const oldTopRe = /^\[(?:\u2191\s*)?(?:Back to|Return to) top\]\(#.*\)\s*$/i;
const fenceRe = /^\s*(```|~~~)/;

/** Drops old back and top links (outside code fences) from a block of text. */
function dropOldLinks(text: string, found: { back?: RegExpExecArray }): string {
  let inFence = false;
  const kept = text.split('\n').filter((line) => {
    if (fenceRe.test(line)) inFence = !inFence;
    if (inFence) return true;
    const back = oldBackRe.exec(line);
    if (back) {
      found.back ??= back;
      return false;
    }
    return !oldTopRe.test(line);
  });
  return kept.join('\n').trim();
}

/**
 * Brings an older doc into the standard layout. Removes old "Return to README" and
 * "Back to top" lines and a closing `---`; the menu and links come from the renderer.
 * Returns how many sections were touched.
 */
export function restyle(doc: Doc, options: RestyleOptions): number {
  const found: { back?: RegExpExecArray } = {};
  let touched = 0;
  const clean = (text: string): string => {
    const cleaned = dropOldLinks(text, found);
    if (cleaned !== text.trim()) touched++;
    return cleaned;
  };
  doc.introBefore = clean(doc.introBefore);
  doc.introAfter = clean(doc.introAfter);
  for (const section of doc.sections) section.body = clean(section.body);
  const last = doc.sections[doc.sections.length - 1];
  if (last) last.body = last.body.replace(/(?:^|\n)\s*---\s*$/, '').trim();

  if (options.back) {
    doc.backTarget = options.back.target;
    doc.backLabel = options.back.label;
  } else if (doc.backTarget === null && found.back) {
    doc.backLabel = found.back[1];
    doc.backTarget = found.back[2];
  }
  if (options.toc && doc.toc === null) doc.toc = 'Table of Contents';
  return touched;
}

/** Level-3 headings in a body, for callers that list subsections. */
export function subsectionHeadings(body: string): string[] {
  return scanHeadings(body)
    .filter((h) => h.level === 3)
    .map((h) => h.text);
}
