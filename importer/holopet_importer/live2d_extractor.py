"""Extract Live2D models, textures, physics, expressions, motions, and single textures via UnityPy."""
from __future__ import annotations

import copy
from dataclasses import dataclass
import json
import math
from pathlib import Path
import struct
from typing import Dict, List, Optional, Sequence, Set, Tuple
import warnings
import zlib

from PIL import Image
import UnityPy

from .octo import deobfuscate_asset

UnityPy.config.FALLBACK_UNITY_VERSION = "6000.3.15f1"
warnings.filterwarnings("ignore", category=Warning)

UNITY_BLEND = {0: "Overwrite", 1: "Add", 2: "Multiply"}
VALID_BLEND = frozenset(UNITY_BLEND.values())


@dataclass
class ExtractedModel:
    asset_name: str
    model_name: str
    moc3_bytes: bytes
    textures: List[Tuple[str, Image.Image]]
    physics3: Optional[dict]
    param_names: Set[str]


def _load_env(raw_bundle: bytes, asset_name: str):
    return UnityPy.load(deobfuscate_asset(raw_bundle, asset_name))


def _build_physics3(rig: dict) -> dict:
    settings = []
    dictionary = []
    for i, sub in enumerate(rig["SubRigs"], 1):
        setting_id = f"PhysicsSetting{i}"
        dictionary.append({"Id": setting_id, "Name": sub["Name"]})
        ins = []
        outs = []
        for q in sub["Input"]:
            ins.append({
                "Source": {"Target": "Parameter", "Id": q["SourceId"]},
                "Weight": q["Weight"],
                "Type": ["X", "Y", "Angle"][q["SourceComponent"]],
                "Reflect": bool(q["IsInverted"]),
            })
        for q in sub["Output"]:
            typ = q["SourceComponent"]
            scale = q["AngleScale"] if typ == 2 else q["TranslationScale"]["x" if typ == 0 else "y"]
            outs.append({
                "Destination": {"Target": "Parameter", "Id": q["DestinationId"]},
                "VertexIndex": q["ParticleIndex"],
                "Scale": scale,
                "Weight": q["Weight"],
                "Type": ["X", "Y", "Angle"][typ],
                "Reflect": bool(q["IsInverted"]),
            })
        vertices = [
            {
                "Position": {"X": q["InitialPosition"]["x"], "Y": q["InitialPosition"]["y"]},
                "Mobility": q["Mobility"],
                "Delay": q["Delay"],
                "Acceleration": q["Acceleration"],
                "Radius": q["Radius"],
            }
            for q in sub["Particles"]
        ]
        settings.append({
            "Id": setting_id,
            "Input": ins,
            "Output": outs,
            "Vertices": vertices,
            "Normalization": sub["Normalization"],
        })
    return {
        "Version": 3,
        "Meta": {
            "Fps": rig["Fps"],
            "PhysicsSettingCount": len(settings),
            "TotalInputCount": sum(len(s["Input"]) for s in settings),
            "TotalOutputCount": sum(len(s["Output"]) for s in settings),
            "VertexCount": sum(len(s["Vertices"]) for s in settings),
            "EffectiveForces": {
                "Gravity": {"X": rig["Gravity"]["x"], "Y": rig["Gravity"]["y"]},
                "Wind": {"X": rig["Wind"]["x"], "Y": rig["Wind"]["y"]},
            },
            "PhysicsDictionary": dictionary,
        },
        "PhysicsSettings": settings,
    }


def extract_model_bundle(raw_bundle: bytes, asset_name: str) -> ExtractedModel:
    env = _load_env(raw_bundle, asset_name)
    go_names: Dict[int, str] = {}
    for obj in env.objects:
        if obj.type.name == "GameObject":
            try:
                go_names[obj.path_id] = obj.read().m_Name
            except Exception:
                pass

    model_name: Optional[str] = None
    moc3_bytes: Optional[bytes] = None
    param_names: Set[str] = set()
    rig: Optional[dict] = None
    textures: List[Tuple[str, Image.Image]] = []

    for obj in env.objects:
        if obj.type.name == "MonoBehaviour":
            try:
                tree = obj.read_typetree()
            except Exception:
                continue
            if "_bytes" in tree:
                raw = bytes(tree["_bytes"])
                if raw.startswith(b"MOC3") and len(raw) > 10000:
                    moc3_bytes = raw
                    model_name = str(tree.get("m_Name", "")).rstrip("_")
            if "_unmanagedIndex" in tree and "Value" in tree:
                go_id = tree.get("m_GameObject", {}).get("m_PathID")
                if go_id in go_names:
                    param_names.add(go_names[go_id])
            if "_rig" in tree and tree["_rig"] and tree["_rig"].get("SubRigs"):
                rig = tree["_rig"]
        elif obj.type.name == "Texture2D":
            try:
                tex = obj.read()
                img = tex.image
                if img is not None:
                    textures.append((str(tex.m_Name or f"texture_{len(textures):02d}"), img))
            except Exception:
                pass

    if not moc3_bytes or not model_name:
        raise RuntimeError(f"模型包中未找到有效 MOC3 数据：{asset_name}")
    if not textures:
        raise RuntimeError(f"模型包中未找到贴图：{asset_name}")

    textures.sort(key=lambda item: item[0])
    physics3 = _build_physics3(rig) if rig else None
    return ExtractedModel(
        asset_name=asset_name,
        model_name=model_name,
        moc3_bytes=moc3_bytes,
        textures=textures,
        physics3=physics3,
        param_names=param_names,
    )


