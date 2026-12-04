export { checkFile } from './check.js';
export { parseDoc, renderDoc, type Doc, type Section } from './document.js';
export { readDoc, readText, writeText } from './files.js';
export {
  countSyllables,
  gradeMarkdown,
  proseLines,
  type Grade,
} from './grade.js';
export { findLinks, headingSlugs, mapLinks, relativeLink } from './links.js';
export { moveSections, type MoveOptions, type MoveReport } from './move.js';
export {
  addSection,
  findSection,
  insertSections,
  normalizeBody,
  removeSections,
  restyle,
  setBody,
  splitSelector,
  type Placement,
  type RestyleOptions,
} from './ops.js';
export {
  findSubsection,
  outline,
  scanHeadings,
  shiftHeadings,
  type HeadingInfo,
} from './outline.js';
export { fail, ok, type Result } from './result.js';
export { slugify, uniqueSlugs } from './slug.js';
export { readmeTemplate, type ReadmeTemplateOptions } from './templates.js';
