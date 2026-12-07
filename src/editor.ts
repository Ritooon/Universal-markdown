// Source view: a CodeMirror 6 editor with Markdown highlighting.

import { EditorState, Compartment, type Extension } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  highlightSpecialChars,
} from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { HighlightStyle, syntaxHighlighting, bracketMatching, indentOnInput } from "@codemirror/language";
import { search, searchKeymap, highlightSelectionMatches, openSearchPanel } from "@codemirror/search";
import { tags } from "@lezer/highlight";

// Colors come from CSS variables so the editor follows the light / dark theme.
const markdownHighlight = HighlightStyle.define([
  { tag: tags.heading, color: "var(--ed-heading)", fontWeight: "700" },
  { tag: tags.heading1, fontSize: "1.25em" },
  { tag: tags.heading2, fontSize: "1.12em" },
  { tag: tags.strong, fontWeight: "700" },
  { tag: tags.emphasis, fontStyle: "italic" },
  { tag: tags.strikethrough, textDecoration: "line-through" },
  { tag: [tags.link, tags.url], color: "var(--ed-link)" },
  { tag: tags.monospace, color: "var(--ed-code)", fontFamily: "var(--mono-font)" },
  { tag: [tags.processingInstruction, tags.meta, tags.contentSeparator], color: "var(--ed-muted)" },
  { tag: tags.quote, color: "var(--ed-quote)", fontStyle: "italic" },
  { tag: tags.list, color: "var(--ed-list)" },
  { tag: tags.comment, color: "var(--ed-muted)" },
]);

const baseTheme = EditorView.theme({
  "&": { height: "100%", fontSize: "var(--editor-font-size)", backgroundColor: "var(--doc-bg)", color: "var(--chrome-fg)" },
  ".cm-scroller": { fontFamily: "var(--mono-font)", lineHeight: "1.6" },
  ".cm-content": { padding: "24px 0 80px", caretColor: "var(--accent)" },
  ".cm-line": { padding: "0 24px" },
  ".cm-gutters": { backgroundColor: "var(--doc-bg)", color: "var(--chrome-muted)", border: "none" },
  ".cm-activeLine": { backgroundColor: "var(--ed-active-line)" },
  ".cm-activeLineGutter": { backgroundColor: "var(--ed-active-line)" },
  ".cm-cursor": { borderLeftColor: "var(--accent)" },
  "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection": {
    backgroundColor: "var(--ed-selection) !important",
  },
  ".cm-searchMatch": { backgroundColor: "var(--find-hit)" },
  ".cm-searchMatch.cm-searchMatch-selected": { backgroundColor: "var(--find-current)" },
  ".cm-panels": { backgroundColor: "var(--chrome-bg)", color: "var(--chrome-fg)", borderColor: "var(--chrome-border)" },
  ".cm-panel.cm-search input, .cm-panel.cm-search button": { fontSize: "12px" },
});

export interface EditorCallbacks {
  onChange: (text: string) => void;
  onSave: () => void;
  onScroll?: (ratio: number) => void;
}

export class SourceEditor {
  readonly view: EditorView;
  private gutter = new Compartment();
  private readOnly = new Compartment();
  private silent = false;

  constructor(parent: HTMLElement, callbacks: EditorCallbacks, showLineNumbers: boolean) {
    const extensions: Extension[] = [
      this.gutter.of(showLineNumbers ? [lineNumbers(), highlightActiveLineGutter()] : []),
      this.readOnly.of(EditorState.readOnly.of(false)),
      highlightSpecialChars(),
      history(),
      drawSelection(),
      indentOnInput(),
      bracketMatching(),
      highlightActiveLine(),
      highlightSelectionMatches(),
      search({ top: true }),
      markdown({ base: markdownLanguage }),
      syntaxHighlighting(markdownHighlight),
      EditorView.lineWrapping,
      baseTheme,
      keymap.of([
        { key: "Mod-s", preventDefault: true, run: () => (callbacks.onSave(), true) },
        ...searchKeymap,
        ...historyKeymap,
        indentWithTab,
        ...defaultKeymap,
      ]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged && !this.silent) callbacks.onChange(u.state.doc.toString());
      }),
      EditorView.domEventHandlers({
        scroll: (_e, view) => {
          const s = view.scrollDOM;
          const max = s.scrollHeight - s.clientHeight;
          callbacks.onScroll?.(max > 0 ? s.scrollTop / max : 0);
        },
      }),
    ];
    this.view = new EditorView({ parent, state: EditorState.create({ doc: "", extensions }) });
  }

  getText(): string {
    return this.view.state.doc.toString();
  }

  /**
   * Replaces the content. With `keepPosition`, the cursor and scroll are kept
   * (clamped to the new length) — used when the file changes on disk.
   */
  setText(text: string, keepPosition = false) {
    if (text === this.getText()) return;
    const scrollTop = this.view.scrollDOM.scrollTop;
    const head = Math.min(this.view.state.selection.main.head, text.length);
    this.silent = true;
    try {
      this.view.dispatch({
        changes: { from: 0, to: this.view.state.doc.length, insert: text },
        selection: keepPosition ? { anchor: head } : { anchor: 0 },
      });
    } finally {
      this.silent = false;
    }
    this.view.scrollDOM.scrollTop = keepPosition ? scrollTop : 0;
  }

  setLineNumbers(on: boolean) {
    this.view.dispatch({
      effects: this.gutter.reconfigure(on ? [lineNumbers(), highlightActiveLineGutter()] : []),
    });
  }

  setReadOnly(on: boolean) {
    this.view.dispatch({ effects: this.readOnly.reconfigure(EditorState.readOnly.of(on)) });
  }

  focus() {
    this.view.focus();
  }

  cursorToEnd() {
    const end = this.view.state.doc.length;
    this.view.dispatch({ selection: { anchor: end }, scrollIntoView: true });
  }

  openSearch() {
    openSearchPanel(this.view);
  }
}
