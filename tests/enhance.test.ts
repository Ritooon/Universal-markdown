import { describe, expect, it } from "vitest";
import { addCopyButtons } from "../src/enhance";

const labels = { copy: "Copier", copied: "Copié", diagramError: "Erreur" };

describe("addCopyButtons", () => {
  it("wraps code blocks once and skips front matter", () => {
    const root = document.createElement("article");
    root.innerHTML =
      '<details class="front-matter"><pre><code>a: 1</code></pre></details><pre><code>x</code></pre>';
    addCopyButtons(root, labels);
    addCopyButtons(root, labels);
    expect(root.querySelectorAll(".code-block").length).toBe(1);
    expect(root.querySelectorAll(".copy-btn").length).toBe(1);
  });
});
