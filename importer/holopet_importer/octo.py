"""Decrypt and parse hololive Dreams Octo octocacheevai manifests and asset headers."""
from __future__ import annotations

from dataclasses import dataclass, field
import hashlib
from pathlib import Path
from typing import Dict, List, Tuple

from Crypto.Cipher import AES
from Crypto.Util.Padding import unpad

FILE_KEY = bytes.fromhex("976729e24e8017e09027ef52080eb84b")
FILE_IV = bytes.fromhex("1c6e6f9255c0e5412712f4010225e378")
RESOURCE_MAGIC = b"QUAVMAGIC"


@dataclass(frozen=True)
class OctoItem:
    id: int = 0
    name: str = ""
    size: int = 0
    crc: int = 0
    md5: str = ""
    dependencies: Tuple[int, ...] = ()
    object_name: str = ""
    addresses: Tuple[str, ...] = ()


@dataclass
class OctoDatabase:
    revision_id: int = 0
    url_format: str = ""
    asset_bundles: Dict[str, OctoItem] = field(default_factory=dict)
    resources: Dict[str, OctoItem] = field(default_factory=dict)
    source_path: str = ""


def _read_varint(buf: bytes, offset: int) -> Tuple[int, int]:
    result = 0
    shift = 0
    length = len(buf)
    while offset < length:
        byte = buf[offset]
        offset += 1
        result |= (byte & 0x7F) << shift
        if (byte & 0x80) == 0:
            return result, offset
        shift += 7
        if shift > 64:
            raise ValueError("Protobuf varint overflow")
    raise ValueError("Unexpected EOF reading protobuf varint")


def _parse_octo_item(buf: bytes) -> OctoItem:
    offset = 0
    length = len(buf)
    item_id = 0
    name = ""
    size = 0
    crc = 0
    md5 = ""
    deps: List[int] = []
    object_name = ""
    addresses: List[str] = []

    while offset < length:
        tag, offset = _read_varint(buf, offset)
        field_num = tag >> 3
        wire_type = tag & 7
        if wire_type == 0:
            val, offset = _read_varint(buf, offset)
            if field_num == 1:
                item_id = val
            elif field_num == 3:
                size = val
            elif field_num == 4:
                crc = val
            elif field_num == 6:
                deps.append(val)
        elif wire_type == 1:
            offset += 8
        elif wire_type == 2:
            chunk_len, offset = _read_varint(buf, offset)
            end = offset + chunk_len
            if end > length:
                raise ValueError("OctoItem chunk exceeds bounds")
            chunk = buf[offset:end]
            offset = end
            if field_num == 2:
                name = chunk.decode("utf-8", errors="replace")
            elif field_num == 5:
                md5 = chunk.decode("utf-8", errors="replace")
            elif field_num == 6:
                # Packed repeated int32 dependencies
                sub = 0
                while sub < len(chunk):
                    v, sub = _read_varint(chunk, sub)
                    deps.append(v)
            elif field_num == 7:
                object_name = chunk.decode("utf-8", errors="replace")
            elif field_num == 8:
                addresses.append(chunk.decode("utf-8", errors="replace"))
        elif wire_type == 5:
            offset += 4
        else:
            raise ValueError(f"Unsupported protobuf wire type: {wire_type}")

    return OctoItem(
        id=item_id,
        name=name,
        size=size,
        crc=crc,
        md5=md5,
        dependencies=tuple(deps),
        object_name=object_name,
        addresses=tuple(addresses),
    )


def decrypt_octocache(data: bytes) -> bytes:
    """Decrypt an on-disk octocacheevai file and verify its 16-byte MD5 header."""
    if not data:
        raise ValueError("Empty octocacheevai file")
    if data[0] != 1:
        raise ValueError(f"Unsupported octocache marker: {data[0]}")
    ciphertext = data[1:]
    if not ciphertext or len(ciphertext) % AES.block_size != 0:
        raise ValueError("Invalid AES ciphertext length in octocacheevai")
    plaintext = unpad(AES.new(FILE_KEY, AES.MODE_CBC, FILE_IV).decrypt(ciphertext), AES.block_size)
    if len(plaintext) < 16:
        raise ValueError("Decrypted octocache is shorter than MD5 header")
    expected, payload = plaintext[:16], plaintext[16:]
    actual = hashlib.md5(payload).digest()
    if expected != actual:
        raise ValueError(f"Octo MD5 verification failed: expected={expected.hex()} actual={actual.hex()}")
    return payload


