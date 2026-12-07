// KaTeX math for markdown-it, with Pandoc's rules for "$" so that prices such
// as "5 $ ou 10 $" are not taken for formulas:
// - inline: $…$ where the opening $ is followed by a non-space and the closing
//   $ is preceded by a non-space and not followed by a digit;
// - display: $$…$$ (inline or as a block, possibly over several lines) and ```math fences.

import type { MarkdownIt } from "markdown-it";
import katex from "katex";

function render(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, { displayMode, throwOnError: false, output: "htmlAndMathml", strict: "ignore" });
}

export function mathPlugin(md: MarkdownIt): void {
  md.inline.ruler.after("escape", "math_inline", (state, silent) => {
    const src = state.src;
    const start = state.pos;
    if (src.charCodeAt(start) !== 0x24 /* $ */) return false;
    const display = src.charCodeAt(start + 1) === 0x24;
    const open = display ? 2 : 1;
    const first = src[start + open];
    if (first === undefined || /\s/.test(first)) return false;
    let pos = start + open;
    while ((pos = src.indexOf(display ? "$$" : "$", pos)) !== -1) {
      if (src[pos - 1] === "\\") {
        pos += 1;
        continue;
      }
      if (/\s/.test(src[pos - 1])) {
        pos += 1;
        continue;
      }
      if (!display && /\d/.test(src[pos + 1] ?? "")) {
        pos += 1;
        continue;
      }
      break;
    }
    if (pos === -1 || pos === start + open) return false;
    if (!silent) {
      const token = state.push(display ? "math_display_inline" : "math_inline", "math", 0);
      token.content = src.slice(start + open, pos);
      token.markup = display ? "$$" : "$";
    }
    state.pos = pos + open;
    return true;
  });

  md.block.ruler.after("blockquote", "math_block", (state, startLine, endLine, silent) => {
    const lineStart = state.bMarks[startLine] + state.tShift[startLine];
    const lineEnd = state.eMarks[startLine];
    const firstLine = state.src.slice(lineStart, lineEnd);
    if (!firstLine.startsWith("$$")) return false;
    if (state.sCount[startLine] - state.blkIndent >= 4) return false;
    let content: string;
    let next = startLine;
    const rest = firstLine.slice(2);
    if (rest.trimEnd().endsWith("$$") && rest.trim().length > 2) {
      // $$ … $$ on one line.
      content = rest.trimEnd().slice(0, -2);
    } else {
      const lines = [rest];
      let closed = false;
      while (++next < endLine) {
        const s = state.bMarks[next] + state.tShift[next];
        const line = state.src.slice(s, state.eMarks[next]);
        if (line.trimEnd().endsWith("$$")) {
          lines.push(line.trimEnd().slice(0, -2));
          closed = true;
          break;
        }
        lines.push(line);
      }
      if (!closed) return false;
      content = lines.join("\n");
    }
    if (silent) return true;
    const token = state.push("math_block", "math", 0);
    token.block = true;
    token.content = content.trim();
    token.map = [startLine, next + 1];
    token.markup = "$$";
    state.line = next + 1;
    return true;
  }, { alt: ["paragraph", "reference", "blockquote", "list"] });

  md.renderer.rules.math_inline = (tokens, idx) => render(tokens[idx].content, false);
  md.renderer.rules.math_display_inline = (tokens, idx) => render(tokens[idx].content, true);
  md.renderer.rules.math_block = (tokens, idx) => `<div class="math-block">${render(tokens[idx].content, true)}</div>\n`;

  const fence = md.renderer.rules.fence!;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (token.info.trim().toLowerCase() === "math") {
      return `<div class="math-block">${render(token.content, true)}</div>\n`;
    }
    return fence(tokens, idx, options, env, self);
  };
}
