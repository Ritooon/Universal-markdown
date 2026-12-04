import "./styles/app.css";
import "./styles/theme-github.css";

import { convertFileSrc } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { listen } from "@tauri-apps/api/event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";

import { api, DEFAULT_SETTINGS, type FsChange, type Settings, type ThemeMode } from "./ipc";
import { renderMarkdown, type TocEntry } from "./markdown";
import { basename, dirname, hasScheme, isMarkdownPath, relativeTo, resolveRef, splitFragment } from "./paths";
import { Sidebar } from "./sidebar";
import { t, uiLang } from "./i18n";
import { icons } from "./icons";

const isMac = navigator.userAgent.includes("Mac");
const MIN_FONT = 11;
const MAX_FONT = 28;

document.documentElement.lang = uiLang;
const app = document.getElementById("app")!;
app.innerHTML = `
  <aside class="sidebar" aria-label="Fichiers">
    <div class="sidebar-head">
      <button class="icon-btn" data-action="open-folder" title="${t.openFolder} (${isMac ? "⌘" : "Ctrl+"}O)">${icons.folder}</button>
      <span class="root-name"></span>
    </div>
    <input class="filter" type="search" placeholder="${t.filterPlaceholder}" aria-label="${t.filterPlaceholder}" spellcheck="false" />
    <div class="tree"></div>
  </aside>
  <div class="resizer" role="separator" aria-orientation="vertical"></div>
  <main class="main">
    <header class="toolbar">
      <button class="icon-btn" data-action="toggle-sidebar" title="${t.toggleSidebar} (${isMac ? "⌘" : "Ctrl+"}\\)">${icons.sidebar}</button>
      <nav class="breadcrumb" aria-label="Chemin"></nav>
      <span class="spacer"></span>
      <button class="icon-btn toggle" data-action="follow-end" title="${t.followEnd}" aria-pressed="false">${icons.follow}</button>
      <button class="icon-btn toggle" data-action="toc" title="${t.toc}" aria-pressed="false">${icons.toc}</button>
      <button class="icon-btn" data-action="theme" title="${t.theme}">${icons.theme}</button>
      <button class="icon-btn" data-action="settings" title="${t.settings} (${isMac ? "⌘" : "Ctrl+"},)">${icons.settings}</button>
    </header>
    <div class="notice" hidden></div>
    <div class="content">
      <div class="scroller" tabindex="-1">
        <article class="markdown-body"></article>
      </div>
      <nav class="toc-panel" aria-label="${t.toc}" hidden></nav>
    </div>
  </main>
  <div class="settings-popover" role="dialog" aria-label="${t.settings}" hidden>
    <label><input type="checkbox" name="showAllText" /> ${t.showAllText}</label>
    <label><input type="checkbox" name="showHidden" /> ${t.showHidden}</label>
    <label><input type="checkbox" name="showFrontMatter" /> ${t.showFrontMatter}</label>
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
  filter: $<HTMLInputElement>(".filter"),
  tree: $(".tree"),
  resizer: $(".resizer"),
  breadcrumb: $(".breadcrumb"),
  notice: $(".notice"),
  scroller: $(".scroller"),
  article: $("article"),
  toc: $(".toc-panel"),
  settings: $(".settings-popover"),
  drop: $(".drop-overlay"),
};

// ---------------------------------------------------------------- state

let settings: Settings;
let root: string | null = null;
let currentFile: string | null = null;
let currentText: string | null = null;
let renderSeq = 0;

const sidebar = new Sidebar(els.tree, (path) => void openFile(path));

let saveTimer: number | undefined;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void api.saveSettings(settings).catch(console.error), 300);
}

// ---------------------------------------------------------------- appearance

const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function applyTheme() {
  const mode: ThemeMode = settings.theme;
  const dark = mode === "dark" || (mode === "system" && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
darkQuery.addEventListener("change", applyTheme);

function applyAppearance() {
  applyTheme();
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--doc-font-size", `${settings.fontSize}px`);
  rootStyle.setProperty("--sidebar-width", `${settings.sidebarWidth}px`);
  document.documentElement.dataset.width = settings.contentWidth;
  app.classList.toggle("sidebar-hidden", settings.sidebarHidden);
  els.toc.hidden = !settings.tocOpen;
  setPressed("toc", settings.tocOpen);
  setPressed("follow-end", settings.followEnd);
  for (const input of els.settings.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[name]")) {
    const value = settings[input.name as keyof Settings];
    if (input instanceof HTMLInputElement && input.type === "checkbox") input.checked = Boolean(value);
    else input.value = String(value);
  }
}

function setPressed(action: string, on: boolean) {
  app.querySelector(`[data-action="${action}"]`)?.setAttribute("aria-pressed", String(on));
}

function setFontSize(size: number) {
  settings.fontSize = Math.max(MIN_FONT, Math.min(MAX_FONT, size));
  applyAppearance();
  persist();
}

// ---------------------------------------------------------------- notices

function showNotice(text: string | null) {
  els.notice.hidden = !text;
  els.notice.textContent = text ?? "";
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
  renderBreadcrumb();
}

// ---------------------------------------------------------------- folder & files

async function openPath(path: string) {
  try {
    const result = await api.openPath(path);
    if (result.root !== root) {
      root = result.root;
      currentFile = null;
      currentText = null;
      els.filter.value = "";
      sidebar.setFilter("");
      settings.lastRoot = root;
      persist();
    }
    els.rootName.textContent = basename(root!);
    els.rootName.title = root!;
    document.title = `${basename(root!)} · Universal Markdown`;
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
  let text: string;
  try {
    text = await api.readText(path);
  } catch (e) {
    console.error(e);
    showNotice(`${t.readError} ${e}`);
    return;
  }
  const sameFile = path === currentFile;
  currentFile = path;
  showNotice(null);
  renderDocument(text, sameFile);
  sidebar.setActive(path);
  settings.lastFile = path;
  persist();
  if (fragment) scrollToId(fragment);
  else if (!sameFile) els.scroller.scrollTop = 0;
}

/** Re-reads the open file after a change on disk, keeping the scroll position. */
async function reloadCurrent() {
  if (!currentFile) return;
  const path = currentFile;
  try {
    const text = await api.readText(path);
    if (path !== currentFile) return;
    showNotice(null);
    if (text !== currentText) renderDocument(text, true);
  } catch {
    if (path === currentFile) showNotice(t.fileDeleted);
  }
}

function renderDocument(text: string, keepScroll: boolean) {
  const seq = ++renderSeq;
  const scrollTop = els.scroller.scrollTop;
  currentText = text;
  const path = currentFile!;
  const dir = dirname(path);
  let html: string;
  let toc: TocEntry[] = [];
  if (isMarkdownPath(path)) {
    const r = renderMarkdown(text, {
      frontMatter: settings.showFrontMatter ? "box" : "hidden",
      frontMatterLabel: t.frontMatter,
      remoteImageLabel: t.remoteImage,
      resolveImage: (src) => (hasScheme(src) ? null : convertFileSrc(resolveRef(dir, root ?? dir, src))),
    });
    html = r.html;
    toc = r.toc;
    els.article.classList.remove("plain");
  } else {
    // Other text files are shown verbatim.
    const pre = document.createElement("pre");
    pre.textContent = text;
    html = pre.outerHTML;
    els.article.classList.add("plain");
  }
  els.article.innerHTML = html;
  renderToc(toc);
  renderBreadcrumb();
  document.title = `${basename(path)} · Universal Markdown`;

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
    applyAppearance();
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
  if (key === "showFrontMatter" && currentText !== null) renderDocument(currentText, true);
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

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !els.settings.hidden) {
    els.settings.hidden = true;
    return;
  }
  const mod = isMac ? e.metaKey : e.ctrlKey;
  if (!mod || e.altKey) return;
  const handled = (() => {
    switch (e.key) {
      case "o":
      case "O":
        if (e.shiftKey) actions["open-file"]();
        else actions["open-folder"]();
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
  if (handled) e.preventDefault();
});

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

  await getCurrentWebviewWindow().listen<FsChange>("fs-change", (event) => {
    if (event.payload.structural) void refreshTree();
    void reloadCurrent();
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
    if (lastFile && root && lastFile.startsWith(root)) await openFile(lastFile).catch(() => undefined);
  }
  if (!currentFile) showWelcome();
}

void start();
