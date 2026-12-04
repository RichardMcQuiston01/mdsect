#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { checkFile } from './check.js';
import { renderDoc, type Doc } from './document.js';
import { readDoc, readText, writeText } from './files.js';
import { gradeMarkdown } from './grade.js';
import { moveSections } from './move.js';
import { addSection, removeSections, restyle, setBody } from './ops.js';
import { outline } from './outline.js';
import { fail, ok, type Result } from './result.js';
import { readmeTemplate } from './templates.js';

const help = `mdsect - Markdown docs with a top menu, Back to Top links, and a Back to README footer

Usage:
  mdsect new <file> [--title T] [--toc | --template readme] [--back ./README.md | --no-back]
                    [--back-label README] [--force]
  mdsect add <file> <heading> [--body TEXT | --body-file PATH | --body -] [--after H | --before H]
  mdsect set <file> <heading> [--body TEXT | --body-file PATH | --body -]
  mdsect remove <file> <heading...>
  mdsect move <src> <dest> <selector...> [--after H | --before H | --into H] [--stub] [--copy]
  mdsect restyle <file...> [--back ./README.md] [--back-label README] [--toc]
  mdsect sync <file...>
  mdsect check <file...>
  mdsect grade <file...> [--max 8]
  mdsect list <file>

Every command accepts --json for machine-readable output. add, set, remove, move, restyle,
and sync accept --dry-run to show what would change without writing.

A <heading> is the section's heading text (any case) or its #anchor.
A <selector> is a heading, or "Section > Subsection" for a ### subsection.
Moving a subsection to another file makes it a ## section there. --into does the reverse:
it adds the moved text inside a destination section, one heading level lower.
--stub leaves the heading behind with a link to the new location.
README style: a first "## Table of Contents" section holds the menu, and Back to Top
points at it. It is on by default for README.md and available with --toc. Existing files
are detected.
`;

interface Out {
  text: string;
  data: Record<string, unknown>;
  code?: number;
}

const common = { 'dry-run': { type: 'boolean' } } as const;
const bodyOptions = {
  body: { type: 'string' },
  'body-file': { type: 'string' },
} as const;

function titleFromFile(file: string): string {
  return path
    .basename(file, path.extname(file))
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

function save(file: string, doc: Doc, dryRun: boolean): Result<void> {
  return dryRun ? ok(undefined) : writeText(file, renderDoc(doc));
}

function readBody(
  body: string | undefined,
  bodyFile: string | undefined
): Result<string> {
  if (body !== undefined && bodyFile !== undefined)
    return fail('Use only one of --body and --body-file.');
  if (bodyFile !== undefined) return readText(bodyFile);
  if (body === '-') {
    try {
      return ok(fs.readFileSync(0, 'utf8'));
    } catch (err) {
      return fail(`Cannot read stdin: ${(err as Error).message}`);
    }
  }
  return ok(body ?? '');
}

function backOption(values: {
  back?: string;
  'back-label'?: string;
}): { target: string; label: string } | undefined {
  if (values.back === undefined) return undefined;
  const target = values.back.startsWith('.') ? values.back : `./${values.back}`;
  return {
    target,
    label: values['back-label'] ?? path.basename(target, path.extname(target)),
  };
}

function runNew(args: string[]): Result<Out> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      title: { type: 'string' },
      back: { type: 'string' },
      'back-label': { type: 'string' },
      'no-back': { type: 'boolean' },
      toc: { type: 'boolean' },
      template: { type: 'string' },
      author: { type: 'string' },
      email: { type: 'string' },
      website: { type: 'string' },
      license: { type: 'string' },
      force: { type: 'boolean' },
    },
  });
  const [file] = positionals;
  if (!file || positionals.length > 1)
    return fail('Usage: mdsect new <file> [options]');
  if (fs.existsSync(file) && !values.force)
    return fail(`${file} already exists. Use --force to overwrite it.`);
  if (values.template !== undefined && values.template !== 'readme')
    return fail('The only template is "readme".');

  const eol = os.EOL === '\r\n' ? '\r\n' : '\n';
  const title = values.title ?? titleFromFile(file);
  let doc: Doc;
  if (values.template === 'readme') {
    doc = readmeTemplate({
      title,
      authorName: values.author ?? 'Richard McQuiston',
      authorEmail: values.email ?? 'richard.mcquiston01@gmail.com',
      website: values.website ?? 'https://richardmcquiston.com/',
      license: values.license ?? 'Apache 2',
      year: new Date().getFullYear(),
      eol,
    });
  } else {
    const isReadme = path.basename(file).toLowerCase() === 'readme.md';
    const back =
      backOption(values) ??
      (isReadme || values['no-back']
        ? undefined
        : { target: './README.md', label: 'README' });
    doc = {
      lead: '',
      title,
      toc: values.toc || isReadme ? 'Table of Contents' : null,
      backTarget: values['no-back'] || !back ? null : back.target,
      backLabel: back?.label ?? 'README',
      introBefore: '',
      introAfter: '',
      sections: [],
      eol,
    };
  }
  const saved = writeText(file, renderDoc(doc));
  return saved.ok ? ok({ text: `Created ${file}`, data: { file } }) : saved;
}

