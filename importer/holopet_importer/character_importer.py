"""End-to-end character discovery, import/update (preserving custom/), uninstall, and cache management."""
from __future__ import annotations

import collections
import concurrent.futures
from dataclasses import dataclass, field
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import shutil
import threading
import time
from typing import Callable, Dict, List, Optional, Tuple

from .audio_decoder import concat_wav_clips, decode_cri_resource_bytes, validate_wav_bytes
from .downloader import AssetDownloader, CancelledError
from .live2d_extractor import (
    extract_expression_bundle,
    extract_model_bundle,
    extract_motion_bundle,
    extract_single_texture,
    filter_expression_for_params,
    filter_motion_for_params,
    merge_expressions,
)
from .master_data import MasterData
from .octo import OctoDatabase, OctoItem
from .theme_builder import build_character_theme

MODEL_RE = re.compile(r"^live2d_mdl_(\d{5})-(.+)$")
EXP_RE = re.compile(r"^live2d_exp_.+_(\d{5})_(\d{3})(?:_test)?$")


@dataclass
class CharacterCatalogItem:
    cid: str
    name: str
    short_name: str
    grouping: str
    accent_color: str
    available_model_assets: List[str] = field(default_factory=list)
    installed: bool = False
    installed_costumes: int = 0
    installed_revision: int = 0
    installed_model_assets: List[str] = field(default_factory=list)
    has_update: bool = False
    update_reason: str = ""


