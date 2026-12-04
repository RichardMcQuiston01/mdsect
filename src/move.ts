import fs from 'node:fs';
import path from 'node:path';
import { renderDoc, type Doc } from './document.js';
import { readDoc, readText, writeText } from './files.js';
import { isLocalPath, mapLinks, relativeLink } from './links.js';
import {
  findSection,
  insertSections,
  splitSelector,
  type Placement,
} from './ops.js';
import {
  findSubsection,
  outline,
  shiftHeadings,
  trimBlankLines,
} from './outline.js';
import { fail, ok, type Result } from './result.js';

export interface MoveOptions extends Placement {
  /** Put the moved text inside this destination section, one heading level lower. */
  into?: string;
  /** Leave the heading behind with a link to the new location. */
  stub?: boolean;
  copy?: boolean;
  dryRun?: boolean;
}

export interface MoveReport {
  moved: string[];
  /** Files written, or that would be written on a dry run. */
  written: string[];
  warnings: string[];
}

interface Item {
  heading: string;
  /** Text under the heading, with headings already at section level. */
  body: string;
  /** Index of the section it came from. */
  section: number;
  /** For a subsection: its lines inside the parent section body. */
  range?: { start: number; end: number };
  /** Anchors of the heading and everything under it, before the move. */
  oldSlugs: string[];
}

const stubMark = (k: number): string => `@@STUB-${k}@@`;

