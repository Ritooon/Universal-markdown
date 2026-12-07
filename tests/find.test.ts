import { describe, expect, it } from "vitest";
import { PreviewFind, fold } from "../src/find";

describe("PreviewFind", () => {
  it("highlights matches across elements and restores the DOM", () => {
    const root = document.createElement("div");
    root.innerHTML = "<p>Le plan du <strong>Plan</strong> final</p><p>aucun</p>";
    const before = root.innerHTML;
    const find = new PreviewFind(root);
    expect(find.search("plan")).toBe(2);
    expect(root.querySelectorAll("mark.find-hit").length).toBe(2);
    expect(root.querySelector("mark.current")?.textContent).toBe("plan");
    find.next();
    expect(find.current).toBe(1);
    find.next();
    expect(find.current).toBe(0);
    find.previous();
    expect(find.current).toBe(1);
    find.clear();
    expect(root.innerHTML).toBe(before);
    expect(find.search("")).toBe(0);
  });

  it("ignores accents and case", () => {
    const root = document.createElement("div");
    root.innerHTML = "<h2>Étape 1</h2><p>étape, ETAPE</p>";
    const find = new PreviewFind(root);
    expect(find.search("etape")).toBe(3);
    expect(root.querySelector("mark")?.textContent).toBe("Étape");
    expect(fold("Ça va")).toBe("ca va");
  });
});