def _write_json(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
    tmp.replace(path)


def discover_catalog(octo_db: OctoDatabase, master: MasterData, holopet_root: Path) -> List[CharacterCatalogItem]:
    """Combine Octo manifest, MasterData, and local HoloPet state into a character catalog."""
    texts = {r["id"]: r.get("text", "") for r in master.rows("LangCharacter_Jpn")}
    char_by_id = {r["id"]: r for r in master.rows("Character")}

    models_by_cid: Dict[str, List[str]] = collections.defaultdict(list)
    for name in octo_db.asset_bundles:
        m = MODEL_RE.match(name)
        if m:
            models_by_cid[m.group(1)].append(name)

    items: List[CharacterCatalogItem] = []
    for cid in sorted(models_by_cid.keys(), key=int):
        avail_assets = sorted(models_by_cid[cid])
        ch = char_by_id.get(f"chr-{cid}", {})
        name = texts.get(ch.get("nameLangId", ""), "") or f"角色 {cid}"
        short_name = texts.get(ch.get("shortNameLangId", ""), "") or name
        grouping = texts.get(ch.get("regularCharacterGroupingNameLangId", ""), "") or "卒業生"
        accent = "#" + (ch.get("color4") or "28C3FF").lstrip("#")

        char_dir = holopet_root / "characters" / cid
        model_dir = holopet_root / "model" / cid
        theme_dir = holopet_root / "theme" / cid
        installed_models = (
            [p.parent.name for p in model_dir.glob("*/*.model3.json")] if model_dir.is_dir() else []
        )
        installed = (
            (char_dir / "character.json").is_file()
            and (theme_dir / "theme.json").is_file()
            and len(installed_models) > 0
        )

        installed_rev = 0
        installed_assets: List[str] = []
        has_update = False
        update_reason = ""
        pack_file = char_dir / "pack.json"
        if installed:
            if pack_file.is_file():
                try:
                    pack = json.loads(pack_file.read_text("utf-8"))
                    installed_rev = int(pack.get("manifestRevision", 0))
                    installed_assets = sorted(pack.get("modelAssets", []))
                    if set(avail_assets) != set(installed_assets):
                        added = len(set(avail_assets) - set(installed_assets))
                        has_update = True
                        update_reason = f"+{added} 套新服装" if added > 0 else "服装清单变更"
                    elif octo_db.revision_id > installed_rev > 0:
                        has_update = True
                        update_reason = f"rev.{installed_rev} → rev.{octo_db.revision_id}"
                except Exception:
                    pass
            else:
                if len(avail_assets) > len(installed_models):
                    has_update = True
                    update_reason = f"+{len(avail_assets) - len(installed_models)} 套新服装"

        items.append(
            CharacterCatalogItem(
                cid=cid,
                name=name,
                short_name=short_name,
                grouping=grouping,
                accent_color=accent,
                available_model_assets=avail_assets,
                installed=installed,
                installed_costumes=len(installed_models),
                installed_revision=installed_rev,
                installed_model_assets=installed_assets,
                has_update=has_update,
                update_reason=update_reason,
            )
        )
    return items


def ensure_shared_motions(
    octo_db: OctoDatabase,
    downloader: AssetDownloader,
    cache_root: Path,
    cancel_event: threading.Event,
    on_status: Optional[Callable[[str], None]] = None,
    on_sub_progress: Optional[Callable[[int, int, str], None]] = None,
    workers: int = 8,
) -> Dict[str, dict]:
    """Download and convert all shared live2d_mot_* bundles once into global disk cache.

    Saves motion_index.json incrementally and in finally so retries resume seamlessly.
    """
    motion_cache_dir = cache_root / "motions"
    motion_cache_dir.mkdir(parents=True, exist_ok=True)
    index_path = motion_cache_dir / "motion_index.json"
    saved_index: Dict[str, dict] = {}
    if index_path.is_file():
        try:
            saved_index = json.loads(index_path.read_text("utf-8"))
        except Exception:
            saved_index = {}

    motion_items = [
        item for name, item in sorted(octo_db.asset_bundles.items()) if name.startswith("live2d_mot_")
    ]

    to_convert: List[OctoItem] = []
    cached_motions: Dict[str, dict] = {}
    for item in motion_items:
        meta = saved_index.get(item.name)
        json_file = motion_cache_dir / f"{item.name}.motion3.json"
        if meta and meta.get("md5") == item.md5:
            if meta.get("empty"):
                continue
            if json_file.is_file():
                cached_motions[item.name] = json.loads(json_file.read_text("utf-8"))
                continue
        to_convert.append(item)

    if to_convert:
        total_todo = len(to_convert)
        already = len(motion_items) - total_todo
        if on_status:
            if already > 0:
                on_status(f"继续同步通用动作库（已完成 {already}，剩余 {total_todo} 个）...")
            else:
                on_status(f"首次同步通用动作库（共 {total_todo} 个动作，后续导入将秒级复用）...")
        if on_sub_progress:
            on_sub_progress(0, total_todo, f"同步通用动作库 (0/{total_todo})")
        lock = threading.Lock()
        done = 0

        def _process_one(item: OctoItem):
            nonlocal done
            if cancel_event.is_set():
                raise CancelledError("用户已取消操作")
            raw = downloader.read_bytes(item, kind="asset")
            motion = extract_motion_bundle(raw, item.name)
            with lock:
                done += 1
                if motion is None:
                    saved_index[item.name] = {"md5": item.md5, "empty": True}
                else:
                    _write_json(motion_cache_dir / f"{item.name}.motion3.json", motion)
                    saved_index[item.name] = {"md5": item.md5, "empty": False}
                    cached_motions[item.name] = motion
                if done % 10 == 0 or done == total_todo:
                    _write_json(index_path, saved_index)
                if on_sub_progress:
                    on_sub_progress(done, total_todo, f"同步通用动作库 ({done}/{total_todo})：{item.name}")
                if on_status and (done % 25 == 0 or done == total_todo):
                    on_status(f"通用动作库同步进度：{done}/{total_todo}")

        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
                futures = [pool.submit(_process_one, it) for it in to_convert]
                for fut in concurrent.futures.as_completed(futures):
                    fut.result()
        finally:
            if saved_index:
                _write_json(index_path, saved_index)

    return cached_motions


def _replace_dir_safely(staging_dir: Path, target_dir: Path) -> None:
    """Replace target_dir with staging_dir safely with backup rollback."""
    target_dir.parent.mkdir(parents=True, exist_ok=True)
    backup = target_dir.with_name(f".{target_dir.name}.bak-{int(time.time() * 1000)}")
    moved_old = False
    try:
        if target_dir.exists():
            target_dir.rename(backup)
            moved_old = True
        staging_dir.rename(target_dir)
    except Exception:
        if moved_old and backup.exists() and not target_dir.exists():
            try:
                backup.rename(target_dir)
            except Exception:
                pass
        raise
    else:
        if moved_old and backup.exists():
            shutil.rmtree(backup, ignore_errors=True)


def import_character(
    cid: str,
    holopet_root: Path,
    octo_db: OctoDatabase,
    master: MasterData,
    downloader: AssetDownloader,
    cache_root: Path,
    shared_motions: Dict[str, dict],
    cancel_event: Optional[threading.Event] = None,
    on_log: Optional[Callable[[str], None]] = None,
    on_sub_progress: Optional[Callable[[int, int, str], None]] = None,
    workers: int = 6,
) -> dict:
    """Import or update one character cleanly into HoloPet without ever modifying custom/<cid>."""
    if len(cid) != 5 or not cid.isascii() or not cid.isdigit():
        raise ValueError(f"角色 ID 必须是 5 位数字：{cid}")
    cancel = cancel_event or threading.Event()

    def log(msg: str) -> None:
        if on_log:
            on_log(msg)

    def check_cancel() -> None:
        if cancel.is_set():
            raise CancelledError("用户已取消操作")

    character_key = f"chr-{cid}"
    texts = {r["id"]: r.get("text", "") for r in master.rows("LangCharacter_Jpn")}
    character = next((r for r in master.rows("Character") if r["id"] == character_key), None)
    warnings_list: List[str] = []
    if character is None:
        warnings_list.append(f"主数据缺少 {character_key}，使用编号与默认蓝配色占位")
        character = {
            "id": character_key,
            "color1": "5FDCF0",
            "color2": "2F97FF",
            "color3": "3BADFF",
            "color4": "28C3FF",
            "color5": "00B2FF",
        }
    name = texts.get(character.get("nameLangId", ""), "") or cid
    short_name = texts.get(character.get("shortNameLangId", ""), "") or name
    grouping = texts.get(character.get("regularCharacterGroupingNameLangId", ""), "") or "卒業生"

    model_items = [
        item for aname, item in sorted(octo_db.asset_bundles.items())
        if (m := MODEL_RE.match(aname)) and m.group(1) == cid
    ]
    if not model_items:
        raise RuntimeError(f"游戏清单中没有角色 {cid} 的 Live2D 模型")

    exp_items = [
        item for aname, item in sorted(octo_db.asset_bundles.items())
        if (m := EXP_RE.match(aname)) and m.group(1) == cid
    ]

    log(f"=== 开始导入角色 {cid} ({name})：{len(model_items)} 套服装、{len(exp_items)} 个表情 ===")

    stage_root = cache_root / "staging" / f"{cid}-{int(time.time() * 1000)}"
    stage_char = stage_root / "characters"
    stage_model = stage_root / "model"
    stage_shared = stage_model / "shared"
    stage_theme = stage_root / "theme"
    for p in (stage_char, stage_shared / "voices", stage_shared / "expressions", stage_shared / "music", stage_theme):
        p.mkdir(parents=True, exist_ok=True)

    try:
        # 1. Download and extract character expressions
        check_cancel()
        log(f"[{cid}] 提取角色表情（{len(exp_items)} 个）...")
        if on_sub_progress and exp_items:
            on_sub_progress(0, len(exp_items), f"[{cid}] 下载并提取表情 (0/{len(exp_items)})")
        raw_expressions: Dict[str, dict] = {}

        def _extract_exp(item: OctoItem) -> Tuple[str, dict]:
            raw = downloader.read_bytes(item, kind="asset")
            return item.name, extract_expression_bundle(raw, item.name)

        exp_done = 0
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            futs = [pool.submit(_extract_exp, it) for it in exp_items]
            for fut in concurrent.futures.as_completed(futs):
                exp_name, exp_data = fut.result()
                raw_expressions[exp_name] = exp_data
                exp_done += 1
                if on_sub_progress:
                    on_sub_progress(exp_done, len(exp_items), f"[{cid}] 下载并提取表情 ({exp_done}/{len(exp_items)})")

        # 2. Download and extract all costumes (MOC3, textures, physics, filtered expressions & motions, costume preview)
        check_cancel()
        costume_lang = {r["id"]: r["text"] for r in master.rows("LangCostume_Jpn")}
        costume_master = {r["assetId"]: r for r in master.rows("Costume")}
        costume_names: Dict[str, str] = {}
        extracted_models_info: List[dict] = []
        expression_variants: Dict[str, List[Tuple[str, dict]]] = collections.defaultdict(list)
        costume_dirs: Dict[str, Path] = {}

        for idx, m_item in enumerate(model_items, start=1):
            check_cancel()
            log(f"[{cid}] 提取服装 ({idx}/{len(model_items)})：{m_item.name}")
            if on_sub_progress:
                on_sub_progress(idx - 1, len(model_items), f"[{cid}] 下载并提取服装 ({idx}/{len(model_items)})：{m_item.name}")
            raw_bundle = downloader.read_bytes(m_item, kind="asset")
            extracted = extract_model_bundle(raw_bundle, m_item.name)
            model_name = extracted.model_name
            out_dir = stage_model / model_name
            (out_dir / "textures").mkdir(parents=True, exist_ok=True)
            (out_dir / "expressions").mkdir(parents=True, exist_ok=True)
            (out_dir / "motions").mkdir(parents=True, exist_ok=True)
            costume_dirs[model_name] = out_dir

            # Write MOC3
            moc_filename = f"{model_name}.moc3"
            (out_dir / moc_filename).write_bytes(extracted.moc3_bytes)

            # Write textures
            tex_refs: List[str] = []
            for t_idx, (_, pil_img) in enumerate(extracted.textures):
                rel_tex = f"textures/texture_{t_idx:02d}.png"
                pil_img.save(out_dir / rel_tex)
                tex_refs.append(rel_tex)

            # Write physics3
            phys_ref = None
            if extracted.physics3:
                phys_ref = f"{model_name}.physics3.json"
                _write_json(out_dir / phys_ref, extracted.physics3)

            # Filter and write expressions
            exp_refs = []
            for exp_name, exp_data in sorted(raw_expressions.items()):
                filtered_exp = filter_expression_for_params(exp_data, extracted.param_names)
                if filtered_exp:
                    rel_exp = f"expressions/{exp_name}.exp3.json"
                    _write_json(out_dir / rel_exp, filtered_exp)
                    exp_refs.append({"Name": exp_name, "File": rel_exp})
                    expression_variants[f"{exp_name}.exp3.json"].append((f"{model_name}/{rel_exp}", filtered_exp))

            # Filter and write all 200 shared motions
            motion_refs = []
            for mot_name, mot_data in sorted(shared_motions.items()):
                filtered_mot = filter_motion_for_params(mot_data, extracted.param_names)
                if filtered_mot:
                    rel_mot = f"motions/{mot_name}.motion3.json"
                    _write_json(out_dir / rel_mot, filtered_mot)
                    motion_refs.append({"File": rel_mot})

            # Write model3.json matching exact HoloPet schema
            file_refs: dict = {
                "Moc": moc_filename,
                "Textures": tex_refs,
                "Expressions": exp_refs,
                "Motions": {"GameMotions": motion_refs},
            }
            if phys_ref:
                file_refs["Physics"] = phys_ref
            _write_json(out_dir / f"{model_name}.model3.json", {"Version": 3, "FileReferences": file_refs})

            # Costume preview image directly derived from live2d_mdl_* name
            preview_asset_name = m_item.name.replace("live2d_mdl_", "img_cos_2d_thumb_", 1)
            preview_entry = octo_db.asset_bundles.get(preview_asset_name)
            if preview_entry:
                try:
                    raw_prev = downloader.read_bytes(preview_entry, kind="asset")
                    prev_img, tex_name, path_id = extract_single_texture(raw_prev, preview_asset_name)
                    prev_path = out_dir / "costume-preview.png"
                    prev_img.save(prev_path)
                    _write_json(
                        out_dir / "costume-preview.source.json",
                        {
                            "asset": preview_asset_name,
                            "object_name": preview_entry.object_name,
                            "md5": preview_entry.md5,
                            "texture_path_id": str(path_id),
                            "texture_name": tex_name,
                            "size": list(prev_img.size),
                            "png_sha256": hashlib.sha256(prev_path.read_bytes()).hexdigest(),
                            "model": model_name,
                            "model_source": m_item.name,
                        },
                    )
                except Exception as exc:
                    warnings_list.append(f"{model_name}: 服装预览图提取失败（{exc}）")
            else:
                warnings_list.append(f"{model_name}: 清单中无服装预览图 {preview_asset_name}")

            # Resolve costume display name from MasterData
            costume_asset_id = m_item.name.removeprefix("live2d_mdl_")
            costume_row = costume_master.get(costume_asset_id)
            if costume_row and costume_row.get("nameLangId") in costume_lang:
                costume_names[model_name] = costume_lang[costume_row["nameLangId"]]
            else:
                costume_names[model_name] = "デフォルト" if model_name.endswith("_001") else model_name

            extracted_models_info.append({
                "model": model_name,
                "source": m_item.name,
                "motions": len(motion_refs),
                "expressions": len(exp_refs),
                "physics": phys_ref,
            })

        # Merge shared expressions (union across all outfits)
        for exp_filename, variants in sorted(expression_variants.items()):
            merged, notes = merge_expressions(variants)
            warnings_list.extend(f"{exp_filename}: {n}" for n in notes)
            _write_json(stage_shared / "expressions" / exp_filename, merged)

        default_model = f"{cid}_001" if f"{cid}_001" in costume_dirs else sorted(costume_dirs.keys())[0]
        default_model_dir = costume_dirs[default_model]

        # 3. Audio decoding (BGM + all categorized / dialogue / combination voices)
        check_cancel()
        audio_decoded_cache: Dict[str, List[bytes]] = {}
        audio_lock = threading.Lock()

        def acquire_audio_clips(asset_stem: str) -> List[bytes]:
            with audio_lock:
                if asset_stem in audio_decoded_cache:
                    return audio_decoded_cache[asset_stem]
            candidates = [
                octo_db.resources[f"{asset_stem}.{ext}"]
                for ext in ("awb", "acb")
                if f"{asset_stem}.{ext}" in octo_db.resources
            ]
            if not candidates:
                raise FileNotFoundError(f"清单中无音频资源：{asset_stem}")
            clips: List[bytes] = []
            for entry in candidates:
                raw = downloader.read_bytes(entry, kind="resource")
                decoded = decode_cri_resource_bytes(raw, entry.name)
                if decoded:
                    clips.extend(wav for _, wav in decoded)
                    break
            if not clips:
                raise RuntimeError(f"未能解码出 WAV：{asset_stem}")
            for clip in clips:
                if not validate_wav_bytes(clip):
                    raise RuntimeError(f"解码后的 WAV 无效：{asset_stem}")
            with audio_lock:
                audio_decoded_cache[asset_stem] = clips
            return clips

        # 3a. Character BGM
        bgm_stem = f"bgm_chr_profile_{cid}"
        bgm_installed: Optional[str] = None
        if any(f"{bgm_stem}.{ext}" in octo_db.resources for ext in ("awb", "acb")):
            log(f"[{cid}] 下载并解码角色 BGM...")
            try:
                bgm_clips = acquire_audio_clips(bgm_stem)
                bgm_name = f"{bgm_stem}.wav"
                (stage_shared / "music" / bgm_name).write_bytes(bgm_clips[0])
                bgm_installed = bgm_name
            except Exception as exc:
                warnings_list.append(f"BGM 下载/解码失败（{exc}）")

        # 3b. Collect all voice asset stems required by voice catalog & combinations
        all_voice_rows = master.rows("CharacterVoice")
        voice_by_id = {r["id"]: r for r in all_voice_rows}
        char_voice_rows = [r for r in all_voice_rows if r.get("characterId") == character_key]
        cat_labels = {r["id"]: r.get("text", "") for r in master.rows("LangCharacterVoiceCategory_Jpn")}
        voice_texts = {r["id"]: r.get("text", "") for r in master.rows("LangCharacterVoice_Jpn")}
        dialogue_titles = {r["id"]: r.get("text", "") for r in master.rows("LangLiveDialogueVoice_Jpn")}
        categories = sorted(master.rows("CharacterVoiceCategory"), key=lambda r: (r.get("order", 9999), r["id"]))

        needed_voice_stems = {r["voiceAssetId"] for r in char_voice_rows if r.get("voiceAssetId")}
        dialogue_entries = []
        for dlg in master.rows("LiveDialogueVoice"):
            ids = dlg.get("characterVoiceIds", [])
            if len(ids) != 2:
                continue
            first = voice_by_id.get(ids[0])
            second = voice_by_id.get(ids[1])
            if not first or not second:
                continue
            cur = first if first.get("characterId") == character_key else second
            other = second if cur is first else first
            if cur.get("viewConditionGroupId") != f"cd-character_get-{character_key}":
                continue
            if other.get("characterId") == character_key:
                continue
            fa, sa = first.get("voiceAssetId"), second.get("voiceAssetId")
            if fa and sa:
                needed_voice_stems.add(fa)
                needed_voice_stems.add(sa)
                dialogue_entries.append((cur.get("order", 9999999), dlg, first, second))

        log(f"[{cid}] 下载并解码角色语音（{len(needed_voice_stems)} 条）...")
        installed_voices: Dict[str, str] = {}
        missing_voices: List[str] = []

        def _fetch_voice(stem: str) -> Tuple[str, Optional[str], Optional[str]]:
            check_cancel()
            try:
                clips = acquire_audio_clips(stem)
                wav_bytes = concat_wav_clips(clips)
                dest = stage_shared / "voices" / f"{stem}.wav"
                dest.write_bytes(wav_bytes)
                return stem, f"voices/{stem}.wav", None
            except CancelledError:
                raise
            except Exception as exc:
                return stem, None, str(exc)

        total_voices = len(needed_voice_stems)
        if on_sub_progress and total_voices:
            on_sub_progress(0, total_voices, f"[{cid}] 下载并解码语音 (0/{total_voices})")
        voice_done = 0
        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            futs = [pool.submit(_fetch_voice, s) for s in sorted(needed_voice_stems)]
            for fut in concurrent.futures.as_completed(futs):
                stem, rel_voice, err = fut.result()
                voice_done += 1
                if rel_voice:
                    installed_voices[stem] = rel_voice
                else:
                    missing_voices.append(stem)
                    warnings_list.append(f"语音缺失 {stem}：{err}")
                if on_sub_progress:
                    on_sub_progress(voice_done, total_voices, f"[{cid}] 下载并解码语音 ({voice_done}/{total_voices})：{stem}")

        # 3c. Write pet-voices.json
        manifest_categories = []
        for cat in categories:
            entries = sorted(
                (r for r in char_voice_rows if r.get("characterVoiceCategoryId") == cat["id"]),
                key=lambda r: (r.get("order", 9999999), r["id"]),
            )
            cat_items = []
            seen_ids = set()
            for row in entries:
                asset = row.get("voiceAssetId")
                if not asset or row["id"] in seen_ids or asset not in installed_voices:
                    continue
                seen_ids.add(row["id"])
                title = voice_texts.get(row.get("nameLangId", ""), "").strip()
                cat_items.append({
                    "id": row["id"],
                    "title": title if title and title != "-" else asset,
                    "text": voice_texts.get(row.get("textLangId", ""), ""),
                    "file": installed_voices[asset],
                })
            manifest_categories.append({
                "id": cat["id"],
                "name": cat_labels.get(cat["nameLangId"], cat["id"]),
                "order": cat.get("order", 9999),
                "voices": cat_items,
            })

        live_cat = next((c for c in manifest_categories if c["id"] == "character_voice_category-live"), None)
        if live_cat:
            for _, dlg, first, second in sorted(dialogue_entries, key=lambda x: (x[0], x[1]["id"])):
                fa, sa = first["voiceAssetId"], second["voiceAssetId"]
                if fa not in installed_voices or sa not in installed_voices:
                    continue
                text = "\n".join(
                    v for v in (
                        voice_texts.get(first.get("textLangId", ""), "").strip(),
                        voice_texts.get(second.get("textLangId", ""), "").strip(),
                    ) if v
                )
                files = [installed_voices[fa], installed_voices[sa]]
                live_cat["voices"].append({
                    "id": dlg["id"],
                    "title": dialogue_titles.get(dlg.get("nameLangId", ""), dlg["id"]),
                    "text": text,
                    "file": files[0],
                    "files": files,
                })

        _write_json(
            stage_shared / "pet-voices.json",
            {
                "version": 1,
                "characterId": character_key,
                "characterName": name,
                "categories": manifest_categories,
                "audioOnly": True,
            },
        )

        # 3d. Write pet-combinations.json
        sys_events: Dict[str, List[dict]] = collections.defaultdict(list)
        for row in master.rows("SystemVoice"):
            sys_events[row["characterVoiceId"]].append({
                "screen": row["gameScreenType"],
                "type": row["type"],
                "weight": row.get("ratio", 0),
            })

        def resolve_motion_rel(asset_id: str) -> Optional[str]:
            candidate = default_model_dir / "motions" / f"{asset_id}.motion3.json"
            return f"motions/{asset_id}.motion3.json" if candidate.is_file() else None

        combinations = []
        for row in sorted(char_voice_rows, key=lambda r: (r.get("order", 9999999), r["id"])):
            v_id, m_id, e_id = row.get("voiceAssetId"), row.get("motionAssetId"), row.get("expressionAssetId")
            if not v_id or not m_id or not e_id:
                continue
            if not m_id.startswith("live2d_mot_") or not e_id.startswith("live2d_exp_"):
                continue
            voice_rel = installed_voices.get(v_id)
            motion_rel = resolve_motion_rel(m_id)
            exp_rel = f"expressions/{e_id}.exp3.json"
            if not voice_rel or not motion_rel or not (stage_shared / exp_rel).is_file():
                continue
            text = voice_texts.get(row.get("textLangId", ""), "").strip()
            if not text:
                continue
            title = voice_texts.get(row.get("nameLangId", ""), "").strip()
            if title in ("", "-"):
                title = text[:36] + ("…" if len(text) > 36 else "")
            combinations.append({
                "id": row["id"],
                "name": title,
                "text": text,
                "voice": voice_rel,
                "motion": motion_rel,
                "expression": exp_rel,
                "lipSync": row.get("isLipSync", False),
                "category": row.get("characterVoiceCategoryId", ""),
                "systemEvents": sys_events[row["id"]],
                "sourceIds": {"voiceAssetId": v_id, "motionAssetId": m_id, "expressionAssetId": e_id},
            })

        initial_row = next(
            (r for r in master.rows("CharacterMotion") if r.get("characterId") == character_key and str(r.get("type", "")).endswith("_INITIAL")),
            None,
        )
        default_motion = ""
        default_exp = ""
        if initial_row:
            default_motion = resolve_motion_rel(initial_row.get("motionAssetId", "")) or ""
            cand_exp = f"expressions/{initial_row.get('expressionAssetId', '')}.exp3.json"
            if (stage_shared / cand_exp).is_file():
                default_exp = cand_exp
        if not default_motion:
            mots = sorted((default_model_dir / "motions").glob("*.motion3.json"))
            idle_m = next((m for m in mots if "idle" in m.name.lower()), mots[0] if mots else None)
            default_motion = f"motions/{idle_m.name}" if idle_m else ""
        if not default_exp:
            exps = sorted((stage_shared / "expressions").glob("*.exp3.json"))
            idle_e = next((e for e in exps if "idle" in e.name.lower()), exps[0] if exps else None)
            default_exp = f"expressions/{idle_e.name}" if idle_e else ""

        _write_json(
            stage_shared / "pet-combinations.json",
            {
                "version": 1,
                "characterId": character_key,
                "characterName": name,
                "defaults": {"motion": default_motion, "expression": default_exp},
                "combinations": combinations,
            },
        )

        # 4. Character profile (preserve existing user touch-map.json if any!)
        combo_ids = {c["id"] for c in combinations}
        startup_id = f"cv-sys_chr-{cid}_character-profile"
        costume_combo_ids = [
            f"cv-sys_chr-{cid}_costume-change-{n:02d}"
            for n in range(1, 4)
            if f"cv-sys_chr-{cid}_costume-change-{n:02d}" in combo_ids
        ]
        _write_json(
            stage_char / "character.json",
            {
                "version": 1,
                "id": cid,
                "name": name,
                "themeId": cid,
                "defaultModel": default_model,
                "touchMap": "touch-map.json",
                "startupCombinationId": startup_id if startup_id in combo_ids else "",
                "costumeCombinationIds": costume_combo_ids,
            },
        )
        existing_touch_map = holopet_root / "characters" / cid / "touch-map.json"
        if existing_touch_map.is_file():
            shutil.copy2(existing_touch_map, stage_char / "touch-map.json")
        else:
            _write_json(stage_char / "touch-map.json", [])

        # 5. Build clean runtime theme/<cid>
        check_cancel()
        log(f"[{cid}] 提取角色主题素材并编译主题...")
        theme_warnings = build_character_theme(
            holopet_root=holopet_root,
            stage_theme_dir=stage_theme,
            cid=cid,
            character=character,
            name=name,
            short_name=short_name,
            grouping=grouping,
            costume_names=costume_names,
            octo_db=octo_db,
            downloader=downloader,
            log=log,
            on_sub_progress=on_sub_progress,
        )
        warnings_list.extend(theme_warnings)

        # Write pack provenance metadata for future update detection
        report = {
            "version": 1,
            "characterId": cid,
            "name": name,
            "manifestRevision": octo_db.revision_id,
            "masterCommit": master.commit,
            "importedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "modelAssets": sorted(m.name for m in model_items),
            "outfits": extracted_models_info,
            "sharedExpressions": len(expression_variants),
            "voices": len(installed_voices),
            "missingVoices": len(missing_voices),
            "combinations": len(combinations),
            "bgm": bgm_installed,
            "warnings": warnings_list,
        }
        _write_json(stage_char / "pack.json", report)

        # 6. Atomic replacement of characters/<cid>, model/<cid>, theme/<cid>
        # custom/<cid> is NEVER touched!
        check_cancel()
        log(f"[{cid}] 正在写入 HoloPet 目录（保留 custom/{cid} 用户数据）...")
        _replace_dir_safely(stage_char, holopet_root / "characters" / cid)
        _replace_dir_safely(stage_model, holopet_root / "model" / cid)
        _replace_dir_safely(stage_theme, holopet_root / "theme" / cid)

        # If theme/active.json is still on neutral 00000, switch default active theme to this character
        active_file = holopet_root / "theme" / "active.json"
        if active_file.is_file():
            try:
                cur_active = json.loads(active_file.read_text("utf-8")).get("id")
                if cur_active == "00000":
                    _write_json(active_file, {"id": cid})
            except Exception:
                pass

        log(
            f"[{cid}] 导入完成：{name}（{len(extracted_models_info)} 套服装，{len(installed_voices)} 条语音，"
            f"{len(combinations)} 个组合，BGM={'有' if bgm_installed else '无'}）"
        )
        return report
    finally:
        if stage_root.exists():
            shutil.rmtree(stage_root, ignore_errors=True)


def uninstall_character(holopet_root: Path, cid: str) -> None:
    """Remove imported characters/<cid>, model/<cid>, theme/<cid> while preserving custom/<cid>."""
    if len(cid) != 5 or not cid.isascii() or not cid.isdigit() or cid == "00000":
        raise ValueError(f"不允许卸载该 ID：{cid}")
    for kind in ("characters", "model", "theme"):
        target = holopet_root / kind / cid
        if target.exists():
            shutil.rmtree(target)

    # Reset theme/active.json if it pointed to the removed character
    active_file = holopet_root / "theme" / "active.json"
    if active_file.is_file():
        try:
            cur_active = json.loads(active_file.read_text("utf-8")).get("id")
            if cur_active == cid:
                remaining = sorted(
                    p.name for p in (holopet_root / "theme").iterdir()
                    if p.is_dir() and len(p.name) == 5 and p.name.isdigit() and p.name != "00000" and (p / "theme.json").is_file()
                )
                _write_json(active_file, {"id": remaining[0] if remaining else "00000"})
        except Exception:
            pass


def cache_size_bytes(cache_root: Path) -> int:
    if not cache_root.is_dir():
        return 0
    total = 0
    for sub in ("bundles", "resources", "motions", "staging"):
        folder = cache_root / sub
        if folder.is_dir():
            for p in folder.rglob("*"):
                if p.is_file():
                    total += p.stat().st_size
    return total


def clear_download_cache(cache_root: Path) -> int:
    """Clear downloaded bundles, resources, motions, and staging cache (keeps updated master data)."""
    freed = cache_size_bytes(cache_root)
    for sub in ("bundles", "resources", "motions", "staging"):
        folder = cache_root / sub
        if folder.is_dir():
            shutil.rmtree(folder, ignore_errors=True)
    return freed