function pickItems(doc: Doc, queries: string[]): Result<Item[]> {
  const heads = outline(doc);
  const items: Item[] = [];
  const seen = new Set<string>();
  for (const query of queries) {
    const [parent, child] = splitSelector(query);
    const found = findSection(doc, parent);
    if (!found.ok) return found;
    const section = doc.sections[found.value];
    const key = `${found.value}:${child ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (child === undefined) {
      items.push({
        heading: section.heading,
        body: section.body,
        section: found.value,
        oldSlugs: heads
          .filter((h) => h.section === found.value)
          .map((h) => h.slug),
      });
      continue;
    }
    const range = findSubsection(section.body, child);
    if (!range)
      return fail(`No "### ${child}" subsection in "${section.heading}".`);
    const lines = shiftHeadings(
      section.body.split('\n').slice(range.start, range.end).join('\n'),
      -1
    ).split('\n');
    items.push({
      heading: (/^## (.+)$/.exec(lines[0]) as RegExpExecArray)[1].trim(),
      body: trimBlankLines(lines.slice(1).join('\n')),
      section: found.value,
      range,
      oldSlugs: heads
        .filter(
          (h) =>
            h.section === found.value &&
            h.line >= range.start &&
            h.line < range.end
        )
        .map((h) => h.slug),
    });
  }
  const whole = new Set(items.filter((i) => !i.range).map((i) => i.section));
  if (items.some((i) => i.range && whole.has(i.section))) {
    return fail(
      'A section and one of its subsections were both selected. Pick one of them.'
    );
  }
  return ok(items);
}

/**
 * Moves (or copies) sections or subsections from one file to another, or reorders them
 * inside one file. A selector is a heading, or `Section > Subsection` for an H3.
 * Menus and Back to Top links are rebuilt, heading levels are adjusted, and anchor links
 * that pointed at the moved text are rewritten in both files and in sibling .md files.
 */
export function moveSections(
  srcArg: string,
  destArg: string,
  queries: string[],
  opts: MoveOptions
): Result<MoveReport> {
  const src = path.resolve(srcArg);
  const dest = path.resolve(destArg);
  const same = src === dest;
  if (same && opts.copy)
    return fail('--copy needs a different destination file.');
  if (opts.stub && (same || opts.copy))
    return fail(
      '--stub needs a different destination file and cannot be used with --copy.'
    );
  if (opts.into && (opts.after !== undefined || opts.before !== undefined)) {
    return fail(
      'Use --into alone. It adds the text at the end of that section.'
    );
  }

  const srcRead = readDoc(src);
  if (!srcRead.ok) return srcRead;
  const srcDoc = srcRead.value;
  let destDoc = srcDoc;
  if (!same) {
    const destRead = readDoc(dest);
    if (!destRead.ok) return destRead;
    destDoc = destRead.value;
  }

  const picked = pickItems(srcDoc, queries);
  if (!picked.ok) return picked;
  const items = picked.value;
  const srcSlugs = new Set(outline(srcDoc).map((h) => h.slug));
  const report: MoveReport = {
    moved: items.map((i) => i.heading),
    written: [],
    warnings: [],
  };
  const removeFromSrc = !opts.copy;

  // Take the text out of the source. Subsections first, because section removal shifts indexes.
  if (removeFromSrc) {
    const bySection = new Map<number, Array<[Item, number]>>();
    items.forEach((item, k) => {
      if (item.range)
        bySection.set(item.section, [
          ...(bySection.get(item.section) ?? []),
          [item, k],
        ]);
    });
    for (const [index, group] of bySection) {
      const lines = srcDoc.sections[index].body.split('\n');
      for (const [item, k] of group.sort(
        (a, b) => (b[0].range?.start ?? 0) - (a[0].range?.start ?? 0)
      )) {
        const { start, end } = item.range as { start: number; end: number };
        lines.splice(start, end - start, ...(opts.stub ? [stubMark(k)] : []));
      }
      srcDoc.sections[index].body = trimBlankLines(lines.join('\n'));
    }
    const gone = items
      .filter((i) => !i.range && !opts.stub)
      .map((i) => i.section);
    srcDoc.sections = srcDoc.sections.filter((_, i) => !gone.includes(i));
  }

  // Put it in the destination.
  const into = {
    section: -1,
    base: '',
    chunks: [] as string[],
    starts: [] as number[],
    counts: [] as number[],
  };
  let placedAt = -1;
  if (opts.into) {
    const target = findSection(destDoc, opts.into);
    if (!target.ok) return target;
    into.section = target.value;
    into.base = destDoc.sections[target.value].body;
    let lineCount = into.base === '' ? 0 : into.base.split('\n').length + 1;
    for (const item of items) {
      const chunk = trimBlankLines(
        `### ${item.heading}\n\n${shiftHeadings(item.body, 1)}`
      );
      into.chunks.push(chunk);
      into.starts.push(lineCount);
      into.counts.push(chunk.split('\n').length);
      lineCount += chunk.split('\n').length + 1;
    }
    destDoc.sections[target.value].body = [into.base, ...into.chunks]
      .filter(Boolean)
      .join('\n\n');
  } else {
    const placed = insertSections(
      destDoc,
      items.map(({ heading, body }) => ({ heading, body })),
      opts
    );
    if (!placed.ok) return placed;
    placedAt = placed.value;
  }

  const outputs = new Map<string, string>();

  if (!same) {
    // Match every moved anchor to its new anchor.
    const destHeads = outline(destDoc);
    const slugMap = new Map<string, string>();
    items.forEach((item, k) => {
      const heads = opts.into
        ? destHeads.filter(
            (h) =>
              h.section === into.section &&
              h.line >= into.starts[k] &&
              h.line < into.starts[k] + into.counts[k]
          )
        : destHeads.filter((h) => h.section === placedAt + k);
      if (heads.length === item.oldSlugs.length)
        item.oldSlugs.forEach((old, j) => slugMap.set(old, heads[j].slug));
      else
        report.warnings.push(
          `Could not match the anchors under "${item.heading}". Run mdsect check.`
        );
    });

    // Links inside the moved text.
    const rewriteMoved = (text: string): string =>
      mapLinks(text, (target, slug) => {
        if (target === '') {
          const newSlug = slugMap.get(slug);
          if (newSlug !== undefined) return `#${newSlug}`;
          return srcSlugs.has(slug)
            ? `${relativeLink(dest, src)}#${slug}`
            : undefined;
        }
        if (!isLocalPath(target)) return undefined;
        const abs = path.resolve(path.dirname(src), target);
        if (abs === dest) return `#${slug}`;
        if (abs === src) {
          const newSlug = slugMap.get(slug);
          return newSlug !== undefined
            ? `#${newSlug}`
            : `${relativeLink(dest, src)}#${slug}`;
        }
        const rel = relativeLink(dest, abs);
        return rel === target ? undefined : `${rel}#${slug}`;
      });
    if (opts.into) {
      destDoc.sections[into.section].body = [
        into.base,
        ...into.chunks.map(rewriteMoved),
      ]
        .filter(Boolean)
        .join('\n\n');
    } else {
      items.forEach((_, k) => {
        const section = destDoc.sections[placedAt + k];
        section.body = rewriteMoved(section.body);
      });
    }
    if (path.dirname(src) !== path.dirname(dest)) {
      report.warnings.push(
        'The files are in different folders. Links without a #anchor in the moved text were not rewritten.'
      );
    }

    if (removeFromSrc) {
      // A stub keeps the heading's own anchor alive, so links to it stay as they are.
      const fixMap = new Map(slugMap);
      if (opts.stub) for (const item of items) fixMap.delete(item.oldSlugs[0]);

      const movedLinkTo = (
        file: string,
        target: string,
        slug: string
      ): string | undefined => {
        const fromSrc =
          target === ''
            ? file === src
            : isLocalPath(target) &&
              path.resolve(path.dirname(file), target) === src;
        const newSlug = fixMap.get(slug);
        if (!fromSrc || newSlug === undefined) return undefined;
        return file === dest
          ? `#${newSlug}`
          : `${relativeLink(file, dest)}#${newSlug}`;
      };
      const fix = (file: string, text: string): string =>
        mapLinks(text, (t, s) => movedLinkTo(file, t, s));
      for (const [file, doc] of [
        [src, srcDoc],
        [dest, destDoc],
      ] as Array<[string, Doc]>) {
        for (const section of doc.sections)
          section.body = fix(file, section.body);
        doc.introBefore = fix(file, doc.introBefore);
        doc.introAfter = fix(file, doc.introAfter);
      }

      // Leave a heading with a link where the text used to be.
      if (opts.stub) {
        items.forEach((item, k) => {
          const newSlug = slugMap.get(item.oldSlugs[0]);
          const stub = `See [${item.heading}](${relativeLink(src, dest)}#${newSlug}) for details.`;
          if (item.range) {
            for (const section of srcDoc.sections) {
              section.body = section.body.replace(
                stubMark(k),
                `### ${item.heading}\n\n${stub}`
              );
            }
          } else {
            const section = srcDoc.sections.find(
              (s) => s.heading === item.heading
            );
            if (section) section.body = stub;
          }
        });
      }

      // Sibling Markdown files that link to the moved text.
      for (const folder of new Set([path.dirname(src), path.dirname(dest)])) {
        for (const name of fs.readdirSync(folder)) {
          const file = path.join(folder, name);
          if (
            !name.toLowerCase().endsWith('.md') ||
            file === src ||
            file === dest
          )
            continue;
          const text = readText(file);
          if (!text.ok) return text;
          const updated = mapLinks(text.value, (t, s) =>
            t === '' ? undefined : movedLinkTo(file, t, s)
          );
          if (updated !== text.value) outputs.set(file, updated);
        }
      }
    }
  }

  outputs.set(src, renderDoc(srcDoc));
  if (!same) outputs.set(dest, renderDoc(destDoc));

  for (const [file, text] of outputs) {
    if (!opts.dryRun) {
      const written = writeText(file, text);
      if (!written.ok) return written;
    }
    report.written.push(file);
  }
  return ok(report);
}
