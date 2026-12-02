"""Entry point for HoloPet standalone character importer (PySide6 GUI by default, or --cli)."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import sys
import threading

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass


def _run_cli(argv: list[str]) -> int:
    from holopet_importer.character_importer import (
        clear_download_cache,
        discover_catalog,
        ensure_shared_motions,
        import_character,
        uninstall_character,
    )
    from holopet_importer.downloader import AssetDownloader
    from holopet_importer.gui import default_holopet_root
    from holopet_importer.master_data import DEFAULT_RAW_BASE, load_master_data, update_master_from_remote
    from holopet_importer.octo import load_octo_database
    from holopet_importer.steam import LocalOctoCacheIndex, auto_detect_steam_game, validate_game_path

    parser = argparse.ArgumentParser(description="HoloPet Standalone Character Importer CLI")
    parser.add_argument("--cli", action="store_true", help="Run in headless CLI mode")
    parser.add_argument("--holopet", type=Path, default=default_holopet_root(), help="HoloPet root directory")
    parser.add_argument("--game", type=Path, help="hololive Dreams game folder or octocacheevai path")
    parser.add_argument("--master-dir", type=Path, help="Optional local holodori-db-jpn-diff directory")
    parser.add_argument("--update-master", action="store_true", help="Update master data from GitHub before running")
    parser.add_argument("--master-url", default=DEFAULT_RAW_BASE, help="Raw base URL for master data update")
    parser.add_argument("--list", action="store_true", help="List available characters and status")
    parser.add_argument("--import-ids", nargs="+", help="Character 5-digit IDs to import or update")
    parser.add_argument("--uninstall-ids", nargs="+", help="Character 5-digit IDs to uninstall")
    parser.add_argument("--clear-cache", action="store_true", help="Clear downloaded bundle/motion cache")
    args = parser.parse_args(argv)

    holopet_root = args.holopet.resolve()
    cache_root = holopet_root / "importer_cache"

    if args.clear_cache:
        freed = clear_download_cache(cache_root)
        print(f"Cleared cache: {freed} bytes freed")
        if not (args.list or args.import_ids or args.uninstall_ids or args.update_master):
            return 0

    if args.uninstall_ids:
        for cid in args.uninstall_ids:
            uninstall_character(holopet_root, cid)
            print(f"Uninstalled character {cid} (custom/{cid} preserved)")
        if not (args.list or args.import_ids or args.update_master):
            return 0

    if args.update_master:
        master = update_master_from_remote(
            cache_root / "master",
            raw_base_url=args.master_url,
            on_progress=lambda cur, tot, msg: print(f"[{cur}/{tot}] {msg}", flush=True),
        )
    else:
        master = load_master_data(preferred_dir=args.master_dir, cache_dir=cache_root / "master")

    detection = validate_game_path(args.game) if args.game else auto_detect_steam_game()
    if not detection.found or not detection.octocache_path:
        print(f"ERROR: {detection.message}", file=sys.stderr)
        return 1

    octo_db = load_octo_database(detection.octocache_path)
    print(
        f"Manifest rev.{octo_db.revision_id} | bundles={len(octo_db.asset_bundles)} "
        f"| resources={len(octo_db.resources)} | source={detection.octocache_path}",
        flush=True,
    )

    if args.list:
        catalog = discover_catalog(octo_db, master, holopet_root)
        for item in catalog:
            status = f"UPDATE({item.update_reason})" if item.has_update else ("INSTALLED" if item.installed else "NEW")
            print(f"  {item.cid}  {item.name:<18}  outfits={len(item.available_model_assets)}  [{status}]")
        print(f"Total: {len(catalog)} characters")

    if args.import_ids:
        cancel = threading.Event()
        local_index = LocalOctoCacheIndex(detection.game_dir)
        downloader = AssetDownloader(octo_db, cache_root, local_index=local_index, cancel_event=cancel)
        shared_motions = ensure_shared_motions(
            octo_db, downloader, cache_root, cancel, on_status=lambda m: print(m, flush=True)
        )
        for cid in args.import_ids:
            report = import_character(
                cid=cid,
                holopet_root=holopet_root,
                octo_db=octo_db,
                master=master,
                downloader=downloader,
                cache_root=cache_root,
                shared_motions=shared_motions,
                cancel_event=cancel,
                on_log=lambda m: print(m, flush=True),
            )
            print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
        print("Download stats:", json.dumps(downloader.stats, ensure_ascii=False), flush=True)

    return 0


def main() -> int:
    if "--cli" in sys.argv[1:]:
        return _run_cli(sys.argv[1:])
    from holopet_importer.gui import run_gui
    return run_gui()


if __name__ == "__main__":
    raise SystemExit(main())
