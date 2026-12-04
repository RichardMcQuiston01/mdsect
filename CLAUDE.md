# CLAUDE.md

Guidance for Claude Code when working in this repo.

## What this is

`mdsect` (`@richardmcquiston01/mdsect`) is a TypeScript CLI and library for Markdown docs that use a fixed layout: a top menu, a Back to Top link after every `##` section, and a Back to README footer. It adds, sets, removes, moves, restyles, checks, and grades sections, and it rebuilds the menu and links each time. It is meant to be called by Claude (for example from the `readme-writer` skill) so menus and anchors are never hand-edited.

## Commands

```sh
npm install
npm test          # tsc, then node --test dist/mdsect.test.js
npm run build     # tsc only
node dist/cli.js --help
npx prettier --write "src/**/*.ts"   # uses .prettierrc.json; prettier is not a devDependency
npm pack --dry-run                   # check the package contents before a release
```

Node 20.11 or newer. There are no runtime dependencies. Keep it that way.

## Layout of `src/`

| File | Role |
|---|---|
| `document.ts` | `parseDoc` and `renderDoc`. `renderDoc` is the single source of the canonical layout. |
| `outline.ts` | Every heading with its document-wide GitHub anchor. Subsection find, extract, and heading-level shift. |
| `ops.ts` | Add, set, remove, insert, restyle, and section lookup. Pure edits on a `Doc`. |
| `move.ts` | Move or copy sections and subsections between files (`--into`, `--stub`) and rewrite affected links. |
| `links.ts` | Link scanning and rewriting, outside code fences. |
| `check.ts` | Layout, anchor, and file-link checks. |
| `grade.ts` | Flesch-Kincaid grade of the prose. |
| `templates.ts` | The standard README skeleton. |
| `files.ts`, `result.ts`, `slug.ts` | File I/O, the `Result` type, and anchors. |
| `cli.ts` | Argument parsing and output. `--json` is handled once in `main`. |
| `index.ts` | The library entry point. Export new public functions here. |

## Rules that must hold

- Parsing then rendering must give back the same bytes for a file already in the layout. The five files in `test/fixtures` prove it. They are real user docs with CRLF line endings. Do not reformat or "fix" them.
- Menus and Back to Top links come only from `renderDoc`. Do not write them anywhere else.
- Two styles exist. Linked files have a title, a Back to README link, a menu row, and a footer, and Back to Top points at the title. README style has a `## Table of Contents` section that holds the menu, and Back to Top points at `#table-of-contents`.
- Headings inside code fences are never headings. Links inside code fences are never rewritten.
- Line endings (CRLF or LF) are kept as found.
- A command that fails must not write any file. Build all output first, then write.

## Code style

- Follow the Google TypeScript Style Guide. Omit types that are trivially inferred. Use camelCase and descriptive names.
- Functions return a value the caller checks. Use `Result<T>` from `result.ts`. Only `main` in `cli.ts` catches exceptions.
- Error messages say what was wrong and what to do.
- Prettier settings come from `.prettierrc.json`: single quotes, 80 columns, `trailingComma: es5`.
- Add a test in `src/mdsect.test.ts` for every behavior change. Use temp folders, never the repo's own files.

## Docs

- When a command or option changes, update the commands table in `README.md` and add an entry under `[Unreleased]` in `CHANGELOG.md`.
- Check the docs with the tool itself: `node dist/cli.js check README.md` and `node dist/cli.js grade README.md`. Keep the reading grade at 8 or lower.
- Author email is `richard.mcquiston01@gmail.com`. License is Apache-2.0.

## Git and releases

- Long-lived branches: `main` (live), `dev`, `staging`. New work goes on `feature/<name>` off `dev`. Fixes go on `hotfix/<name>`.
- Merge pull requests with a merge commit. Do not squash or rebase. Do not delete branches.
- Commits use Conventional Commits, with a summary line of 50 characters or fewer and a body that explains why. Commits are authored as Richard McQuiston <richard.mcquiston01@gmail.com>.
- Release: bump the version in `package.json`, move the `[Unreleased]` entries in `CHANGELOG.md` under the new version, merge to `main`, then push a tag like `v0.1.0` on that commit. `.github/workflows/publish.yml` tests and publishes to npm. It fails if the tag is not on `main` or does not match `package.json`. It uses the `NPM_TOKEN` repository secret.
- The files in `.github/rulesets` were exported from another repo (`html-to-lvgl`) and require its status checks. Do not import `main-branch.json` here as it is.
