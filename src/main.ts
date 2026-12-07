import "katex/dist/katex.min.css";
import "./styles/app.css";
import "./styles/reading.css";

import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog, message, ask } from "@tauri-apps/plugin-dialog";
import { Menu } from "@tauri-apps/api/menu";
import { openUrl } from "@tauri-apps/plugin-opener";

import { api, DEFAULT_SETTINGS, type Doc, type FsChange, type Settings, type ThemeMode, type ViewMode } from "./ipc";
import { renderMarkdown, type TocEntry } from "./markdown";
import { basename, dirname, hasScheme, isMarkdownPath, relativeTo, resolveRef, splitFragment } from "./paths";
import { Sidebar } from "./sidebar";
import { SourceEditor } from "./editor";
import { PreviewFind } from "./find";
import { addCopyButtons, renderDiagrams } from "./enhance";
import { loadHighlighter } from "./highlight";
import { promptText } from "./dialogs";
import { codeBlock, linePrefix, link, makeTable, rule, wrap, type FormatCommand } from "./format";
import { t, uiLang } from "./i18n";
import { icons } from "./icons";

const isMac = navigator.userAgent.includes("Mac");
const isWindows = navigator.userAgent.includes("Windows");
const MOD = isMac ? "⌘" : "Ctrl+";
const MIN_FONT = 11;
const MAX_FONT = 28;
const SPLIT_RENDER_DELAY = 120;

document.documentElement.lang = uiLang;
const app = document.getElementById("app")!;
app.innerHTML = `
  <aside class="sidebar" aria-label="Fichiers">
    <div class="sidebar-head">
      <button class="icon-btn" data-action="open-folder" title="${t.openFolder} (${MOD}O)">${icons.folder}</button>
      <span class="root-name"></span>
      <button class="icon-btn" data-action="new-file" title="${t.newFileHere} (${isMac ? "⌥⌘" : "Ctrl+Alt+"}N)" hidden>${icons.newFile}</button>
      <button class="icon-btn" data-action="pin-root" title="${t.pinFolder}" aria-pressed="false" hidden>${icons.pin}</button>
    </div>
    <div class="shortcuts"></div>
    <input class="filter" type="search" placeholder="${t.filterPlaceholder}" aria-label="${t.filterPlaceholder}" spellcheck="false" />
    <div class="tree"></div>
  </aside>
  <div class="resizer" role="separator" aria-orientation="vertical"></div>
  <main class="main">
    <header class="toolbar">
      <button class="icon-btn" data-action="toggle-sidebar" title="${t.toggleSidebar} (${MOD}\\)">${icons.sidebar}</button>
      <nav class="breadcrumb" aria-label="Chemin"></nav>
      <span class="dirty-dot" title="${t.unsaved}" hidden></span>
      <button class="icon-btn star" data-action="toggle-favorite" title="${t.addFavorite} (${MOD}D)" aria-pressed="false" hidden>${icons.star}</button>
      <span class="spacer"></span>
      <div class="segmented" role="group">
        <button class="icon-btn" data-action="view-preview" title="${t.viewPreview} (${MOD}U)" aria-pressed="false">${icons.preview}</button>
        <button class="icon-btn" data-action="view-source" title="${t.viewSource} (${MOD}U)" aria-pressed="false">${icons.source}</button>
        <button class="icon-btn" data-action="view-split" title="${t.viewSplit} (${isMac ? "⌥⌘" : "Ctrl+Alt+"}U)" aria-pressed="false">${icons.split}</button>
      </div>
      <button class="icon-btn toggle" data-action="follow-end" title="${t.followEnd}" aria-pressed="false">${icons.follow}</button>
      <button class="icon-btn toggle" data-action="toc" title="${t.toc}" aria-pressed="false">${icons.toc}</button>
      <button class="icon-btn" data-action="theme" title="${t.theme}">${icons.theme}</button>
      <button class="icon-btn" data-action="settings" title="${t.settings} (${MOD},)">${icons.settings}</button>
    </header>
    <div class="notice" hidden></div>
    <div class="conflict notice" hidden>
      <span>${t.conflict}</span>
      <button data-action="conflict-reload">${t.reload}</button>
      <button data-action="conflict-keep">${t.keepMine}</button>
    </div>
    <div class="findbar" hidden>
      <input type="search" placeholder="${t.find}" aria-label="${t.find}" spellcheck="false" />
      <span class="find-count"></span>
      <button class="icon-btn" data-action="find-prev" title="${t.findPrev}">${icons.up}</button>
      <button class="icon-btn" data-action="find-next" title="${t.findNext}">${icons.down}</button>
      <button class="icon-btn" data-action="find-close" title="${t.findClose}">${icons.close}</button>
    </div>
    <div class="content">
      <div class="editor-pane" hidden>
        <div class="format-bar" role="toolbar" aria-label="${t.fmtToolbar}"></div>
        <div class="editor-host"></div>
      </div>
      <div class="scroller" tabindex="-1">
        <article class="markdown-body"></article>
      </div>
      <nav class="toc-panel" aria-label="${t.toc}" hidden></nav>
    </div>
  </main>
  <div class="settings-popover" role="dialog" aria-label="${t.settings}" hidden>
    <label class="row">${t.readingTheme}
      <select name="readingTheme">
        <option value="github">${t.themeGithub}</option>
        <option value="sepia">${t.themeSepia}</option>
        <option value="minimal">${t.themeMinimal}</option>
        <option value="editorial">${t.themeEditorial}</option>
      </select>
    </label>
    <label class="row">${t.textFont}
      <input type="text" name="textFont" list="text-fonts" placeholder="${t.fontDefault}" spellcheck="false" />
    </label>
    <label class="row">${t.codeFont}
      <input type="text" name="codeFont" list="code-fonts" placeholder="${t.fontDefault}" spellcheck="false" />
    </label>
    <datalist id="text-fonts">
      <option value="system-ui"></option><option value="Georgia"></option><option value="Charter"></option>
      <option value="Palatino"></option><option value="Helvetica"></option><option value="Segoe UI"></option>
      <option value="Noto Sans"></option><option value="Noto Serif"></option><option value="Inter"></option>
    </datalist>
    <datalist id="code-fonts">
      <option value="ui-monospace"></option><option value="SF Mono"></option><option value="Menlo"></option>
      <option value="Consolas"></option><option value="Cascadia Code"></option><option value="JetBrains Mono"></option>
      <option value="Fira Code"></option><option value="DejaVu Sans Mono"></option>
    </datalist>
    <hr />
    <label><input type="checkbox" name="showAllText" /> ${t.showAllText}</label>
    <label><input type="checkbox" name="showHidden" /> ${t.showHidden}</label>
    <label><input type="checkbox" name="showFrontMatter" /> ${t.showFrontMatter}</label>
    <label><input type="checkbox" name="lineNumbers" /> ${t.lineNumbers}</label>
    <label><input type="checkbox" name="math" /> ${t.mathEnabled}</label>
    <label class="row">${t.contentWidth}
      <select name="contentWidth">
        <option value="narrow">${t.narrow}</option>
        <option value="medium">${t.medium}</option>
        <option value="wide">${t.wide}</option>
        <option value="full">${t.full}</option>
      </select>
    </label>
    <label class="row">${t.fontSize}
      <input type="range" name="fontSize" min="${MIN_FONT}" max="${MAX_FONT}" step="1" />
    </label>
  </div>
  <div class="drop-overlay" hidden><span>${t.dropHere}</span></div>
`;

