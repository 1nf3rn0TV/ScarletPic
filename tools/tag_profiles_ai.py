"""Resumable local WD14 v3 GPU/CPU AI tagger for ScarletPic Ready Profiles.

Reuses ScarletPic's offline SmilingWolf/wd-swinv2-tagger-v3 ONNX model (.models cache)
and DirectML GPU acceleration (scarletpic-dml-venv). For each profile in public/data/profiles.json,
tags its pfp and banner (plus pfp2/banner2 if present; otherwise preview), merges tags by max score
per tag, excludes rating category 9, and outputs public/data/profiles-ai-tags.json.
"""
from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import time

ROOT = Path(__file__).resolve().parent.parent
BANNED_SUBSTRINGS = ("tiktok", "imqualtz", "source-credit", "viewer-source")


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


def target_media_paths(row: dict, media_root: Path | None = None) -> list[Path]:
    targets: list[Path] = []
    for key in ("pfp", "banner", "pfp2", "banner2"):
        p = resolve_media_path(row.get(key), media_root)
        if p is not None:
            targets.append(p)
    if not targets:
        p = resolve_media_path(row.get("preview") or row.get("thumb"), media_root)
        if p is not None:
            targets.append(p)
    return targets


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--model", default="SmilingWolf/wd-swinv2-tagger-v3")
    parser.add_argument("--threshold", type=float, default=0.35)
    parser.add_argument("--character-threshold", type=float, default=0.85)
    parser.add_argument("--threads", type=int, default=min(8, os.cpu_count() or 4))
    parser.add_argument("--batch", type=int, default=4)
    parser.add_argument("--provider", choices=["auto", "cpu", "directml"], default="auto")
    parser.add_argument("--device-id", type=int, default=0)
    parser.add_argument("--offline", action="store_true", help="Use cached model files without network requests")
    parser.add_argument("--input", type=Path, default=ROOT / "public/data/profiles.json")
    parser.add_argument("--output", type=Path, default=ROOT / "public/data/profiles-ai-tags.json")
    parser.add_argument(
        "--media-root",
        type=Path,
        default=None,
        help="Optional external media root (checks <media-root>/<rel>, falls back to public/<rel>)",
    )
    parser.add_argument("--limit", type=int, default=0, help="Process only this many remaining profiles; 0 means all")
    parser.add_argument("--cache", type=Path, default=ROOT / ".models")
    parser.add_argument("--force", action="store_true", help="Re-tag all profiles from scratch")
    args = parser.parse_args()

    if not 0 < args.threshold <= 1 or not 0 < args.character_threshold <= 1:
        parser.error("Thresholds must be greater than 0 and at most 1.")
    if args.batch < 1 or args.threads < 1 or args.limit < 0 or args.device_id < 0:
        parser.error("Batch and threads must be positive; limit and device-id must be non-negative.")

    try:
        import numpy as np
        import onnxruntime as ort
        from huggingface_hub import hf_hub_download
        from PIL import Image, ImageOps
    except ImportError as exc:
        raise SystemExit(f"Missing AI dependency: {exc}")

    profiles_data = json.loads(args.input.read_text(encoding="utf-8"))
    profiles_list = profiles_data.get("profiles", [])
    valid_ids = {row["id"] for row in profiles_list}

    output = args.output
    if output.exists() and not args.force:
        data = json.loads(output.read_text(encoding="utf-8"))
    else:
        data = {"model": None, "profiles": {}}

    if data.get("model") and data["model"] != args.model:
        raise SystemExit("Existing tags came from another model. Use --force to overwrite.")
    parameters = {"threshold": args.threshold, "character_threshold": args.character_threshold}
    if data.get("parameters") and data["parameters"] != parameters:
        raise SystemExit("Thresholds differ from existing tags. Use --force to overwrite.")

    # Prune stale IDs no longer in profiles.json
    existing_map = {pid: tags for pid, tags in data.get("profiles", {}).items() if pid in valid_ids}
    data["profiles"] = existing_map

    pending = [row for row in profiles_list if row["id"] not in existing_map]
    if args.limit:
        pending = pending[: args.limit]
    if not pending:
        data["model"] = args.model
        data["parameters"] = parameters
        data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
        write_json(output, data)
        print(f"All {len(profiles_list)} profiles are already tagged.", flush=True)
        return

    print(f"Preparing {args.model} (offline={args.offline}) for {len(pending)} profiles...", flush=True)
    model_path = hf_hub_download(args.model, "model.onnx", cache_dir=args.cache, local_files_only=args.offline)
    csv_path = hf_hub_download(args.model, "selected_tags.csv", cache_dir=args.cache, local_files_only=args.offline)
    with open(csv_path, encoding="utf-8", newline="") as stream:
        labels = list(csv.DictReader(stream))

    session, provider = create_session(model_path, ort, args.provider, args.threads, args.batch, args.device_id)
    print(f"Inference provider: {provider}; registered: {session.get_providers()}", flush=True)

    input_info = session.get_inputs()[0]
    shape = input_info.shape
    channels_last = shape[-1] == 3
    side = shape[1] if channels_last else shape[2]
    if not isinstance(side, int):
        side = 448
    fixed_batch = shape[0] if isinstance(shape[0], int) else None
    batch_size = fixed_batch or args.batch

    data.update({"model": args.model, "parameters": parameters})
    data.setdefault("profiles", {})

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

    # Build flat work items grouped by profile chunks so checkpoints happen cleanly per profile
    started = time.perf_counter()
    processed_profiles = 0
    processed_images = 0
    chunk_profiles = 32

    try:
        with ThreadPoolExecutor(max_workers=min(4, args.threads)) as pool:
            for p_offset in range(0, len(pending), chunk_profiles):
                p_chunk = pending[p_offset : p_offset + chunk_profiles]
                flat_jobs: list[tuple[str, Path]] = []
                for row in p_chunk:
                    paths = target_media_paths(row, args.media_root)
                    if not paths:
                        print(f"WARNING: No media files found for profile {row['id']}", flush=True)
                        data["profiles"][row["id"]] = []
                        continue
                    for p in paths:
                        flat_jobs.append((row["id"], p))

                merged_by_profile: dict[str, dict[str, tuple[float, str]]] = {
                    row["id"]: {} for row in p_chunk
                }

                for b_offset in range(0, len(flat_jobs), batch_size):
                    batch_jobs = flat_jobs[b_offset : b_offset + batch_size]
                    images = list(pool.map(lambda job: preprocess(job[1]), batch_jobs))
                    if fixed_batch and len(images) < fixed_batch:
                        images.extend([images[-1]] * (fixed_batch - len(images)))
                    tensor = np.stack(images)
                    try:
                        predictions = session.run(None, {input_info.name: tensor})[0]
                    except Exception:
                        if args.provider != "auto" or provider != "directml":
                            raise
                        print("DirectML inference failed; resuming this batch on CPU.", flush=True)
                        session, provider = create_session(model_path, ort, "cpu", args.threads, args.batch, args.device_id)
                        predictions = session.run(None, {input_info.name: tensor})[0]

                    if predictions.shape != (len(images), len(labels)) or not np.isfinite(predictions).all():
                        raise RuntimeError("Model returned invalid prediction shape or non-finite scores.")

                    for (pid, _), probabilities in zip(batch_jobs, predictions):
                        acc = merged_by_profile[pid]
                        for label, probability in zip(labels, probabilities):
                            category = int(label["category"])
                            if category not in (0, 4):
                                continue  # Exclude rating category 9
                            threshold = args.character_threshold if category == 4 else args.threshold
                            prob = float(probability)
                            if prob >= threshold:
                                name = label["name"]
                                if any(b in name.lower() for b in BANNED_SUBSTRINGS):
                                    continue
                                cat_str = "character" if category == 4 else "general"
                                prev = acc.get(name)
                                if prev is None or prob > prev[0]:
                                    acc[name] = (prob, cat_str)
                    processed_images += len(batch_jobs)

                for row in p_chunk:
                    pid = row["id"]
                    acc = merged_by_profile[pid]
                    tags = [
                        {"tag": name, "score": round(score, 4), "category": cat}
                        for name, (score, cat) in acc.items()
                    ]
                    tags.sort(key=lambda item: (-item["score"], item["tag"]))
                    data["profiles"][pid] = tags
                    processed_profiles += 1

                elapsed = max(0.01, time.perf_counter() - started)
                data["runtime"] = {
                    "provider": provider,
                    "processed_profiles": processed_profiles,
                    "processed_images": processed_images,
                    "elapsed_seconds": round(elapsed, 2),
                    "images_per_second": round(processed_images / elapsed, 2),
                    "batch_size": batch_size,
                }
                data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
                write_json(output, data)
                rate = processed_images / elapsed
                print(
                    f"{processed_profiles:,}/{len(pending):,} profiles "
                    f"({processed_images:,} imgs, {rate:.2f} imgs/sec); "
                    f"total {len(data['profiles']):,}/{len(profiles_list):,}",
                    flush=True,
                )
    except BaseException:
        data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
        write_json(output, data)
        raise

    data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
    write_json(output, data)
    print(f"Done. Wrote {len(data['profiles']):,} tagged profiles to {output}", flush=True)


if __name__ == "__main__":
    main()
