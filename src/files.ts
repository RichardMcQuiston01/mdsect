import fs from 'node:fs';
import { parseDoc, type Doc } from './document.js';
import { fail, ok, type Result } from './result.js';

export function readText(file: string): Result<string> {
  try {
    return ok(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    return fail(`Cannot read ${file}: ${(err as Error).message}`);
  }
}

export function writeText(file: string, text: string): Result<void> {
  try {
    fs.writeFileSync(file, text, 'utf8');
    return ok(undefined);
  } catch (err) {
    return fail(`Cannot write ${file}: ${(err as Error).message}`);
  }
}

export function readDoc(file: string): Result<Doc> {
  const text = readText(file);
  if (!text.ok) return text;
  const doc = parseDoc(text.value);
  return doc.ok ? doc : fail(`${file}: ${doc.error}`);
}
