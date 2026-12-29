// The legacy build also supports older phones and browsers.
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parseStatement, type ParseResult } from './parser';

interface TextPiece { str: string; transform: number[] }

export class StatementError extends Error {
  constructor(message: string, readonly needsPassword = false) { super(message); }
}

/** Rebuilds the visual lines of a page: top to bottom, then left to right. */
export function toLines(pieces: TextPiece[]): string {
  const lines: { y: number; pieces: TextPiece[] }[] = [];
  const sorted = pieces.filter(p => p.str.trim()).sort((a, b) => b.transform[5] - a.transform[5]);
  for (const piece of sorted) {
    const current = lines.at(-1);
    if (current && current.y - piece.transform[5] <= 3) current.pieces.push(piece);
    else lines.push({ y: piece.transform[5], pieces: [piece] });
  }
  return lines
    .map(l => l.pieces.sort((a, b) => a.transform[4] - b.transform[4]).map(p => p.str).join(' '))
    .join('\n');
}

export async function readPdfText(data: Uint8Array, password = ''): Promise<string> {
  const task = getDocument({ data, password, verbosity: 0 });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      pages.push(toLines(content.items.filter(i => 'str' in i)));
    }
    return pages.join('\n');
  } catch (e) {
    if ((e as Error).name === 'PasswordException')
      throw new StatementError(password ? 'That password did not open this PDF.' : 'This PDF needs a password.', true);
    throw new StatementError('This PDF could not be opened.');
  } finally {
    await task.destroy();
  }
}

export async function readStatement(file: File, password: string): Promise<ParseResult> {
  GlobalWorkerOptions.workerSrc = 'pdf.worker.min.mjs';
  const text = await readPdfText(new Uint8Array(await file.arrayBuffer()), password);
  if (text.trim().length < 30)
    throw new StatementError('This PDF is only an image. Download the original statement again.');
  return parseStatement(text);
}
