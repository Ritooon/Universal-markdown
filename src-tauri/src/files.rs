//! Access control and text reading. The webview only reaches the disk
//! through these helpers, limited to the folders the user opened.

use std::fs;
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

/// Upper bound for a document read into the webview.
pub const MAX_READ_BYTES: u64 = 32 * 1024 * 1024;

/// Reads a text file as UTF-8 (a BOM is dropped, invalid bytes are replaced).
pub fn read_text(path: &Path) -> Result<String, String> {
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > MAX_READ_BYTES {
        return Err(format!("Fichier trop volumineux ({} octets)", meta.len()));
    }
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let bytes = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(&bytes);
    Ok(String::from_utf8_lossy(bytes).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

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

    #[test]
    fn strips_bom() {
        let a = tempfile::tempdir().unwrap();
        let p = a.path().join("bom.md");
        fs::write(&p, b"\xEF\xBB\xBF# Titre").unwrap();
        assert_eq!(read_text(&p).unwrap(), "# Titre");
    }
}
