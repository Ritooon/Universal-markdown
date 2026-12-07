import { describe, expect, it } from "vitest";
import { renderMarkdown, slugify, splitFrontMatter } from "../src/markdown";
import { resolveRef, relativeTo, splitFragment, hasScheme, dirname } from "../src/paths";

describe("renderMarkdown", () => {
  it("renders GFM: tables, task lists, strikethrough, autolinks, footnotes", () => {
    const src = [
      "| a | b |",
      "|---|---|",
      "| 1 | 2 |",
      "",
      "- [x] fait",
      "- [ ] à faire",
      "",
      "~~barré~~ https://example.com",
      "",
      "Texte[^1]",
      "",
      "[^1]: Note.",
    ].join("\n");
    const { html } = renderMarkdown(src);
    expect(html).toContain("<table>");
    expect(html).toMatch(/<input[^>]*checked[^>]*type="checkbox"/);
    expect(html).toContain("<s>barré</s>");
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('class="footnotes"');
  });

  it("builds a table of contents with stable ids", () => {
    const { html, toc } = renderMarkdown("# Titre\n\n## Été 2026 !\n\n### Détails");
    expect(toc).toEqual([
      { level: 1, text: "Titre", id: "titre" },
      { level: 2, text: "Été 2026 !", id: "été-2026-" },
      { level: 3, text: "Détails", id: "détails" },
    ]);
    expect(html).toContain('id="été-2026-"');
  });

  it("strips scripts, iframes and event handlers", () => {
    const { html } = renderMarkdown(
      '<script>alert(1)</script><iframe src="x"></iframe><img src="a.png" onerror="alert(1)"><a href="javascript:alert(1)">x</a>',
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("javascript:");
  });

  it("blocks remote images unless allowed and resolves local ones", () => {
    const src = "![a](https://example.com/a.png) ![b](img/b.png)";
    const { html } = renderMarkdown(src, { resolveImage: (s) => `asset://${s}` });
    expect(html).toContain('data-remote-src="https://example.com/a.png"');
    expect(html).not.toContain(' src="https://example.com/a.png"');
    expect(html).toContain('src="asset://img/b.png"');

    const allowed = renderMarkdown(src, { allowRemoteImages: true }).html;
    expect(allowed).toContain('src="https://example.com/a.png"');
  });

  it("hides or boxes YAML front matter", () => {
    const src = "---\ntitle: Plan\n---\n# Plan";
    expect(splitFrontMatter(src)).toEqual({ frontMatter: "title: Plan", body: "# Plan" });
    expect(renderMarkdown(src, { frontMatter: "hidden" }).html).not.toContain("title: Plan");
    const boxed = renderMarkdown(src, { frontMatter: "box" }).html;
    expect(boxed).toContain('class="front-matter"');
    expect(boxed).toContain("title: Plan");
    // A horizontal rule later in the document is not front matter.
    expect(splitFrontMatter("# A\n---\nb").frontMatter).toBeNull();
  });

  it("renders a 1 MB document quickly", () => {
    const section = "## Section\n\nUn paragraphe avec du **gras**, du `code` et un [lien](a.md).\n\n- item\n- item\n\n";
    const src = section.repeat(Math.ceil(1_000_000 / section.length));
    const start = performance.now();
    renderMarkdown(src);
    // jsdom is much slower than a webview; this guards against quadratic slowdowns.
    expect(performance.now() - start).toBeLessThan(8000);
  });

  it("deduplicates heading ids", () => {
    const { toc } = renderMarkdown("## Notes\n\n## Notes\n\n## Notes");
    expect(toc.map((e) => e.id)).toEqual(["notes", "notes-1", "notes-2"]);
  });

  it("slugifies like GitHub", () => {
    expect(slugify("Hello, World!")).toBe("hello-world");
    expect(slugify("  F1 — Ouverture ")).toBe("f1--ouverture");
  });
});

describe("paths", () => {
  it("resolves relative and root-relative refs (POSIX)", () => {
    expect(resolveRef("/r/docs", "/r", "img/a.png")).toBe("/r/docs/img/a.png");
    expect(resolveRef("/r/docs", "/r", "../README.md")).toBe("/r/README.md");
    expect(resolveRef("/r/docs", "/r", "/assets/x%20y.png")).toBe("/r/assets/x y.png");
    expect(resolveRef("/r/docs", "/r", "./b.md?raw=1")).toBe("/r/docs/b.md");
  });

  it("resolves refs on Windows paths", () => {
    expect(resolveRef("C:\\r\\docs", "C:\\r", "../img/a.png")).toBe("C:\\r\\img\\a.png");
    expect(dirname("C:\\r\\docs\\a.md")).toBe("C:\\r\\docs");
  });

  it("splits fragments and detects schemes", () => {
    expect(splitFragment("a.md#intro")).toEqual({ path: "a.md", fragment: "intro" });
    expect(hasScheme("https://x")).toBe(true);
    expect(hasScheme("mailto:a@b")).toBe(true);
    expect(hasScheme("C:\\x")).toBe(false);
    expect(hasScheme("docs/a.md")).toBe(false);
  });

  it("computes relative paths", () => {
    expect(relativeTo("/r", "/r/docs/a.md")).toBe("docs/a.md");
    expect(relativeTo("/r", "/rx/a.md")).toBe("/rx/a.md");
  });
});