function runAdd(args: string[]): Result<Out> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      ...common,
      ...bodyOptions,
      after: { type: 'string' },
      before: { type: 'string' },
    },
  });
  const [file, heading] = positionals;
  if (!file || !heading || positionals.length > 2)
    return fail('Usage: mdsect add <file> <heading> [options]');

  const doc = readDoc(file);
  if (!doc.ok) return doc;
  const body = readBody(values.body, values['body-file']);
  if (!body.ok) return body;
  const added = addSection(doc.value, heading, body.value, {
    after: values.after,
    before: values.before,
  });
  if (!added.ok) return added;
  const saved = save(file, doc.value, Boolean(values['dry-run']));
  if (!saved.ok) return saved;
  const name = doc.value.sections[added.value].heading;
  const verb = values['dry-run'] ? 'Would add' : 'Added';
  return ok({
    text: `${verb} "${name}" to ${file} (section ${added.value + 1} of ${doc.value.sections.length}). Top menu updated.`,
    data: {
      file,
      heading: name,
      position: added.value + 1,
      sections: doc.value.sections.length,
    },
  });
}

function runSet(args: string[]): Result<Out> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { ...common, ...bodyOptions },
  });
  const [file, heading] = positionals;
  if (!file || !heading || positionals.length > 2)
    return fail('Usage: mdsect set <file> <heading> [options]');

  const doc = readDoc(file);
  if (!doc.ok) return doc;
  const body = readBody(values.body, values['body-file']);
  if (!body.ok) return body;
  const set = setBody(doc.value, heading, body.value);
  if (!set.ok) return set;
  const saved = save(file, doc.value, Boolean(values['dry-run']));
  if (!saved.ok) return saved;
  const name = doc.value.sections[set.value].heading;
  return ok({
    text: `${values['dry-run'] ? 'Would replace' : 'Replaced'} the text of "${name}" in ${file}.`,
    data: { file, heading: name },
  });
}

function runRemove(args: string[]): Result<Out> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: common,
  });
  const [file, ...headings] = positionals;
  if (!file || headings.length === 0)
    return fail('Usage: mdsect remove <file> <heading...>');

  const doc = readDoc(file);
  if (!doc.ok) return doc;
  const removed = removeSections(doc.value, headings);
  if (!removed.ok) return removed;
  const saved = save(file, doc.value, Boolean(values['dry-run']));
  if (!saved.ok) return saved;
  const names = removed.value.map((s) => s.heading);
  const verb = values['dry-run'] ? 'Would remove' : 'Removed';
  return ok({
    text: `${verb} ${names.map((n) => `"${n}"`).join(', ')} from ${file}. Top menu updated.`,
    data: { file, removed: names },
  });
}

function runMove(args: string[]): Result<Out> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      ...common,
      after: { type: 'string' },
      before: { type: 'string' },
      into: { type: 'string' },
      stub: { type: 'boolean' },
      copy: { type: 'boolean' },
    },
  });
  const [src, dest, ...selectors] = positionals;
  if (!src || !dest || selectors.length === 0)
    return fail('Usage: mdsect move <src> <dest> <selector...> [options]');

  const dryRun = Boolean(values['dry-run']);
  const result = moveSections(src, dest, selectors, {
    after: values.after,
    before: values.before,
    into: values.into,
    stub: Boolean(values.stub),
    copy: Boolean(values.copy),
    dryRun,
  });
  if (!result.ok) return result;

  const { moved, written, warnings } = result.value;
  const verb = values.copy
    ? dryRun
      ? 'Would copy'
      : 'Copied'
    : dryRun
      ? 'Would move'
      : 'Moved';
  const files = written.map((f) => path.relative(process.cwd(), f) || f);
  const lines = [
    `${verb} ${moved.map((h) => `"${h}"`).join(', ')} from ${src} to ${dest}.`,
  ];
  lines.push(`${dryRun ? 'Would update' : 'Updated'}: ${files.join(', ')}`);
  for (const warning of warnings) lines.push(`Warning: ${warning}`);
  return ok({
    text: lines.join('\n'),
    data: { moved, updated: files, warnings, dryRun },
  });
}

function rebuild(args: string[], restyled: boolean): Result<Out> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: restyled
      ? {
          ...common,
          back: { type: 'string' },
          'back-label': { type: 'string' },
          toc: { type: 'boolean' },
        }
      : common,
  });
  if (positionals.length === 0)
    return fail(`Usage: mdsect ${restyled ? 'restyle' : 'sync'} <file...>`);

  const rows: Array<{ file: string; changed: boolean }> = [];
  for (const file of positionals) {
    const text = readText(file);
    if (!text.ok) return text;
    const doc = readDoc(file);
    if (!doc.ok) return doc;
    if (restyled) {
      const options = {
        back: backOption(values as { back?: string; 'back-label'?: string }),
        toc: Boolean((values as { toc?: boolean }).toc),
      };
      restyle(doc.value, options);
    }
    const canonical = renderDoc(doc.value);
    const changed = canonical !== text.value;
    if (changed && !values['dry-run']) {
      const saved = writeText(file, canonical);
      if (!saved.ok) return saved;
    }
    rows.push({ file, changed });
  }
  const done = restyled ? 'restyled' : 'updated';
  const text = rows
    .map(
      (r) =>
        `${r.file}: ${r.changed ? (values['dry-run'] ? `would be ${done}` : done) : 'already in sync'}`
    )
    .join('\n');
  return ok({
    text,
    data: { files: rows, dryRun: Boolean(values['dry-run']) },
  });
}