const $ = <T extends HTMLElement>(sel: string) => app.querySelector<T>(sel)!;
const els = {
  sidebar: $("aside.sidebar"),
  rootName: $(".root-name"),
  pinRoot: $("[data-action=pin-root]"),
  newFileBtn: $("[data-action=new-file]"),
  shortcuts: $(".shortcuts"),
  star: $(".star"),
  filter: $<HTMLInputElement>(".filter"),
  tree: $(".tree"),
  resizer: $(".resizer"),
  breadcrumb: $(".breadcrumb"),
  dirtyDot: $(".dirty-dot"),
  notice: $(".notice:not(.conflict)"),
  conflict: $(".conflict"),
  findbar: $(".findbar"),
  findInput: $<HTMLInputElement>(".findbar input"),
  findCount: $(".find-count"),
  editorPane: $(".editor-pane"),
  editorHost: $(".editor-host"),
  formatBar: $(".format-bar"),
  scroller: $(".scroller"),
  article: $("article"),
  toc: $(".toc-panel"),
  settings: $(".settings-popover"),
  drop: $(".drop-overlay"),
};

// ---------------------------------------------------------------- state

let settings: Settings = { ...DEFAULT_SETTINGS };
let root: string | null = null;
let currentFile: string | null = null;
/** The open file as last read from or written to disk. */
let doc: Doc | null = null;
/** Text shown in the preview (the editor buffer in split mode). */
let renderedText: string | null = null;
let renderSeq = 0;
let conflictPending = false;
let splitTimer: number | undefined;

const sidebar = new Sidebar(
  els.tree,
  (path) => void openFile(path),
  (path, isDir, event) => void showTreeMenu(path, isDir, event),
);
const finder = new PreviewFind(els.article);

// ---------------------------------------------------------------- formatting toolbar

const fmt = {
  bold: wrap("**", "**", t.fmtBoldText),
  italic: wrap("*", "*", t.fmtItalicText),
  strike: wrap("~~", "~~", t.fmtStrikeText),
  code: wrap("`", "`", "code"),
  link: link(false, t.fmtLinkText),
  image: link(true, t.fmtImageText),
  bullets: linePrefix("bullet"),
  numbers: linePrefix("ordered"),
  tasks: linePrefix("task"),
  quote: linePrefix("quote"),
  codeBlock,
  table: makeTable(t.fmtColumn),
  rule,
} satisfies Record<string, FormatCommand>;

const FORMAT_GROUPS: (keyof typeof fmt)[][] = [
  ["bold", "italic", "strike", "code"],
  ["link", "image"],
  ["bullets", "numbers", "tasks", "quote"],
  ["codeBlock", "table", "rule"],
];
const FORMAT_LABELS: Record<keyof typeof fmt, string> = {
  bold: `${t.fmtBold} (${MOD}B)`,
  italic: `${t.fmtItalic} (${MOD}I)`,
  strike: t.fmtStrike,
  code: t.fmtCode,
  link: `${t.fmtLink} (${MOD}K)`,
  image: t.fmtImage,
  bullets: t.fmtBullets,
  numbers: t.fmtNumbers,
  tasks: t.fmtTasks,
  quote: t.fmtQuote,
  codeBlock: t.fmtCodeBlock,
  table: t.fmtTable,
  rule: t.fmtRule,
};

