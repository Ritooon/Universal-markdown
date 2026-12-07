pub mod doc;
pub mod files;
pub mod fsops;
pub mod settings;
pub mod tree;
pub mod watcher;

use files::Roots;
use serde::Serialize;
use std::path::Path;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use watcher::Watchers;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OpenResult {
    /// Folder shown in the sidebar.
    root: String,
    /// File to display, when a single file was opened.
    file: Option<String>,
}

/// Opens a folder, or a single file (its folder becomes the root).
/// Grants read access to that folder and starts watching it.
#[tauri::command]
async fn open_path(
    app: AppHandle,
    window: WebviewWindow,
    roots: State<'_, Roots>,
    watchers: State<'_, Watchers>,
    path: String,
) -> Result<OpenResult, String> {
    let canonical = files::canonicalize(Path::new(&path))?;
    let (root, file) = if canonical.is_dir() {
        (canonical, None)
    } else {
        let parent = canonical.parent().ok_or("dossier parent introuvable")?.to_path_buf();
        (parent, Some(canonical.to_string_lossy().into_owned()))
    };
    roots.add(root.clone());
    // Lets the preview load local images (relative paths) from this folder.
    app.asset_protocol_scope()
        .allow_directory(&root, true)
        .map_err(|e| e.to_string())?;
    watcher::watch(&app, &watchers, window.label(), root.clone())?;
    Ok(OpenResult { root: root.to_string_lossy().into_owned(), file })
}

#[tauri::command]
async fn list_tree(
    roots: State<'_, Roots>,
    root: String,
    show_all_text: bool,
    show_hidden: bool,
) -> Result<tree::TreeNode, String> {
    let root = roots.check(&root)?;
    Ok(tree::build_tree(&root, tree::TreeOptions { show_all_text, show_hidden }))
}

#[tauri::command]
async fn read_doc(roots: State<'_, Roots>, path: String) -> Result<doc::Doc, String> {
    let path = roots.check(&path)?;
    doc::read(&path)
}

/// Saves a document atomically; returns the new modification time.
#[tauri::command]
async fn write_doc(
    roots: State<'_, Roots>,
    path: String,
    text: String,
    encoding: doc::TextEncoding,
    line_ending: doc::LineEnding,
) -> Result<u64, String> {
    let path = roots.check(&path)?;
    doc::write(&path, &text, encoding, line_ending)
}

/// True when `path` exists inside an opened folder (used for greyed-out links).
#[tauri::command]
async fn path_exists(roots: State<'_, Roots>, path: String) -> Result<bool, String> {
    Ok(roots.check(&path).is_ok())
}

/// A file or folder passed on the command line, if any.
#[tauri::command]
fn launch_path() -> Option<String> {
    std::env::args()
        .skip(1)
        .find(|a| !a.starts_with('-') && Path::new(a).exists())
}

fn path_string(p: std::path::PathBuf) -> String {
    p.to_string_lossy().into_owned()
}

#[tauri::command]
async fn create_file(roots: State<'_, Roots>, dir: String, name: String) -> Result<String, String> {
    let dir = roots.check(&dir)?;
    fsops::create_file(&dir, &name).map(path_string)
}

#[tauri::command]
async fn create_dir(roots: State<'_, Roots>, parent: String, name: String) -> Result<String, String> {
    let parent = roots.check(&parent)?;
    fsops::create_dir(&parent, &name).map(path_string)
}

#[tauri::command]
async fn rename_path(roots: State<'_, Roots>, path: String, new_name: String) -> Result<String, String> {
    let path = roots.check(&path)?;
    if roots.is_root(&path) {
        return Err("Le dossier ouvert ne peut pas être renommé ici".into());
    }
    fsops::rename(&path, &new_name).map(path_string)
}

#[tauri::command]
async fn trash_path(roots: State<'_, Roots>, path: String) -> Result<(), String> {
    let path = roots.check(&path)?;
    if roots.is_root(&path) {
        return Err("Le dossier ouvert ne peut pas être supprimé ici".into());
    }
    fsops::move_to_trash(&path)
}

/// Opens a file with the application the OS associates with it.
#[tauri::command]
async fn open_default(app: AppHandle, roots: State<'_, Roots>, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let path = roots.check(&path)?;
    app.opener()
        .open_path(path_string(path), None::<&str>)
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn reveal(app: AppHandle, roots: State<'_, Roots>, path: String) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let path = roots.check(&path)?;
    app.opener().reveal_item_in_dir(path).map_err(|e| e.to_string())
}

/// Which of these paths still exist (favorites and pinned folders are greyed out otherwise).
#[tauri::command]
async fn paths_exist(paths: Vec<String>) -> Vec<bool> {
    paths.iter().map(|p| Path::new(p).exists()).collect()
}

#[tauri::command]
fn load_settings(app: AppHandle) -> serde_json::Value {
    settings::load(&app)
}

#[tauri::command]
async fn save_settings(app: AppHandle, value: serde_json::Value) -> Result<(), String> {
    settings::save(&app, &value)
}

#[cfg(target_os = "macos")]
fn build_menu(app: &AppHandle) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
    let menu = Menu::default(app)?;
    let open = MenuItem::with_id(app, "open-folder", "Ouvrir un dossier…", true, None::<&str>)?;
    let open_file = MenuItem::with_id(app, "open-file", "Ouvrir un fichier…", true, None::<&str>)?;
    let file = Submenu::with_items(
        app,
        "Fichier",
        true,
        &[&open, &open_file, &PredefinedMenuItem::separator(app)?, &PredefinedMenuItem::close_window(app, None)?],
    )?;
    // Position 1: right after the application menu.
    menu.insert(&file, 1)?;
    Ok(menu)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Roots::default())
        .manage(Watchers::default())
        .invoke_handler(tauri::generate_handler![
            open_path,
            list_tree,
            read_doc,
            write_doc,
            path_exists,
            paths_exist,
            create_file,
            create_dir,
            rename_path,
            trash_path,
            open_default,
            reveal,
            launch_path,
            load_settings,
            save_settings
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let watchers = window.state::<Watchers>();
                watcher::unwatch(&watchers, window.label());
            }
        })
        .on_menu_event(|app, event| {
            let _ = app.emit("menu", event.id().0.as_str());
        });

    #[cfg(target_os = "macos")]
    let builder = builder.menu(build_menu);

    builder
        .run(tauri::generate_context!())
        .expect("error while running Universal Markdown");
}
