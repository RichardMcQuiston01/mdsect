# CHANGELOG

All notable changes to this project are listed here.

## [Unreleased]

### Added

- `new`, `add`, `set`, `remove`, `move`, `restyle`, `sync`, `check`, `grade`, and `list` commands.
- Top menu, Back to Top links, and Back to README footer rebuilt from the headings.
- README style, with the menu inside a `## Table of Contents` section.
- `move` for sections and `###` subsections, with heading levels adjusted, `--into`, `--stub`, and `--copy`.
- Anchor links rewritten after a move, in both files and in sibling `.md` files.
- A second menu row under any section with six or more `###` subsections.
- `check` for stale menus, broken anchors, and missing linked files or images.
- `grade` for Flesch-Kincaid reading level, with the longest sentences listed.
- `new --template readme` for the standard README skeleton.
- `--json` output and `--dry-run` on the commands that change files.
- A library entry point, so apps can import the parser and the edit functions.
- A GitHub Actions workflow that publishes to npm when a version tag is pushed.
