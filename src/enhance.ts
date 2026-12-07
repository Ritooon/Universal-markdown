// Post-render enhancements on the preview DOM: copy buttons on code blocks and
// Mermaid diagrams (Mermaid is loaded only when a document contains one).

export interface EnhanceLabels {
  copy: string;
  copied: string;
  diagramError: string;
}

type MermaidApi = typeof import("mermaid").default;
let mermaidPromise: Promise<MermaidApi> | null = null;
let mermaidTheme: string | null = null;
/** Rendered SVGs by theme + source, so live reloads do not flicker. */
const svgCache = new Map<string, string>();
let diagramSeq = 0;

function loadMermaid(): Promise<MermaidApi> {
  mermaidPromise ??= import("mermaid").then((m) => m.default);
  return mermaidPromise;
}

export function addCopyButtons(root: HTMLElement, labels: EnhanceLabels) {
  for (const pre of root.querySelectorAll<HTMLPreElement>("pre")) {
    if (pre.closest(".front-matter, .code-block, .mermaid-block") || pre.parentElement === root && root.classList.contains("plain")) {
      continue;
    }
    const wrap = document.createElement("div");
    wrap.className = "code-block";
    pre.replaceWith(wrap);
    wrap.append(pre);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "copy-btn";
    btn.textContent = labels.copy;
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const text = pre.querySelector("code")?.textContent ?? pre.textContent ?? "";
      await copyText(text);
      btn.textContent = labels.copied;
      btn.classList.add("done");
      setTimeout(() => {
        btn.textContent = labels.copy;
        btn.classList.remove("done");
      }, 1400);
    });
    wrap.append(btn);
  }
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
}

/** Finds ```mermaid blocks and replaces them with diagrams. */
export async function renderDiagrams(root: HTMLElement, dark: boolean, labels: EnhanceLabels): Promise<void> {
  const blocks = [...root.querySelectorAll<HTMLElement>("pre > code.language-mermaid")];
  if (blocks.length === 0) return;
  const theme = dark ? "dark" : "default";
  const placeholders = blocks.map((code) => {
    const source = code.textContent ?? "";
    const pre = code.parentElement!;
    const box = document.createElement("div");
    box.className = "mermaid-block";
    box.dataset.source = source;
    const cached = svgCache.get(`${theme}\n${source}`);
    if (cached) box.innerHTML = cached;
    else box.append(pre.cloneNode(true));
    pre.replaceWith(box);
    return { box, source, cached: Boolean(cached) };
  });
  if (placeholders.every((p) => p.cached)) return;

  const mermaid = await loadMermaid();
  if (mermaidTheme !== theme) {
    // A concrete font (not "inherit") so Mermaid measures labels with the font it draws them in.
    const fontFamily = getComputedStyle(document.documentElement).getPropertyValue("--ui-font").trim() || "sans-serif";
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme, fontFamily });
    mermaidTheme = theme;
  }
  for (const { box, source, cached } of placeholders) {
    if (cached || !box.isConnected) continue;
    try {
      const { svg } = await mermaid.render(`um-diagram-${++diagramSeq}`, source);
      svgCache.set(`${theme}\n${source}`, svg);
      if (svgCache.size > 200) svgCache.delete(svgCache.keys().next().value!);
      box.innerHTML = svg;
    } catch (err) {
      box.replaceChildren(diagramError(source, err, labels));
    } finally {
      // Mermaid leaves a temporary element in <body> when rendering fails.
      document.getElementById(`dum-diagram-${diagramSeq}`)?.remove();
    }
  }
}

function diagramError(source: string, err: unknown, labels: EnhanceLabels): HTMLElement {
  const box = document.createElement("div");
  box.className = "diagram-error";
  const title = document.createElement("p");
  title.className = "diagram-error-title";
  title.textContent = labels.diagramError;
  const msg = document.createElement("pre");
  msg.className = "diagram-error-message";
  msg.textContent = err instanceof Error ? err.message : String(err);
  const pre = document.createElement("pre");
  const code = document.createElement("code");
  code.textContent = source;
  pre.append(code);
  box.append(title, msg, pre);
  return box;
}