def normalize_expression(payload: dict) -> dict:
    result = copy.deepcopy(payload)
    if result.get("Type") != "Live2D Expression":
        raise ValueError("Not a Live2D expression")
    for param in result["Parameters"]:
        blend = param.get("Blend", "Add")
        if type(blend) is int and blend in UNITY_BLEND:
            param["Blend"] = UNITY_BLEND[blend]
        elif isinstance(blend, str) and blend in VALID_BLEND:
            param["Blend"] = blend
        else:
            raise ValueError(f"Unknown blend {blend!r} for {param.get('Id')}")
    return result


def extract_expression_bundle(raw_bundle: bytes, asset_name: str) -> dict:
    env = _load_env(raw_bundle, asset_name)
    for obj in env.objects:
        if obj.type.name == "MonoBehaviour":
            try:
                tree = obj.read_typetree()
            except Exception:
                continue
            if "Parameters" in tree and "FadeInTime" in tree:
                return normalize_expression({
                    "Type": "Live2D Expression",
                    "FadeInTime": tree["FadeInTime"],
                    "FadeOutTime": tree["FadeOutTime"],
                    "Parameters": tree["Parameters"],
                })
    raise RuntimeError(f"表情包中未找到 CubismExpressionData：{asset_name}")


def filter_expression_for_params(exp: dict, param_names: Set[str]) -> Optional[dict]:
    filtered = copy.deepcopy(exp)
    filtered["Parameters"] = [p for p in filtered.get("Parameters", []) if p.get("Id") in param_names]
    return filtered if filtered["Parameters"] else None


def merge_expressions(variants: Sequence[Tuple[str, dict]]) -> Tuple[dict, List[str]]:
    """Union of parameter entries across costume variants (matches expression_merge.py)."""
    notes: List[str] = []
    base_source, base = variants[0]
    base_meta = {k: v for k, v in base.items() if k != "Parameters"}
    merged = dict(base)
    params = {entry["Id"]: entry for entry in base.get("Parameters", [])}
    for source, payload in variants[1:]:
        meta = {k: v for k, v in payload.items() if k != "Parameters"}
        if meta != base_meta:
            notes.append(f"{source}: 元数据与 {base_source} 不同，跳过该变体")
            continue
        for entry in payload.get("Parameters", []):
            key = entry["Id"]
            cur = params.get(key)
            if cur is None:
                params[key] = entry
            elif cur != entry:
                notes.append(f"{source}: 参数 {key} 取值冲突，沿用 {base_source} 的值")
    merged["Parameters"] = [params[key] for key in sorted(params)]
    return merged, notes


def _streamed_keys(stream) -> List[List[Tuple[float, Tuple[float, float, float, float]]]]:
    raw = struct.pack(f"<{len(stream.data)}I", *stream.data)
    tracks: List[List[Tuple[float, Tuple[float, float, float, float]]]] = [[] for _ in range(stream.curveCount)]
    offset = 0
    while offset < len(raw):
        time_val, count = struct.unpack_from("<fI", raw, offset)
        offset += 8
        if count > stream.curveCount:
            raise ValueError("StreamedClip curve count out of range")
        for _ in range(count):
            index, a, b, c, d = struct.unpack_from("<I4f", raw, offset)
            offset += 20
            if index >= len(tracks):
                raise ValueError("StreamedClip curve index out of range")
            if math.isfinite(time_val) and abs(time_val) < 1e10:
                tracks[index].append((float(time_val), (a, b, c, d)))
    return tracks


def _evaluate(coeff: Tuple[float, float, float, float], dt: float) -> float:
    a, b, c, d = coeff
    return ((a * dt + b) * dt + c) * dt + d


def _curve_segments(keys, duration: float) -> Tuple[List[float], int, int]:
    if not keys or abs(keys[0][0]) >= 1e-5:
        raise ValueError("Invalid streamed curve start key")
    segments: List[float] = [0.0, keys[0][1][3]]
    points, count = 1, 0
    for index, (time_val, coeff) in enumerate(keys):
        if time_val >= duration - 1e-7:
            break
        end = min(keys[index + 1][0], duration) if index + 1 < len(keys) else duration
        if end <= time_val:
            continue
        dt = end - time_val
        a, b, c, d = coeff
        value = _evaluate(coeff, dt)
        next_value = (
            keys[index + 1][1][3]
            if index + 1 < len(keys) and abs(end - keys[index + 1][0]) < 1e-7
            else value
        )
        if a == b == c == 0:
            segments.extend([2, end, next_value])
            points += 1
        else:
            dy = next_value - d
            slope_end = (3 * dy - 2 * c * dt - b * dt * dt) / dt
            p1, p2 = d + c * dt / 3, next_value - slope_end * dt / 3
            segments.extend([1, time_val + dt / 3, p1, time_val + 2 * dt / 3, p2, end, next_value])
            points += 3
        count += 1
    return segments, count, points


