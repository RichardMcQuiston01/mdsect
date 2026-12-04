const fenceRe = /^\s*(```|~~~)/;

export interface Grade {
  /** Flesch-Kincaid grade level. */
  grade: number;
  words: number;
  sentences: number;
  /** The longest sentences, to shorten first. */
  longest: Array<{ words: number; text: string }>;
}

/** Counts syllables with the usual English rules of thumb. */
export function countSyllables(word: string): number {
  const letters = word.toLowerCase().replace(/[^a-z]/g, '');
  if (letters === '') return 1;
  if (letters.length <= 3) return 1;
  const trimmed = letters
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
    .replace(/^y/, '');
  return Math.max(1, trimmed.match(/[aeiouy]{1,2}/g)?.length ?? 1);
}

/**
 * Prose lines of a Markdown file. Code blocks, inline code, links, images, HTML,
 * headings, tables, and rules are dropped. List and quote markers are removed.
 */
export function proseLines(markdown: string): string[] {
  let inFence = false;
  const lines: string[] = [];
  for (const raw of markdown.replace(/\r\n/g, '\n').split('\n')) {
    if (fenceRe.test(raw)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || /^\s*(#{1,6}\s|\||-{3,}\s*$)/.test(raw)) continue;
    const line = raw
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/`[^`]*`/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/^\s*(?:[-*+]|\d+\.|>)\s+/, '')
      .replace(/[*~]+/g, '')
      .replace(/(^|\s)_+|_+(\s|$)/g, ' ')
      .trim();
    if (line !== '') lines.push(line);
  }
  return lines;
}

/** Flesch-Kincaid grade of the prose in a Markdown file. Each line break ends a sentence. */
export function gradeMarkdown(markdown: string, keep = 3): Grade {
  const sentences = proseLines(markdown)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((s) => s.trim())
    .filter((s) => /[A-Za-z0-9]/.test(s));
  const wordsOf = (s: string): string[] =>
    s.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) ?? [];

  let words = 0;
  let syllables = 0;
  for (const sentence of sentences) {
    for (const word of wordsOf(sentence)) {
      words++;
      syllables += countSyllables(word);
    }
  }
  const longest = sentences
    .map((text) => ({ words: wordsOf(text).length, text }))
    .sort((a, b) => b.words - a.words)
    .slice(0, keep);

  if (words === 0 || sentences.length === 0)
    return { grade: 0, words, sentences: sentences.length, longest };
  const grade =
    0.39 * (words / sentences.length) + 11.8 * (syllables / words) - 15.59;
  return {
    grade: Math.round(grade * 10) / 10,
    words,
    sentences: sentences.length,
    longest,
  };
}