function buildFormatBar() {
  const heading = document.createElement("select");
  heading.className = "fmt-heading";
  heading.title = t.fmtHeading;
  heading.setAttribute("aria-label", t.fmtHeading);
  heading.innerHTML =
    `<option value="0">${t.fmtParagraph}</option>` +
    [1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${t.fmtHeading} ${n}</option>`).join("");
  heading.addEventListener("change", () => {
    const level = Number(heading.value);
    editor.format(level ? linePrefix("heading", level) : clearHeading);
    syncHeadingSelect();
  });
  els.formatBar.append(heading);
  for (const group of FORMAT_GROUPS) {
    const sep = document.createElement("span");
    sep.className = "fmt-sep";
    els.formatBar.append(sep);
    for (const name of group) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "icon-btn";
      b.dataset.fmt = name;
      b.title = FORMAT_LABELS[name];
      b.setAttribute("aria-label", FORMAT_LABELS[name]);
      b.innerHTML = icons[name];
      els.formatBar.append(b);
    }
  }
  // Keep the editor's selection: buttons must not take focus on click.
  els.formatBar.addEventListener("mousedown", (e) => {
    if ((e.target as HTMLElement).closest("button")) e.preventDefault();
  });
  els.formatBar.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button[data-fmt]");
    if (b) editor.format(fmt[b.dataset.fmt as keyof typeof fmt]);
  });
}

/** Removes any heading marks from the selected lines. */
const clearHeading: FormatCommand = (state) => {
  const changes = [];
  const seen = new Set<number>();
  for (const r of state.selection.ranges) {
    for (let pos = r.from; pos <= r.to; ) {
      const line = state.doc.lineAt(pos);
      if (!seen.has(line.number)) {
        seen.add(line.number);
        const m = /^(\s*)(#{1,6}\s+)/.exec(line.text);
        if (m) changes.push({ from: line.from + m[1].length, to: line.from + m[0].length });
      }
      pos = line.to + 1;
    }
  }
  return { changes };
};

/** Shows the heading level of the line under the cursor in the dropdown. */
function syncHeadingSelect() {
  const select = els.formatBar.querySelector<HTMLSelectElement>(".fmt-heading");
  if (!select) return;
  const state = editor.view.state;
  const line = state.doc.lineAt(state.selection.main.head);
  const m = /^\s*(#{1,6})\s/.exec(line.text);
  select.value = String(m ? m[1].length : 0);
}

const editor = new SourceEditor(
  els.editorHost,
  {
    formatKeys: [
      { key: "Mod-b", run: fmt.bold },
      { key: "Mod-i", run: fmt.italic },
      { key: "Mod-k", run: fmt.link },
    ],
    onSelection: () => syncHeadingSelect(),
    onChange: () => {
      updateDirty();
      if (settings.viewMode === "split") {
        clearTimeout(splitTimer);
        splitTimer = window.setTimeout(() => renderPreview(editor.getText(), true), SPLIT_RENDER_DELAY);
      }
    },
    onSave: () => void save(),
    onScroll: (ratio) => {
      // Keeps the preview roughly aligned with the editor in split mode.
      if (settings.viewMode !== "split") return;
      const s = els.scroller;
      s.scrollTop = ratio * (s.scrollHeight - s.clientHeight);
    },
  },
  DEFAULT_SETTINGS.lineNumbers,
);
buildFormatBar();

function isDirty(): boolean {
  return doc !== null && editor.getText() !== doc.text;
}

let saveTimer: number | undefined;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void api.saveSettings(settings).catch(console.error), 300);
}

// ---------------------------------------------------------------- appearance

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function isDarkTheme(): boolean {
  return document.documentElement.dataset.theme === "dark";
}

function applyTheme() {
  const mode: ThemeMode = settings.theme;
  const dark = mode === "dark" || (mode === "system" && darkQuery.matches);
  const changed = isDarkTheme() !== dark;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  // Mermaid draws with fixed colors: redraw diagrams for the new theme.
  if (changed && renderedText !== null && els.article.querySelector(".mermaid-block")) rerender();
}

function rerender() {
  if (renderedText === null || !currentFile) return;
  const text = renderedText;
  renderedText = null;
  renderPreview(text, true);
}

/** Quotes a font name typed by the user for use in CSS. */
function cssFont(name: string): string {
  const clean = name.replace(/["\\;{}<>]/g, "").trim();
  return /^[a-z-]+$/i.test(clean) ? clean : `"${clean}"`;
}
darkQuery.addEventListener("change", applyTheme);

function applyAppearance() {
  applyTheme();
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--doc-font-size", `${settings.fontSize}px`);
  rootStyle.setProperty("--editor-font-size", `${Math.round(settings.fontSize * 0.875)}px`);
  rootStyle.setProperty("--sidebar-width", `${settings.sidebarWidth}px`);
  document.documentElement.dataset.width = settings.contentWidth;
  document.documentElement.dataset.reading = settings.readingTheme;
  setFontVar("text", settings.textFont);
  setFontVar("code", settings.codeFont);
  app.classList.toggle("sidebar-hidden", settings.sidebarHidden);
  applyViewMode();
  setPressed("follow-end", settings.followEnd);
  editor.setLineNumbers(settings.lineNumbers);
  for (const input of els.settings.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]")) {
    const value = settings[input.name as keyof Settings];
    if (input instanceof HTMLInputElement && input.type === "checkbox") input.checked = Boolean(value);
    else input.value = String(value);
  }
}

function setFontVar(kind: "text" | "code", value: string) {
  const html = document.documentElement;
  const attr = kind === "text" ? "textFont" : "codeFont";
  if (value.trim()) {
    html.dataset[attr] = "";
    html.style.setProperty(`--user-${kind}-font`, cssFont(value));
  } else {
    delete html.dataset[attr];
    html.style.removeProperty(`--user-${kind}-font`);
  }
}

function applyViewMode() {
  const mode = settings.viewMode;
  app.dataset.view = mode;
  els.editorPane.hidden = mode === "preview";
  els.scroller.hidden = mode === "source";
  els.toc.hidden = !settings.tocOpen || mode === "source";
  setPressed("toc", settings.tocOpen);
  setPressed("view-preview", mode === "preview");
  setPressed("view-source", mode === "source");
  setPressed("view-split", mode === "split");
}

function setPressed(action: string, on: boolean) {
  app.querySelector(`[data-action="${action}"]`)?.setAttribute("aria-pressed", String(on));
}

function setFontSize(size: number) {
  settings.fontSize = Math.max(MIN_FONT, Math.min(MAX_FONT, size));
  applyAppearance();
  persist();
}

function setViewMode(mode: ViewMode) {
  if (mode === settings.viewMode) return;
  const before = settings.viewMode;
  settings.viewMode = mode;
  closeFind();
  applyViewMode();
  persist();
  // Leaving the editor: show the buffer, edited or not.
  if (doc && mode !== "source" && before !== "preview") renderPreview(editor.getText(), true);
  if (mode !== "preview") requestAnimationFrame(() => editor.focus());
}

// ---------------------------------------------------------------- notices

function showNotice(text: string | null) {
  els.notice.hidden = !text;
  els.notice.textContent = text ?? "";
}

// ---------------------------------------------------------------- favorites & pinned folders

function isFavorite(path: string | null): boolean {
  return !!path && settings.favorites.some((f) => f.path === path);
}

function toggleFavorite(path: string | null = currentFile) {
  if (!path || !root) return;
  if (isFavorite(path)) settings.favorites = settings.favorites.filter((f) => f.path !== path);
  else settings.favorites = [...settings.favorites, { path, root: path.startsWith(root) ? root : dirname(path) }];
  persist();
  void renderShortcuts();
}

function togglePin(folder: string | null = root) {
  if (!folder) return;
  if (settings.pinnedFolders.includes(folder)) settings.pinnedFolders = settings.pinnedFolders.filter((f) => f !== folder);
  else settings.pinnedFolders = [...settings.pinnedFolders, folder];
  persist();
  void renderShortcuts();
}

let shortcutsSeq = 0;
async function renderShortcuts() {
  const seq = ++shortcutsSeq;
  const fav = isFavorite(currentFile);
  els.star.hidden = !currentFile;
  els.star.setAttribute("aria-pressed", String(fav));
  els.star.title = `${fav ? t.removeFavorite : t.addFavorite} (${MOD}D)`;
  const pinned = !!root && settings.pinnedFolders.includes(root);
  els.pinRoot.hidden = !root;
  els.newFileBtn.hidden = !root;
  els.pinRoot.setAttribute("aria-pressed", String(pinned));
  els.pinRoot.title = pinned ? t.unpinFolder : t.pinFolder;

  const favs = settings.favorites;
  const pins = settings.pinnedFolders;
  const exists = await api.pathsExist([...favs.map((f) => f.path), ...pins]).catch(() => [] as boolean[]);
  if (seq !== shortcutsSeq) return;
  const frag = document.createDocumentFragment();
  const section = (title: string) => {
    const h = document.createElement("h2");
    h.className = "section-title";
    h.textContent = title;
    frag.append(h);
  };
  const item = (kind: "favorite" | "pinned", path: string, ok: boolean, active: boolean) => {
    const el = document.createElement("div");
    el.className = `shortcut ${kind}` + (ok ? "" : " missing") + (active ? " active" : "");
    el.tabIndex = 0;
    el.dataset.path = path;
    el.title = ok ? path : `${t.missing} : ${path}`;
    const icon = document.createElement("span");
    icon.className = "icon";
    icon.innerHTML = kind === "favorite" ? icons.star : icons.folder;
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = basename(path);
    el.append(icon, label);
    frag.append(el);
  };
  if (favs.length) {
    section(t.favorites);
    favs.forEach((f, i) => item("favorite", f.path, exists[i] ?? true, f.path === currentFile));
  }
  if (pins.length) {
    section(t.pinned);
    pins.forEach((p, i) => item("pinned", p, exists[favs.length + i] ?? true, p === root));
  }
  els.shortcuts.replaceChildren(frag);
}

async function openShortcut(el: HTMLElement) {
  if (el.classList.contains("missing")) return;
  const path = el.dataset.path!;
  if (el.classList.contains("pinned")) {
    await openPath(path);
    return;
  }
  const fav = settings.favorites.find((f) => f.path === path);
  if (fav && fav.root !== root) await openPath(fav.root);
  if (root && path.startsWith(root)) await openFile(path);
  else await openPath(path);
}

els.shortcuts.addEventListener("click", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>(".shortcut");
  if (el) void openShortcut(el);
});
els.shortcuts.addEventListener("keydown", (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>(".shortcut");
  if (el && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    void openShortcut(el);
  }
});
els.shortcuts.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  const el = (e.target as HTMLElement).closest<HTMLElement>(".shortcut");
  if (!el) return;
  const path = el.dataset.path!;
  const pinned = el.classList.contains("pinned");
  void Menu.new({
    items: [
      pinned
        ? { text: t.unpinFolder, action: () => togglePin(path) }
        : { text: t.removeFavorite, action: () => toggleFavorite(path) },
      { item: "Separator" },
      { text: t.copyPath, action: () => void navigator.clipboard.writeText(path) },
    ],
  }).then((m) => m.popup());
});

// ---------------------------------------------------------------- file management

const revealLabel = isMac ? t.revealMac : isWindows ? t.revealWin : t.revealLinux;

async function showTreeMenu(path: string | null, isDir: boolean, _event: MouseEvent) {
  if (!root) return;
  const target = path ?? root;
  const dir = isDir ? target : dirname(target);
  const isRoot = target === root;
  type Item = { text: string; action: () => void; enabled?: boolean } | { item: "Separator" };
  const items: Item[] = [
    { text: t.newFile, action: () => void newFile(dir) },
    { text: t.newFolder, action: () => void newFolder(dir) },
    { item: "Separator" },
  ];
  if (!isDir) {
    items.push(
      { text: isFavorite(target) ? t.removeFavorite : t.addFavorite, action: () => toggleFavorite(target) },
      { text: t.openDefault, action: () => void api.openDefault(target).catch((e) => showNotice(String(e))) },
    );
  } else {
    const pinned = settings.pinnedFolders.includes(target);
    items.push({ text: pinned ? t.unpinFolder : t.pinFolder, action: () => togglePin(target) });
  }
  items.push(
    { text: revealLabel, action: () => void api.reveal(target).catch((e) => showNotice(String(e))) },
    { text: t.copyPath, action: () => void navigator.clipboard.writeText(target) },
  );
  if (!isRoot) {
    items.push(
      { item: "Separator" },
      { text: t.rename, action: () => void renameItem(target) },
      { text: t.moveToTrash, action: () => void trashItem(target, isDir) },
    );
  }
  const menu = await Menu.new({ items });
  await menu.popup();
}

async function newFile(dir: string) {
  const name = await promptText(t.newFileTitle, "", t.ok, t.cancel);
  if (!name) return;
  try {
    const path = await api.createFile(dir, name);
    await refreshTree();
    if (dir !== root) sidebar.expand(dir);
    await openFile(path);
    if (settings.viewMode === "preview") setViewMode("source");
    editor.cursorToEnd();
    editor.focus();
  } catch (e) {
    showNotice(String(e));
  }
}

async function newFolder(parent: string) {
  const name = await promptText(t.newFolderTitle, "", t.ok, t.cancel);
  if (!name) return;
  try {
    const path = await api.createDir(parent, name);
    await refreshTree();
    sidebar.expand(path);
  } catch (e) {
    showNotice(String(e));
  }
}

/** Rewrites stored paths after a rename (favorites, pins, open file). */
function remapPaths(from: string, to: string) {
  const remap = (p: string) => (p === from ? to : p.startsWith(from) && /[\\/]/.test(p[from.length]) ? to + p.slice(from.length) : p);
  settings.favorites = settings.favorites.map((f) => ({ ...f, path: remap(f.path) }));
  settings.pinnedFolders = settings.pinnedFolders.map(remap);
  if (currentFile) currentFile = remap(currentFile);
  if (settings.lastFile) settings.lastFile = remap(settings.lastFile);
  persist();
}

async function renameItem(path: string) {
  const name = await promptText(t.renameTitle, basename(path), t.ok, t.cancel);
  if (!name || name === basename(path)) return;
  try {
    const renamed = await api.renamePath(path, name);
    remapPaths(path, renamed);
    await refreshTree();
    if (currentFile) sidebar.setActive(currentFile);
    renderBreadcrumb();
    updateDirty();
    void renderShortcuts();
  } catch (e) {
    showNotice(String(e));
  }
}

async function trashItem(path: string, isDir: boolean) {
  const question = (isDir ? t.trashFolderQuestion : t.trashQuestion).replace("{name}", basename(path));
  const yes = await ask(question, { kind: "warning", okLabel: t.moveToTrash, cancelLabel: t.cancel });
  if (!yes) return;
  try {
    await api.trashPath(path);
    const affected = currentFile && (currentFile === path || currentFile.startsWith(path + (path.includes("\\") ? "\\" : "/")));
    if (affected) {
      currentFile = null;
      doc = null;
      renderedText = null;
      showWelcome();
    }
    await refreshTree();
    void renderShortcuts();
  } catch (e) {
    showNotice(String(e));
  }
}

function updateDirty() {
  const dirty = isDirty();
  els.dirtyDot.hidden = !dirty;
  const name = currentFile ? basename(currentFile) : root ? basename(root) : "";
  document.title = `${dirty ? "• " : ""}${name ? `${name} · ` : ""}Universal Markdown`;
}

function showWelcome() {
  els.article.innerHTML = "";
  const box = document.createElement("div");
  box.className = "welcome";
  const h = document.createElement("h1");
  h.textContent = t.welcomeTitle;
  const p = document.createElement("p");
  p.textContent = root ? t.noFileSelected : t.welcomeText;
  box.append(h, p);
  if (!root) {
    const b = document.createElement("button");
    b.className = "primary";
    b.dataset.action = "open-folder";
    b.textContent = t.openFolder;
    box.append(b);
  }
  els.article.append(box);
  els.toc.replaceChildren();
  editor.setText("");
  editor.setReadOnly(true);
  renderBreadcrumb();
  updateDirty();
  void renderShortcuts();
}

// ---------------------------------------------------------------- unsaved changes

/** Asks what to do with unsaved changes. Returns false when the user cancels. */
async function confirmDiscard(): Promise<boolean> {
  if (!isDirty() || !currentFile) return true;
  const answer = await message(t.unsavedQuestion.replace("{name}", basename(currentFile)), {
    title: t.unsavedTitle,
    kind: "warning",
    buttons: { yes: t.save, no: t.discard, cancel: t.cancel },
  });
  if (answer === "Yes" || answer === t.save) return save();
  if (answer === "No" || answer === t.discard) {
    if (doc) editor.setText(doc.text);
    updateDirty();
    return true;
  }
  return false;
}

async function save(): Promise<boolean> {
  if (!currentFile || !doc) return false;
  const text = editor.getText();
  try {
    const mtime = await api.writeDoc(currentFile, { ...doc, text });
    doc = { ...doc, text, mtime };
    conflictPending = false;
    els.conflict.hidden = true;
    showNotice(null);
    updateDirty();
    if (settings.viewMode === "source") renderedText = null;
    return true;
  } catch (e) {
    showNotice(`${t.saveError} ${e}`);
    return false;
  }
}

// ---------------------------------------------------------------- folder & files

async function openPath(path: string) {
  if (!(await confirmDiscard())) return;
  try {
    const result = await api.openPath(path);
    if (result.root !== root) {
      root = result.root;
      currentFile = null;
      doc = null;
      renderedText = null;
      els.filter.value = "";
      sidebar.setFilter("");
      settings.lastRoot = root;
      persist();
    }
    els.rootName.textContent = basename(root!);
    els.rootName.title = root!;
    void renderShortcuts();
    await refreshTree();
    if (result.file) await openFile(result.file);
    else if (!currentFile) {
      // A freshly opened folder shows its README when it has one.
      const readme = sidebar.orderedFiles().find((f) => /^readme\.(md|markdown|mdx)$/i.test(relativeTo(root!, f)));
      if (readme) await openFile(readme);
      else showWelcome();
    }
  } catch (e) {
    console.error(e);
    showNotice(String(e));
  }
}

async function refreshTree() {
  if (!root) return;
  const tree = await api.listTree(root, settings.showAllText, settings.showHidden);
  sidebar.setTree(tree);
}

async function openFile(path: string, fragment = "") {
  const sameFile = path === currentFile;
  if (!sameFile && !(await confirmDiscard())) {
    sidebar.setActive(currentFile);
    return;
  }
  let loaded: Doc;
  try {
    loaded = await api.readDoc(path);
  } catch (e) {
    console.error(e);
    showNotice(`${t.readError} ${e}`);
    return;
  }
  currentFile = path;
  doc = loaded;
  conflictPending = false;
  els.conflict.hidden = true;
  showNotice(null);
  closeFind();
  editor.setReadOnly(false);
  editor.setText(loaded.text, sameFile);
  renderPreview(loaded.text, sameFile);
  sidebar.setActive(path);
  updateDirty();
  void renderShortcuts();
  settings.lastFile = path;
  persist();
  if (fragment) scrollToId(fragment);
  else if (!sameFile) els.scroller.scrollTop = 0;
}

/** Handles a change on disk to the open file. */
async function reloadCurrent() {
  if (!currentFile || !doc) return;
  const path = currentFile;
  let disk: Doc;
  try {
    disk = await api.readDoc(path);
  } catch {
    if (path === currentFile) showNotice(t.fileDeleted);
    return;
  }
  if (path !== currentFile || !doc) return;
  showNotice(null);
  if (disk.text === doc.text) {
    doc = { ...doc, mtime: disk.mtime };
    return;
  }
  if (isDirty()) {
    // Never overwrite the user's edits: let them choose.
    if (disk.text === editor.getText()) {
      doc = disk;
      updateDirty();
    } else {
      conflictPending = true;
      els.conflict.hidden = false;
    }
    return;
  }
  doc = disk;
  editor.setText(disk.text, true);
  renderPreview(disk.text, true);
}

function renderPreview(text: string, keepScroll: boolean) {
  if (text === renderedText && keepScroll) return;
  const seq = ++renderSeq;
  const scrollTop = els.scroller.scrollTop;
  renderedText = text;
  const path = currentFile!;
  const dir = dirname(path);
  let toc: TocEntry[] = [];
  const findQuery = els.findbar.hidden ? "" : els.findInput.value;
  if (isMarkdownPath(path)) {
    const r = renderMarkdown(text, {
      frontMatter: settings.showFrontMatter ? "box" : "hidden",
      frontMatterLabel: t.frontMatter,
      remoteImageLabel: t.remoteImage,
      math: settings.math,
      resolveImage: (src) => (hasScheme(src) ? null : convertFileSrc(resolveRef(dir, root ?? dir, src))),
    });
    toc = r.toc;
    els.article.classList.remove("plain");
    els.article.innerHTML = r.html;
  } else {
    // Other text files are shown verbatim.
    const pre = document.createElement("pre");
    pre.textContent = text;
    els.article.classList.add("plain");
    els.article.replaceChildren(pre);
  }
  const labels = { copy: t.copy, copied: t.copied, diagramError: t.diagramError };
  addCopyButtons(els.article, labels);
  renderToc(toc);
  renderBreadcrumb();
  if (findQuery) runFind();
  void renderDiagrams(els.article, isDarkTheme(), labels).then(() => {
    // Diagrams change the height of the page: restore the reading position.
    if (seq !== renderSeq) return;
    if (settings.followEnd) els.scroller.scrollTop = els.scroller.scrollHeight;
    else if (keepScroll) els.scroller.scrollTop = scrollTop;
  });

  if (settings.followEnd) {
    els.scroller.scrollTop = els.scroller.scrollHeight;
  } else if (keepScroll) {
    els.scroller.scrollTop = scrollTop;
    // Images that finish loading can push content: restore once more.
    requestAnimationFrame(() => {
      if (seq === renderSeq && !settings.followEnd) els.scroller.scrollTop = scrollTop;
    });
  }
}

function renderBreadcrumb() {
  els.breadcrumb.replaceChildren();
  if (!root) return;
  const parts = [basename(root)];
  if (currentFile) parts.push(...relativeTo(root, currentFile).split(/[\\/]/).filter(Boolean));
  parts.forEach((p, i) => {
    if (i > 0) {
      const sep = document.createElement("span");
      sep.className = "sep";
      sep.textContent = "›";
      els.breadcrumb.append(sep);
    }
    const s = document.createElement("span");
    s.textContent = p;
    if (i === parts.length - 1) s.className = "current";
    els.breadcrumb.append(s);
  });
  els.breadcrumb.title = currentFile ?? root;
}

function renderToc(toc: TocEntry[]) {
  els.toc.replaceChildren();
  const title = document.createElement("h2");
  title.textContent = t.toc;
  els.toc.append(title);
  if (toc.length === 0) {
    const p = document.createElement("p");
    p.className = "tree-note";
    p.textContent = t.tocEmpty;
    els.toc.append(p);
    return;
  }
  const min = Math.min(...toc.map((e) => e.level));
  for (const entry of toc) {
    const a = document.createElement("a");
    a.href = `#${entry.id}`;
    a.textContent = entry.text;
    a.style.setProperty("--level", String(entry.level - min));
    els.toc.append(a);
  }
}

