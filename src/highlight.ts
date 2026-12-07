// Syntax highlighting with Shiki, loaded lazily so the first render is not delayed.

import type { HighlighterCore } from "shiki/core";

/** Languages bundled with the app (Shiki also knows their aliases: js, sh, yml…). */
const LANGS = [
  () => import("@shikijs/langs/bash"),
  () => import("@shikijs/langs/c"),
  () => import("@shikijs/langs/cpp"),
  () => import("@shikijs/langs/csharp"),
  () => import("@shikijs/langs/css"),
  () => import("@shikijs/langs/diff"),
  () => import("@shikijs/langs/docker"),
  () => import("@shikijs/langs/go"),
  () => import("@shikijs/langs/graphql"),
  () => import("@shikijs/langs/html"),
  () => import("@shikijs/langs/ini"),
  () => import("@shikijs/langs/java"),
  () => import("@shikijs/langs/javascript"),
  () => import("@shikijs/langs/json"),
  () => import("@shikijs/langs/jsonc"),
  () => import("@shikijs/langs/jsx"),
  () => import("@shikijs/langs/kotlin"),
  () => import("@shikijs/langs/lua"),
  () => import("@shikijs/langs/make"),
  () => import("@shikijs/langs/php"),
  () => import("@shikijs/langs/powershell"),
  () => import("@shikijs/langs/python"),
  () => import("@shikijs/langs/r"),
  () => import("@shikijs/langs/ruby"),
  () => import("@shikijs/langs/rust"),
  () => import("@shikijs/langs/scss"),
  () => import("@shikijs/langs/sql"),
  () => import("@shikijs/langs/swift"),
  () => import("@shikijs/langs/toml"),
  () => import("@shikijs/langs/tsx"),
  () => import("@shikijs/langs/typescript"),
  () => import("@shikijs/langs/xml"),
  () => import("@shikijs/langs/yaml"),
  () => import("@shikijs/langs/dart"),
  () => import("@shikijs/langs/scala"),
  () => import("@shikijs/langs/elixir"),
  () => import("@shikijs/langs/haskell"),
  () => import("@shikijs/langs/zig"),
];

let highlighter: HighlighterCore | null = null;
let loading: Promise<HighlighterCore> | null = null;
let known = new Set<string>();

export function loadHighlighter(): Promise<HighlighterCore> {
  loading ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }, light, dark, ...langs] = await Promise.all([
      import("shiki/core"),
      import("shiki/engine/javascript"),
      import("@shikijs/themes/github-light"),
      import("@shikijs/themes/github-dark"),
      ...LANGS.map((load) => load()),
    ]);
    const hl = await createHighlighterCore({
      themes: [light.default, dark.default],
      langs: langs.map((m) => m.default),
      engine: createJavaScriptRegexEngine({ forgiving: true }),
    });
    known = new Set(hl.getLoadedLanguages().map((l) => l.toLowerCase()));
    highlighter = hl;
    return hl;
  })();
  return loading;
}

export function isHighlighterReady(): boolean {
  return highlighter !== null;
}

/**
 * Returns highlighted HTML (`<pre class="shiki">…`) or "" when the language is
 * unknown or the highlighter is not loaded yet. Colors are CSS variables
 * (--shiki-light / --shiki-dark) so light and dark themes switch without re-rendering.
 */
export function highlight(code: string, lang: string): string {
  const id = lang.trim().toLowerCase();
  if (!highlighter || !id || !known.has(id)) return "";
  try {
    return highlighter.codeToHtml(code, {
      lang: id,
      themes: { light: "github-light", dark: "github-dark" },
      defaultColor: false,
    });
  } catch {
    return "";
  }
}
