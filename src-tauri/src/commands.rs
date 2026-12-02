use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition};
use tauri_plugin_dialog::DialogExt;
use crate::resource_packs::{self, CharacterProfile, ModelChoice, TouchRegion};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MotionItem {
    pub file: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VoiceItem {
    pub file: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CharacterVoiceEntry {
    pub id: String,
    pub title: String,
    pub text: String,
    pub file: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub files: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CharacterVoiceGroup {
    pub id: String,
    pub name: String,
    pub order: u32,
    pub voices: Vec<CharacterVoiceEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelScanResult {
    pub character: CharacterProfile,
    pub touch_regions: Vec<TouchRegion>,
    pub model_json_name: String,
    pub shared_resources_dir: String,
    pub bgm_resources_dir: String,
    pub available_models: Vec<ModelChoice>,
    pub motions: Vec<MotionItem>,
    pub voices: Vec<VoiceItem>,
    pub music: Vec<VoiceItem>,
    /// Imported track for characters that ship without game music; stored in
    /// custom/<id>/bgm so it stays distinguishable from the game's music folder.
    pub custom_bgm: Option<VoiceItem>,
    pub custom_bgm_dir: String,
    pub expressions: Vec<MotionItem>,
    pub combination_manifest: Option<serde_json::Value>,
    /// Number of combinations that came with the game data (custom ones excluded).
    pub official_combination_count: usize,
    /// Custom entry combination chosen by the user for characters whose official
    /// combination list is empty.
    pub entry_combination: Option<String>,
    pub character_voices: Vec<CharacterVoiceGroup>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomCombinationInput {
    pub character_id: String,
    pub model_dir: String,
    pub source_path: String,
    pub text: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub motion: String,
    #[serde(default)]
    pub expression: String,
    #[serde(default)]
    pub timeline: Option<AdvancedCombinationTimeline>,
    #[serde(default)]
    pub existing_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdvancedCombinationTimeline {
    pub version: u8,
    pub events: Vec<AdvancedTimelineEvent>,
    pub parameter_keyframes: Vec<AdvancedParameterKeyframe>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdvancedTimelineEvent {
    pub id: String,
    pub at_seconds: f64,
    #[serde(rename = "type")]
    pub event_type: String,
    pub file: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdvancedParameterKeyframe {
    pub id: String,
    pub at_seconds: f64,
    pub parameter_id: String,
    pub value: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceCombinationRecord {
    pub id: String,
    pub name: String,
    pub text: String,
    pub voice: String,
    pub motion: String,
    pub expression: String,
    pub lip_sync: bool,
    pub system_events: Vec<serde_json::Value>,
    pub category: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub timeline: Option<AdvancedCombinationTimeline>,
}

#[tauri::command]
pub async fn pick_audio_file(app: AppHandle) -> Result<Option<String>, String> {
    let file = app.dialog().file()
        .add_filter("音频文件", &["wav", "mp3", "ogg", "m4a", "aac", "flac"])
        .blocking_pick_file();
    Ok(file.map(|path| path.to_string()))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomBgm {    pub dir: String,
    pub file: String,
    pub name: String,
}

/// Characters whose official combination list is empty may pick one custom
/// combination to play when the model finishes loading.
#[tauri::command]
pub async fn set_entry_combination(character_id: String, combination_id: Option<String>) -> Result<(), String> {
    if !resource_packs::valid_id(&character_id) {
        return Err("角色 ID 无效".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let folder = resource_packs::workspace_root().join("custom").join(&character_id);
        let file = folder.join("entry-combination.json");
        match combination_id.map(|id| id.trim().to_owned()).filter(|id| !id.is_empty()) {
            Some(id) => {
                fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
                let payload = serde_json::to_vec(&serde_json::json!({ "combinationId": id }))
                    .map_err(|e| e.to_string())?;
                fs::write(&file, payload).map_err(|e| e.to_string())
            }
            None => {
                if file.is_file() {
                    fs::remove_file(&file).map_err(|e| e.to_string())?;
                }
                Ok(())
            }
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Copy one imported track into custom/<id>/bgm, replacing any previous import.
/// The folder is separate from the game's music directory on purpose: the UI keeps
/// showing that this character's BGM did not come with the game data.
#[tauri::command]
pub async fn install_custom_bgm(character_id: String, source_path: String) -> Result<CustomBgm, String> {
    if !resource_packs::valid_id(&character_id) {
        return Err("角色 ID 无效".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let source = PathBuf::from(&source_path).canonicalize().map_err(|e| e.to_string())?;
        let extension = source.extension().and_then(|ext| ext.to_str()).unwrap_or("").to_ascii_lowercase();
        if !source.is_file() || !matches!(extension.as_str(), "wav" | "mp3" | "ogg" | "m4a" | "aac" | "flac") {
            return Err("请选择 wav / mp3 / ogg / m4a / aac / flac 音频文件".to_string());
        }
        let folder = resource_packs::workspace_root().join("custom").join(&character_id).join("bgm");
        // Imported BGM is only for characters that ship without game music.
        let builtin = resource_packs::workspace_root().join("model").join(&character_id).join("shared/music");
        if builtin.is_dir() && fs::read_dir(&builtin).map_err(|e| e.to_string())?
            .flatten()
            .any(|entry| entry.path().is_file())
        {
            return Err("该角色自带 BGM，不需要导入自定义音乐".to_string());
        }
        if folder.exists() {
            // Only one BGM per character: drop the previous import first.
            for entry in fs::read_dir(&folder).map_err(|e| e.to_string())?.flatten() {
                if entry.path().is_file() {
                    fs::remove_file(entry.path()).map_err(|e| e.to_string())?;
                }
            }
        }
        fs::create_dir_all(&folder).map_err(|e| e.to_string())?;
        let destination = folder.join(source.file_name().ok_or("音频文件名无效")?);
        fs::copy(&source, &destination).map_err(|e| format!("复制 BGM 失败: {e}"))?;
        Ok(CustomBgm {
            dir: folder.to_string_lossy().into_owned(),
            file: destination.file_name().unwrap_or_default().to_string_lossy().into_owned(),
            name: destination.file_stem().unwrap_or_default().to_string_lossy().into_owned(),
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn read_audio_preview(source_path: String) -> Result<tauri::ipc::Response, String> {
    // Blocking disk I/O must not run on the main thread or the async reactor:
    // previews and model files can be several megabytes.
    tauri::async_runtime::spawn_blocking(move || {
        let source = PathBuf::from(source_path).canonicalize().map_err(|e| e.to_string())?;
        let extension = source.extension().and_then(|ext| ext.to_str()).unwrap_or("").to_ascii_lowercase();
        if !source.is_file() || !matches!(extension.as_str(), "wav" | "mp3" | "ogg" | "m4a" | "aac" | "flac") {
            return Err("不支持的预览音频文件".to_string());
        }
        fs::read(source).map(tauri::ipc::Response::new).map_err(|e| format!("读取预览音频失败: {e}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn read_runtime_file(relative_path: String) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = resource_packs::workspace_root().canonicalize().map_err(|e| e.to_string())?;
        let requested = root.join(relative_path.replace('\\', "/"));
        let target = requested.canonicalize().map_err(|e| format!("无法读取运行时资源: {e}"))?;
        if !target.starts_with(&root) || !target.is_file() {
            return Err("运行时资源路径无效".to_string());
        }
        fs::read(&target).map(tauri::ipc::Response::new).map_err(|e| format!("读取运行时资源失败: {e}"))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn add_custom_combination(input: CustomCombinationInput) -> Result<VoiceCombinationRecord, String> {
    if !resource_packs::valid_id(&input.character_id) {
        return Err("角色编号无效".into());
    }
    let text = input.text.trim();
    let display_name = input.name.as_deref().unwrap_or(text).trim();
    if text.is_empty() || (input.timeline.is_none() && (input.motion.trim().is_empty() || input.expression.trim().is_empty())) {
        return Err("请填写语音原文，并选择语音、动作和表情".into());
    }
    let root = resource_packs::workspace_root();
    let model_dir = PathBuf::from(&input.model_dir).canonicalize().map_err(|e| e.to_string())?;
    let model_root = root.join("model").join(&input.character_id).canonicalize().map_err(|e| e.to_string())?;
    if !model_dir.starts_with(&model_root) {
        return Err("当前模型与所选角色不匹配".into());
    }
    let shared_dir = resource_packs::shared_resources(&root, &model_dir, &input.character_id)
        .canonicalize().map_err(|e| e.to_string())?;
    let mut timeline = input.timeline.clone();
    let (motion_name, expression_name) = if let Some(track) = timeline.as_mut() {
        if track.version != 1 { return Err("时间轴版本不支持".into()); }
        for event in &mut track.events {
            if !event.at_seconds.is_finite() || event.at_seconds < 0.0 {
                return Err("时间轴事件的时间无效".into());
            }
            let (base, expected_ext) = match event.event_type.as_str() {
                "motion" => (&model_dir, "motion3.json"),
                "expression" => (&shared_dir, "exp3.json"),
                _ => return Err("时间轴事件类型无效".into()),
            };
            let target = base.join(event.file.replace('\\', "/")).canonicalize().map_err(|e| e.to_string())?;
            if !target.starts_with(base) || !target.is_file()
                || !target.file_name().is_some_and(|name| name.to_string_lossy().ends_with(expected_ext)) {
                return Err("时间轴引用的动作或表情不属于当前角色资源".into());
            }
            event.file = event.file.replace('\\', "/");
        }
        for point in &track.parameter_keyframes {
            if !point.at_seconds.is_finite() || point.at_seconds < 0.0 || !point.value.is_finite()
                || !matches!(point.parameter_id.as_str(), "ParamTear" | "ParamCheek" | "ParamCheek2") {
                return Err("参数关键点无效".into());
            }
        }
        (track.events.iter().find(|event| event.event_type == "motion").map(|event| event.file.clone()).unwrap_or_default(),
         track.events.iter().find(|event| event.event_type == "expression").map(|event| event.file.clone()).unwrap_or_default())
    } else {
        let motion = model_dir.join(input.motion.replace('\\', "/")).canonicalize().map_err(|e| e.to_string())?;
        if !motion.starts_with(&model_dir) || !motion.is_file() || !motion.file_name().is_some_and(|name| name.to_string_lossy().ends_with("motion3.json")) {
            return Err("动作文件不属于当前模型".into());
        }
        let expression = shared_dir.join(input.expression.replace('\\', "/")).canonicalize().map_err(|e| e.to_string())?;
        if !expression.starts_with(&shared_dir) || !expression.is_file()
            || !expression.file_name().is_some_and(|name| name.to_string_lossy().ends_with("exp3.json")) {
            return Err("表情文件不属于当前角色".into());
        }
        (input.motion.replace('\\', "/"), input.expression.replace('\\', "/"))
    };
    let source = PathBuf::from(&input.source_path).canonicalize().map_err(|e| e.to_string())?;
    let extension = source.extension().and_then(|ext| ext.to_str()).unwrap_or("").to_ascii_lowercase();
    if !source.is_file() || !matches!(extension.as_str(), "wav" | "mp3" | "ogg" | "m4a" | "aac" | "flac") {
        return Err("请选择受支持的音频文件".into());
    }

    let custom_dir = root.join("custom").join(&input.character_id);
    let voices_dir = custom_dir.join("voices");
    fs::create_dir_all(&voices_dir).map_err(|e| e.to_string())?;
    let stem: String = source.file_stem().and_then(|name| name.to_str()).unwrap_or("voice")
        .chars().map(|ch| if ch.is_ascii_alphanumeric() || "-_".contains(ch) { ch } else { '_' }).collect();

    let manifest_path = custom_dir.join("pet-custom-combinations.json");
    let mut manifest = if manifest_path.is_file() {
        serde_json::from_slice::<serde_json::Value>(&fs::read(&manifest_path).map_err(|e| e.to_string())?)
            .map_err(|e| format!("自定义组合清单格式错误: {e}"))?
    } else {
        serde_json::json!({ "version": 1, "characterId": input.character_id, "characterName": input.character_id, "defaults": { "motion": "", "expression": "" }, "combinations": [] })
    };
    if manifest["version"].as_u64() != Some(1) || manifest["characterId"].as_str() != Some(&input.character_id) {
        return Err("自定义组合清单与当前角色不匹配".into());
    }
    let (id, voice) = if let Some(existing_id) = input.existing_id.as_deref() {
        let entries = manifest["combinations"].as_array().ok_or("自定义组合清单缺少 combinations 数组")?;
        let existing = entries.iter().find(|entry| entry["id"].as_str() == Some(existing_id))
            .ok_or("找不到要覆盖的自定义组合")?;
        let old_voice = existing["voice"].as_str().ok_or("自定义组合缺少语音路径")?.replace('\\', "/");
        let prefix = format!("custom/{}/voices/", input.character_id);
        if !old_voice.starts_with(&prefix) { return Err("覆盖目标语音不在当前角色 custom 目录中".into()); }
        let target = root.join(&old_voice).canonicalize().unwrap_or_else(|_| root.join(&old_voice));
        if !target.starts_with(&custom_dir) || !target.starts_with(&voices_dir) {
            return Err("覆盖目标语音路径无效".into());
        }
        if source != target {
            fs::copy(&source, &target).map_err(|e| format!("覆盖语音失败: {e}"))?;
        }
        (existing_id.to_string(), old_voice)
    } else {
        let mut voice_name = format!("{}.{}", if stem.is_empty() { "voice" } else { &stem }, extension);
        let mut index = 1;
        while voices_dir.join(&voice_name).exists() {
            voice_name = format!("{}_{}.{}", if stem.is_empty() { "voice" } else { &stem }, index, extension);
            index += 1;
        }
        fs::copy(&source, voices_dir.join(&voice_name)).map_err(|e| format!("复制语音失败: {e}"))?;
        let id = format!("custom-{}-{}", input.character_id,
            std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos());
        (id, format!("custom/{}/voices/{}", input.character_id, voice_name))
    };
    let entry = VoiceCombinationRecord {
        id, name: if display_name.is_empty() { text.to_string() } else { display_name.to_string() }, text: text.to_string(), voice,
        motion: motion_name, expression: expression_name,
        lip_sync: true, system_events: Vec::new(),
        category: if timeline.is_some() { "advanced-custom" } else { "custom" }.into(), timeline,
    };
    let entries = manifest["combinations"].as_array_mut().ok_or("自定义组合清单缺少 combinations 数组")?;
    let value = serde_json::to_value(&entry).map_err(|e| e.to_string())?;
    if input.existing_id.is_some() {
        let index = entries.iter().position(|item| item["id"].as_str() == Some(&entry.id))
            .ok_or("找不到要覆盖的自定义组合")?;
        entries[index] = value;
    } else {
        entries.push(value);
    }
    fs::write(&manifest_path, serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?)
        .map_err(|e| format!("保存自定义组合失败: {e}"))?;
    Ok(entry)
}

#[tauri::command]
pub fn custom_combination_file_path(relative_path: String) -> Result<String, String> {
    let root = resource_packs::workspace_root().canonicalize().map_err(|e| e.to_string())?;
    let requested = root.join(relative_path.replace('\\', "/"));
    let target = requested.canonicalize().map_err(|e| format!("无法定位自定义语音: {e}"))?;
    if !target.starts_with(root.join("custom").canonicalize().map_err(|e| e.to_string())?) || !target.is_file() {
        return Err("只能读取 custom 目录内的文件".into());
    }
    Ok(target.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn delete_custom_combination(character_id: String, combination_id: String) -> Result<(), String> {
    if !resource_packs::valid_id(&character_id) { return Err("角色编号无效".into()); }
    let root = resource_packs::workspace_root();
    let custom_dir = root.join("custom").join(&character_id);
    let manifest_path = custom_dir.join("pet-custom-combinations.json");
    let mut manifest: serde_json::Value = serde_json::from_slice(&fs::read(&manifest_path).map_err(|e| e.to_string())?)
        .map_err(|e| format!("自定义组合清单格式错误: {e}"))?;
    if manifest["characterId"].as_str() != Some(&character_id) { return Err("自定义组合清单与当前角色不匹配".into()); }
    let entries = manifest["combinations"].as_array_mut().ok_or("自定义组合清单缺少 combinations 数组")?;
    let index = entries.iter().position(|item| item["id"].as_str() == Some(&combination_id))
        .ok_or("找不到要删除的自定义组合")?;
    let removed = entries.remove(index);
    if let Some(voice) = removed["voice"].as_str() {
        let prefix = format!("custom/{}/voices/", character_id);
        if voice.replace('\\', "/").starts_with(&prefix) {
            let path = root.join(voice.replace('\\', "/"));
            if path.starts_with(&custom_dir) { let _ = fs::remove_file(path); }
        }
    }
    fs::write(&manifest_path, serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?)
        .map_err(|e| format!("保存自定义组合清单失败: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn read_touch_combinations(character_id: String) -> Result<serde_json::Value, String> {
    if !resource_packs::valid_id(&character_id) { return Err("角色编号无效".into()); }
    let root = resource_packs::workspace_root();
    let path = root.join("custom").join(&character_id).join("touch-combinations.json");
    if !path.is_file() { return Ok(serde_json::json!({"version": 1, "characterId": character_id, "regions": {}})); }
    let value: serde_json::Value = serde_json::from_slice(&fs::read(path).map_err(|e| e.to_string())?)
        .map_err(|e| format!("触摸组合配置格式错误: {e}"))?;
    if value["characterId"].as_str() != Some(&character_id) { return Err("触摸组合配置与角色不匹配".into()); }
    Ok(value)
}

#[tauri::command]
pub fn write_touch_combinations(character_id: String, config: serde_json::Value) -> Result<(), String> {
    if !resource_packs::valid_id(&character_id) { return Err("角色编号无效".into()); }
    if config["version"].as_u64() != Some(1) || config["characterId"].as_str() != Some(&character_id)
        || !config["regions"].is_object() { return Err("触摸组合配置无效".into()); }
    let root = resource_packs::workspace_root();
    let dir = root.join("custom").join(&character_id);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    fs::write(dir.join("touch-combinations.json"), serde_json::to_vec_pretty(&config).map_err(|e| e.to_string())?)
        .map_err(|e| format!("保存触摸组合配置失败: {e}"))
}

#[tauri::command]
pub fn write_touch_map(character_id: String, model_dir: String, regions: Vec<TouchRegion>) -> Result<(), String> {
    if !resource_packs::valid_id(&character_id) { return Err("角色编号无效".into()); }
    let root = resource_packs::workspace_root().canonicalize().map_err(|e| e.to_string())?;
    let model_root = root.join("model").join(&character_id).canonicalize().map_err(|e| format!("角色模型目录不存在: {e}"))?;
    let requested = PathBuf::from(&model_dir).canonicalize().map_err(|e| format!("模型目录不存在: {e}"))?;
    if !requested.starts_with(&model_root) || !requested.is_dir() {
        return Err("模型目录必须属于当前角色".into());
    }
    let mut seen_drawables = std::collections::HashSet::new();
    for region in &regions {
        if region.id.trim().is_empty() || region.name.trim().is_empty() { return Err("触摸部位的 ID 和名称不能为空".into()); }
        let ids = region.drawable_ids.as_deref().unwrap_or(std::slice::from_ref(&region.id));
        if ids.is_empty() { return Err("触摸部位必须至少包含一个 ArtMesh".into()); }
        for id in ids {
            if id.trim().is_empty() || !seen_drawables.insert(id.clone()) { return Err("一个 ArtMesh 只能映射到一个部位".into()); }
        }
    }
    fs::write(requested.join("touch-map.json"), serde_json::to_vec_pretty(&regions).map_err(|e| e.to_string())?)
        .map_err(|e| format!("保存触摸映射失败: {e}"))
}

#[tauri::command]
pub async fn read_package_file(
    package_dir: String,
    relative_path: String,
) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let pkg_path = PathBuf::from(&package_dir);
        if !pkg_path.is_dir() {
            return Err(format!("Package directory does not exist: {package_dir}"));
        }
        let norm_rel = relative_path.replace('\\', "/");
        let target = pkg_path.join(norm_rel);

        fs::read(&target).map(tauri::ipc::Response::new)
            .map_err(|e| format!("Failed to read file {}: {}", target.display(), e))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn find_startup_model(app: AppHandle) -> Result<String, String> {
    let preferred = app.path().app_config_dir().ok().and_then(|path|
        resource_packs::remembered_character(&path.join("character-selection.json")));
    resource_packs::startup_model(&resource_packs::workspace_root(), preferred.as_deref())
}

#[tauri::command]
pub fn remember_model_character(app: AppHandle, dir: String) -> Result<(), String> {
    let preferences = app.path().app_config_dir().map_err(|e| e.to_string())?.join("character-selection.json");
    resource_packs::remember_model_character(&resource_packs::workspace_root(), &preferences, &PathBuf::from(dir))
}

#[tauri::command]
pub fn list_models() -> Vec<ModelChoice> {
    resource_packs::models(&resource_packs::workspace_root())
}

#[tauri::command]
pub async fn scan_model_dir(app: AppHandle, dir: String) -> Result<ModelScanResult, String> {
    let path = PathBuf::from(&dir);
    if !path.is_dir() {
        return Err(format!("Directory does not exist: {dir}"));
    }

    // 1. Find model3.json
    let mut model_json = String::new();
    if let Ok(entries) = fs::read_dir(&path) {
        for entry in entries.flatten() {
            let p = entry.path();
            if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                if name.ends_with(".model3.json") {
                    model_json = name.to_string();
                    break;
                }
            }
        }
    }

    if model_json.is_empty() {
        return Err(format!("No *.model3.json found in {dir}"));
    }

    let root = resource_packs::workspace_root();
    let character_id = resource_packs::model_character(&root, &path, &model_json);
    let character = resource_packs::profile(&root, &character_id)?;
    for choice in resource_packs::models(&root) {
        if let Some(preview) = &choice.preview_path {
            app.asset_protocol_scope().allow_file(preview).map_err(|e| e.to_string())?;
        }
    }
    let touch_regions = resource_packs::touch_regions(&root, &path, &character)?;
    let resources_path = resource_packs::shared_resources(&root, &path, &character_id);

    // 2. Scan motions from the selected outfit
    let mut motions = Vec::new();
    let motions_dir = path.join("motions");
    let search_dir = if motions_dir.is_dir() { motions_dir } else { path.clone() };

    for entry in walkdir::WalkDir::new(&search_dir).into_iter().flatten() {
        let p = entry.path();
        if p.is_file() {
            if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                if name.ends_with(".motion3.json") {
                    if let Ok(rel) = p.strip_prefix(&path) {
                        let rel_str = rel.to_string_lossy().replace('\\', "/");
                        let clean_name = name
                            .trim_start_matches("live2d_mot_")
                            .trim_end_matches(".motion3.json")
                            .to_string();
                        motions.push(MotionItem {
                            file: rel_str,
                            name: clean_name,
                        });
                    }
                }
            }
        }
    }

    // Imported combination assets live in custom/<id>/assets so character packs
    // stay untouched. They are addressed by workspace-relative paths and read
    // through read_runtime_file on the frontend.
    let custom_assets = root.join("custom").join(&character_id).join("assets");
    let custom_motions = custom_assets.join("motions");
    if custom_motions.is_dir() {
        for entry in walkdir::WalkDir::new(&custom_motions).into_iter().flatten() {
            let p = entry.path();
            if !p.is_file() { continue; }
            let Some(name) = p.file_name().and_then(|n| n.to_str()) else { continue };
            if !name.ends_with(".motion3.json") { continue; }
            if let Ok(rel) = p.strip_prefix(&root) {
                motions.push(MotionItem {
                    file: rel.to_string_lossy().replace('\\', "/"),
                    name: name.trim_end_matches(".motion3.json").to_string(),
                });
            }
        }
    }
    motions.sort_by(|a, b| a.name.cmp(&b.name));

    // Voice files are shared across outfits.
    let mut voices = Vec::new();
    let voices_dir = resources_path.join("voices");
    if voices_dir.is_dir() {
        for entry in walkdir::WalkDir::new(&voices_dir).into_iter().flatten() {
            let p = entry.path();
            if !p.is_file() {
                continue;
            }
            let extension = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_ascii_lowercase();
            if !matches!(extension.as_str(), "wav" | "mp3" | "ogg" | "m4a" | "aac" | "flac") {
                continue;
            }
            if let Ok(rel) = p.strip_prefix(&resources_path) {
                let rel_str = rel.to_string_lossy().replace('\\', "/");
                let name = p.file_stem().and_then(|x| x.to_str()).unwrap_or("voice").to_string();
                voices.push(VoiceItem { file: rel_str, name });
            }
        }
    }
    voices.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.file.cmp(&b.file)));

    let bgm_resources = resources_path.clone();
    let mut music = Vec::new();
    let music_dir = bgm_resources.join("music");
    if music_dir.is_dir() {
        app.asset_protocol_scope().allow_directory(&music_dir, true).map_err(|e| e.to_string())?;
        for entry in walkdir::WalkDir::new(&music_dir).into_iter().flatten() {
            let p = entry.path();
            if !p.is_file() { continue; }
            let extension = p.extension().and_then(|x| x.to_str()).unwrap_or("").to_ascii_lowercase();
            if !matches!(extension.as_str(), "wav" | "mp3" | "ogg" | "m4a" | "aac" | "flac") { continue; }
            if let Ok(rel) = p.strip_prefix(&resources_path) {
                music.push(VoiceItem {
                    file: rel.to_string_lossy().replace('\\', "/"),
                    name: p.file_stem().unwrap_or_default().to_string_lossy().into_owned(),
                });
            }
        }
        music.sort_by(|a,b| a.file.cmp(&b.file));
    }

    let mut custom_bgm = None;
    let mut custom_bgm_dir = String::new();
    let custom_music_dir = resource_packs::workspace_root()
        .join("custom").join(&character.id).join("bgm");
    if custom_music_dir.is_dir() {
        app.asset_protocol_scope().allow_directory(&custom_music_dir, true).map_err(|e| e.to_string())?;
        let mut candidates = Vec::new();
        for entry in std::fs::read_dir(&custom_music_dir).map_err(|e| e.to_string())?.flatten() {
            let path = entry.path();
            let extension = path.extension().and_then(|x| x.to_str()).unwrap_or("").to_ascii_lowercase();
            if path.is_file() && matches!(extension.as_str(), "wav" | "mp3" | "ogg" | "m4a" | "aac" | "flac") {
                candidates.push(path);
            }
        }
        candidates.sort();
        // Only one imported track is allowed; if somehow several exist the first wins.
        if let Some(first) = candidates.first() {
            custom_bgm = Some(VoiceItem {
                file: first.file_name().unwrap_or_default().to_string_lossy().into_owned(),
                name: first.file_stem().unwrap_or_default().to_string_lossy().into_owned(),
            });
            custom_bgm_dir = custom_music_dir.to_string_lossy().into_owned();
        }
    }

    let mut expressions = Vec::new();
    for entry in walkdir::WalkDir::new(&resources_path).into_iter().flatten() {
        let p = entry.path();
        if !p.is_file() { continue; }
        if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
            if name.ends_with(".exp3.json") {
                if let Ok(rel) = p.strip_prefix(&resources_path) {
                    expressions.push(MotionItem {
                        file: rel.to_string_lossy().replace('\\', "/"),
                        name: name.trim_end_matches(".exp3.json").to_string(),
                    });
                }
            }
        }
    }
    let custom_expressions = custom_assets.join("expressions");
    if custom_expressions.is_dir() {
        for entry in walkdir::WalkDir::new(&custom_expressions).into_iter().flatten() {
            let p = entry.path();
            if !p.is_file() { continue; }
            let Some(name) = p.file_name().and_then(|n| n.to_str()) else { continue };
            if !name.ends_with(".exp3.json") { continue; }
            if let Ok(rel) = p.strip_prefix(&root) {
                expressions.push(MotionItem {
                    file: rel.to_string_lossy().replace('\\', "/"),
                    name: name.trim_end_matches(".exp3.json").to_string(),
                });
            }
        }
    }
    expressions.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.file.cmp(&b.file)));

    let shared_manifest_path = resources_path.join("pet-combinations.json");
    let manifest_path = if shared_manifest_path.is_file() { shared_manifest_path } else { path.join("pet-combinations.json") };
    let mut combination_manifest: Option<serde_json::Value> = if manifest_path.is_file() {
        let bytes = fs::read(&manifest_path).map_err(|e| format!("Cannot read pet-combinations.json: {e}"))?;
        Some(serde_json::from_slice(&bytes).map_err(|e| format!("Invalid pet-combinations.json: {e}"))?)
    } else { None };
    let custom_dir = root.join("custom").join(&character_id);
    // Count before custom entries are merged: characters without game combinations
    // may pick one of their own as the entry (startup) combination.
    let official_combination_count = combination_manifest.as_ref()
        .and_then(|manifest| manifest["combinations"].as_array().map(Vec::len))
        .unwrap_or(0);
    let entry_combination = fs::read(custom_dir.join("entry-combination.json")).ok()
        .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
        .and_then(|value| value["combinationId"].as_str().map(str::to_owned))
        .filter(|id| !id.trim().is_empty());
    let custom_manifest_path = custom_dir.join("pet-custom-combinations.json");
    if custom_manifest_path.is_file() {
        let custom: serde_json::Value = serde_json::from_slice(&fs::read(&custom_manifest_path).map_err(|e| e.to_string())?)
            .map_err(|e| format!("Invalid custom combination manifest: {e}"))?;
        if custom["version"].as_u64() != Some(1) || custom["characterId"].as_str() != Some(&character_id) {
            return Err(format!("Custom combinations do not match model character {character_id}"));
        }
        let custom_combinations = custom["combinations"].as_array().ok_or("Custom manifest has no combinations array")?;
        if let Some(manifest) = combination_manifest.as_mut() {
            let entries = manifest["combinations"].as_array_mut().ok_or("Combination manifest has no combinations array")?;
            entries.extend(custom_combinations.iter().cloned());
        } else {
            combination_manifest = Some(custom);
        }
    }
    if let Some(manifest) = &combination_manifest {
        let manifest_id = manifest["characterId"].as_str().unwrap_or("").trim_start_matches("chr-");
        if !character_id.is_empty() && manifest_id != character_id {
            return Err(format!("Combination character {manifest_id} does not match model character {character_id}"));
        }
    }

    let custom_voices_dir = custom_dir.join("voices");
    if custom_voices_dir.is_dir() {
        for entry in walkdir::WalkDir::new(&custom_voices_dir).into_iter().flatten() {
            let file = entry.path();
            if !file.is_file() { continue; }
            let extension = file.extension().and_then(|x| x.to_str()).unwrap_or("").to_ascii_lowercase();
            if !matches!(extension.as_str(), "wav" | "mp3" | "ogg" | "m4a" | "aac" | "flac") { continue; }
            if let Ok(relative) = file.strip_prefix(&root) {
                voices.push(VoiceItem {
                    file: relative.to_string_lossy().replace('\\', "/"),
                    name: file.file_stem().and_then(|x| x.to_str()).unwrap_or("voice").to_string(),
                });
            }
        }
    }
    voices.sort_by(|a, b| a.name.cmp(&b.name).then_with(|| a.file.cmp(&b.file)));

    let voice_path = resources_path.join("pet-voices.json");
    let character_voices = if voice_path.is_file() {
        let catalog: serde_json::Value = serde_json::from_slice(&fs::read(&voice_path).map_err(|e| e.to_string())?)
            .map_err(|e| format!("Invalid pet-voices.json: {e}"))?;
        let manifest_id = catalog["characterId"].as_str().unwrap_or("").trim_start_matches("chr-");
        if catalog["version"].as_u64() != Some(1) || catalog["audioOnly"] != true
            || (!character_id.is_empty() && manifest_id != character_id) {
            return Err(format!("Voice catalog does not match model character {character_id}"));
        }
        serde_json::from_value(catalog["categories"].clone())
            .map_err(|e| format!("Invalid voice categories in {}: {e}", voice_path.display()))?
    } else { Vec::new() };

    Ok(ModelScanResult {
        character,
        touch_regions,
        model_json_name: model_json,
        shared_resources_dir: resources_path.to_string_lossy().into_owned(),
        bgm_resources_dir: bgm_resources.to_string_lossy().into_owned(),
        custom_bgm,
        custom_bgm_dir,
        available_models: resource_packs::models(&root),
        motions,
        voices,
        music,
        expressions,
        combination_manifest,
        official_combination_count,
        entry_combination,
        character_voices,
    })
}

#[tauri::command]
pub async fn pick_model_folder(app: AppHandle) -> Result<Option<String>, String> {
    let folder = app.dialog().file().blocking_pick_folder();
    Ok(folder.map(|p| p.to_string()))
}

#[tauri::command]
pub async fn set_always_on_top(app: AppHandle, always_on_top: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        win.set_always_on_top(always_on_top).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn set_click_through(app: AppHandle, click_through: bool) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("main") {
        win.set_ignore_cursor_events(click_through).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub async fn resize_pet_window(app: AppHandle, width: f64, height: f64) -> Result<(), String> {
    if !width.is_finite() || !height.is_finite() || width < 200.0 || height < 300.0 {
        return Err("无效的人物窗口尺寸".into());
    }
    let main = app.get_webview_window("main").ok_or("人物窗口不存在")?;
    let before = main.outer_size().map_err(|e| e.to_string())?;
    let position = main.outer_position().map_err(|e| e.to_string())?;
    // resizable=false prevents manual stretching, not this programmatic size.
    main.set_size(tauri::LogicalSize::new(width, height)).map_err(|e| e.to_string())?;
    let after = main.outer_size().map_err(|e| e.to_string())?;
    main.set_position(PhysicalPosition::new(
        position.x + (before.width as i32 - after.width as i32) / 2,
        position.y + (before.height as i32 - after.height as i32) / 2,
    )).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub async fn toggle_controls(app: AppHandle) -> Result<bool, String> {
    let controls = app.get_webview_window("controls").ok_or("控制窗口不存在")?;
    if controls.is_visible().map_err(|e| e.to_string())? {
        app.emit_to("floating", "pet-control-visibility", false).map_err(|e| e.to_string())?;
        app.emit_to("controls", "pet-control-visibility", false).map_err(|e| e.to_string())?;
        return Ok(false);
    }
    if !crate::window_memory::has_position(&app, "controls") {
    let main = app.get_webview_window("main").ok_or("人物窗口不存在")?;
    let pos = main.outer_position().map_err(|e| e.to_string())?;
    let size = main.outer_size().map_err(|e| e.to_string())?;
    let panel = controls.outer_size().map_err(|e| e.to_string())?;
    let gap = (12.0 * main.scale_factor().map_err(|e| e.to_string())?).round() as i32;
    let mut x = pos.x + size.width as i32 + gap;
    let mut y = pos.y;
    if let Some(monitor) = main.current_monitor().map_err(|e| e.to_string())? {
        let area = monitor.work_area();
        let right = area.position.x + area.size.width as i32;
        let bottom = area.position.y + area.size.height as i32;
        if x + panel.width as i32 > right {
            x = pos.x - panel.width as i32 - gap;
        }
        x = x.clamp(area.position.x, (right - panel.width as i32).max(area.position.x));
        y = y.clamp(area.position.y, (bottom - panel.height as i32).max(area.position.y));
    }
    controls.set_position(PhysicalPosition::new(x, y)).map_err(|e| e.to_string())?;
    }
    controls.set_always_on_top(true).map_err(|e| e.to_string())?;
    controls.unminimize().map_err(|e| e.to_string())?;
    controls.show().map_err(|e| e.to_string())?;
    controls.set_focus().map_err(|e| e.to_string())?;
    app.emit_to("floating", "pet-control-visibility", true).map_err(|e| e.to_string())?;
    app.emit_to("controls", "pet-control-visibility", true).map_err(|e| e.to_string())?;
    crate::floating_controls::raise(&app);
    Ok(true)
}

#[tauri::command]
pub fn close_pet(app: AppHandle) -> Result<(), String> {
    crate::window_memory::save(&app)?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
// Must stay async: a sync command runs on the main thread, and building a WebView
// window needs that same event loop, so it would deadlock the whole application.
pub async fn open_advanced_editor(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("advanced-editor") {
        window.unminimize().map_err(|e| e.to_string())?;
        window.show().map_err(|e| e.to_string())?;
        return window.set_focus().map_err(|e| e.to_string());
    }
    // Built on first use: the editor is a fifth WebView and creating it at startup
    // dominated launch time even when nobody opens it.
    let window = tauri::WebviewWindowBuilder::new(
        &app,
        "advanced-editor",
        tauri::WebviewUrl::App("index.html?advanced-editor".into()),
    )
    .title("HoloPet 高级组合编辑器")
    .inner_size(1320.0, 860.0)
    .min_inner_size(960.0, 640.0)
    .resizable(true)
    .maximizable(true)
    .additional_browser_args("--autoplay-policy=no-user-gesture-required")
    .build()
    .map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn close_splash(app: AppHandle) -> Result<(), String> {
    // Native splash: the drawing thread removes its own window.
    crate::splash::finish();
    // Older layouts used a WebView splash window; keep cleaning it up if present.
    if let Some(window) = app.get_webview_window("splash") {
        window.destroy().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn hide_controls_after_reset(window: tauri::WebviewWindow) -> Result<(), String> {
    if window.label() != "controls" { return Err("Only controls can finish hiding itself".into()); }
    window.hide().map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_dialogue_visible(app: AppHandle, visible: bool) -> Result<(), String> {
    use std::sync::atomic::{AtomicBool, Ordering};
    static POSITIONED: AtomicBool = AtomicBool::new(false);
    let dialogue = app.get_webview_window("dialogue").ok_or("对话窗口不存在")?;
    if !visible { return dialogue.hide().map_err(|e| e.to_string()); }
    // Position once per process; later speech must never undo the user's drag.
    if !POSITIONED.swap(true, Ordering::SeqCst) && !crate::window_memory::has_position(&app, "dialogue") {
        let main = app.get_webview_window("main").ok_or("人物窗口不存在")?;
        let pos = main.outer_position().map_err(|e| e.to_string())?;
        let main_size = main.outer_size().map_err(|e| e.to_string())?;
        let size = dialogue.outer_size().map_err(|e| e.to_string())?;
        let mut x = pos.x;
        let mut y = pos.y + main_size.height as i32 - size.height as i32;
        if let Some(monitor) = main.current_monitor().map_err(|e| e.to_string())? {
            let area = monitor.work_area();
            x = x.clamp(area.position.x, (area.position.x + area.size.width as i32 - size.width as i32).max(area.position.x));
            y = y.clamp(area.position.y, (area.position.y + area.size.height as i32 - size.height as i32).max(area.position.y));
        }
        dialogue.set_position(PhysicalPosition::new(x, y)).map_err(|e| e.to_string())?;
    }
    dialogue.set_ignore_cursor_events(false).map_err(|e| e.to_string())?;
    dialogue.set_always_on_top(true).map_err(|e| e.to_string())?;
    dialogue.show().map_err(|e| e.to_string())?;
    crate::floating_controls::raise(&app);
    #[cfg(windows)]
    if let Ok(hwnd) = dialogue.hwnd() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{SetWindowPos, HWND_TOPMOST,
            SWP_NOMOVE, SWP_NOSIZE, SWP_NOACTIVATE, SWP_NOOWNERZORDER};
        unsafe {
            SetWindowPos(hwnd.0 as _, HWND_TOPMOST, 0, 0, 0, 0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn controls_cursor(window: tauri::WebviewWindow) -> Result<serde_json::Value,String> {
    if !matches!(window.label(), "main" | "controls" | "dialogue") {return Err("Unsupported hit-test window".into());}
    let pos=window.cursor_position().map_err(|e|e.to_string())?;
    let origin=window.inner_position().map_err(|e|e.to_string())?;
    let dpi=window.scale_factor().map_err(|e|e.to_string())?;
    #[cfg(windows)]
    let pressed=unsafe {windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState(1)<0};
    #[cfg(not(windows))]
    let pressed=false;
    Ok(serde_json::json!({"x":(pos.x-origin.x as f64)/dpi,"y":(pos.y-origin.y as f64)/dpi,
        "visible":window.is_visible().unwrap_or(false),"pressed":pressed}))
}
#[tauri::command]
pub fn controls_input(window: tauri::WebviewWindow,interactive:bool)->Result<(),String>{
    if !matches!(window.label(), "main" | "controls" | "dialogue") {return Err("Unsupported input window".into());}
    window.set_ignore_cursor_events(!interactive).map_err(|e|e.to_string())
}

#[tauri::command]
pub fn drag_panel_freely(window: tauri::WebviewWindow)->Result<(),String>{
    if !matches!(window.label(), "main" | "controls" | "dialogue") {return Err("Unsupported drag window".into());}
    let start=window.cursor_position().map_err(|e|e.to_string())?;
    let origin=window.outer_position().map_err(|e|e.to_string())?;
    #[cfg(windows)]
    std::thread::spawn(move || {
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetAsyncKeyState;
        let mut last=origin;
        while unsafe {GetAsyncKeyState(1)<0} {
            let Ok(cursor)=window.cursor_position() else {break;};
            let next=PhysicalPosition::new(origin.x+(cursor.x-start.x).round() as i32,
                origin.y+(cursor.y-start.y).round() as i32);
            if next!=last {
                if window.set_position(next).is_err(){break;}
                last=next;
            }
            std::thread::sleep(std::time::Duration::from_millis(8));
        }
    });
    #[cfg(not(windows))]
    window.start_dragging().map_err(|e|e.to_string())?;
    Ok(())
}
