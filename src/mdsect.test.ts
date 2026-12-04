import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkFile } from './check.js';
import { main } from './cli.js';
import { gradeMarkdown } from './grade.js';
import { restyle, setBody } from './ops.js';
import { readmeTemplate } from './templates.js';
import { parseDoc, renderDoc } from './document.js';
import { moveSections } from './move.js';
import { addSection, removeSections } from './ops.js';
import { slugify, uniqueSlugs } from './slug.js';

const fixtures = fileURLToPath(new URL('../test/fixtures/', import.meta.url));
const fixtureNames = fs.readdirSync(fixtures).filter((n) => n.endsWith('.md'));

function tempCopy(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdsect-'));
  for (const name of fixtureNames)
    fs.copyFileSync(path.join(fixtures, name), path.join(dir, name));
  fs.writeFileSync(path.join(dir, 'README.md'), '# Readme\n');
  return dir;
}

function read(file: string): string {
  return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

function parse(text: string) {
  const result = parseDoc(text);
  assert.ok(result.ok, result.ok ? '' : result.error);
  return result.value;
}

test('slugify matches GitHub anchors', () => {
  assert.equal(slugify('Right-Click Menu'), 'right-click-menu');
  assert.equal(slugify('Errors From raylib-zig'), 'errors-from-raylib-zig');
  assert.equal(slugify('What `x` does?'), 'what-x-does');
  assert.deepEqual(uniqueSlugs(['A', 'A', 'A']), ['a', 'a-1', 'a-2']);
});

test('sample files round-trip byte for byte', () => {
  assert.ok(fixtureNames.length >= 5);
  for (const name of fixtureNames) {
    const text = fs.readFileSync(path.join(fixtures, name), 'utf8');
    assert.equal(renderDoc(parse(text)), text, name);
  }
});

test('sample files pass check', () => {
  const dir = tempCopy();
  for (const name of fixtureNames) {
    const problems = checkFile(path.join(dir, name));
    assert.ok(problems.ok);
    assert.deepEqual(problems.value, [], name);
  }
});

test('CRLF files keep their line endings', () => {
  const text = read(path.join(fixtures, 'CONFIGURATION.md')).replace(
    /\n/g,
    '\r\n'
  );
  assert.equal(renderDoc(parse(text)), text);
  const lf = text.replace(/\r\n/g, '\n');
  assert.equal(renderDoc(parse(lf)), lf);
});

test('"## " inside a code fence is not a section', () => {
  const doc = parse('# T\n\n## A\n\n```md\n## Not a section\n```\n');
  assert.deepEqual(
    doc.sections.map((s) => s.heading),
    ['A']
  );
});

test('add puts the section in the menu and adds Back to Top', () => {
  const doc = parse(read(path.join(fixtures, 'CONFIGURATION.md')));
  const added = addSection(
    doc,
    'Environment Variables',
    'Set `FOO`.\n\n[Back to Top](#whatever)',
    { after: 'Font' }
  );
  assert.ok(added.ok);
  const out = renderDoc(doc);
  assert.match(
    out,
    /\| \[Settings Window\]\(#settings-window\) \| \[Font\]\(#font\) \| \[Environment Variables\]\(#environment-variables\) \| \[Text Size\]/
  );
  assert.match(
    out,
    /## Environment Variables\n\nSet `FOO`\.\n\n\[Back to Top\]\(#configuration\)\n\n## Text Size/
  );
});

test('add rejects duplicates, bad placement, and embedded ## headings', () => {
  const doc = parse('# T\n\n## A\n\nx\n');
  assert.equal(addSection(doc, 'a', '', {}).ok, false);
  assert.equal(addSection(doc, 'B', '', { after: 'Nope' }).ok, false);
  assert.equal(addSection(doc, 'B', 'x\n## C\ny', {}).ok, false);
  assert.equal(doc.sections.length, 1);
});

test('remove updates the menu and accepts anchors', () => {
  const doc = parse(read(path.join(fixtures, 'TECH_STACK.md')));
  const removed = removeSections(doc, ['#project-layout']);
  assert.ok(removed.ok);
  assert.doesNotMatch(renderDoc(doc), /Project Layout/);
});

test('move rewrites links in both files, the menu, and sibling files', () => {
  const dir = tempCopy();
  const features = path.join(dir, 'FEATURES.md');
  const config = path.join(dir, 'CONFIGURATION.md');
  const trouble = path.join(dir, 'TROUBLESHOOTING.md');
  fs.writeFileSync(
    trouble,
    fs
      .readFileSync(trouble, 'utf8')
      .replace(
        'works on Windows for now.',
        'works on Windows for now. See [Delete](./FEATURES.md#deleting-items).'
      )
  );

  const result = moveSections(
    features,
    config,
    ['Deleting Items', 'Moving Around'],
    { copy: false, dryRun: false }
  );
  assert.ok(result.ok, result.ok ? '' : result.error);

  const f = read(features);
  const c = read(config);
  const t = read(path.join(dir, 'TROUBLESHOOTING.md'));
  assert.doesNotMatch(f.split('\n')[4], /Deleting Items|Moving Around/);
  assert.match(
    c.split('\n')[4],
    /\[Deleting Items\]\(#deleting-items\) \| \[Moving Around\]\(#moving-around\) \|$/
  );
  assert.match(c, /\[Back to Top\]\(#configuration\)\n\n---/);
  // Links from the moved text to sections left behind now point back at FEATURES.md.
  assert.match(c, /\(\.\/FEATURES\.md#exporting-for-an-ai-assistant\)/);
  // Sibling files follow the move.
  assert.match(t, /\(\.\/CONFIGURATION\.md#deleting-items\)/);
  for (const name of [
    'FEATURES.md',
    'CONFIGURATION.md',
    'TROUBLESHOOTING.md',
  ]) {
    const problems = checkFile(path.join(dir, name));
    assert.ok(problems.ok);
    assert.deepEqual(problems.value, [], name);
  }
});

test('move rewrites links from text that stayed behind', () => {
  const dir = tempCopy();
  const result = moveSections(
    path.join(dir, 'FEATURES.md'),
    path.join(dir, 'TECH_STACK.md'),
    ['Exporting for an AI Assistant'],
    { copy: false, dryRun: false }
  );
  assert.ok(result.ok, result.ok ? '' : result.error);
  assert.match(
    read(path.join(dir, 'FEATURES.md')),
    /\(\.\/TECH_STACK\.md#exporting-for-an-ai-assistant\)/
  );
  assert.doesNotMatch(
    read(path.join(dir, 'FEATURES.md')),
    /\(#exporting-for-an-ai-assistant\)/
  );
});

test('move --copy leaves the source alone', () => {
  const dir = tempCopy();
  const features = path.join(dir, 'FEATURES.md');
  const before = fs.readFileSync(features, 'utf8');
  const result = moveSections(
    features,
    path.join(dir, 'TECH_STACK.md'),
    ['Drives'],
    { copy: true, dryRun: false }
  );
  assert.ok(result.ok);
  assert.equal(fs.readFileSync(features, 'utf8'), before);
  assert.match(read(path.join(dir, 'TECH_STACK.md')), /## Drives/);
});

test('move inside one file reorders sections', () => {
  const dir = tempCopy();
  const file = path.join(dir, 'CONFIGURATION.md');
  const result = moveSections(file, file, ['Settings File'], {
    before: 'Font',
    copy: false,
    dryRun: false,
  });
  assert.ok(result.ok, result.ok ? '' : result.error);
  const doc = parse(read(file));
  assert.deepEqual(
    doc.sections.slice(0, 3).map((s) => s.heading),
    ['Settings Window', 'Settings File', 'Font']
  );
});

test('dry run writes nothing', () => {
  const dir = tempCopy();
  const features = path.join(dir, 'FEATURES.md');
  const before = fs.readFileSync(features, 'utf8');
  const result = moveSections(
    features,
    path.join(dir, 'TECH_STACK.md'),
    ['Drives'],
    { copy: false, dryRun: true }
  );
  assert.ok(result.ok);
  assert.equal(fs.readFileSync(features, 'utf8'), before);
});

test('move fails on a duplicate heading without writing', () => {
  const dir = tempCopy();
  const features = path.join(dir, 'FEATURES.md');
  const before = fs.readFileSync(features, 'utf8');
  fs.writeFileSync(path.join(dir, 'X.md'), '# X\n\n## Drives\n\nx\n');
  const result = moveSections(features, path.join(dir, 'X.md'), ['Drives'], {
    copy: false,
    dryRun: false,
  });
  assert.equal(result.ok, false);
  assert.equal(fs.readFileSync(features, 'utf8'), before);
});

test('check reports a stale menu and a broken anchor', () => {
  const dir = tempCopy();
  const file = path.join(dir, 'TECH_STACK.md');
  fs.writeFileSync(
    file,
    fs
      .readFileSync(file, 'utf8')
      .replace('| [Design Notes](#design-notes) |', '| [Design Notes](#nope) |')
  );
  const problems = checkFile(file);
  assert.ok(problems.ok);
  assert.equal(problems.value.length, 2);
});

const readmeSample = `# Project Title

- Author: [Me](mailto:me@example.com)

## Table of Contents

| [Overview](#overview) | [License](#license) |

## Overview

[Back to Top](#table-of-contents)

## License

Apache 2

[Back to Top](#table-of-contents)
`;

test('README style: contents section holds the menu and Back to Top points at it', () => {
  const doc = parse(readmeSample);
  assert.equal(doc.toc, 'Table of Contents');
  assert.deepEqual(
    doc.sections.map((s) => s.heading),
    ['Overview', 'License']
  );
  assert.equal(renderDoc(doc), readmeSample);
});

test('README style: add and remove update the menu inside the contents section', () => {
  const doc = parse(readmeSample);
  assert.ok(addSection(doc, 'Usage', 'Run it.', { before: 'License' }).ok);
  const out = renderDoc(doc);
  assert.match(
    out,
    /## Table of Contents\n\n\| \[Overview\]\(#overview\) \| \[Usage\]\(#usage\) \| \[License\]\(#license\) \|\n\n## Overview/
  );
  assert.match(
    out,
    /## Usage\n\nRun it\.\n\n\[Back to Top\]\(#table-of-contents\)/
  );
  assert.ok(removeSections(doc, ['Usage']).ok);
  assert.equal(renderDoc(doc), readmeSample);
});

test('README style: a section moved to a title-style file gets that file Back to Top', () => {
  const dir = tempCopy();
  fs.writeFileSync(path.join(dir, 'README.md'), readmeSample);
  const result = moveSections(
    path.join(dir, 'README.md'),
    path.join(dir, 'TECH_STACK.md'),
    ['License'],
    { copy: false, dryRun: false }
  );
  assert.ok(result.ok, result.ok ? '' : result.error);
  assert.match(
    read(path.join(dir, 'TECH_STACK.md')),
    /Apache 2\n\n\[Back to Top\]\(#tech-stack\)/
  );
  const problems = checkFile(path.join(dir, 'README.md'));
  assert.ok(problems.ok);
  assert.deepEqual(problems.value, []);
});

const gettingStarted = `# Page

[Back to README](./README.md)

| [Setup](#setup) | [Other](#other) |

## Setup

Intro text. See [Other](#other).

### Install

Run it. See [Details](#details).

#### Details

Deep text.

### Use

Use it.

[Back to Top](#page)

## Other

More.

[Back to Top](#page)

---

[Back to README](./README.md)
`;

function project(): { dir: string; a: string; b: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdsect-'));
  fs.writeFileSync(path.join(dir, 'README.md'), '# Readme\n');
  fs.writeFileSync(
    path.join(dir, 'A.md'),
    gettingStarted.replace(/Page/g, 'A').replace('(#page)', '(#a)')
  );
  fs.writeFileSync(
    path.join(dir, 'B.md'),
    '# B\n\n[Back to README](./README.md)\n\n| [Home](#home) |\n\n## Home\n\nHi.\n\n[Back to Top](#b)\n\n---\n\n[Back to README](./README.md)\n'
  );
  return { dir, a: path.join(dir, 'A.md'), b: path.join(dir, 'B.md') };
}

test('move a subsection to another file promotes it to a section', () => {
  const { a, b } = project();
  const result = moveSections(a, b, ['Setup > Install'], {});
  assert.ok(result.ok, result.ok ? '' : result.error);
  const out = read(b);
  assert.match(out, /\| \[Home\]\(#home\) \| \[Install\]\(#install\) \|/);
  assert.match(
    out,
    /## Install\n\nRun it\. See \[Details\]\(#details\)\.\n\n### Details\n\nDeep text\.\n\n\[Back to Top\]\(#b\)/
  );
  assert.doesNotMatch(read(a), /### Install|#### Details/);
  assert.ok(checkFile(b).ok);
});

test('move --stub leaves a heading with a link', () => {
  const { a, b } = project();
  const result = moveSections(a, b, ['Setup > Install'], { stub: true });
  assert.ok(result.ok, result.ok ? '' : result.error);
  assert.match(
    read(a),
    /### Install\n\nSee \[Install\]\(\.\/B\.md#install\) for details\./
  );
  for (const file of [a, b]) {
    const problems = checkFile(file);
    assert.ok(problems.ok);
    assert.deepEqual(problems.value, [], file);
  }
});

test('move --into adds a section as a subsection one level lower', () => {
  const { a, b } = project();
  const result = moveSections(b, a, ['Home'], { into: 'Other' });
  assert.ok(result.ok, result.ok ? '' : result.error);
  assert.match(
    read(a),
    /## Other\n\nMore\.\n\n### Home\n\nHi\.\n\n\[Back to Top\]\(#a\)/
  );
});

test('move rewrites links from text left behind to a promoted subsection', () => {
  const { a, b } = project();
  moveSections(a, b, ['Setup > Install'], {});
  // The "Details" link inside Install moved with it; the intro text did not link to it.
  assert.doesNotMatch(read(a), /\(#details\)/);
});

test('six or more subsections get a second menu row that stays in sync', () => {
  const doc = parse(
    '# T\n\n## S\n\n### A\n\n### B\n\n### C\n\n### D\n\n### E\n\n### F\n'
  );
  const out = renderDoc(doc);
  assert.match(
    out,
    /## S\n\n\| \[A\]\(#a\) \| \[B\]\(#b\) \| \[C\]\(#c\) \| \[D\]\(#d\) \| \[E\]\(#e\) \| \[F\]\(#f\) \|\n\n### A/
  );
  assert.equal(renderDoc(parse(out)), out);
  const fewer = parse(out.replace('### F\n', ''));
  assert.doesNotMatch(renderDoc(fewer), /\| \[A\]\(#a\)/);
});

test('set replaces a section body and keeps the heading', () => {
  const doc = parse('# T\n\n## S\n\nOld.\n');
  assert.ok(setBody(doc, 's', 'New.').ok);
  assert.match(renderDoc(doc), /## S\n\nNew\.\n\n\[Back to Top\]\(#t\)/);
});

test('restyle turns an old doc into the standard layout', () => {
  const old =
    '# Old Doc\n\n## One\n\nText.\n\n[Back to top](#old-doc)\n\n## Two\n\nMore.\n\n---\n\n[Return to README](./README.md)\n';
  const doc = parse(old);
  restyle(doc, {});
  const out = renderDoc(doc);
  assert.match(
    out,
    /^# Old Doc\n\n\[Back to README\]\(\.\/README\.md\)\n\n\| \[One\]\(#one\) \| \[Two\]\(#two\) \|\n\n## One\n\nText\.\n\n\[Back to Top\]\(#old-doc\)/
  );
  assert.match(
    out,
    /More\.\n\n\[Back to Top\]\(#old-doc\)\n\n---\n\n\[Back to README\]\(\.\/README\.md\)\n$/
  );
  assert.equal(out.match(/Return|---/g)?.length, 1);
});

test('restyle --toc moves the menu into a contents section', () => {
  const doc = parse('# R\n\nIntro.\n\n## One\n\nText.\n');
  restyle(doc, { toc: true });
  assert.match(
    renderDoc(doc),
    /Intro\.\n\n## Table of Contents\n\n\| \[One\]\(#one\) \|\n\n## One\n\nText\.\n\n\[Back to Top\]\(#table-of-contents\)/
  );
});

test('check reports a missing linked file such as an image', () => {
  const dir = tempCopy();
  const file = path.join(dir, 'TECH_STACK.md');
  fs.writeFileSync(
    file,
    read(file).replace(
      '## Design Notes\n',
      '## Design Notes\n\n<img src="./donate.png" alt="x">\n'
    )
  );
  const problems = checkFile(file);
  assert.ok(problems.ok);
  assert.ok(problems.value.some((p) => /donate\.png not found/.test(p)));
});

test('grade scores easy text low, hard text high, and ignores code and links', () => {
  const easy = gradeMarkdown('Run the tool.\nIt is fast.\nUse it now.\n');
  const hard = gradeMarkdown(
    'Notwithstanding considerable organizational complexity, implementation necessitates comprehensive documentation.\n'
  );
  assert.ok(easy.grade < 3, String(easy.grade));
  assert.ok(hard.grade > 14, String(hard.grade));
  const ignored = gradeMarkdown(
    '# Heading words here\n\n```\nsupercalifragilistic extraordinarily\n```\n\n| a | b |\n\n[long link text here](http://x.y)\nRun it.\n'
  );
  assert.equal(ignored.words, 2);
});

test('readme template matches the standard skeleton', () => {
  const doc = readmeTemplate({
    title: 'Project Title',
    authorName: 'Richard McQuiston',
    authorEmail: 'richard.mcquiston01@gmail.com',
    website: 'https://richardmcquiston.com/',
    license: 'Apache 2',
    year: 2026,
    eol: '\n',
  });
  const out = renderDoc(doc);
  assert.match(
    out,
    /^# Project Title\n\n- Author: \[Richard McQuiston\]\(mailto:richard\.mcquiston01@gmail\.com\)\n- Website: https:\/\/richardmcquiston\.com\/\n\n## Table of Contents\n\n\| \[Overview\]\(#overview\) \| \[Getting Started\]\(#getting-started\) \| \[License\]\(#license\) \| \[Copyright\]\(#copyright\) \|\n\n## Overview\n\n\[Back to Top\]\(#table-of-contents\)\n\n## Getting Started\n\n### Prerequisites\n\n### Installation\n\n### Usage\n\n### Examples\n\n\[Back to Top\]\(#table-of-contents\)\n\n## License\n\nApache 2\n\n\[Back to Top\]\(#table-of-contents\)\n\n## Copyright\n\n\(c\)2026 Richard McQuiston\. All rights reserved\.\n\n\[Back to Top\]\(#table-of-contents\)\n$/
  );
  assert.equal(renderDoc(parse(out)), out);
});

test('cli --json returns structured output and a failing exit code on problems', () => {
  const dir = tempCopy();
  const lines: string[] = [];
  const log = console.log;
  console.log = (text: string) => void lines.push(text);
  try {
    assert.equal(main(['list', path.join(dir, 'TECH_STACK.md'), '--json']), 0);
    assert.equal(
      main(['add', path.join(dir, 'TECH_STACK.md'), 'Design Notes', '--json']),
      1
    );
  } finally {
    console.log = log;
  }
  const listed = JSON.parse(lines[0]);
  assert.equal(listed.ok, true);
  assert.equal(listed.sections[0].heading, 'Tools and Libraries');
  assert.equal(JSON.parse(lines[1]).ok, false);
});
