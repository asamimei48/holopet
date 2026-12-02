use serde::{Deserialize, Serialize};
use std::{fs, path::{Path, PathBuf}};

pub fn valid_id(id: &str) -> bool {
    id.len() == 5 && id.bytes().all(|byte| byte.is_ascii_digit())
}

pub fn workspace_root() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        for parent in exe.ancestors().skip(1) {
            if parent.join("model").is_dir() { return parent.to_path_buf(); }
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..")
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TouchRegion {
    pub id: String,
    pub name: String,
    #[serde(default)] pub drawable_ids: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct CharacterProfile {
    pub version: u32,
    pub id: String,
    pub name: String,
    pub theme_id: String,
    pub default_model: String,
    pub touch_map: String,
    pub startup_combination_id: String,
    pub costume_combination_ids: Vec<String>,
}

pub fn profile(root: &Path, id: &str) -> Result<CharacterProfile, String> {
    let fallback = CharacterProfile {
        version: 1, id: id.into(), name: id.into(), theme_id: id.into(),
        startup_combination_id: format!("cv-sys_chr-{id}_character-profile"),
        costume_combination_ids: (1..=3).map(|n| format!("cv-sys_chr-{id}_costume-change-{n:02}")).collect(),
        ..Default::default()
    };
    if !valid_id(id) { return Ok(fallback); }
    let file = root.join("characters").join(id).join("character.json");
    if !file.is_file() { return Ok(fallback); }
    let data = fs::read(&file).map_err(|e| format!("{}: {e}", file.display()))?;
    let result: CharacterProfile = serde_json::from_slice(&data).map_err(|e| format!("{}: {e}", file.display()))?;
    if result.version != 1 || result.id != id || !valid_id(&result.theme_id) {
        return Err(format!("Invalid character profile: {}", file.display()));
    }
    Ok(result)
}

pub fn model_character(root: &Path, directory: &Path, file_name: &str) -> String {
    if let Ok(relative) = directory.strip_prefix(root.join("model")) {
        if let Some(first) = relative.components().next() {
            let id = first.as_os_str().to_string_lossy();
            if valid_id(&id) { return id.into_owned(); }
        }
    }
    let prefix = file_name.split('_').next().unwrap_or("");
    if valid_id(prefix) { prefix.into() } else { String::new() }
}

pub fn shared_resources(root: &Path, directory: &Path, id: &str) -> PathBuf {
    // Never resolve a different character through a global shared directory.
    if valid_id(id) {
        let character_root = root.join("model").join(id);
        let shared = character_root.join("shared");
        if directory.starts_with(&character_root) && shared.is_dir() { return shared; }
        if let Some(parent) = directory.parent() {
            if parent.file_name().and_then(|s| s.to_str()) == Some(id) && parent.join("shared").is_dir() {
                return parent.join("shared");
            }
        }
    }
    directory.to_path_buf()
}

pub fn touch_regions(root: &Path, directory: &Path, profile: &CharacterProfile) -> Result<Vec<TouchRegion>, String> {
    let local = directory.join("touch-map.json");
    let file = if local.is_file() { local } else if !profile.touch_map.is_empty() && valid_id(&profile.id) {
        let folder = root.join("characters").join(&profile.id);
        let file = folder.join(&profile.touch_map);
        let resolved = file.canonicalize().map_err(|e| format!("{}: {e}", file.display()))?;
        if !resolved.starts_with(folder.canonicalize().map_err(|e| e.to_string())?) {
            return Err("Touch map must stay inside its character pack".into());
        }
        resolved
    } else { return Ok(vec![]); };
    serde_json::from_slice(&fs::read(&file).map_err(|e| e.to_string())?)
        .map_err(|e| format!("{}: {e}", file.display()))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelChoice {
    pub directory: String,
    pub label: String,
    pub character_id: String,
    pub character_name: String,
    pub preview_path: Option<String>,
}

pub fn models(root: &Path) -> Vec<ModelChoice> {
    let mut choices: Vec<_> = walkdir::WalkDir::new(root.join("model")).into_iter().flatten()
        .filter(|entry| entry.file_type().is_file() && entry.file_name().to_string_lossy().ends_with(".model3.json"))
        .filter_map(|entry| {
            let file = entry.path();
            let directory = file.parent()?;
            let name = file.file_name()?.to_string_lossy();
            let id = model_character(root, directory, &name);
            let character = profile(root, &id).ok()?;
            let preview = directory.join("costume-preview.png");
            Some(ModelChoice { directory: directory.to_string_lossy().into_owned(),
                label: name.trim_end_matches(".model3.json").into(), character_id: id,
                character_name: character.name,
                preview_path: preview.is_file().then(|| preview.to_string_lossy().into_owned()) })
        }).collect();
    choices.sort_by_key(|choice| {
        let preferred = profile(root, &choice.character_id).map(|p| p.default_model == choice.label).unwrap_or(false);
        (choice.character_id.clone(), !preferred, choice.label.to_lowercase())
    });
    choices.dedup_by(|a, b| a.directory.eq_ignore_ascii_case(&b.directory));
    choices
}

pub fn remembered_character(preferences: &Path) -> Option<String> {
    let value: serde_json::Value = serde_json::from_slice(&fs::read(preferences).ok()?).ok()?;
    value["id"].as_str().filter(|id| valid_id(id)).map(str::to_owned)
}

pub fn remember_model_character(root: &Path, preferences: &Path, directory: &Path) -> Result<(), String> {
    let directory = directory.canonicalize().map_err(|e| e.to_string())?;
    // Loading an external model must not overwrite the installed character choice.
    let selected = models(root).into_iter().find(|choice| valid_id(&choice.character_id)
        && Path::new(&choice.directory).canonicalize().ok().as_ref() == Some(&directory));
    let Some(selected) = selected else { return Ok(()); };
    if let Some(parent) = preferences.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(preferences, serde_json::to_vec_pretty(&serde_json::json!({"id": selected.character_id})).unwrap())
        .map_err(|e| format!("{}: {e}", preferences.display()))
}

pub fn startup_model(root: &Path, preferred: Option<&str>) -> Result<String, String> {
    let choices = models(root);
    let active: Option<serde_json::Value> = fs::read(root.join("characters/active.json")).ok()
        .and_then(|data| serde_json::from_slice(&data).ok());
    let id = active.as_ref().and_then(|v| v["id"].as_str());
    choices.iter().find(|c| valid_id(&c.character_id) && Some(c.character_id.as_str()) == preferred)
        .or_else(|| choices.iter().find(|c| Some(c.character_id.as_str()) == id)).or(choices.first())
        .map(|c| c.directory.clone()).ok_or_else(|| format!("No *.model3.json found under {}", root.join("model").display()))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn isolates_characters_and_uses_profile_default() {
        let root = std::env::temp_dir().join(format!("pet-packs-{}-{}", std::process::id(),
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()));
        for id in ["00014", "00038"] {
            fs::create_dir_all(root.join(format!("model/{id}/shared"))).unwrap();
            fs::create_dir_all(root.join(format!("characters/{id}"))).unwrap();
            let p = CharacterProfile { version: 1, id: id.into(), name: id.into(), theme_id: id.into(),
                default_model: format!("{id}_002"), ..Default::default() };
            fs::write(root.join(format!("characters/{id}/character.json")), serde_json::to_vec(&p).unwrap()).unwrap();
            for costume in ["001", "002"] {
                let directory = root.join(format!("model/{id}/{id}_{costume}"));
                fs::create_dir_all(&directory).unwrap();
                fs::write(directory.join(format!("{id}_{costume}.model3.json")), b"{}").unwrap();
                assert_eq!(shared_resources(&root, &directory, id), root.join(format!("model/{id}/shared")));
                assert_eq!(model_character(&root, &directory, "arbitrary.model3.json"), id);
            }
        }
        fs::write(root.join("characters/active.json"), br#"{"id":"00038"}"#).unwrap();
        assert!(startup_model(&root, None).unwrap().ends_with("00038_002"));
        let preferences = root.join("preferences/character-selection.json");
        assert_eq!(remembered_character(&preferences), None);
        remember_model_character(&root, &preferences, &root.join("model/00014/00014_001")).unwrap();
        let remembered = remembered_character(&preferences);
        assert_eq!(remembered.as_deref(), Some("00014"));
        assert!(startup_model(&root, remembered.as_deref()).unwrap().ends_with("00014_002"));
        for unavailable in ["99999", "../00014", ""] {
            assert!(startup_model(&root, Some(unavailable)).unwrap().ends_with("00038_002"));
        }
        let outside = root.join("external/00038_001");
        fs::create_dir_all(&outside).unwrap();
        remember_model_character(&root, &preferences, &outside).unwrap();
        assert_eq!(remembered_character(&preferences).as_deref(), Some("00014"));
        fs::write(&preferences, b"broken json").unwrap();
        assert_eq!(remembered_character(&preferences), None);
        fs::write(&preferences, br#"{"id":"../00014"}"#).unwrap();
        assert_eq!(remembered_character(&preferences), None);
        assert_eq!(models(&root).len(), 4);
        let external = root.join("external/00038_001");
        assert_eq!(shared_resources(&root, &external, "00038"), external);
        assert!(touch_regions(&root, &external, &CharacterProfile::default()).unwrap().is_empty());
        fs::remove_dir_all(root).unwrap();
    }
}
