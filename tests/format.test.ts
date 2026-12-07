import { describe, expect, it } from "vitest";
import { EditorSelection, EditorState } from "@codemirror/state";
import { codeBlock, link, linePrefix, table, wrap, type FormatCommand } from "../src/format";

/** "¦" marks the cursor, "«" and "»" a selection. */
function run(input: string, cmd: FormatCommand): string {
  const anchor = input.includes("«") ? input.indexOf("«") : input.indexOf("¦");
  const clean = input.replace(/[«»¦]/g, "");
  const head = input.includes("»") ? input.indexOf("»") - 1 : anchor;
  const state = EditorState.create({ doc: clean, selection: EditorSelection.single(anchor, head) });
  const next = state.update(cmd(state)!).state;
  const sel = next.selection.main;
  const doc = next.sliceDoc();
  return sel.empty
    ? doc.slice(0, sel.from) + "¦" + doc.slice(sel.from)
    : doc.slice(0, sel.from) + "«" + doc.slice(sel.from, sel.to) + "»" + doc.slice(sel.to);
}

describe("format commands", () => {
  it("wraps and unwraps bold", () => {
    expect(run("un «mot» ici", wrap("**"))).toBe("un **«mot»** ici");
    expect(run("un **«mot»** ici", wrap("**"))).toBe("un «mot» ici");
    expect(run("un «**mot**» ici", wrap("**"))).toBe("un «mot» ici");
    expect(run("vide ¦", wrap("**", "**", "gras"))).toBe("vide **«gras»**");
  });

  it("toggles heading, quote and lists on selected lines", () => {
    expect(run("«Titre»", linePrefix("heading", 2))).toBe("## «Titre»");
    expect(run("## «Titre»", linePrefix("heading", 2))).toBe("«Titre»");
    expect(run("# «Titre»", linePrefix("heading", 3))).toBe("### «Titre»");
    expect(run("«a\nb»", linePrefix("bullet"))).toBe("- «a\n- b»");
    expect(run("«- a\n- b»", linePrefix("bullet"))).toBe("«a\nb»");
    expect(run("«- a\nb»", linePrefix("ordered"))).toBe("«1. a\n2. b»");
    expect(run("«a»", linePrefix("task"))).toBe("- [ ] «a»");
    expect(run("  «a»", linePrefix("quote"))).toBe("  > «a»");
  });

  it("inserts links with the URL selected", () => {
    expect(run("voir «la doc»", link(false, "texte"))).toBe("voir [la doc](«url»)");
    expect(run("«https://x.fr»", link(false, "texte"))).toBe("[«texte»](https://x.fr)");
    expect(run("¦", link(true, "image"))).toBe("![image](«url»)");
  });

  it("inserts blocks on their own lines", () => {
    expect(run("texte¦", codeBlock)).toBe("texte\n\n```¦\n\n```\n");
    expect(run("a¦\n\nb", codeBlock)).toBe("a\n\n```¦\n\n```\n\nb");
    expect(run("¦", table)).toBe("| ¦Colonne | Colonne |\n| --- | --- |\n|  |  |\n");
  });
});
