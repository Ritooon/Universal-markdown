// Markdown formatting commands for the source editor. Each command takes an
// EditorState and returns the transaction to apply, so it can be tested without a DOM.

import { EditorSelection, type EditorState, type TransactionSpec } from "@codemirror/state";

export type FormatCommand = (state: EditorState) => TransactionSpec | null;

/** Wraps each selection in `before`/`after`, or unwraps it when already wrapped. */
export function wrap(before: string, after = before, placeholder = ""): FormatCommand {
  return (state) =>
    state.changeByRange((range) => {
      const doc = state.doc;
      const outerFrom = range.from - before.length;
      const outerTo = range.to + after.length;
      // Already wrapped around the selection: remove the markers.
      if (
        outerFrom >= 0 &&
        outerTo <= doc.length &&
        doc.sliceString(outerFrom, range.from) === before &&
        doc.sliceString(range.to, outerTo) === after
      ) {
        return {
          changes: [
            { from: outerFrom, to: range.from },
            { from: range.to, to: outerTo },
          ],
          range: EditorSelection.range(outerFrom, range.to - before.length),
        };
      }
      // Selection includes the markers: remove them.
      const text = doc.sliceString(range.from, range.to);
      if (text.length >= before.length + after.length && text.startsWith(before) && text.endsWith(after)) {
        const inner = text.slice(before.length, text.length - after.length);
        return {
          changes: { from: range.from, to: range.to, insert: inner },
          range: EditorSelection.range(range.from, range.from + inner.length),
        };
      }
      const inner = text || placeholder;
      return {
        changes: { from: range.from, to: range.to, insert: before + inner + after },
        range: EditorSelection.range(range.from + before.length, range.from + before.length + inner.length),
      };
    });
}

/** Line numbers covered by the selections, each once. */
function selectedLines(state: EditorState): number[] {
  const lines = new Set<number>();
  for (const r of state.selection.ranges) {
    const first = state.doc.lineAt(r.from).number;
    // A selection ending at the start of a line does not include that line.
    const lastPos = r.to > r.from && state.doc.lineAt(r.to).from === r.to ? r.to - 1 : r.to;
    const last = state.doc.lineAt(lastPos).number;
    for (let n = first; n <= last; n++) lines.add(n);
  }
  return [...lines].sort((a, b) => a - b);
}

const LINE_PREFIX = /^(\s*)(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/;

/**
 * Sets a line prefix on every selected line ("## ", "> ", "- ", "1. ", "- [ ] ").
 * Applying the same prefix again removes it; another prefix of the same family is replaced.
 */
export function linePrefix(kind: "heading" | "quote" | "bullet" | "ordered" | "task", level = 2): FormatCommand {
  return (state) => {
    const lines = selectedLines(state).map((n) => state.doc.line(n));
    const wanted = (i: number) =>
      kind === "heading" ? "#".repeat(level) + " "
        : kind === "quote" ? "> "
          : kind === "bullet" ? "- "
            : kind === "ordered" ? `${i + 1}. `
              : "- [ ] ";
    const matches = (existing: string) =>
      kind === "heading" ? existing.trim() === "#".repeat(level)
        : kind === "quote" ? existing.trim() === ">"
          : kind === "bullet" ? /^[-*+]\s+$/.test(existing)
            : kind === "ordered" ? /^\d+[.)]\s+$/.test(existing)
              : /^[-*+]\s+\[[ xX]\]\s+$/.test(existing);
    const allHave = lines.every((l) => matches(LINE_PREFIX.exec(l.text)![2] ?? ""));
    const changes = lines.map((line, i) => {
      const m = LINE_PREFIX.exec(line.text)!;
      const from = line.from + m[1].length;
      const to = from + (m[2]?.length ?? 0);
      return { from, to, insert: allHave ? "" : wanted(i) };
    });
    return { changes, scrollIntoView: true };
  };
}

/** Inserts a block (code fence, table, rule) on its own lines at the cursor. */
export function insertBlock(build: (selected: string) => { text: string; cursor: number }): FormatCommand {
  return (state) =>
    state.changeByRange((range) => {
      const doc = state.doc;
      const selected = doc.sliceString(range.from, range.to);
      const { text, cursor } = build(selected);
      const lineBefore = doc.lineAt(range.from);
      const lineAfter = doc.lineAt(range.to);
      const needsBefore = range.from > lineBefore.from ? "\n\n" : range.from > 0 && lineBefore.number > 1 && doc.line(lineBefore.number - 1).text.trim() !== "" ? "\n" : "";
      // Mid-line: split the line. At the end of a line the existing line break follows.
      const needsAfter = range.to < lineAfter.to ? "\n\n" : range.to === doc.length ? "\n" : "";
      const insert = needsBefore + text + needsAfter;
      const pos = range.from + needsBefore.length + cursor;
      return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.cursor(pos) };
    });
}

export const codeBlock = insertBlock((sel) => {
  const body = sel || "";
  return { text: "```\n" + body + "\n```", cursor: 3 };
});

export function makeTable(header: string): FormatCommand {
  return insertBlock(() => ({ text: `| ${header} | ${header} |\n| --- | --- |\n|  |  |`, cursor: 2 }));
}

export const table = makeTable("Colonne");

export const rule = insertBlock(() => ({ text: "---", cursor: 3 }));

/** [text](url): selects "url" so it can be typed over. A selected URL becomes the target. */
export function link(image: boolean, textPlaceholder: string): FormatCommand {
  return (state) =>
    state.changeByRange((range) => {
      const sel = state.doc.sliceString(range.from, range.to);
      const isUrl = /^(https?:\/\/|\.{0,2}\/|[\w-]+\.(md|png|jpe?g|gif|svg|webp))\S*$/i.test(sel);
      const label = isUrl ? textPlaceholder : sel || textPlaceholder;
      const url = isUrl ? sel : "url";
      const prefix = image ? "![" : "[";
      const insert = `${prefix}${label}](${url})`;
      // Select what is left to type: the URL, or the label when the URL was given.
      const start = isUrl ? range.from + prefix.length : range.from + prefix.length + label.length + 2;
      const end = isUrl ? start + label.length : start + url.length;
      return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.range(start, end) };
    });
}
