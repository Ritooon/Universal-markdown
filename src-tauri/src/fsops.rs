//! File management from the sidebar: create, rename, move to trash.

use std::fs;
use std::path::{Path, PathBuf};

/// Rejects names that are empty, contain a path separator, or are "." / "..".
pub fn validate_name(name: &str) -> Result<&str, String> {
    let name = name.trim();
    if name.is_empty() || name == "." || name == ".." {
        return Err("Nom invalide".into());
    }
    if name.contains(['/', '\\']) || name.chars().any(|c| c.is_control()) {
        return Err("Le nom ne peut pas contenir / ou \\".into());
    }
    #[cfg(windows)]
    if name.contains([':', '*', '?', '"', '<', '>', '|']) || name.ends_with(['.', ' ']) {
        return Err("Le nom contient un caractère interdit par Windows".into());
    }
    Ok(name)
}

/// Adds ".md" when the name has no extension.
pub fn with_markdown_ext(name: &str) -> String {
    if Path::new(name).extension().is_some() {
        name.to_owned()
    } else {
        format!("{name}.md")
    }
}

pub fn create_file(dir: &Path, name: &str) -> Result<PathBuf, String> {
    let name = with_markdown_ext(validate_name(name)?);
    let path = dir.join(&name);
    let title = Path::new(&name)
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default();
    // create_new fails if the file exists: never overwrite.
    fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .and_then(|mut f| std::io::Write::write_all(&mut f, format!("# {title}\n\n").as_bytes()))
        .map_err(|e| format!("{name} : {e}"))?;
    Ok(path)
}

pub fn create_dir(parent: &Path, name: &str) -> Result<PathBuf, String> {
    let name = validate_name(name)?;
    let path = parent.join(name);
    fs::create_dir(&path).map_err(|e| format!("{name} : {e}"))?;
    Ok(path)
}

pub fn rename(path: &Path, new_name: &str) -> Result<PathBuf, String> {
    let new_name = validate_name(new_name)?;
    let parent = path.parent().ok_or("Chemin invalide")?;
    let target = parent.join(new_name);
    if target == path {
        return Ok(target);
    }
    // A case-only rename (a.md → A.md) on a case-insensitive disk points to the same file.
    let same_file = target
        .canonicalize()
        .map(|t| t == path)
        .unwrap_or(false);
    if target.exists() && !same_file {
        return Err(format!("« {new_name} » existe déjà"));
    }
    fs::rename(path, &target).map_err(|e| e.to_string())?;
    Ok(target)
}

pub fn move_to_trash(path: &Path) -> Result<(), String> {
    trash::delete(path).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_without_overwriting() {
        let dir = tempfile::tempdir().unwrap();
        let p = create_file(dir.path(), "notes").unwrap();
        assert_eq!(p.file_name().unwrap(), "notes.md");
        assert_eq!(fs::read_to_string(&p).unwrap(), "# notes\n\n");
        assert!(create_file(dir.path(), "notes.md").is_err());
        assert_eq!(create_file(dir.path(), "todo.txt").unwrap().file_name().unwrap(), "todo.txt");
    }

    #[test]
    fn rejects_bad_names() {
        let dir = tempfile::tempdir().unwrap();
        for bad in ["", " ", "..", "a/b", "a\\b", "../x"] {
            assert!(create_file(dir.path(), bad).is_err(), "{bad:?}");
            assert!(create_dir(dir.path(), bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn renames_and_refuses_collisions() {
        let dir = tempfile::tempdir().unwrap();
        let a = create_file(dir.path(), "a").unwrap();
        create_file(dir.path(), "b").unwrap();
        assert!(rename(&a, "b.md").is_err());
        let c = rename(&a, "c.md").unwrap();
        assert!(c.exists() && !a.exists());
        let sub = create_dir(dir.path(), "docs").unwrap();
        assert!(rename(&sub, "guides").unwrap().is_dir());
    }
}