function scrollToId(id: string) {
  const decoded = decodeURIComponent(id);
  const target = els.article.querySelector(`[id="${CSS.escape(decoded)}"]`);
  target?.scrollIntoView({ block: "start" });
}

async function openNeighbour(step: number) {
  const files = sidebar.orderedFiles();
  if (files.length === 0) return;
  const i = currentFile ? files.indexOf(currentFile) : -1;
  const next = files[(i + step + files.length) % files.length];
  if (next) await openFile(next);
}

async function pickFolder() {
  const picked = await openDialog({ directory: true, multiple: false, title: t.openFolder });
  if (typeof picked === "string") await openPath(picked);
}

async function pickFile() {
  const picked = await openDialog({
    multiple: false,
    title: t.openFile,
    filters: [{ name: "Markdown", extensions: ["md", "markdown", "mdx"] }],
  });
  if (typeof picked === "string") await openPath(picked);
}

// ---------------------------------------------------------------- find

function openFind() {
  if (settings.viewMode === "source") {
    editor.openSearch();
    return;
  }
  els.findbar.hidden = false;
  els.findInput.select();
  els.findInput.focus();
  if (els.findInput.value) runFind();
}

function runFind() {
  const n = finder.search(els.findInput.value);
  els.findCount.textContent = els.findInput.value ? (n ? `${finder.current + 1} / ${n}` : t.noResults) : "";
}

