// Find in the rendered preview: wraps matches in <mark> elements.

/**
 * Lowercases and strips accents one UTF-16 unit at a time, so that indexes in
 * the folded string match the original ("Étape" → "etape").
 */
export function fold(text: string): string {
  let out = "";
  for (const unit of text.split("")) {
    const f = unit.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    out += f.length === 1 ? f : unit;
  }
  return out;
}

export class PreviewFind {
  private hits: HTMLElement[] = [];
  private index = -1;

  constructor(private readonly container: HTMLElement) {}

  get count(): number {
    return this.hits.length;
  }

  get current(): number {
    return this.index;
  }

  /** Highlights every case-insensitive occurrence of `query`; returns the count. */
  search(query: string): number {
    this.clear();
    if (!query) return 0;
    const needle = fold(query);
    const walker = document.createTreeWalker(this.container, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) =>
        n.parentElement?.closest("script, style, .front-matter:not([open]) pre")
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      const text = node.data;
      const lower = fold(text);
      let pos = lower.indexOf(needle);
      if (pos < 0) continue;
      const frag = document.createDocumentFragment();
      let last = 0;
      while (pos >= 0) {
        frag.append(text.slice(last, pos));
        const mark = document.createElement("mark");
        mark.className = "find-hit";
        mark.textContent = text.slice(pos, pos + needle.length);
        frag.append(mark);
        this.hits.push(mark);
        last = pos + needle.length;
        pos = lower.indexOf(needle, last);
      }
      frag.append(text.slice(last));
      node.replaceWith(frag);
    }
    if (this.hits.length) this.go(0);
    return this.hits.length;
  }

  next() {
    if (this.hits.length) this.go((this.index + 1) % this.hits.length);
  }

  previous() {
    if (this.hits.length) this.go((this.index - 1 + this.hits.length) % this.hits.length);
  }

  private go(i: number) {
    this.hits[this.index]?.classList.remove("current");
    this.index = i;
    const el = this.hits[i];
    el.classList.add("current");
    el.scrollIntoView?.({ block: "center" });
  }

  clear() {
    for (const mark of this.hits) {
      const parent = mark.parentNode;
      if (!parent) continue;
      mark.replaceWith(document.createTextNode(mark.textContent ?? ""));
      parent.normalize();
    }
    this.hits = [];
    this.index = -1;
  }
}
