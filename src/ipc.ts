// Typed wrappers around the Rust commands.

import { invoke } from "@tauri-apps/api/core";

export interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  children?: TreeNode[];
}

export interface OpenResult {
  root: string;
  file: string | null;
}

export interface FsChange {
  paths: string[];
  structural: boolean;
}

export type TextEncoding = "utf8" | "utf8-bom" | "utf16le" | "utf16be" | "windows1252";
export type LineEnding = "lf" | "crlf";

/** A decoded file; `text` always uses "\n" line endings. */
export interface Doc {
  text: string;
  encoding: TextEncoding;
  lineEnding: LineEnding;
  mtime: number;
}

export type ViewMode = "preview" | "source" | "split";

export type ReadingTheme = "github" | "sepia" | "minimal" | "editorial";

export type ThemeMode = "system" | "light" | "dark";
export type ContentWidth = "narrow" | "medium" | "wide" | "full";

/** A starred file, with the folder it was starred from (reopened with it). */
export interface Favorite {
  path: string;
  root: string;
}

export interface Settings {
  lastRoot?: string;
  lastFile?: string;
  sidebarWidth: number;
  sidebarHidden: boolean;
  fontSize: number;
  contentWidth: ContentWidth;
  showAllText: boolean;
  showHidden: boolean;
  showFrontMatter: boolean;
  followEnd: boolean;
  tocOpen: boolean;
  theme: ThemeMode;
  viewMode: ViewMode;
  lineNumbers: boolean;
  readingTheme: ReadingTheme;
  /** CSS font family names typed by the user; empty = theme default. */
  textFont: string;
  codeFont: string;
  math: boolean;
  favorites: Favorite[];
  pinnedFolders: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  sidebarWidth: 260,
  sidebarHidden: false,
  fontSize: 16,
  contentWidth: "medium",
  showAllText: false,
  showHidden: false,
  showFrontMatter: true,
  followEnd: false,
  tocOpen: false,
  theme: "system",
  viewMode: "preview",
  lineNumbers: true,
  readingTheme: "github",
  textFont: "",
  codeFont: "",
  math: true,
  favorites: [],
  pinnedFolders: [],
};

export const api = {
  openPath: (path: string) => invoke<OpenResult>("open_path", { path }),
  listTree: (root: string, showAllText: boolean, showHidden: boolean) =>
    invoke<TreeNode>("list_tree", { root, showAllText, showHidden }),
  readDoc: (path: string) => invoke<Doc>("read_doc", { path }),
  writeDoc: (path: string, doc: Omit<Doc, "mtime">) =>
    invoke<number>("write_doc", { path, text: doc.text, encoding: doc.encoding, lineEnding: doc.lineEnding }),
  pathExists: (path: string) => invoke<boolean>("path_exists", { path }),
  pathsExist: (paths: string[]) => invoke<boolean[]>("paths_exist", { paths }),
  createFile: (dir: string, name: string) => invoke<string>("create_file", { dir, name }),
  createDir: (parent: string, name: string) => invoke<string>("create_dir", { parent, name }),
  renamePath: (path: string, newName: string) => invoke<string>("rename_path", { path, newName }),
  trashPath: (path: string) => invoke<void>("trash_path", { path }),
  openDefault: (path: string) => invoke<void>("open_default", { path }),
  reveal: (path: string) => invoke<void>("reveal", { path }),
  launchPath: () => invoke<string | null>("launch_path"),
  loadSettings: async (): Promise<Settings> => ({
    ...DEFAULT_SETTINGS,
    ...(await invoke<Partial<Settings>>("load_settings")),
  }),
  saveSettings: (value: Settings) => invoke<void>("save_settings", { value }),
};