function stepFind(dir: 1 | -1) {
  if (dir === 1) finder.next();
  else finder.previous();
  if (finder.count) els.findCount.textContent = `${finder.current + 1} / ${finder.count}`;
}

function closeFind() {
  if (els.findbar.hidden) return;
  finder.clear();
  els.findbar.hidden = true;
  els.findCount.textContent = "";
}

els.findInput.addEventListener("input", runFind);
els.findInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    stepFind(e.shiftKey ? -1 : 1);
  } else if (e.key === "Escape") {
    e.preventDefault();
    closeFind();
  }
});

// ---------------------------------------------------------------- links in documents

els.article.addEventListener("click", (e) => {
  const target = e.target as HTMLElement;

  const blocked = target.closest<HTMLImageElement>("img.remote-blocked");
  if (blocked) {
    blocked.src = blocked.dataset.remoteSrc!;
    blocked.classList.remove("remote-blocked");
    return;
  }

  const a = target.closest<HTMLAnchorElement>("a[href]");
  if (!a) return;
  e.preventDefault();
  const href = a.getAttribute("href")!;
  if (href.startsWith("#")) {
    scrollToId(href.slice(1));
    return;
  }
  if (hasScheme(href)) {
    if (/^(https?|mailto):/i.test(href)) void openUrl(href);
    return;
  }
  if (!currentFile) return;
  const { path, fragment } = splitFragment(href);
  const resolved = resolveRef(dirname(currentFile), root ?? dirname(currentFile), path);
  if (isMarkdownPath(resolved)) {
    void openFile(resolved, fragment).catch(() => showNotice(`${t.linkMissing} : ${href}`));
  }
});

