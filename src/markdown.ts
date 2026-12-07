// Markdown → sanitized HTML. Pure apart from DOMPurify, which needs a DOM.

import MarkdownIt, { type MarkdownIt as MarkdownItType } from "markdown-it";
import footnote from "markdown-it-footnote";
import taskLists from "markdown-it-task-lists";
import { mathPlugin } from "./math";
import DOMPurify from "dompurify";
import { highlight } from "./highlight";

export interface TocEntry {
  level: number;
  text: string;
  id: string;
}

export interface RenderOptions {
  /** Maps a local image reference to a URL the webview can load, or null to leave it. */
  resolveImage?: (src: string) => string | null;
  /** Load remote (http/https) images. Off by default: they are replaced by a "load" button. */
  allowRemoteImages?: boolean;
  /** How YAML front matter is shown. */
  frontMatter?: "hidden" | "box";
  /** Label of the front matter box. */
  frontMatterLabel?: string;
  /** Label of the button shown in place of a blocked remote image. */
  remoteImageLabel?: string;
  /** Render $…$ and $$…$$ with KaTeX (default true). */
  math?: boolean;
}

export interface Rendered {
  html: string;
  toc: TocEntry[];
  frontMatter: string | null;
}

const FRONT_MATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

export function splitFrontMatter(src: string): { frontMatter: string | null; body: string } {
  const m = FRONT_MATTER.exec(src);
  if (!m) return { frontMatter: null, body: src };
  return { frontMatter: m[1], body: src.slice(m[0].length) };
}

/** GitHub-like slugs that keep accented letters: "Été 2026 !" → "été-2026-". */
export function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

let tocSink: TocEntry[] = [];

/** Core rule: gives every heading a unique id and records it in the table of contents. */
function headingIds(md: MarkdownItType) {
  md.core.ruler.push("heading_ids", (state) => {
    const used = new Map<string, number>();
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length; i++) {
      const open = tokens[i];
      if (open.type !== "heading_open") continue;
      const inline = tokens[i + 1];
      const title = (inline.children ?? [])
        .filter((c) => c.type === "text" || c.type === "code_inline")
        .map((c) => c.content)
        .join("");
      const base = slugify(title) || "section";
      const n = used.get(base) ?? 0;
      used.set(base, n + 1);
      const id = n === 0 ? base : `${base}-${n}`;
      open.attrSet("id", id);
      tocSink.push({ level: Number(open.tag.slice(1)), text: title, id });
    }
  });
}

function createParser(): MarkdownItType {
  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: false,
    // Mermaid blocks stay plain: they become diagrams after rendering.
    highlight: (code, lang) => (lang.trim().toLowerCase() === "mermaid" ? "" : highlight(code, lang)),
  });
  md.use(footnote);
  md.use(taskLists, { enabled: false, label: true });
  md.use(headingIds);
  return md;
}

const md = createParser();
const mdMath = createParser().use(mathPlugin);

function parser(math: boolean): MarkdownItType {
  return math ? mdMath : md;
}

// DOMPurify hooks are global; they read the options of the render in progress.
let current: RenderOptions = {};
let hooksInstalled = false;

function isRemote(src: string): boolean {
  return /^(https?:)?\/\//i.test(src);
}

function installHooks(purify: typeof DOMPurify) {
  if (hooksInstalled) return;
  hooksInstalled = true;
  purify.addHook("afterSanitizeAttributes", (node) => {
    const el = node as Element;
    if (el.tagName === "IMG") {
      const src = el.getAttribute("src") ?? "";
      if (isRemote(src)) {
        if (!current.allowRemoteImages) {
          el.removeAttribute("src");
          el.setAttribute("data-remote-src", src);
          el.setAttribute("title", current.remoteImageLabel ?? src);
          el.classList.add("remote-blocked");
        }
      } else if (src && !src.startsWith("data:") && current.resolveImage) {
        const resolved = current.resolveImage(src);
        if (resolved) el.setAttribute("src", resolved);
      }
    }
    if (el.tagName === "A") {
      const href = el.getAttribute("href") ?? "";
      if (href && !href.startsWith("#")) el.setAttribute("data-href", href);
    }
  });
}

const PURIFY_CONFIG = {
  FORBID_TAGS: ["style", "iframe", "frame", "frameset", "object", "embed", "form", "base", "meta", "link"],
  FORBID_ATTR: ["srcset"],
  ADD_ATTR: ["target"],
};

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function renderMarkdown(src: string, options: RenderOptions = {}): Rendered {
  const { frontMatter, body } = splitFrontMatter(src);
  tocSink = [];
  const raw = parser(options.math ?? true).render(body);
  const toc = tocSink;
  tocSink = [];

  const purify = DOMPurify;
  installHooks(purify);
  current = options;
  let html: string;
  try {
    html = purify.sanitize(raw, PURIFY_CONFIG) as unknown as string;
  } finally {
    current = {};
  }

  if (frontMatter !== null && (options.frontMatter ?? "box") === "box") {
    const label = escapeHtml(options.frontMatterLabel ?? "Front matter");
    html =
      `<details class="front-matter"><summary>${label}</summary>` +
      `<pre><code>${escapeHtml(frontMatter)}</code></pre></details>` +
      html;
  }
  return { html, toc, frontMatter };
}
