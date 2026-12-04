// Small synchronous path helpers that work with both "/" and "\" separators.

export function separatorOf(path: string): "/" | "\\" {
  return path.includes("\\") && !path.includes("/") ? "\\" : "/";
}

export function dirname(path: string): string {
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  if (i < 0) return path;
  if (i === 0) return path.slice(0, 1);
  return path.slice(0, i);
}

export function basename(path: string): string {
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return path.slice(i + 1);
}

/** True for URLs with a scheme (http:, mailto:, data:…) but not Windows drives (C:). */
export function hasScheme(ref: string): boolean {
  return /^[a-z][a-z0-9+.-]+:/i.test(ref);
}

/** Splits "file.md#section" into its path and fragment. */
export function splitFragment(ref: string): { path: string; fragment: string } {
  const hash = ref.indexOf("#");
  if (hash < 0) return { path: ref, fragment: "" };
  return { path: ref.slice(0, hash), fragment: ref.slice(hash + 1) };
}

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Resolves a link or image reference found in a document.
 * Relative refs resolve from `baseDir`; refs starting with "/" resolve from `root`
 * (as on GitHub, where "/docs/x.md" means the repository root).
 */
export function resolveRef(baseDir: string, root: string, ref: string): string {
  const sep = separatorOf(baseDir);
  const clean = safeDecode(ref.split("?")[0]);
  const start = clean.startsWith("/") ? root : baseDir;
  const parts = start.split(/[\\/]/);
  const prefix = start.startsWith("/") ? "/" : "";
  const stack = parts.filter((p, i) => p !== "" || i === 0);
  for (const seg of clean.split(/[\\/]/)) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (stack.length > 1) stack.pop();
    } else {
      stack.push(seg);
    }
  }
  const joined = stack.filter((p) => p !== "").join(sep);
  return prefix + joined;
}

/** Path of `path` relative to `root`, or `path` itself when outside. */
export function relativeTo(root: string, path: string): string {
  if (path === root) return "";
  if (path.startsWith(root) && /[\\/]/.test(path.charAt(root.length))) {
    return path.slice(root.length + 1);
  }
  return path;
}

export function isMarkdownPath(path: string): boolean {
  return /\.(md|markdown|mdx)$/i.test(path);
}
