# mdsect

- Author: [Richard McQuiston](mailto:richard.mcquiston01@gmail.com)
- Website: https://richardmcquiston.com/

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/P1V529Z7ZP)

## Table of Contents

| [Overview](#overview) | [Getting Started](#getting-started) | [The Layout](#the-layout) | [Using It With Claude](#using-it-with-claude) | [Development](#development) | [Buy Me a Coffee](#buy-me-a-coffee) | [License](#license) | [Copyright](#copyright) |

## Overview

`mdsect` is a command-line tool for Markdown docs that use a top menu, Back to Top links, and a Back to README footer.
It adds, removes, and moves sections, and it rebuilds the menu and links each time.
It also rewrites the `#anchor` links that a move would break, and `mdsect check` finds the ones that are already broken.

[Back to Top](#table-of-contents)

## Getting Started

### Prerequisites

Node 20.11 or newer.

### Installation

```sh
npm install -g @richardmcquiston01/mdsect
```

Or run it without installing:

```sh
npx @richardmcquiston01/mdsect --help
```

### Usage

A `<heading>` is the section's heading text (any case) or its `#anchor`.
Every command that changes a file rebuilds the top menu and the Back to Top links.

| Command | What it does |
|---|---|
| `mdsect new <file>` | Creates an empty file with a title and a Back to README link. Add `--title`, `--toc`, `--back`, `--back-label`, `--no-back`, or `--force`. Use `--template readme` for the standard README skeleton: author block, contents menu, License, and Copyright. |
| `mdsect add <file> <heading>` | Adds a section and its menu link. Give the text with `--body`, `--body-file`, or `--body -` for stdin. Place it with `--after` or `--before`. The default is the end. |
| `mdsect set <file> <heading>` | Replaces the text of a section and keeps its heading. Takes the same body options as `add`. |
| `mdsect remove <file> <heading...>` | Removes sections and their menu links. |
| `mdsect move <src> <dest> <selector...>` | Moves sections, or `###` subsections, to another file. A selector is a heading, or `Section > Subsection`. Place with `--after` or `--before`, or use `--into <section>` to add inside a section one heading level lower. `--stub` leaves the heading behind with a link. `--copy` copies. With the same file twice, it reorders. |
| `mdsect restyle <file...>` | Brings an older doc into the layout. It removes old "Return to README" and "Back to top" lines, then adds the menu, links, and footer. Add `--back`, `--back-label`, or `--toc`. |
| `mdsect sync <file...>` | Rebuilds the menu, Back to Top links, and footer from the headings. |
| `mdsect check <file...>` | Reports a stale menu, a missing file or image, or a broken `#anchor`. Exits with 1 on any problem. |
| `mdsect grade <file...>` | Scores reading level (Flesch-Kincaid). For files over `--max` (default 8), it prints the longest sentences. Exits with 1 if any file is over. |
| `mdsect list <file>` | Shows the sections, subsections, and their anchors. |

Add `--dry-run` to `add`, `set`, `remove`, `move`, `restyle`, and `sync` to see what would change without writing.
Add `--json` to any command for output that a script or app can read.

A subsection moved to another file becomes a `##` section there, and the headings under it move up one level. `--into` does the reverse.

When you move text, `mdsect` also rewrites the links that point at it:

- Links in the moved text that point at sections left behind get a path, such as `./FEATURES.md#moving-around`.
- Links in the old file that point at the moved sections get a path to the new file.
- Other `.md` files in the same folders that link to the old spot are updated.

Links without an `#anchor` are not rewritten. If the two files are in different folders, you get a warning.

### Examples

```sh
mdsect new CONFIGURATION.md
mdsect add CONFIGURATION.md "Settings File" --body-file settings.md
mdsect add FEATURES.md "Exporting" --after "Deleting Items" --body "Saves a summary."
mdsect move FEATURES.md TROUBLESHOOTING.md "Cleanup Suggestions" --before "Delete Is Grayed Out"
mdsect check *.md
```

[Back to Top](#table-of-contents)

## The Layout

```md
# Title

[Back to README](./README.md)

| [First](#first) | [Second](#second) |

## First

Text.

[Back to Top](#title)

## Second

Text.

[Back to Top](#title)

---

[Back to README](./README.md)
```

- The menu lists every `##` heading, in order.
- Each section ends with a Back to Top link to the title.
- Headings inside code fences are ignored.
- Text above the menu, such as a short description, is kept as it is.
- README style: if the first section is `## Table of Contents`, the menu goes inside it and Back to Top links point at `#table-of-contents`. `mdsect new README.md` starts this way, and existing files are detected.
- An H2 section with six or more `###` subsections gets a row of links to them under its heading. `mdsect` keeps that row in sync.
- A section body can use `###` headings. A `##` heading in `--body` is refused, because it would become a second section.
- Windows (CRLF) and Unix (LF) line endings are both kept.

[Back to Top](#table-of-contents)

## Using It With Claude

Claude can write the section text and let `mdsect` handle the structure. This avoids hand-editing menus and anchors, and it keeps the moved text out of the conversation.

1. Start a README with `mdsect new README.md --template readme`, or a linked file with `mdsect new <file>`.
2. Write each section to a temporary file, then run `mdsect add <file> "<heading>" --body-file <temp>`. Use `mdsect set` to replace a section's text.
3. To split a long README, run `mdsect move README.md GETTING_STARTED.md "Getting Started > Installation" --stub`. Then use `mdsect set` to turn each stub into a short summary.
4. To bring an older doc into the layout, run `mdsect restyle <file> --back ./README.md`.
5. Finish with `mdsect check *.md` and `mdsect grade *.md`. Both print only what needs fixing and exit with 1 on a problem.

[Back to Top](#table-of-contents)

## Development

```sh
npm install
npm test
```

The tests include a byte-for-byte round trip on sample files in `test/fixtures`.

### Releasing

1. Update the version in `package.json` and move the `[Unreleased]` entries in `CHANGELOG.md` under the new version.
2. Merge to `main` with a pull request.
3. Tag the merge commit, such as `v0.1.0`, and push the tag.

The workflow in `.github/workflows/publish.yml` then runs the tests and publishes to npm. It stops if the tag is not on `main` or does not match the version in `package.json`. It needs the `NPM_TOKEN` repository secret.

[Back to Top](#table-of-contents)

## Buy Me a Coffee

If this app, code, or repository has helped you or someone you know, please consider donating. I appreciate any help to offset the costs of development and/or AI Credits.

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/P1V529Z7ZP)

[Back to Top](#table-of-contents)

## License

Apache 2

[Back to Top](#table-of-contents)

## Copyright

(c)2026 Richard McQuiston. All rights reserved.

[Back to Top](#table-of-contents)
