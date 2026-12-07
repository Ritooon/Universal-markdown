// Sidebar file tree: lazy folder rendering, name filter, keyboard navigation.

import type { TreeNode } from "./ipc";
import { relativeTo } from "./paths";
import { t } from "./i18n";

const MAX_FILTER_RESULTS = 500;

export class Sidebar {
  private tree: TreeNode | null = null;
  private expanded = new Set<string>();
  private active: string | null = null;
  /** Last item the user clicked or moved to with the keyboard (file or folder). */
  private selected: { path: string; isDir: boolean } | null = null;
  private filter = "";
  private files: TreeNode[] = [];

  constructor(
    private readonly list: HTMLElement,
    private readonly onOpen: (path: string) => void,
    /** Right click (or the context-menu key) on an item, or on empty space (path null). */
    private readonly onContextMenu: (path: string | null, isDir: boolean, event: MouseEvent) => void = () => {},
  ) {
    list.setAttribute("role", "tree");
    list.addEventListener("click", (e) => this.handleClick(e));
    list.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const el = (e.target as HTMLElement).closest<HTMLElement>(".tree-item");
      el?.focus();
      if (el) this.select(el);
      this.onContextMenu(el?.dataset.path ?? null, el?.classList.contains("dir") ?? true, e);
    });
    list.addEventListener("keydown", (e) => this.handleKey(e));
  }

  setTree(tree: TreeNode | null) {
    const rootChanged = this.tree?.path !== tree?.path;
    this.tree = tree;
    if (rootChanged) this.expanded.clear();
    this.files = [];
    if (tree) collectFiles(tree, this.files);
    if (this.active) this.revealAncestors(this.active);
    this.render();
  }

  /** Expands a folder (used after creating something inside it). */
  expand(path: string) {
    this.expanded.add(path);
    this.render();
  }

  /** Files in display order (depth-first), used for previous / next. */
  orderedFiles(): string[] {
    return this.files.map((f) => f.path);
  }

  setFilter(value: string) {
    this.filter = value.trim().toLowerCase();
    this.render();
  }

  /**
   * Folder where "new file" creates: the selected folder, else the folder of
   * the selected file, else the folder of the open file, else the root.
   */
  targetFolder(dirnameOf: (p: string) => string): string | null {
    if (!this.tree) return null;
    if (this.selected && this.nodeFor(this.selected.path)) {
      return this.selected.isDir ? this.selected.path : dirnameOf(this.selected.path);
    }
    if (this.active && this.active.startsWith(this.tree.path)) return dirnameOf(this.active);
    return this.tree.path;
  }

  setActive(path: string | null) {
    this.active = path;
    if (path) this.selected = { path, isDir: false };
    if (path) this.revealAncestors(path);
    this.render();
    this.list.querySelector<HTMLElement>(".active")?.scrollIntoView({ block: "nearest" });
  }

  private revealAncestors(path: string) {
    if (!this.tree) return;
    const walk = (node: TreeNode): boolean => {
      if (!node.isDir) return node.path === path;
      for (const c of node.children ?? []) {
        if (walk(c)) {
          if (node !== this.tree) this.expanded.add(node.path);
          return true;
        }
      }
      return false;
    };
    walk(this.tree);
  }

  render() {
    const frag = document.createDocumentFragment();
    if (!this.tree) {
      this.list.replaceChildren();
      return;
    }
    if (this.filter) {
      const matches = this.files.filter((f) => f.name.toLowerCase().includes(this.filter));
      for (const f of matches.slice(0, MAX_FILTER_RESULTS)) {
        const rel = relativeTo(this.tree.path, f.path);
        frag.append(this.item(f, 0, rel));
      }
      if (matches.length === 0) frag.append(note(t.noMatch));
    } else {
      const children = this.tree.children ?? [];
      if (children.length === 0) frag.append(note(t.emptyFolder));
      for (const c of children) this.renderNode(c, 0, frag);
    }
    this.list.replaceChildren(frag);
  }

  private renderNode(node: TreeNode, depth: number, out: DocumentFragment) {
    out.append(this.item(node, depth));
    if (node.isDir && this.expanded.has(node.path)) {
      for (const c of node.children ?? []) this.renderNode(c, depth + 1, out);
    }
  }

  private item(node: TreeNode, depth: number, label?: string): HTMLElement {
    const el = document.createElement("div");
    el.className = "tree-item" + (node.isDir ? " dir" : " file");
    el.setAttribute("role", "treeitem");
    el.tabIndex = -1;
    el.dataset.path = node.path;
    el.style.setProperty("--depth", String(depth));
    el.title = label ?? node.name;
    if (node.isDir) {
      const open = this.expanded.has(node.path);
      el.setAttribute("aria-expanded", String(open));
      if (open) el.classList.add("open");
    }
    if (this.selected?.path === node.path) el.classList.add("selected");
    if (node.path === this.active) {
      el.classList.add("active");
      el.setAttribute("aria-selected", "true");
    }
    const icon = document.createElement("span");
    icon.className = "icon";
    icon.setAttribute("aria-hidden", "true");
    const text = document.createElement("span");
    text.className = "label";
    text.textContent = label ?? node.name;
    el.append(icon, text);
    return el;
  }

  private nodeFor(path: string): TreeNode | undefined {
    const find = (n: TreeNode): TreeNode | undefined => {
      if (n.path === path) return n;
      for (const c of n.children ?? []) {
        if (path.startsWith(c.path)) {
          const r = find(c);
          if (r) return r;
        }
      }
      return undefined;
    };
    return this.tree ? find(this.tree) : undefined;
  }

  private select(el: HTMLElement) {
    this.selected = { path: el.dataset.path!, isDir: el.classList.contains("dir") };
    for (const other of this.list.querySelectorAll(".tree-item.selected")) other.classList.remove("selected");
    el.classList.add("selected");
  }

  private activate(el: HTMLElement) {
    const path = el.dataset.path!;
    this.select(el);
    if (el.classList.contains("dir")) {
      if (this.expanded.has(path)) this.expanded.delete(path);
      else this.expanded.add(path);
      this.render();
      this.focusPath(path);
    } else {
      this.onOpen(path);
    }
  }

  private focusPath(path: string) {
    const el = [...this.list.querySelectorAll<HTMLElement>(".tree-item")].find((e) => e.dataset.path === path);
    el?.focus();
  }

  /** Puts keyboard focus on the tree (active item, else the first). */
  focus() {
    const el =
      this.list.querySelector<HTMLElement>(".tree-item.active") ??
      this.list.querySelector<HTMLElement>(".tree-item");
    el?.focus();
  }

  private handleClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>(".tree-item");
    if (el) this.activate(el);
  }

  private handleKey(e: KeyboardEvent) {
    const items = [...this.list.querySelectorAll<HTMLElement>(".tree-item")];
    const current = document.activeElement as HTMLElement | null;
    const i = current ? items.indexOf(current) : -1;
    const move = (j: number) => {
      const el = items[Math.max(0, Math.min(items.length - 1, j))];
      if (!el) return;
      el.focus();
      this.select(el);
    };
    switch (e.key) {
      case "ArrowDown":
        move(i + 1);
        break;
      case "ArrowUp":
        move(i - 1);
        break;
      case "Home":
        move(0);
        break;
      case "End":
        move(items.length - 1);
        break;
      case "ArrowRight":
        if (current?.classList.contains("dir") && !this.expanded.has(current.dataset.path!)) this.activate(current);
        else move(i + 1);
        break;
      case "ArrowLeft": {
        if (current?.classList.contains("dir") && this.expanded.has(current.dataset.path!)) {
          this.activate(current);
        } else if (current) {
          // Jump to the parent folder.
          const node = this.nodeFor(current.dataset.path!);
          const parent = items
            .slice(0, i)
            .reverse()
            .find((el) => el.classList.contains("dir") && node && node.path.startsWith(el.dataset.path!));
          parent?.focus();
        }
        break;
      }
      case "Enter":
      case " ":
        if (current) this.activate(current);
        break;
      default:
        return;
    }
    e.preventDefault();
  }
}

function collectFiles(node: TreeNode, out: TreeNode[]) {
  for (const c of node.children ?? []) {
    if (c.isDir) collectFiles(c, out);
    else out.push(c);
  }
}

function note(text: string): HTMLElement {
  const p = document.createElement("p");
  p.className = "tree-note";
  p.textContent = text;
  return p;
}
