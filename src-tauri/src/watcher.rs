//! Live reload: watches an opened folder and emits debounced change events
//! to the window that opened it.

use crate::tree::is_ignored_dir;
use notify_debouncer_full::notify::{event::ModifyKind, EventKind, RecommendedWatcher, RecursiveMode};
use notify_debouncer_full::{new_debouncer, DebounceEventResult, Debouncer, RecommendedCache};
use serde::Serialize;
use std::collections::{BTreeSet, HashMap};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

pub const DEBOUNCE: Duration = Duration::from_millis(150);

type Watcher = Debouncer<RecommendedWatcher, RecommendedCache>;

/// One watcher per window label.
#[derive(Default)]
pub struct Watchers(pub Mutex<HashMap<String, Watcher>>);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FsChange {
    /// Paths whose content may have changed.
    pub paths: Vec<String>,
    /// True when files were created, removed or renamed (the tree must be rebuilt).
    pub structural: bool,
}

/// True when `path` sits inside a folder the tree never shows (.git, node_modules…).
fn in_ignored_dir(root: &Path, path: &Path) -> bool {
    path.strip_prefix(root)
        .map(|rel| {
            let mut comps: Vec<_> = rel.components().collect();
            comps.pop(); // the file itself
            comps
                .iter()
                .any(|c| is_ignored_dir(&c.as_os_str().to_string_lossy(), true))
        })
        .unwrap_or(false)
}

pub fn watch(app: &AppHandle, watchers: &Watchers, label: &str, root: PathBuf) -> Result<(), String> {
    let app_handle = app.clone();
    let target = label.to_string();
    let root_for_events = root.clone();
    let mut debouncer = new_debouncer(DEBOUNCE, None, move |result: DebounceEventResult| {
        let Ok(events) = result else { return };
        let mut paths = BTreeSet::new();
        let mut structural = false;
        for ev in events {
            let relevant: Vec<_> = ev
                .paths
                .iter()
                .filter(|p| !in_ignored_dir(&root_for_events, p))
                .collect();
            if relevant.is_empty() {
                continue;
            }
            match ev.kind {
                EventKind::Create(_) | EventKind::Remove(_) | EventKind::Modify(ModifyKind::Name(_)) => {
                    structural = true
                }
                EventKind::Access(_) => continue,
                _ => {}
            }
            for p in relevant {
                paths.insert(p.to_string_lossy().into_owned());
            }
        }
        if paths.is_empty() {
            return;
        }
        let change = FsChange { paths: paths.into_iter().collect(), structural };
        let _ = app_handle.emit_to(target.as_str(), "fs-change", change);
    })
    .map_err(|e| e.to_string())?;
    debouncer
        .watch(&root, RecursiveMode::Recursive)
        .map_err(|e| e.to_string())?;
    // Replacing the previous watcher drops it, which stops it.
    watchers.0.lock().unwrap().insert(label.to_string(), debouncer);
    Ok(())
}

pub fn unwatch(watchers: &Watchers, label: &str) {
    watchers.0.lock().unwrap().remove(label);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ignores_git_and_node_modules() {
        let root = Path::new("/r");
        assert!(in_ignored_dir(root, Path::new("/r/.git/index")));
        assert!(in_ignored_dir(root, Path::new("/r/a/node_modules/x/README.md")));
        assert!(!in_ignored_dir(root, Path::new("/r/docs/PLAN.md")));
        assert!(!in_ignored_dir(root, Path::new("/r/.gitignore")));
    }
}