function runList(args: string[]): Result<Out> {
  const { positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {},
  });
  const [file] = positionals;
  if (!file || positionals.length > 1) return fail('Usage: mdsect list <file>');

  const docRead = readDoc(file);
  if (!docRead.ok) return docRead;
  const doc = docRead.value;
  const heads = outline(doc);
  const sections = doc.sections.map((s, i) => ({
    heading: s.heading,
    slug: heads.find((h) => h.section === i && h.level === 2)?.slug ?? '',
    lines: s.body === '' ? 0 : s.body.split('\n').length,
    subsections: heads
      .filter((h) => h.section === i && h.level === 3)
      .map((h) => ({ heading: h.text, slug: h.slug })),
  }));
  const rows = sections.flatMap((s, i) => [
    `${String(i + 1).padStart(2)}. ${s.heading}  (#${s.slug})`,
    ...s.subsections.map((sub) => `      - ${sub.heading}  (#${sub.slug})`),
  ]);
  return ok({
    text: [`# ${doc.title}`, ...rows].join('\n'),
    data: {
      file,
      title: doc.title,
      toc: doc.toc,
      back: doc.backTarget,
      sections,
    },
  });
}

function runCheck(args: string[]): Result<Out> {
  const { positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {},
  });
  if (positionals.length === 0) return fail('Usage: mdsect check <file...>');

  const lines: string[] = [];
  const files: Array<{ file: string; problems: string[] }> = [];
  for (const file of positionals) {
    const problems = checkFile(file);
    const list = problems.ok ? problems.value : [problems.error];
    files.push({ file, problems: list });
    if (list.length === 0) lines.push(`${file}: ok`);
    else lines.push(`${file}:`, ...list.map((p) => `  - ${p}`));
  }
  return ok({
    text: lines.join('\n'),
    data: { files },
    code: files.some((f) => f.problems.length > 0) ? 1 : 0,
  });
}

function runGrade(args: string[]): Result<Out> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: { max: { type: 'string' } },
  });
  if (positionals.length === 0)
    return fail('Usage: mdsect grade <file...> [--max 8]');
  const max = Number(values.max ?? '8');
  if (Number.isNaN(max)) return fail('--max must be a number.');

  const lines: string[] = [];
  const files: Array<{
    file: string;
    pass: boolean;
    grade: number;
    words: number;
    sentences: number;
    longest: Array<{ words: number; text: string }>;
  }> = [];
  for (const file of positionals) {
    const text = readText(file);
    if (!text.ok) return text;
    const result = gradeMarkdown(text.value);
    const pass = result.grade <= max;
    files.push({ file, pass, ...result });
    lines.push(
      `${file}: grade ${result.grade.toFixed(1)} (${pass ? 'ok' : `over ${max}`}), ${result.words} words, ${result.sentences} sentences`
    );
    if (!pass)
      for (const s of result.longest)
        lines.push(`  - ${s.words} words: ${s.text}`);
  }
  return ok({
    text: lines.join('\n'),
    data: { max, files },
    code: files.every((f) => f.pass) ? 0 : 1,
  });
}

export function main(argv: string[]): number {
  const [command, ...rest] = argv;
  const wantsHelp = rest.includes('--help') || rest.includes('-h');
  if (
    !command ||
    command === 'help' ||
    command === '--help' ||
    command === '-h' ||
    wantsHelp
  ) {
    console.log(help);
    return command ? 0 : 1;
  }

  const json = rest.includes('--json');
  const args = rest.filter((a) => a !== '--json');
  const commands: Record<string, (args: string[]) => Result<Out>> = {
    new: runNew,
    add: runAdd,
    set: runSet,
    remove: runRemove,
    move: runMove,
    restyle: (a) => rebuild(a, true),
    sync: (a) => rebuild(a, false),
    check: runCheck,
    grade: runGrade,
    list: runList,
  };
  const run = commands[command];
  if (!run) {
    console.error(`Unknown command "${command}". Run mdsect --help.`);
    return 1;
  }

  let result: Result<Out>;
  try {
    result = run(args);
  } catch (err) {
    result = fail((err as Error).message);
  }
  if (!result.ok) {
    if (json) console.log(JSON.stringify({ ok: false, error: result.error }));
    else console.error(`Error: ${result.error}`);
    return 1;
  }
  console.log(
    json
      ? JSON.stringify({ ok: true, ...result.value.data }, null, 2)
      : result.value.text
  );
  return result.value.code ?? 0;
}

if (
  process.argv[1] &&
  fs.realpathSync(process.argv[1]) ===
    fs.realpathSync(fileURLToPath(import.meta.url))
) {
  process.exitCode = main(process.argv.slice(2));
}
