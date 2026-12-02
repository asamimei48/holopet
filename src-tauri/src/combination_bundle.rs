//! Import/export of a single custom combination as one portable JSON bundle.
//!
//! The bundle carries the voice audio plus every motion/expression file the
//! combination references, so it can be moved to another machine. Bundles are
//! strictly per character: importing one into a different character is refused.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

use crate::commands::VoiceCombinationRecord;
use crate::resource_packs;

const FORMAT: &str = "holopet-combination-bundle";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BundleFile {
    /// "voice" | "motion" | "expression"
    pub role: String,
    /// File name stored inside the bundle.
    pub name: String,
    /// Base64 payload.
    pub data: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CombinationBundle {
    pub format: String,
    pub version: u32,
    pub character_id: String,
    #[serde(default)]
    pub character_name: String,
    #[serde(default)]
    pub exported_at: String,
    pub combination: VoiceCombinationRecord,
    /// Keyed by the combination's original relative path.
    pub files: BTreeMap<String, BundleFile>,
}

const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

pub(crate) fn base64_encode(bytes: &[u8]) -> String {
    let mut out = String::with_capacity((bytes.len() + 2) / 3 * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = *chunk.get(1).unwrap_or(&0) as u32;
        let b2 = *chunk.get(2).unwrap_or(&0) as u32;
        let bits = (b0 << 16) | (b1 << 8) | b2;
        out.push(ALPHABET[(bits >> 18) as usize & 63] as char);
        out.push(ALPHABET[(bits >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { ALPHABET[(bits >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { ALPHABET[bits as usize & 63] as char } else { '=' });
    }
    out
}

pub(crate) fn base64_decode(text: &str) -> Result<Vec<u8>, String> {
    fn value(byte: u8) -> Option<u32> {
        match byte {
            b'A'..=b'Z' => Some((byte - b'A') as u32),
            b'a'..=b'z' => Some((byte - b'a') as u32 + 26),
            b'0'..=b'9' => Some((byte - b'0') as u32 + 52),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let mut out = Vec::with_capacity(text.len() / 4 * 3);
    let mut buffer = 0u32;
    let mut bits = 0u32;
    for byte in text.bytes() {
        if byte == b'=' || byte.is_ascii_whitespace() {
            continue;
        }
        let current = value(byte).ok_or_else(|| "组合包中的数据不是有效的 base64".to_string())?;
        buffer = (buffer << 6) | current;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buffer >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

fn safe_stem(name: &str) -> String {
    let stem = Path::new(name).file_stem().and_then(|part| part.to_str()).unwrap_or("file");
    let cleaned: String = stem.chars()
        .map(|ch| if ch.is_ascii_alphanumeric() || "-_".contains(ch) { ch } else { '_' })
        .collect();
    if cleaned.is_empty() { "file".to_string() } else { cleaned }
}

fn extension_of(name: &str) -> String {
    Path::new(name).extension().and_then(|ext| ext.to_str()).unwrap_or("").to_ascii_lowercase()
}

/// Resolve a combination asset path to a file on disk.
/// `custom/...` paths are relative to the workspace root, everything else to the
/// model package (motions) or the character's shared folder (expressions).
fn resolve_asset(root: &Path, model_dir: &Path, shared_dir: &Path, relative: &str, role: &str) -> Result<PathBuf, String> {
    let relative = relative.replace('\\', "/");
    if relative.trim().is_empty() {
        return Err(format!("组合缺少{role}文件"));
    }
    let (base, suffix) = if relative.starts_with("custom/") {
        (root.to_path_buf(), match role { "motion" => "motion3.json", "expression" => "exp3.json", _ => "" })
    } else if role == "motion" {
        (model_dir.to_path_buf(), "motion3.json")
    } else {
        (shared_dir.to_path_buf(), "exp3.json")
    };
    let target = base.join(&relative).canonicalize().map_err(|e| format!("无法读取{role}文件 {relative}: {e}"))?;
    let base = base.canonicalize().unwrap_or(base);
    if !target.starts_with(&base) || !target.is_file()
        || !target.file_name().is_some_and(|name| name.to_string_lossy().ends_with(suffix)) {
        return Err(format!("{role}文件不在当前角色资源内: {relative}"));
    }
    Ok(target)
}

fn insert_file(root: &Path, model_dir: &Path, shared_dir: &Path, role: &str,
    relative: &str, files: &mut BTreeMap<String, BundleFile>) -> Result<(), String> {
    let key = relative.replace('\\', "/");
    if files.contains_key(&key) {
        return Ok(());
    }
    let source = resolve_asset(root, model_dir, shared_dir, &key, role)?;
    let bytes = fs::read(&source).map_err(|e| format!("读取{role}文件失败: {e}"))?;
    let name = source.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| key.clone());
    files.insert(key, BundleFile { role: role.to_string(), name, data: base64_encode(&bytes) });
    Ok(())
}

#[tauri::command]
pub async fn export_combination_bundle(app: AppHandle, character_id: String, model_dir: String,
    combination_id: String) -> Result<Option<String>, String> {
    if !resource_packs::valid_id(&character_id) {
        return Err("角色编号无效".into());
    }
    let root = resource_packs::workspace_root();
    let custom_dir = root.join("custom").join(&character_id);
    let manifest_path = custom_dir.join("pet-custom-combinations.json");
    let manifest: serde_json::Value = serde_json::from_slice(
        &fs::read(&manifest_path).map_err(|_| "当前角色还没有自定义组合".to_string())?)
        .map_err(|e| format!("自定义组合清单格式错误: {e}"))?;
    if manifest["characterId"].as_str() != Some(&character_id) {
        return Err("自定义组合清单与当前角色不匹配".into());
    }
    let value = manifest["combinations"].as_array()
        .and_then(|items| items.iter().find(|item| item["id"].as_str() == Some(combination_id.as_str())))
        .ok_or("找不到要导出的自定义组合")?.clone();
    let record: VoiceCombinationRecord = serde_json::from_value(value).map_err(|e| format!("组合记录损坏: {e}"))?;

    let model_dir_path = PathBuf::from(&model_dir).canonicalize().map_err(|e| format!("当前模型目录无效: {e}"))?;
    let model_root = root.join("model").join(&character_id).canonicalize().map_err(|e| e.to_string())?;
    if !model_dir_path.starts_with(&model_root) {
        return Err("当前模型与所选角色不匹配".into());
    }
    let shared_dir = resource_packs::shared_resources(&root, &model_dir_path, &character_id);

    let mut files = BTreeMap::new();
    insert_file(&root, &model_dir_path, &shared_dir, "voice", &record.voice, &mut files)?;
    if !record.motion.trim().is_empty() {
        insert_file(&root, &model_dir_path, &shared_dir, "motion", &record.motion, &mut files)?;
    }
    if !record.expression.trim().is_empty() {
        insert_file(&root, &model_dir_path, &shared_dir, "expression", &record.expression, &mut files)?;
    }
    if let Some(timeline) = &record.timeline {
        for event in &timeline.events {
            let role = if event.event_type == "motion" { "motion" } else { "expression" };
            insert_file(&root, &model_dir_path, &shared_dir, role, &event.file, &mut files)?;
        }
    }

    let character_name = resource_packs::profile(&root, &character_id).map(|profile| profile.name).unwrap_or_default();
    let bundle = CombinationBundle {
        format: FORMAT.to_string(),
        version: 1,
        character_id: character_id.clone(),
        character_name,
        exported_at: std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_secs().to_string()).unwrap_or_default(),
        combination: record,
        files,
    };
    let json = serde_json::to_vec_pretty(&bundle).map_err(|e| e.to_string())?;

    let picked = app.dialog().file()
        .add_filter("HoloPet 组合包", &["json"])
        .set_file_name(&format!("{}.hpcb.json", safe_stem(&bundle.combination.name)))
        .blocking_save_file();
    let Some(path) = picked else { return Ok(None) };
    let path = path.to_string();
    fs::write(&path, json).map_err(|e| format!("写入组合包失败: {e}"))?;
    Ok(Some(path))
}

#[tauri::command]
pub async fn import_combination_bundle(app: AppHandle, character_id: String,
    model_dir: String) -> Result<Option<VoiceCombinationRecord>, String> {
    if !resource_packs::valid_id(&character_id) {
        return Err("角色编号无效".into());
    }
    let root = resource_packs::workspace_root();
    let model_dir_path = PathBuf::from(&model_dir).canonicalize().map_err(|e| format!("当前模型目录无效: {e}"))?;
    let model_root = root.join("model").join(&character_id).canonicalize().map_err(|e| e.to_string())?;
    if !model_dir_path.starts_with(&model_root) {
        return Err("当前模型与所选角色不匹配".into());
    }
    let picked = app.dialog().file()
        .add_filter("HoloPet 组合包", &["json"])
        .blocking_pick_file();
    let Some(path) = picked else { return Ok(None) };
    let bytes = fs::read(path.to_string()).map_err(|e| format!("读取组合包失败: {e}"))?;
    let bundle: CombinationBundle = serde_json::from_slice(&bytes).map_err(|e| format!("组合包格式错误: {e}"))?;
    if bundle.format != FORMAT {
        return Err("这不是 HoloPet 组合包".into());
    }
    if bundle.version != 1 {
        return Err(format!("不支持组合包版本 {}", bundle.version));
    }
    if bundle.character_id != character_id {
        let owner = if bundle.character_name.is_empty() { bundle.character_id.clone() } else {
            format!("{}（{}）", bundle.character_name, bundle.character_id)
        };
        return Err(format!("这个组合属于角色 {owner}，请先切换到该角色再导入。"));
    }

    let custom_dir = root.join("custom").join(&character_id);
    let voices_dir = custom_dir.join("voices");
    let motions_dir = custom_dir.join("assets").join("motions");
    let expressions_dir = custom_dir.join("assets").join("expressions");
    for dir in [&voices_dir, &motions_dir, &expressions_dir] {
        fs::create_dir_all(dir).map_err(|e| format!("创建目录失败: {e}"))?;
    }

    let mut mapping: BTreeMap<String, String> = BTreeMap::new();
    for (original, file) in &bundle.files {
        let (dir, prefix) = match file.role.as_str() {
            "voice" => (&voices_dir, format!("custom/{character_id}/voices/")),
            "motion" => (&motions_dir, format!("custom/{character_id}/assets/motions/")),
            "expression" => (&expressions_dir, format!("custom/{character_id}/assets/expressions/")),
            other => return Err(format!("组合包含未知资源类型: {other}")),
        };
        let extension = extension_of(&file.name);
        let stem = safe_stem(&file.name);
        let mut name = if extension.is_empty() { stem.clone() } else { format!("{stem}.{extension}") };
        let mut index = 1;
        while dir.join(&name).exists() {
            name = if extension.is_empty() { format!("{stem}_{index}") } else { format!("{stem}_{index}.{extension}") };
            index += 1;
        }
        let data = base64_decode(&file.data)?;
        fs::write(dir.join(&name), data).map_err(|e| format!("写入资源失败: {e}"))?;
        mapping.insert(original.clone(), format!("{prefix}{name}"));
    }

    let mut record = bundle.combination;
    if let Some(rel) = mapping.get(&record.voice) { record.voice = rel.clone(); }
    if let Some(rel) = mapping.get(&record.motion) { record.motion = rel.clone(); }
    if let Some(rel) = mapping.get(&record.expression) { record.expression = rel.clone(); }
    if let Some(timeline) = record.timeline.as_mut() {
        for event in timeline.events.iter_mut() {
            if let Some(rel) = mapping.get(&event.file) { event.file = rel.clone(); }
        }
    }
    record.id = format!("custom-{}-{}", character_id,
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default().as_nanos());
    record.category = if record.timeline.is_some() { "advanced-custom" } else { "custom" }.to_string();

    let manifest_path = custom_dir.join("pet-custom-combinations.json");
    let mut manifest = if manifest_path.is_file() {
        serde_json::from_slice::<serde_json::Value>(&fs::read(&manifest_path).map_err(|e| e.to_string())?)
            .map_err(|e| format!("自定义组合清单格式错误: {e}"))?
    } else {
        serde_json::json!({
            "version": 1,
            "characterId": character_id,
            "characterName": character_id,
            "defaults": { "motion": "", "expression": "" },
            "combinations": []
        })
    };
    if manifest["version"].as_u64() != Some(1) || manifest["characterId"].as_str() != Some(&character_id) {
        return Err("自定义组合清单与当前角色不匹配".into());
    }
    let value = serde_json::to_value(&record).map_err(|e| e.to_string())?;
    manifest["combinations"].as_array_mut()
        .ok_or("自定义组合清单缺少 combinations 数组")?
        .push(value);
    fs::write(&manifest_path, serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?)
        .map_err(|e| format!("保存自定义组合失败: {e}"))?;
    Ok(Some(record))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_round_trips_arbitrary_bytes() {
        for length in 0..40 {
            let bytes: Vec<u8> = (0..length).map(|index| (index * 37 + 11) as u8).collect();
            let encoded = base64_encode(&bytes);
            assert_eq!(base64_decode(&encoded).unwrap(), bytes);
        }
        assert_eq!(base64_encode(b"") , "");
        assert_eq!(base64_decode("AAAA").unwrap(), vec![0, 0, 0]);
        assert!(base64_decode("!!!!").is_err());
    }

    #[test]
    fn stems_and_extensions_are_sanitised() {
        assert_eq!(safe_stem("voice.wav"), "voice");
        assert_eq!(safe_stem("../evil.wav"), "evil");
        // A motion file keeps both suffixes: the stem stops at .json, the extension
        // only takes "json", so "x.motion3.json" comes back unchanged.
        assert_eq!(safe_stem("x.motion3.json"), "x_motion3");
        assert_eq!(extension_of("a.MOTION3.JSON"), "json");
    }
}
