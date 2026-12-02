use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs, path::PathBuf, sync::{Mutex, atomic::{AtomicBool, Ordering}}};
use tauri::{AppHandle, Manager, PhysicalPosition};

#[derive(Clone, Default, Serialize, Deserialize)]
struct Position {
    x: i32, y: i32,
    #[serde(default)] width: Option<u32>,
    #[serde(default)] height: Option<u32>,
}

#[derive(Serialize, Deserialize)]
#[serde(default)]
struct Settings {
    enabled: bool,
    positions: HashMap<String, Position>,
}

impl Default for Settings {
    fn default() -> Self { Self { enabled: true, positions: HashMap::new() } }
}

pub struct WindowMemory { settings: Mutex<Settings>, path: PathBuf, ready: AtomicBool }

// Bundled pages can invoke commands while Tauri is still creating the other
// WebViews, before setup(). Load the real persisted state on the first access.
fn memory(app: &AppHandle) -> Result<tauri::State<'_, WindowMemory>, String> {
    if let Some(state) = app.try_state::<WindowMemory>() { return Ok(state); }
    let path = app.path().app_config_dir().map_err(|e| e.to_string())?.join("window-position.json");
    let settings: Settings = fs::read(&path).ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok()).unwrap_or_default();
    // manage() never replaces an existing registration if another request won.
    app.manage(WindowMemory { settings: Mutex::new(settings), path, ready: AtomicBool::new(false) });
    app.try_state::<WindowMemory>().ok_or_else(|| "Window memory could not be initialized".to_owned())
}

pub fn initialize(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    let state = memory(app)?;
    let positions = {
        let settings = state.settings.lock().unwrap_or_else(|e| e.into_inner());
        if settings.enabled { settings.positions.clone() } else { HashMap::new() }
    };
    for (label, position) in positions {
        if label == "floating" || label == "splash" { continue; }
        if let Some(window) = app.get_webview_window(&label) {
            let size = window.outer_size()?;
            let monitors = window.available_monitors()?;
            let areas: Vec<_> = monitors.iter().map(|monitor| {
                let area = monitor.work_area();
                crate::window_placement::Rect { x: area.position.x, y: area.position.y,
                    width: area.size.width, height: area.size.height }
            }).collect();
            let saved = crate::window_placement::Rect { x: position.x, y: position.y,
                width: position.width.unwrap_or(size.width), height: position.height.unwrap_or(size.height) };
            let (x, y) = crate::window_placement::restore(saved, (size.width, size.height), &areas, label == "main");
            window.set_position(PhysicalPosition::new(x, y))?;
        }
    }
    state.ready.store(true, Ordering::Release);
    Ok(())
}

pub fn record(app: &AppHandle, label: &str, position: &PhysicalPosition<i32>, size: Option<tauri::PhysicalSize<u32>>) {
    if label == "floating" || label == "splash" { return; }
    if let Some(memory) = app.try_state::<WindowMemory>() {
        // Window creation/restoration events must not overwrite saved positions.
        if !memory.ready.load(Ordering::Acquire) { return; }
        if let Ok(mut settings) = memory.settings.lock() {
            if settings.enabled {
                settings.positions.insert(label.to_owned(), Position { x: position.x, y: position.y,
                    width: size.map(|s| s.width), height: size.map(|s| s.height) });
            }
        }
    }
}

pub fn save(app: &AppHandle) -> Result<(), String> {
    let memory = memory(app)?;
    let settings = memory.settings.lock().map_err(|e| e.to_string())?;
    let bytes = serde_json::to_vec_pretty(&*settings).map_err(|e| e.to_string())?;
    if let Some(parent) = memory.path.parent() { fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
    fs::write(&memory.path, bytes).map_err(|e| e.to_string())
}

pub fn has_position(app: &AppHandle, label: &str) -> bool {
    let Ok(memory) = memory(app) else { return false; };
    let settings = memory.settings.lock().unwrap_or_else(|e| e.into_inner());
    settings.enabled && settings.positions.contains_key(label)
}

#[tauri::command]
pub fn get_remember_window_position(app: AppHandle) -> Result<bool, String> {
    let memory = memory(&app)?;
    let enabled = memory.settings.lock().unwrap_or_else(|e| e.into_inner()).enabled;
    Ok(enabled)
}

#[tauri::command]
pub fn set_remember_window_position(app: AppHandle, enabled: bool) -> Result<(), String> {
    let memory = memory(&app)?;
    {
        let mut settings = memory.settings.lock().map_err(|e| e.to_string())?;
        settings.enabled = enabled;
        settings.positions.clear();
        if enabled {
            for (label, window) in app.webview_windows() {
                if label == "floating" || label == "splash" { continue; }
                // A never-opened controls window should still appear next to the pet.
                if (label == "controls" || label == "dialogue") && !window.is_visible().unwrap_or(false) { continue; }
                if let Ok(p) = window.outer_position() {
                    let size = window.outer_size().ok();
                    settings.positions.insert(label, Position { x: p.x, y: p.y,
                        width: size.map(|s| s.width), height: size.map(|s| s.height) });
                }
            }
        }
    }
    save(&app)
}
