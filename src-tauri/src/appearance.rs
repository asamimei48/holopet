use crate::resource_packs::{valid_id, workspace_root};
use serde::Serialize;
use serde_json::Value;
use std::{fs, path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager};

struct Selection { id: String, revision: u64 }
pub struct Appearance(Mutex<Selection>);

#[derive(Clone, Serialize)]
pub struct ThemeChoice { pub id: String, pub name: String, pub short_name: String, pub icon_path: String }

#[derive(Clone, Serialize)]
pub struct ThemeSnapshot {
    pub id: String,
    pub revision: u64,
    pub config: Value,
    pub charms: Value,
    pub asset_root: String,
    pub derived_root: String,
    pub available: Vec<ThemeChoice>,
}

fn read_json(file: &Path) -> Result<Value, String> {
    serde_json::from_slice(&fs::read(file).map_err(|e| format!("{}: {e}", file.display()))?)
        .map_err(|e| format!("{}: {e}", file.display()))
}

// Loading a pack validates ~40 files and lists every installed theme. The setup
// hook and the first frontend call used to do that twice, before any window was
// interactive, so the snapshot is memoized per (id, revision).
static SNAPSHOT: Mutex<Option<ThemeSnapshot>> = Mutex::new(None);
static APPLIED: Mutex<Option<(String, u64)>> = Mutex::new(None);

fn load_cached(root: &Path, id: &str, revision: u64) -> Result<ThemeSnapshot, String> {
    if let Ok(cache) = SNAPSHOT.lock() {
        if let Some(snapshot) = cache.as_ref() {
            if snapshot.id == id && snapshot.revision == revision {
                return Ok(snapshot.clone());
            }
        }
    }
    let snapshot = load(root, id, revision)?;
    if let Ok(mut cache) = SNAPSHOT.lock() {
        *cache = Some(snapshot.clone());
    }
    Ok(snapshot)
}

/// Load the current pack without touching windows, so it can run off the main
/// thread while Tauri is still creating the WebViews.
pub(crate) fn warm(app: &AppHandle) -> Result<(), String> {
    let state = state(app)?;
    let selected = state.0.lock().map_err(|e| e.to_string())?;
    load_cached(&workspace_root(), &selected.id, selected.revision).map(|_| ())
}

/// The asset-protocol scope, window icon and native theme only need to be
/// applied when the pack actually changes.
fn ensure_native(app: &AppHandle, snapshot: &ThemeSnapshot) -> Result<(), String> {
    let key = (snapshot.id.clone(), snapshot.revision);
    if let Ok(applied) = APPLIED.lock() {
        if applied.as_ref() == Some(&key) {
            return Ok(());
        }
    }
    native_theme(app, snapshot)?;
    if let Ok(mut applied) = APPLIED.lock() {
        *applied = Some(key);
    }
    Ok(())
}

fn pack_file(folder: &Path, relative: &str) -> Result<PathBuf, String> {
    let file = folder.join(relative).canonicalize().map_err(|e| format!("Missing theme file {relative}: {e}"))?;
    if !file.starts_with(folder.canonicalize().map_err(|e| e.to_string())?) || !file.is_file() {
        return Err(format!("Invalid theme asset: {relative}"));
    }
    Ok(file)
}

fn choices(root: &Path) -> Vec<ThemeChoice> {
    let mut result: Vec<_> = fs::read_dir(root.join("theme")).into_iter().flatten().flatten()
        .filter_map(|entry| {
            let id = entry.file_name().to_string_lossy().into_owned();
            if !valid_id(&id) { return None; }
            let config = read_json(&entry.path().join("theme.json")).ok()?;
            if !entry.path().join("derived/binder-charms.json").is_file() { return None; }
            let name = config["name"].as_str().unwrap_or(&id).to_string();
            let short_name = config["dialogueName"].as_str().unwrap_or(&name).to_string();
            let icon = config["windowIcon"].as_str()?;
            let icon_path = pack_file(&entry.path(), &format!("assets/{icon}")).ok()?.to_string_lossy().into_owned();
            Some(ThemeChoice { name, short_name, icon_path, id })
        }).collect();
    result.sort_by(|a, b| a.id.cmp(&b.id));
    result
}