def parse_octocache_bytes(data: bytes, source_path: str = "") -> OctoDatabase:
    payload = decrypt_octocache(data)
    db = OctoDatabase(source_path=source_path)
    offset = 0
    length = len(payload)
    while offset < length:
        tag, offset = _read_varint(payload, offset)
        field_num = tag >> 3
        wire_type = tag & 7
        if wire_type == 0:
            val, offset = _read_varint(payload, offset)
            if field_num == 1:
                db.revision_id = val
        elif wire_type == 1:
            offset += 8
        elif wire_type == 2:
            chunk_len, offset = _read_varint(payload, offset)
            end = offset + chunk_len
            if end > length:
                raise ValueError("OctoDatabase chunk exceeds bounds")
            chunk = payload[offset:end]
            offset = end
            if field_num == 2:
                item = _parse_octo_item(chunk)
                if item.name:
                    db.asset_bundles[item.name] = item
            elif field_num == 3:
                item = _parse_octo_item(chunk)
                if item.name:
                    db.resources[item.name] = item
            elif field_num == 4:
                db.url_format = chunk.decode("utf-8", errors="replace")
        elif wire_type == 5:
            offset += 4
        else:
            raise ValueError(f"Unsupported wire type in root OctoDatabase: {wire_type}")

    if not db.url_format.startswith(("https://", "http://")):
        raise ValueError(f"Invalid Octo CDN urlFormat: {db.url_format!r}")
    return db


def load_octo_database(path: str | Path) -> OctoDatabase:
    file_path = Path(path)
    return parse_octocache_bytes(file_path.read_bytes(), source_path=str(file_path))


def peek_octo_revision(path: str | Path) -> int:
    """Return revision_id of an octocacheevai file, or -1 if invalid."""
    try:
        return load_octo_database(path).revision_id
    except Exception:
        return -1


def create_hash_mask(mask_string: str) -> bytes:
    if not mask_string:
        return b""
    size = len(mask_string) * 2
    mask = bytearray(size)
    tail = size - 1
    for index, ch in enumerate(mask_string):
        value = ord(ch)
        if value > 0x7F:
            raise ValueError("Octo asset names must be ASCII for header deobfuscation")
        mask[index * 2] = value
        mask[tail - index * 2] = (~value) & 0xFF

    rolling = 0x7C
    for value in mask:
        rolling = (((rolling & 1) << 7) | (rolling >> 1)) ^ value
    for index in range(size):
        mask[index] ^= rolling
    return bytes(mask)


def deobfuscate_asset(data: bytes, asset_name: str, header_length: int = 256) -> bytes:
    """Undo Octo's repeating-name XOR mask on an AssetBundle header."""
    if data.startswith(b"Unity"):
        return data
    mask = create_hash_mask(asset_name)
    if not mask:
        return data
    output = bytearray(data)
    limit = min(header_length, len(output))
    mask_len = len(mask)
    for index in range(limit):
        output[index] ^= mask[index % mask_len]
    return bytes(output)


def deobfuscate_resource(data: bytes, resource_name: str, header_length: int = 256) -> bytes:
    """Strip QUAVMAGIC wrapper and deobfuscate CRI/resource header."""
    if not data.startswith(RESOURCE_MAGIC):
        return data
    output = bytearray(data[len(RESOURCE_MAGIC):])
    mask = create_hash_mask(resource_name)
    if not mask:
        return bytes(output)
    limit = min(header_length, len(output))
    mask_len = len(mask)
    for index in range(limit):
        output[index] ^= mask[index % mask_len]
    return bytes(output)
