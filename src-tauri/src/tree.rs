//! Folder walking: builds the sidebar tree of readable files.

use serde::Serialize;
use std::fs;
use std::path::Path;

/// Markdown extensions always listed.
pub const MARKDOWN_EXTENSIONS: &[&str] = &["md", "markdown", "mdx"];

/// Extra plain-text extensions listed when "show all text files" is on.
pub const TEXT_EXTENSIONS: &[&str] = &[
    "txt", "text", "rst", "adoc", "org", "json", "jsonc", "yaml", "yml", "toml", "ini", "cfg",
    "conf", "csv", "tsv", "log", "xml", "html", "htm", "css", "js", "ts", "tsx", "jsx", "py",
    "rs", "go", "java", "kt", "swift", "c", "h", "cpp", "hpp", "cs", "rb", "php", "sh", "bash",
    "zsh", "ps1", "sql", "env", "gitignore", "dockerfile",
];

/// Directory names skipped regardless of the hidden-folder option.
pub const IGNORED_DIRS: &[&str] = &["node_modules", ".git"];

#[derive(Debug, Clone, Copy)]
pub struct TreeOptions {
    pub show_all_text: bool,
    pub show_hidden: bool,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TreeNode {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub children: Vec<TreeNode>,
}

pub fn is_markdown(path: &Path) -> bool {
    has_ext(path, MARKDOWN_EXTENSIONS)
}

pub fn is_listed_file(path: &Path, opts: TreeOptions) -> bool {
    is_markdown(path) || (opts.show_all_text && has_ext(path, TEXT_EXTENSIONS))
}

fn has_ext(path: &Path, list: &[&str]) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| list.iter().any(|x| x.eq_ignore_ascii_case(e)))
        .unwrap_or(false)
}

/// True when a directory name must not be walked.
pub fn is_ignored_dir(name: &str, show_hidden: bool) -> bool {
    IGNORED_DIRS.contains(&name) || (!show_hidden && name.starts_with('.'))
}

/// Walks `root` and returns its tree. Directories with no listed file are
/// pruned, except empty ones (so a folder just created in the app shows up).
pub fn build_tree(root: &Path, opts: TreeOptions) -> TreeNode {
    let name = root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| root.to_string_lossy().into_owned());
    TreeNode {
        name,
        path: root.to_string_lossy().into_owned(),
        is_dir: true,
        children: walk(root, opts, 0),
    }
}

const MAX_DEPTH: usize = 64;

fn walk(dir: &Path, opts: TreeOptions, depth: usize) -> Vec<TreeNode> {
    if depth > MAX_DEPTH {
        return Vec::new();
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut dirs = Vec::new();
    let mut files = Vec::new();
    for entry in entries.flatten() {
        let Ok(file_type) = entry.file_type() else { continue };
        let name = entry.file_name().to_string_lossy().into_owned();
        let path = entry.path();
        // Symlinked directories are not followed, to avoid cycles.
        if file_type.is_dir() {
            if is_ignored_dir(&name, opts.show_hidden) {
                continue;
            }
            let children = walk(&path, opts, depth + 1);
            let empty = || fs::read_dir(&path).map(|mut d| d.next().is_none()).unwrap_or(false);
            if !children.is_empty() || empty() {
                dirs.push(TreeNode {
                    name,
                    path: path.to_string_lossy().into_owned(),
                    is_dir: true,
                    children,
                });
            }
        } else if (file_type.is_file() || file_type.is_symlink()) && is_listed_file(&path, opts) {
            if !opts.show_hidden && name.starts_with('.') {
                continue;
            }
            files.push(TreeNode {
                name,
                path: path.to_string_lossy().into_owned(),
                is_dir: false,
                children: Vec::new(),
            });
        }
    }
    let key = |n: &TreeNode| n.name.to_lowercase();
    dirs.sort_by_key(key);
    files.sort_by_key(key);
    dirs.extend(files);
    dirs
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    const OPTS: TreeOptions = TreeOptions { show_all_text: false, show_hidden: false };

    fn touch(p: &Path) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, "# x").unwrap();
    }

    #[test]
    fn lists_markdown_and_prunes() {
        let tmp = tempfile::tempdir().unwrap();
        let r = tmp.path();
        touch(&r.join("README.md"));
        touch(&r.join("b.MARKDOWN"));
        touch(&r.join("notes.txt"));
        touch(&r.join("docs/a.mdx"));
        touch(&r.join("empty/img.png"));
        touch(&r.join("node_modules/pkg/README.md"));
        touch(&r.join(".git/x.md"));
        touch(&r.join(".hidden/y.md"));
        fs::create_dir(r.join("new")).unwrap();

        let tree = build_tree(r, OPTS);
        let names: Vec<_> = tree.children.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, vec!["docs", "new", "b.MARKDOWN", "README.md"]);
        assert_eq!(tree.children[0].children[0].name, "a.mdx");

        let all = build_tree(r, TreeOptions { show_all_text: true, show_hidden: true });
        let names: Vec<_> = all.children.iter().map(|c| c.name.as_str()).collect();
        assert_eq!(names, vec![".hidden", "docs", "new", "b.MARKDOWN", "notes.txt", "README.md"]);
    }

    #[test]
    fn walks_five_thousand_files_quickly() {
        let tmp = tempfile::tempdir().unwrap();
        for d in 0..50 {
            for f in 0..100 {
                touch(&tmp.path().join(format!("d{d}/f{f}.md")));
            }
        }
        let start = Instant::now();
        let tree = build_tree(tmp.path(), OPTS);
        assert_eq!(tree.children.len(), 50);
        assert!(start.elapsed().as_millis() < 1000, "took {:?}", start.elapsed());
    }
}