def extract_motion_bundle(raw_bundle: bytes, asset_name: str) -> Optional[dict]:
    """Convert a live2d_mot_* Unity bundle into a full unfiltered .motion3.json dict.

    Returns None when the bundle has no AnimationClip (e.g. live2d_mot_idle-01_lv03).
    """
    env = _load_env(raw_bundle, asset_name)
    clip = None
    define = None
    for obj in env.objects:
        if obj.type.name == "AnimationClip" and clip is None:
            clip = obj.read()
        elif obj.type.name == "MonoBehaviour" and define is None:
            try:
                tree = obj.read_typetree()
                if "baseAnimation" in tree and "bindings" in tree["baseAnimation"]:
                    define = tree
            except Exception:
                pass
    if clip is None or define is None:
        return None

    mapping: Dict[int, str] = {}
    for binding in define["baseAnimation"]["bindings"]:
        if binding.get("type") == "Live2D.Cubism.Core.CubismParameter":
            mapping[zlib.crc32(binding["path"].encode()) & 0xFFFFFFFF] = binding["name"]

    muscle = clip.m_MuscleClip
    internal = muscle.m_Clip.data
    stream = internal.m_StreamedClip
    dense = internal.m_DenseClip
    constants = internal.m_ConstantClip.data
    tracks = _streamed_keys(stream)
    if dense.m_CurveCount != 0:
        raise RuntimeError(f"Unsupported DenseClip in motion {asset_name}")
    bindings = clip.m_ClipBindingConstant.genericBindings
    duration = float(muscle.m_StopTime - muscle.m_StartTime)
    if duration <= 0:
        return None

    curves = []
    total_segments = 0
    total_points = 0
    value_attr = zlib.crc32(b"Value") & 0xFFFFFFFF
    for index, binding in enumerate(bindings):
        if binding.typeID != 114 or binding.attribute != value_attr:
            continue
        name = mapping.get(binding.path)
        if not name:
            continue
        if index < len(tracks):
            segments, ns, np_count = _curve_segments(tracks[index], duration)
        else:
            val = float(constants[index - len(tracks)])
            segments, ns, np_count = [0.0, val, 0, duration, val], 1, 2
        curves.append({"Target": "Parameter", "Id": name, "Segments": segments})
        total_segments += ns
        total_points += np_count

    if not curves:
        return None

    return {
        "Version": 3,
        "Meta": {
            "Duration": duration,
            "Fps": float(clip.m_SampleRate),
            "Loop": bool(muscle.m_LoopTime),
            "AreBeziersRestricted": True,
            "FadeInTime": 0.3,
            "FadeOutTime": 0.3,
            "CurveCount": len(curves),
            "TotalSegmentCount": total_segments,
            "TotalPointCount": total_points,
            "UserDataCount": 0,
            "TotalUserDataSize": 0,
        },
        "Curves": curves,
        "UserData": [],
    }


def filter_motion_for_params(motion: dict, param_names: Set[str]) -> Optional[dict]:
    curves = [c for c in motion.get("Curves", []) if c.get("Id") in param_names]
    if not curves:
        return None
    ns = 0
    np_count = 0
    for q in curves:
        np_count += 1
        s = q["Segments"]
        k = 2
        while k < len(s):
            n = 3 if s[k] == 1 else 1
            np_count += n
            ns += 1
            k += 1 + n * 2
    meta = dict(motion["Meta"])
    meta.update(CurveCount=len(curves), TotalSegmentCount=ns, TotalPointCount=np_count)
    return {
        "Version": motion.get("Version", 3),
        "Meta": meta,
        "Curves": curves,
        "UserData": motion.get("UserData", []),
    }


def extract_single_texture(raw_bundle: bytes, asset_name: str) -> Tuple[Image.Image, str, int]:
    """Extract a single Texture2D PNG from an image bundle (theme asset or costume preview)."""
    env = _load_env(raw_bundle, asset_name)
    textures = [obj for obj in env.objects if obj.type.name == "Texture2D"]
    if not textures:
        raise RuntimeError(f"贴图包中未找到 Texture2D：{asset_name}")
    chosen = None
    for obj in textures:
        try:
            if obj.read().m_Name == asset_name:
                chosen = obj
                break
        except Exception:
            pass
    if chosen is None:
        if len(textures) != 1:
            raise RuntimeError(f"贴图包中存在多张未命名匹配的贴图：{asset_name}")
        chosen = textures[0]
    tex = chosen.read()
    return tex.image.convert("RGBA"), str(tex.m_Name or asset_name), int(chosen.path_id)