fn validate_shape(value: &Value, sample: &Value, path: &str) -> Result<(), String> {
    let valid = match sample {
        Value::Object(fields) => {
            if !value.is_object() { return Err(format!("Invalid theme object: {path}")); }
            for (key, expected) in fields { validate_shape(&value[key], expected, &format!("{path}.{key}"))?; }
            true
        },
        Value::Array(items) => {
            let values = value.as_array().ok_or_else(|| format!("Invalid theme array: {path}"))?;
            if let Some(expected) = items.first() {
                if values.is_empty() { return Err(format!("Empty theme array: {path}")); }
                for item in values { validate_shape(item, expected, path)?; }
            }
            true
        },
        Value::Number(_) => value.as_f64().is_some_and(|v| v.is_finite()),
        Value::String(_) => value.is_string(),
        Value::Bool(_) => value.is_boolean(),
        Value::Null => true,
    };
    if valid { Ok(()) } else { Err(format!("Invalid theme field: {path}")) }
}

pub fn load(root: &Path, id: &str, revision: u64) -> Result<ThemeSnapshot, String> {
    if !valid_id(id) { return Err("Theme id must be a five-digit character number".into()); }
    let folder = root.join("theme").join(id);
    let config = read_json(&folder.join("theme.json"))?;
    if config["id"].as_str() != Some(id) { return Err("Theme directory and theme.json id differ".into()); }
    let sample: Value = serde_json::from_str(include_str!("../../theme/00000/theme.json")).unwrap();
    for key in ["palette", "colorSlots", "font", "selection", "header", "headerViewport", "binder", "radio", "motion",
                "icons", "controlTypography", "controlHeight", "actionMinWidth", "circleSize", "menuIconSize",
                "closeIconSize", "moveIconSize", "selectorHeight", "selectorArrowColor", "dialogueName", "navigation", "bodyTypography", "characterPage"] {
        validate_shape(&config[key], &sample[key], key)?;
    }
    for slot in config["colorSlots"].as_object().unwrap().values() {
        if config["palette"][slot.as_str().unwrap()].as_str().unwrap_or("").is_empty() {
            return Err("Unknown theme palette slot".into());
        }
    }
    for key in ["width", "height"] {
        if config["binder"][key].as_f64().unwrap_or(0.) <= 0. { return Err(format!("Invalid binder {key}")); }
    }
    for key in ["name", "motif", "buttonMotif", "windowIcon"] {
        if config[key].as_str().unwrap_or("").is_empty() { return Err(format!("Missing theme field: {key}")); }
    }
    for name in [config["windowIcon"].as_str().unwrap(), config["motif"].as_str().unwrap(),
                 config["buttonMotif"].as_str().unwrap()] {
        pack_file(&folder, &format!("assets/{name}"))?;
    }
    for file in config["icons"].as_object().unwrap().values() {
        pack_file(&folder, &format!("assets/{}.png", file.as_str().ok_or("Invalid theme icon")?))?;
    }
    pack_file(&folder, &format!("assets/{}", config["radio"]["offIcon"].as_str().ok_or("Invalid OFF icon")?))?;
    pack_file(&folder, &format!("derived/{}", config["radio"]["onIcon"].as_str().ok_or("Invalid ON icon")?))?;
    for key in ["button", "circle", "slider"] {
        pack_file(&folder, &format!("derived/{}.png", config["selection"][key].as_str().ok_or("Invalid skin")?))?;
    }
    for rows in 1..=3 {
        let base = if rows == 2 { "ui_999_serif_2row_base_9s".to_string() } else { format!("ui_999_serif_{rows}row_base_wh_9s") };
        pack_file(&folder, &format!("assets/{base}.png"))?;
        pack_file(&folder, &format!("assets/ui_999_serif_{rows}row_outline_9s.png"))?;
    }
    pack_file(&folder, "assets/ui_999_serif_name_base_wh_9s.png")?;
    for file in config["font"].as_object().unwrap().values() {
        pack_file(&folder, &format!("assets/{}", file.as_str().ok_or("Invalid theme font")?))?;
    }
    for key in ["characterIcon", "characterShadow", "dataIcon", "dataShadow", "settingsIcon", "settingsShadow"] {
        pack_file(&folder, &format!("assets/{}", config["navigation"][key].as_str().ok_or("Invalid navigation icon")?))?;
    }
    pack_file(&folder, &format!("derived/{}", config["navigation"]["background"].as_str().ok_or("Invalid navigation background")?))?;
    pack_file(&folder, &format!("assets/{}", config["characterPage"]["shadow"].as_str().ok_or("Invalid character grid shadow")?))?;
    for key in ["headerIcon", "headerShadow"] {
        pack_file(&folder, &format!("assets/{}", config["characterPage"][key].as_str().ok_or("Invalid character header icon")?))?;
    }
    for file in ["button-white.png", "button-filled.png", "select-outer.png", "select-inner.png",
                 "circle-menu.png", "circle-close.png", "circle-move.png", "slider-live.png", "radio-on.png",
                 "binder-background-tile.png", "binder-frame.png", "binder-inner.png", "binder-spine.png",
                 "binder-foreground.png"] {
        pack_file(&folder, &format!("derived/{file}"))?;
    }
    for file in ["ui_999_ico_mic.png", "ui_999_ico_chevron.png", "ui_999_binder_dot_line.png",
                 "ui_999_ico_arrow.png",
                 "ui_999_base_r16_9s.png", "ui_999_base_r48_9s.png",
                 "ui_999_outline_w4_r48_9s.png", "ui_999_base_r36_9s.png", "ui_999_base_r20_9s.png",
                 "ui_999_binder_tab_button_base_horizontal.png", "ui_999_binder_tab_button_frame_horizontal.png",
                 "ui_999_binder_tab_button_gradation_horizontal.png", "ui_999_base_r52_9s.png",
                 "ui_999_outline_w7_r52_9s.png", "ui_999_shadow_btn_r52_9s.png", "ui_999_base_r32_9s.png",
                 "ui_999_outline_w4_r32_9s.png", "ui_999_ico_music_play.png", "ui_999_ico_volume.png"] {
        pack_file(&folder, &format!("assets/{file}"))?;
    }
    let charms = read_json(&pack_file(&folder, "derived/binder-charms.json")?)?;
    let charm_entry_schema = serde_json::json!({
        "x": 0.0,
        "y": 0.0,
        "width": 0.0,
        "height": 0.0,
        "pivot": [0.0, 0.0]
    });
    // Key-charm art is optional: a character that never had it exports no charm
    // layers, and those entries are simply absent from binder-charms.json.
    for key in ["band", "chain", "motif"] {
        match charms.get(key) {
            Some(entry) => {
                validate_shape(entry, &charm_entry_schema, &format!("charms.{key}"))?;
                pack_file(&folder, &format!("derived/binder-{key}.png"))?;
            }
            None => {}
        }
    }
    if let Some(map) = charms.as_object() {
        for key in map.keys() {
            if !["band", "chain", "motif"].contains(&key.as_str()) {
                return Err(format!("Unknown charm entry: {key}"));
            }
        }
    } else {
        return Err("binder-charms.json must be an object".into());
    }
    Ok(ThemeSnapshot { id: id.into(), revision, config, charms,
        asset_root: folder.join("assets").to_string_lossy().into_owned(),
        derived_root: folder.join("derived").to_string_lossy().into_owned(), available: choices(root) })
}

