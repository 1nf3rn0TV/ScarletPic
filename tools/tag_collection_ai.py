"""Resumable local WD14 v3 DirectML GPU/CPU AI tagger for ScarletPic collections.

Supports incremental WD14 v3 tagging (SmilingWolf/wd-swinv2-tagger-v3) for:
  - matching:   public/data/matching.json   -> public/data/matching-ai-tags.json   (items: {id: [...]})
  - banners:    public/data/banners.json    -> public/data/banners-ai-tags.json    (items: {id: [...]})
  - wallpapers: public/data/wallpapers.json -> public/data/wallpapers-ai-tags.json (items: {id: [...]})
  - pfps:       public/data/catalogue.json  -> public/data/ai-tags.json            (images: {id: [...]})

Reads media from --media-root (<media-root>/<rel>) when provided, falling back to
public/<rel>. Supports animated GIF PFPs/banners via row["image"] / row["ext"],
read-only --existing-shards skip sets, and automatic sharded output via
--shard-prefix + --max-items-per-shard so no JSON file exceeds Cloudflare Pages'
25 MiB per-file limit.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
import ctypes
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
import time

ROOT = Path(__file__).resolve().parent.parent
BANNED_SUBSTRINGS = ("tiktok", "imqualtz", "source-credit", "viewer-source")

COLLECTION_DEFAULTS = {
    "matching": {
        "input": ROOT / "public/data/matching.json",
        "output": ROOT / "public/data/matching-ai-tags.json",
        "input_list_key": "items",
        "output_map_key": "items",
    },
    "banners": {
        "input": ROOT / "public/data/banners.json",
        "output": ROOT / "public/data/banners-ai-tags.json",
        "input_list_key": "items",
        "output_map_key": "items",
    },
    "wallpapers": {
        "input": ROOT / "public/data/wallpapers.json",
        "output": ROOT / "public/data/wallpapers-ai-tags.json",
        "input_list_key": "items",
        "output_map_key": "items",
    },
    "pfps": {
        "input": ROOT / "public/data/catalogue.json",
        "output": ROOT / "public/data/ai-tags.json",
        "input_list_key": "images",
        "output_map_key": "images",
    },
}


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    temporary.replace(path)


def create_session(model_path, ort, provider="auto", threads=8, batch=4, device_id=0):
    available = ort.get_available_providers()
    use_dml = provider != "cpu" and "DmlExecutionProvider" in available
    if provider == "directml" and not use_dml:
        raise RuntimeError("DirectML is unavailable. Use scarletpic-dml-venv.")
    options = ort.SessionOptions()
    options.intra_op_num_threads = threads
    options.inter_op_num_threads = 1
    options.log_severity_level = 3
    if use_dml:
        options.enable_mem_pattern = False
        options.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        options.add_free_dimension_override_by_name("batch_size", batch)
        providers = [("DmlExecutionProvider", {"device_id": device_id}), "CPUExecutionProvider"]
    else:
        providers = ["CPUExecutionProvider"]
    try:
        session = ort.InferenceSession(str(model_path), sess_options=options, providers=providers)
        if use_dml and "DmlExecutionProvider" not in session.get_providers():
            raise RuntimeError("DirectML session initialization fell back to CPU.")
        session.disable_fallback()
        return session, "directml" if use_dml else "cpu"
    except Exception:
        if provider != "auto" or not use_dml:
            raise
        print("DirectML initialization failed; using CPU.", flush=True)
        return create_session(model_path, ort, "cpu", threads, batch, device_id)


def resolve_media_path(rel: str | None, media_root: Path | None = None) -> Path | None:
    if not rel:
        return None
    if media_root is not None:
        candidate = media_root / rel
        if candidate.is_file():
            return candidate
    fallback = (ROOT / "public") / rel
    if fallback.is_file():
        return fallback
    return None


def target_media_paths(collection: str, row: dict, media_root: Path | None = None) -> list[Path]:
    targets: list[Path] = []
    if collection == "matching":
        for key in ("image1", "image2"):
            p = resolve_media_path(row.get(key), media_root)
            if p is not None:
                targets.append(p)
        if not targets:
            for key in ("thumb1", "thumb2"):
                p = resolve_media_path(row.get(key), media_root)
                if p is not None:
                    targets.append(p)
    elif collection in ("wallpapers", "banners"):
        p = resolve_media_path(row.get("image"), media_root)
        if p is not None:
            targets.append(p)
        else:
            p = resolve_media_path(row.get("thumb"), media_root)
            if p is not None:
                targets.append(p)
    elif collection == "pfps":
        rel = row.get("image") or f"media/images/{row['id']}.{row.get('ext') or 'webp'}"
        p = resolve_media_path(rel, media_root)
        if p is not None:
            targets.append(p)
    else:
        raise ValueError(f"Unsupported collection: {collection}")
    return targets


def discover_shards(prefix: Path) -> list[tuple[int, Path]]:
    pattern = re.compile(rf"^{re.escape(prefix.name)}-(\d+)\.json$")
    found: list[tuple[int, Path]] = []
    if prefix.parent.is_dir():
        for entry in prefix.parent.iterdir():
            if not entry.is_file():
                continue
            m = pattern.match(entry.name)
            if m:
                found.append((int(m.group(1)), entry))
    found.sort(key=lambda item: item[0])
    return found


def apply_low_priority() -> bool:
    if os.name != "nt":
        return False
    try:
        kernel32 = ctypes.windll.kernel32
        kernel32.GetCurrentProcess.restype = ctypes.c_void_p
        kernel32.SetPriorityClass.argtypes = [ctypes.c_void_p, ctypes.c_uint32]
        kernel32.SetPriorityClass.restype = ctypes.c_int
        return bool(kernel32.SetPriorityClass(kernel32.GetCurrentProcess(), 0x00004000))
    except Exception:
        return False


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--collection", required=True, choices=sorted(COLLECTION_DEFAULTS.keys()))
    parser.add_argument("--model", default="SmilingWolf/wd-swinv2-tagger-v3")
    parser.add_argument("--threshold", type=float, default=0.35)
    parser.add_argument("--character-threshold", type=float, default=0.85)
    parser.add_argument("--threads", type=int, default=min(8, os.cpu_count() or 4))
    parser.add_argument("--batch", type=int, default=4)
    parser.add_argument("--provider", choices=["auto", "cpu", "directml"], default="auto")
    parser.add_argument("--device-id", type=int, default=0)
    parser.add_argument(
        "--duty-cycle",
        type=float,
        default=1.0,
        help="Target GPU active duty cycle in (0, 1] (e.g. 0.18 sleeps between batches to keep GPU <=20%%)",
    )
    parser.add_argument(
        "--low-priority",
        action="store_true",
        help="Run at Windows BELOW_NORMAL_PRIORITY_CLASS and cap CPU threads to 2",
    )
    parser.add_argument("--offline", action="store_true", help="Use cached model files without network requests")
    parser.add_argument("--input", type=Path, default=None, help="Override input dataset JSON path")
    parser.add_argument("--output", type=Path, default=None, help="Override single output AI tags JSON path")
    parser.add_argument(
        "--existing-shards",
        type=Path,
        nargs="*",
        default=[],
        help="Read-only existing AI tag JSON files whose tagged IDs should be skipped without modifying them",
    )
    parser.add_argument(
        "--shard-prefix",
        type=Path,
        default=None,
        help="Write sharded output files <prefix>-1.json, <prefix>-2.json, ... instead of a single --output file",
    )
    parser.add_argument(
        "--max-items-per-shard",
        type=int,
        default=10500,
        help="Max tagged items per shard when --shard-prefix is set (default: 10500)",
    )
    parser.add_argument(
        "--media-root",
        type=Path,
        default=None,
        help="Optional external media root (checks <media-root>/<rel>, falls back to public/<rel>)",
    )
    parser.add_argument("--chunk-size", type=int, default=32, help="Checkpoint interval in items (default: 32)")
    parser.add_argument("--limit", type=int, default=0, help="Process only this many remaining items; 0 means all")
    parser.add_argument("--cache", type=Path, default=ROOT / ".models")
    parser.add_argument("--force", action="store_true", help="Re-tag all items from scratch")
    args = parser.parse_args()

    if not 0 < args.threshold <= 1 or not 0 < args.character_threshold <= 1:
        parser.error("Thresholds must be greater than 0 and at most 1.")
    if not 0 < args.duty_cycle <= 1.0:
        parser.error("--duty-cycle must be in (0, 1].")
    if (
        args.batch < 1
        or args.threads < 1
        or args.limit < 0
        or args.device_id < 0
        or args.chunk_size < 1
        or args.max_items_per_shard < 1
    ):
        parser.error("Batch, threads, chunk-size, and max-items-per-shard must be positive.")

    throttled = args.low_priority or args.duty_cycle < 1.0
    effective_threads = min(args.threads, 2) if throttled else args.threads
    low_prio_ok = apply_low_priority() if throttled else False

    try:
        import numpy as np
        import onnxruntime as ort
        from huggingface_hub import hf_hub_download
        from PIL import Image, ImageOps
    except ImportError as exc:
        raise SystemExit(f"Missing AI dependency: {exc}")

    spec = COLLECTION_DEFAULTS[args.collection]
    input_path = args.input or spec["input"]
    output_path = args.output or spec["output"]
    input_list_key = spec["input_list_key"]
    output_map_key = spec["output_map_key"]
    parameters = {"threshold": args.threshold, "character_threshold": args.character_threshold}

    dataset = json.loads(input_path.read_text(encoding="utf-8"))
    items_list = dataset.get(input_list_key, [])
    valid_ids = {row["id"] for row in items_list}

    # Read-only skip IDs from existing shards (e.g. intact ai-tags.json)
    skip_ids: set[str] = set()
    for shard_file in args.existing_shards:
        if shard_file.is_file():
            shard_obj = json.loads(shard_file.read_text(encoding="utf-8"))
            if shard_obj.get("model") and shard_obj["model"] != args.model:
                raise SystemExit(f"Existing shard {shard_file} used another model: {shard_obj['model']}")
            if shard_obj.get("parameters") and shard_obj["parameters"] != parameters:
                raise SystemExit(f"Existing shard {shard_file} used different parameters.")
            skip_ids.update(shard_obj.get(output_map_key, {}).keys())

    sharded_mode = args.shard_prefix is not None
    existing_tagged_ids: set[str] = set(skip_ids)

    if sharded_mode:
        discovered = [] if args.force else discover_shards(args.shard_prefix)
        active_shard_idx = 1
        active_path = args.shard_prefix.parent / f"{args.shard_prefix.name}-1.json"
        active_data: dict = {"model": args.model, "parameters": parameters, output_map_key: {}}

        for s_idx, s_path in discovered:
            s_data = json.loads(s_path.read_text(encoding="utf-8"))
            if s_data.get("model") and s_data["model"] != args.model:
                raise SystemExit(f"Shard {s_path} came from another model. Use --force to overwrite.")
            if s_data.get("parameters") and s_data["parameters"] != parameters:
                raise SystemExit(f"Shard {s_path} has different thresholds. Use --force to overwrite.")
            raw_map = s_data.get(output_map_key, {})
            pruned = {iid: tags for iid, tags in raw_map.items() if iid in valid_ids and iid not in skip_ids}
            if len(pruned) != len(raw_map):
                s_data[output_map_key] = pruned
                s_data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
                write_json(s_path, s_data)
            existing_tagged_ids.update(pruned.keys())
            active_shard_idx = s_idx
            active_path = s_path
            active_data = s_data
            active_data[output_map_key] = pruned

        if discovered and len(active_data[output_map_key]) >= args.max_items_per_shard:
            active_shard_idx += 1
            active_path = args.shard_prefix.parent / f"{args.shard_prefix.name}-{active_shard_idx}.json"
            active_data = {"model": args.model, "parameters": parameters, output_map_key: {}}
    else:
        if output_path.exists() and not args.force:
            active_data = json.loads(output_path.read_text(encoding="utf-8"))
        else:
            active_data = {"model": None, output_map_key: {}}
        if active_data.get("model") and active_data["model"] != args.model:
            raise SystemExit("Existing tags came from another model. Use --force to overwrite.")
        if active_data.get("parameters") and active_data["parameters"] != parameters:
            raise SystemExit("Thresholds differ from existing tags. Use --force to overwrite.")
        pruned = {
            iid: tags
            for iid, tags in active_data.get(output_map_key, {}).items()
            if iid in valid_ids and iid not in skip_ids
        }
        active_data[output_map_key] = pruned
        existing_tagged_ids.update(pruned.keys())
        active_path = output_path
        active_shard_idx = 0

    pending = [row for row in items_list if row["id"] not in existing_tagged_ids]
    if args.limit:
        pending = pending[: args.limit]
    if not pending:
        if not sharded_mode:
            active_data["model"] = args.model
            active_data["parameters"] = parameters
            active_data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
            write_json(active_path, active_data)
        print(f"[{args.collection}] All {len(items_list):,} items are already tagged.", flush=True)
        return

    print(
        f"[{args.collection}] Preparing {args.model} (offline={args.offline}, batch={args.batch}, "
        f"duty_cycle={args.duty_cycle:.2f}, threads={effective_threads}, low_priority={low_prio_ok}) "
        f"for {len(pending):,} pending items (already_tagged={len(existing_tagged_ids):,})...",
        flush=True,
    )
    model_path = hf_hub_download(args.model, "model.onnx", cache_dir=args.cache, local_files_only=args.offline)
    csv_path = hf_hub_download(args.model, "selected_tags.csv", cache_dir=args.cache, local_files_only=args.offline)
    with open(csv_path, encoding="utf-8", newline="") as stream:
        labels = list(csv.DictReader(stream))

    label_names = [row["name"] for row in labels]
    label_cats = np.array([int(row["category"]) for row in labels], dtype=np.int32)
    banned_mask = np.array(
        [any(b in name.lower() for b in BANNED_SUBSTRINGS) for name in label_names],
        dtype=bool,
    )
    general_mask = (label_cats == 0) & (~banned_mask)
    char_mask = (label_cats == 4) & (~banned_mask)

    session, provider = create_session(model_path, ort, args.provider, effective_threads, args.batch, args.device_id)
    print(f"[{args.collection}] Inference provider: {provider}; registered: {session.get_providers()}", flush=True)

    input_info = session.get_inputs()[0]
    shape = input_info.shape
    channels_last = shape[-1] == 3
    side = shape[1] if channels_last else shape[2]
    if not isinstance(side, int):
        side = 448
    fixed_batch = shape[0] if isinstance(shape[0], int) else None
    batch_size = fixed_batch or args.batch

    active_data.update({"model": args.model, "parameters": parameters})
    active_data.setdefault(output_map_key, {})

    def preprocess(path: Path):
        with Image.open(path) as source:
            try:
                source.seek(0)
            except Exception:
                pass
            image = ImageOps.exif_transpose(source).convert("RGB")
            square = Image.new("RGB", (max(image.size), max(image.size)), "white")
            square.paste(image, ((square.width - image.width) // 2, (square.height - image.height) // 2))
            square = square.resize((side, side), Image.Resampling.BICUBIC)
            array = np.asarray(square, dtype=np.float32)[:, :, ::-1].copy()
            return array if channels_last else array.transpose(2, 0, 1)

    started = time.perf_counter()
    processed_items = 0
    processed_images = 0
    processed_batches = 0
    gpu_busy_seconds = 0.0
    missing_media_items = 0
    chunk_items = args.chunk_size
    written_shards: list[Path] = []
    pool_workers = min(2, effective_threads) if throttled else min(8, effective_threads)

    try:
        with ThreadPoolExecutor(max_workers=pool_workers) as pool:
            offset = 0
            while offset < len(pending):
                if sharded_mode:
                    room = args.max_items_per_shard - len(active_data[output_map_key])
                    if room <= 0:
                        active_shard_idx += 1
                        active_path = args.shard_prefix.parent / f"{args.shard_prefix.name}-{active_shard_idx}.json"
                        active_data = {"model": args.model, "parameters": parameters, output_map_key: {}}
                        room = args.max_items_per_shard
                    take = min(chunk_items, room)
                else:
                    take = chunk_items

                chunk = pending[offset : offset + take]
                offset += len(chunk)

                flat_jobs: list[tuple[str, Path]] = []
                for row in chunk:
                    paths = target_media_paths(args.collection, row, args.media_root)
                    if not paths:
                        missing_media_items += 1
                        print(f"[{args.collection}] WARNING: No media files found for {row['id']}", flush=True)
                        continue
                    for p in paths:
                        flat_jobs.append((row["id"], p))

                merged_by_item: dict[str, dict[str, tuple[float, str]]] = {row["id"]: {} for row in chunk}
                batches = [flat_jobs[i : i + batch_size] for i in range(0, len(flat_jobs), batch_size)]

                next_futs = [pool.submit(preprocess, job[1]) for job in batches[0]] if batches else None
                for b_idx, batch_jobs in enumerate(batches):
                    images = [f.result() for f in next_futs]
                    if b_idx + 1 < len(batches):
                        next_futs = [pool.submit(preprocess, job[1]) for job in batches[b_idx + 1]]
                    else:
                        next_futs = None

                    if fixed_batch and len(images) < fixed_batch:
                        images.extend([images[-1]] * (fixed_batch - len(images)))
                    tensor = np.stack(images)
                    t_run = time.perf_counter()
                    try:
                        predictions = session.run(None, {input_info.name: tensor})[0]
                    except Exception:
                        if args.provider != "auto" or provider != "directml":
                            raise
                        print(f"[{args.collection}] DirectML inference failed; resuming this batch on CPU.", flush=True)
                        session, provider = create_session(
                            model_path, ort, "cpu", effective_threads, args.batch, args.device_id
                        )
                        t_run = time.perf_counter()
                        predictions = session.run(None, {input_info.name: tensor})[0]
                    dt_run = time.perf_counter() - t_run
                    gpu_busy_seconds += dt_run
                    processed_batches += 1

                    if predictions.shape != (len(images), len(labels)) or not np.isfinite(predictions).all():
                        raise RuntimeError("Model returned invalid prediction shape or non-finite scores.")

                    for (item_id, _), probabilities in zip(batch_jobs, predictions):
                        acc = merged_by_item[item_id]
                        probs64 = probabilities.astype(np.float64, copy=False)
                        hit_mask = (general_mask & (probs64 >= args.threshold)) | (
                            char_mask & (probs64 >= args.character_threshold)
                        )
                        for idx in np.flatnonzero(hit_mask):
                            idx_int = int(idx)
                            prob = float(probabilities[idx_int])
                            name = label_names[idx_int]
                            cat_str = "character" if label_cats[idx_int] == 4 else "general"
                            prev = acc.get(name)
                            if prev is None or prob > prev[0]:
                                acc[name] = (prob, cat_str)
                    processed_images += len(batch_jobs)

                    if args.duty_cycle < 1.0:
                        sleep_s = dt_run * (1.0 / args.duty_cycle - 1.0)
                        if sleep_s > 0:
                            time.sleep(sleep_s)

                for row in chunk:
                    item_id = row["id"]
                    acc = merged_by_item[item_id]
                    tags = [
                        {"tag": name, "score": round(score, 4), "category": cat}
                        for name, (score, cat) in acc.items()
                    ]
                    tags.sort(key=lambda item: (-item["score"], item["tag"]))
                    active_data[output_map_key][item_id] = tags
                    processed_items += 1

                elapsed = max(0.01, time.perf_counter() - started)
                actual_duty = min(1.0, gpu_busy_seconds / elapsed)
                avg_burst_ms = (gpu_busy_seconds / max(1, processed_batches)) * 1000.0
                active_data["runtime"] = {
                    "provider": provider,
                    "processed_items": processed_items,
                    "processed_images": processed_images,
                    "elapsed_seconds": round(elapsed, 2),
                    "images_per_second": round(processed_images / elapsed, 2),
                    "batch_size": batch_size,
                    "duty_cycle_target": args.duty_cycle,
                    "duty_cycle_actual": round(actual_duty, 3),
                    "avg_burst_ms": round(avg_burst_ms, 1),
                    "low_priority": low_prio_ok,
                }
                active_data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
                write_json(active_path, active_data)
                if active_path not in written_shards:
                    written_shards.append(active_path)

                rate = processed_images / elapsed
                eta_min = ((len(pending) - processed_items) / max(1e-6, processed_items / elapsed)) / 60.0
                total_done = len(existing_tagged_ids) + processed_items
                shard_note = f" [{active_path.name}: {len(active_data[output_map_key]):,}]" if sharded_mode else ""
                duty_note = (
                    f", gpu~{actual_duty * 100:.1f}%/{avg_burst_ms:.0f}ms"
                    if args.duty_cycle < 1.0
                    else ""
                )
                print(
                    f"[{args.collection}] {processed_items:,}/{len(pending):,} items "
                    f"({processed_images:,} imgs, {rate:.2f} imgs/sec{duty_note}, ~{eta_min:.1f} min left); "
                    f"total {total_done:,}/{len(items_list):,}{shard_note}",
                    flush=True,
                )
    except BaseException:
        active_data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
        write_json(active_path, active_data)
        raise

    active_data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
    write_json(active_path, active_data)
    out_desc = ", ".join(p.name for p in written_shards) if sharded_mode else str(active_path)
    print(
        f"[{args.collection}] Done. Processed {processed_items:,} items ({processed_images:,} imgs) -> {out_desc} "
        f"(missing_media_items={missing_media_items})",
        flush=True,
    )


if __name__ == "__main__":
    main()