els.toc.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
  if (!a) return;
  e.preventDefault();
  scrollToId(a.getAttribute("href")!.slice(1));
});

// ---------------------------------------------------------------- commands

const actions: Record<string, () => void> = {
  "open-folder": () => void pickFolder(),
  "open-file": () => void pickFile(),
  "toggle-sidebar": () => {
    settings.sidebarHidden = !settings.sidebarHidden;
    applyAppearance();
    persist();
  },
  toc: () => {
    settings.tocOpen = !settings.tocOpen;
    applyViewMode();
    persist();
  },
  "follow-end": () => {
    settings.followEnd = !settings.followEnd;
    applyAppearance();
    persist();
    if (settings.followEnd) els.scroller.scrollTop = els.scroller.scrollHeight;
  },
  theme: () => {
    const order: ThemeMode[] = ["system", "light", "dark"];
    settings.theme = order[(order.indexOf(settings.theme) + 1) % order.length];
    applyAppearance();
    persist();
  },
  settings: () => {
    els.settings.hidden = !els.settings.hidden;
    if (!els.settings.hidden) els.settings.querySelector<HTMLElement>("input")?.focus();
  },
  "view-preview": () => setViewMode("preview"),
  "view-source": () => setViewMode("source"),
  "view-split": () => setViewMode(settings.viewMode === "split" ? "preview" : "split"),
  "toggle-source": () => setViewMode(settings.viewMode === "preview" ? "source" : "preview"),
  save: () => void save(),
  find: () => openFind(),
  "find-next": () => stepFind(1),
  "find-prev": () => stepFind(-1),
  "find-close": () => closeFind(),
  "toggle-favorite": () => toggleFavorite(),
  "new-file": () => {
    const dir = sidebar.targetFolder(dirname);
    if (dir) void newFile(dir);
  },
  "pin-root": () => togglePin(),
  "conflict-reload": () => {
    if (doc) editor.setText(doc.text);
    conflictPending = false;
    els.conflict.hidden = true;
    void openFile(currentFile!);
  },
  "conflict-keep": () => {
    // The next save overwrites the disk version.
    conflictPending = false;
    els.conflict.hidden = true;
  },
};