fn preferences(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app.path().app_config_dir().map_err(|e| e.to_string())?.join("appearance.json"))
}

fn state(app: &AppHandle) -> Result<tauri::State<'_, Appearance>, String> {
    if let Some(state) = app.try_state::<Appearance>() { return Ok(state); }
    let root = workspace_root();
    let preferred = read_json(&preferences(app)?).ok()
        .or_else(|| read_json(&root.join("theme/active.json")).ok());
    let requested = preferred.as_ref().and_then(|v| v["id"].as_str());
    let has_theme = |id: &str| valid_id(id) && root.join("theme").join(id).join("theme.json").is_file();
    let id = match requested {
        Some(req) if has_theme(req) && req != "00000" => req.to_owned(),
        _ => choices(&root).into_iter().find(|c| c.id != "00000").map(|c| c.id)
            .or_else(|| requested.filter(|req| has_theme(req)).map(str::to_owned))
            .unwrap_or_else(|| "00000".into()),
    };
    let revision = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_millis() as u64).unwrap_or(1);
    app.manage(Appearance(Mutex::new(Selection { id, revision })));
    app.try_state::<Appearance>().ok_or_else(|| "Theme state unavailable".into())
}

fn native_theme(app: &AppHandle, snapshot: &ThemeSnapshot) -> Result<(), String> {
    // The selection page must display portraits before their theme is active.
    for choice in &snapshot.available {
        app.asset_protocol_scope().allow_file(&choice.icon_path).map_err(|e| e.to_string())?;
    }
    for root in [&snapshot.asset_root, &snapshot.derived_root] {
        app.asset_protocol_scope().allow_directory(root, true).map_err(|e| e.to_string())?;
    }
    let folder = workspace_root().join("theme").join(&snapshot.id);
    let icon_path = pack_file(&folder, &format!("assets/{}", snapshot.config["windowIcon"].as_str().unwrap()))?;
    let icon = tauri::image::Image::from_bytes(&fs::read(icon_path).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())?;
    let b = &snapshot.config["binder"];
    let number = |parent: &Value, key: &str| -> Result<f64, String> {
        parent[key].as_f64().filter(|v| v.is_finite() && *v >= 0.)
            .ok_or_else(|| format!("Invalid binder dimension: {key}"))
    };
    let width = number(b, "width")? + number(b, "swingSpace")? + number(&b["animationSpace"], "right")?;
    let height = number(b, "height")? + number(&b["animationSpace"], "top")? + number(&b["animationSpace"], "bottom")?;
    for window in app.webview_windows().values() {
        window.set_icon(icon.clone()).map_err(|e| e.to_string())?;
    }
    if let Some(window) = app.get_webview_window("controls") {
        let target = tauri::LogicalSize::new(width, height).to_physical::<u32>(window.scale_factor().map_err(|e| e.to_string())?);
        if window.inner_size().map_err(|e| e.to_string())? != target {
            window.set_size(target).map_err(|e| e.to_string())?;
        }
    }
    if let Some(window) = app.get_webview_window("floating") {
        let size = snapshot.config["circleSize"].as_f64().unwrap();
        let target = tauri::LogicalSize::new(size + 16., size * 2. + 27.).to_physical::<u32>(window.scale_factor().map_err(|e| e.to_string())?);
        if window.inner_size().map_err(|e| e.to_string())? != target {
            window.set_size(target).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn get_theme(app: AppHandle) -> Result<ThemeSnapshot, String> {
    let state = state(&app)?;
    let selected = state.0.lock().map_err(|e| e.to_string())?;
    let snapshot = load_cached(&workspace_root(), &selected.id, selected.revision)?;
    drop(selected);
    ensure_native(&app, &snapshot)?;
    Ok(snapshot)
}

#[tauri::command]
pub fn set_theme(app: AppHandle, id: String) -> Result<ThemeSnapshot, String> {
    let state = state(&app)?;
    let mut selected = state.0.lock().map_err(|e| e.to_string())?;
    // Validate/read the complete new pack before committing the selection.
    let snapshot = load_cached(&workspace_root(), &id, selected.revision + 1)?;
    ensure_native(&app, &snapshot)?;
    let file = preferences(&app)?;
    if let Some(parent) = file.parent() { fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
    fs::write(file, serde_json::to_vec(&serde_json::json!({"id":id})).unwrap()).map_err(|e| e.to_string())?;
    selected.id = id;
    selected.revision = snapshot.revision;
    app.emit("pet-theme-changed", &snapshot).map_err(|e| e.to_string())?;
    Ok(snapshot)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_pack_from_disk_and_rejects_missing_or_escaped_pack() {
        let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..");
        let first = load(&root, "00000", 7).unwrap();
        let second = load(&root, "00000", 8).unwrap();
        assert_eq!(first.config["id"], "00000");
        assert_eq!(second.revision, 8);
        assert!(first.available.iter().any(|choice| choice.id == "00000"));
        assert!(load(&root, "../00000", 9).is_err());
        assert!(load(&root, "99999", 9).is_err());
        // Validate every installed pack through the same loader used on switch.
        for choice in choices(&root) {
            let loaded = load(&root, &choice.id, 10).unwrap();
            assert_eq!(loaded.config["characterId"], choice.id);
        }
    }
    #[test]
    fn discovers_added_pack_and_rereads_configuration_without_compilation() {
        let root = std::env::temp_dir().join(format!("pet-theme-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        let source = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../theme/00000");
        let target = root.join("theme/00038");
        for dir in ["assets", "derived"] {
            for entry in walkdir::WalkDir::new(source.join(dir)).into_iter().flatten() {
                let relative = entry.path().strip_prefix(&source).unwrap();
                let destination = target.join(relative);
                if entry.file_type().is_dir() { fs::create_dir_all(&destination).unwrap(); }
                else { fs::copy(entry.path(), destination).unwrap(); }
            }
        }
        let mut config = read_json(&source.join("theme.json")).unwrap();
        config["id"] = "00038".into();
        config["name"] = "Test character".into();
        let write = |config: &Value| fs::write(target.join("theme.json"), serde_json::to_vec(config).unwrap()).unwrap();
        write(&config);
        assert_eq!(load(&root, "00038", 1).unwrap().config["name"], "Test character");
        config["palette"]["color4"] = "#123456".into();
        write(&config);
        let changed = load(&root, "00038", 2).unwrap();
        assert_eq!(changed.config["palette"]["color4"], "#123456");
        assert_eq!(changed.available[0].id, "00038");
        let binder = config["binder"].clone();
        config["binder"] = serde_json::json!({"width": 660});
        write(&config);
        assert!(load(&root, "00038", 3).is_err(), "partial config must fail before broadcast");
        config["binder"] = binder;
        config["windowIcon"] = "../../outside.png".into();
        fs::write(root.join("theme/outside.png"), b"test").unwrap();
        write(&config);
        assert!(load(&root, "00038", 3).is_err(), "assets cannot escape their theme pack");
        fs::remove_dir_all(root).unwrap();
    }

}
