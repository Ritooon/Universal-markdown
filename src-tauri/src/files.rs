//! Access control and text reading. The webview only reaches the disk
//! through these helpers, limited to the folders the user opened.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Default)]
pub struct Roots(pub Mutex<Vec<PathBuf>>);

impl Roots {
    pub fn add(&self, root: PathBuf) {
        let mut roots = self.0.lock().unwrap();
        if !roots.contains(&root) {
            roots.push(root);
        }
    }

    /// True when `path` is one of the opened folders themselves.
    pub fn is_root(&self, path: &Path) -> bool {
        self.0.lock().unwrap().iter().any(|r| r == path)
    }

    /// Canonicalises `path` and checks that it lies inside an opened root.
    pub fn check(&self, path: &str) -> Result<PathBuf, String> {
        let canonical = canonicalize(Path::new(path))?;
        let roots = self.0.lock().unwrap();
        if roots.iter().any(|r| canonical.starts_with(r)) {
            Ok(canonical)
        } else {
            Err(format!("Accès refusé hors des dossiers ouverts : {path}"))
        }
    }
}

pub fn canonicalize(path: &Path) -> Result<PathBuf, String> {
    dunce::canonicalize(path).map_err(|e| format!("{}: {e}", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn rejects_paths_outside_roots() {
        let a = tempfile::tempdir().unwrap();
        let b = tempfile::tempdir().unwrap();
        fs::write(a.path().join("in.md"), "x").unwrap();
        fs::write(b.path().join("out.md"), "x").unwrap();
        let roots = Roots::default();
        roots.add(canonicalize(a.path()).unwrap());
        assert!(roots.check(a.path().join("in.md").to_str().unwrap()).is_ok());
        assert!(roots.check(b.path().join("out.md").to_str().unwrap()).is_err());
        let escape = a.path().join("..").join(b.path().file_name().unwrap()).join("out.md");
        assert!(roots.check(escape.to_str().unwrap()).is_err());
    }
}