app.addEventListener("click", (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-action]");
  if (btn) actions[btn.dataset.action!]?.();
  else if (!els.settings.hidden && !(e.target as HTMLElement).closest(".settings-popover")) els.settings.hidden = true;
});

els.settings.addEventListener("change", (e) => {
  const input = e.target as HTMLInputElement | HTMLSelectElement;
  const key = input.name as keyof Settings;
  const value =
    input instanceof HTMLInputElement && input.type === "checkbox"
      ? input.checked
      : input.type === "range"
        ? Number(input.value)
        : input.value;
  (settings as unknown as Record<string, unknown>)[key] = value;
  applyAppearance();
  persist();
  if (key === "showAllText" || key === "showHidden") void refreshTree();
  if (key === "showFrontMatter" || key === "math") rerender();
});

els.filter.addEventListener("input", () => sidebar.setFilter(els.filter.value));
els.filter.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") {
    e.preventDefault();
    sidebar.focus();
  } else if (e.key === "Escape") {
    els.filter.value = "";
    sidebar.setFilter("");
  }
});

document.addEventListener(
  "keydown",
  (e) => {
    if (e.key === "Escape" && !els.settings.hidden) {
      els.settings.hidden = true;
      return;
    }
    const mod = isMac ? e.metaKey : e.ctrlKey;
    if (!mod) return;
    if (e.altKey && e.code === "KeyN") {
      // Ctrl/⌘+N is kept for "new window" (v1.0), as in the spec.
      e.preventDefault();
      e.stopPropagation();
      actions["new-file"]();
      return;
    }
    if (e.altKey) {
      // Ctrl/⌘+Alt+U (by key code: Alt changes e.key on macOS). Ctrl+Shift+U is taken by GTK input methods.
      if (e.code === "KeyU") {
        e.preventDefault();
        e.stopPropagation();
        actions["view-split"]();
      }
      return;
    }
    const inEditor = els.editorPane.contains(document.activeElement);
    const handled = (() => {
      switch (e.key.toLowerCase()) {
        case "o":
          if (e.shiftKey) actions["open-file"]();
          else actions["open-folder"]();
          return true;
        case "u":
          actions["toggle-source"]();
          return true;
        case "s":
          actions.save();
          return true;
        case "d":
          actions["toggle-favorite"]();
          return true;
        case "f":
          // In the editor, CodeMirror's own search panel handles it.
          if (inEditor) return false;
          actions.find();
          return true;
        case "\\":
          actions["toggle-sidebar"]();
          return true;
        case "+":
        case "=":
          setFontSize(settings.fontSize + 1);
          return true;
        case "-":
          setFontSize(settings.fontSize - 1);
          return true;
        case "0":
          setFontSize(16);
          return true;
        case "[":
          void openNeighbour(-1);
          return true;
        case "]":
          void openNeighbour(1);
          return true;
        case ",":
          actions.settings();
          return true;
        default:
          return false;
      }
    })();
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
    }
  },
  true,
);

