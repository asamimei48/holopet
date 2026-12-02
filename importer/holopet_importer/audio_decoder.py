"""Decode CRIWARE ACB/AWB (AFS2 + unencrypted HCA) resources to PCM16 WAV."""
from __future__ import annotations

from dataclasses import dataclass
import io
from pathlib import Path
from typing import List, Tuple
import wave

import cridecoder

from .octo import deobfuscate_resource


@dataclass(frozen=True)
class AwbEntry:
    wave_id: int
    payload: bytes
    extension: str


def _read_le(data: bytes, offset: int, size: int) -> int:
    end = offset + size
    if offset < 0 or size <= 0 or end > len(data):
        raise ValueError("AFS2 table extends beyond file bounds")
    return int.from_bytes(data[offset:end], "little")


def _align(value: int, alignment: int) -> int:
    return ((value + alignment - 1) // alignment) * alignment


def _detect_ext(payload: bytes) -> str:
    if payload.startswith(b"HCA\x00") or payload.startswith(b"EHCA"):
        return ".hca"
    if payload.startswith(b"RIFF"):
        return ".wav"
    return ".bin"


def parse_afs2(data: bytes, base_offset: int = 0) -> Tuple[AwbEntry, ...]:
    if data[base_offset:base_offset + 4] != b"AFS2":
        raise ValueError("CRI AWB does not start with AFS2")
    if base_offset + 16 > len(data):
        raise ValueError("AFS2 header is truncated")
    offset_size = data[base_offset + 5]
    id_size = data[base_offset + 6]
    file_count = _read_le(data, base_offset + 8, 4)
    alignment = _read_le(data, base_offset + 12, 2) or 1
    if offset_size not in (2, 4, 8) or id_size not in (2, 4, 8):
        raise ValueError(f"Unsupported AFS2 table sizes: offset={offset_size}, id={id_size}")
    ids_offset = base_offset + 16
    offsets_offset = ids_offset + file_count * id_size
    if offsets_offset + (file_count + 1) * offset_size > len(data):
        raise ValueError("AFS2 entry table is truncated")

    entries: List[AwbEntry] = []
    for index in range(file_count):
        wave_id = _read_le(data, ids_offset + index * id_size, id_size)
        rel_start = _read_le(data, offsets_offset + index * offset_size, offset_size)
        rel_end = _read_le(data, offsets_offset + (index + 1) * offset_size, offset_size)
        start = _align(base_offset + rel_start, alignment)
        end = base_offset + rel_end
        if start >= end or end > len(data):
            raise ValueError(f"Invalid AFS2 entry {index}: start={start}, end={end}")
        payload = data[start:end]
        entries.append(AwbEntry(wave_id, payload, _detect_ext(payload)))
    return tuple(entries)


def decode_cri_resource_bytes(raw_encrypted: bytes, resource_name: str) -> List[Tuple[int, bytes]]:
    """Deobfuscate an .acb or .awb resource and decode all AFS2 entries to WAV bytes."""
    clear = deobfuscate_resource(raw_encrypted, resource_name)
    suffix = Path(resource_name).suffix.lower()
    if suffix == ".awb":
        base_offset = 0
    elif suffix == ".acb":
        base_offset = clear.find(b"AFS2")
        if base_offset < 0:
            return []
    else:
        return []

    try:
        entries = parse_afs2(clear, base_offset)
    except ValueError:
        if suffix == ".acb":
            return []
        raise

    decoded: List[Tuple[int, bytes]] = []
    for entry in entries:
        if entry.extension == ".hca":
            wav_bytes = cridecoder.decode_hca_bytes(entry.payload)
        elif entry.extension == ".wav":
            wav_bytes = entry.payload
        else:
            raise RuntimeError(f"Unsupported CRI codec {entry.extension} in {resource_name}")
        if not wav_bytes.startswith(b"RIFF") or wav_bytes[8:12] != b"WAVE":
            raise RuntimeError(f"Decoded audio is not valid WAV in {resource_name}")
        decoded.append((entry.wave_id, wav_bytes))
    return decoded


def concat_wav_clips(wav_list: List[bytes]) -> bytes:
    """Concatenate multiple compatible WAV clips in order (used for multi-entry AFS2 voices)."""
    if len(wav_list) == 1:
        return wav_list[0]
    chunks: List[bytes] = []
    params = None
    for data in wav_list:
        with wave.open(io.BytesIO(data), "rb") as w:
            if params is None:
                params = w.getparams()
            else:
                if (w.getnchannels(), w.getsampwidth(), w.getframerate(), w.getcomptype()) != (
                    params.nchannels, params.sampwidth, params.framerate, params.comptype
                ):
                    raise RuntimeError("Incompatible WAV stream parameters during concatenation")
            chunks.append(w.readframes(w.getnframes()))
    assert params is not None
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setparams(params)
        for chunk in chunks:
            w.writeframesraw(chunk)
    return out.getvalue()


def validate_wav_bytes(data: bytes) -> bool:
    try:
        with wave.open(io.BytesIO(data), "rb") as w:
            return w.getnframes() > 0 and w.getframerate() > 0
    except Exception:
        return False
