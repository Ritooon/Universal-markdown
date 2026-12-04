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

export type ThemeMode = "system" | "light" | "dark";
export type ContentWidth = "narrow" | "medium" | "wide" | "full";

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
};

export const api = {
  openPath: (path: string) => invoke<OpenResult>("open_path", { path }),
  listTree: (root: string, showAllText: boolean, showHidden: boolean) =>
    invoke<TreeNode>("list_tree", { root, showAllText, showHidden }),
  readText: (path: string) => invoke<string>("read_text", { path }),
  pathExists: (path: string) => invoke<boolean>("path_exists", { path }),
  launchPath: () => invoke<string | null>("launch_path"),
  loadSettings: async (): Promise<Settings> => ({
    ...DEFAULT_SETTINGS,
    ...(await invoke<Partial<Settings>>("load_settings")),
  }),
  saveSettings: (value: Settings) => invoke<void>("save_settings", { value }),
};