// Sidebar resizing.
els.resizer.addEventListener("pointerdown", (e) => {
  els.resizer.setPointerCapture(e.pointerId);
  app.classList.add("resizing");
  const move = (ev: PointerEvent) => {
    settings.sidebarWidth = Math.max(160, Math.min(600, ev.clientX));
    document.documentElement.style.setProperty("--sidebar-width", `${settings.sidebarWidth}px`);
  };
  const up = () => {
    app.classList.remove("resizing");
    els.resizer.removeEventListener("pointermove", move);
    persist();
  };
  els.resizer.addEventListener("pointermove", move);
  els.resizer.addEventListener("pointerup", up, { once: true });
});

// ---------------------------------------------------------------- startup

async function start() {
  settings = await api.loadSettings().catch(() => ({ ...DEFAULT_SETTINGS }));
  applyAppearance();
  void renderShortcuts();
  // Code highlighting arrives a moment after the first render.
  void loadHighlighter()
    .then(() => {
      if (renderedText?.includes("```") || renderedText?.includes("~~~")) rerender();
    })
    .catch(console.error);

  const win = getCurrentWebviewWindow();
  await win.listen<FsChange>("fs-change", (event) => {
    if (event.payload.structural) {
      void refreshTree();
      void renderShortcuts();
    }
    if (!conflictPending) void reloadCurrent();
  });
  await win.onCloseRequested(async (event) => {
    if (!(await confirmDiscard())) event.preventDefault();
  });
  await listen<string>("menu", (event) => actions[event.payload]?.());
  await getCurrentWebview().onDragDropEvent((event) => {
    const p = event.payload;
    if (p.type === "enter" || p.type === "over") els.drop.hidden = false;
    else els.drop.hidden = true;
    if (p.type === "drop" && p.paths.length > 0) void openPath(p.paths[0]);
  });

  const launch = await api.launchPath().catch(() => null);
  if (launch) {
    await openPath(launch);
  } else if (settings.lastRoot) {
    const lastFile = settings.lastFile;
    await openPath(settings.lastRoot);
    if (lastFile && root && lastFile.startsWith(root) && lastFile !== currentFile) {
      await openFile(lastFile).catch(() => undefined);
    }
  }
  if (!currentFile) showWelcome();
}

void start();
