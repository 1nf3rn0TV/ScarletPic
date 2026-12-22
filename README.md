# ScarletPic

**Live site:** [https://lucidity.lat](https://lucidity.lat) · **Ready Profiles:** [https://lucidity.lat/?view=profiles](https://lucidity.lat/?view=profiles)

ScarletPic is a fast, buildless static web app with dark crimson glass styling that combines two curated collections in one interface:

- **Explore** — **8,213** curated WebP images across **12** color groups, **3** palette classes, **398** grouped photo posts, and **105,299** WD14 v3 AI tag predictions.
- **Ready Profiles** — **1,439** Discord profile themes (**1,433** downloadable Full Kits — **99.6%**, including **305** paired couple kits and **438** animated GIF kits — plus **3** partial kits and **3** preview-only entries) curated from `t.me/yudzuruhub`, `t.me/ketaksetamin`, and `t.me/dscrdprfl`, with **40,801** WD14 v3 AI tag predictions.

> Looking for deep technical architecture, exact JSON schemas, CI/validation invariants, or AI-session handoff notes? See **[CONTEXT.md](./CONTEXT.md)**.

## Table of Contents

- [Highlights](#highlights)
- [Collection Overview](#collection-overview)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Repository Layout](#repository-layout)
- [Run Locally](#run-locally)
- [Build & Validation](#build--validation)
- [Deploy to Netlify](#deploy-to-netlify)
- [Adding & Updating Ready Profiles](#adding--updating-ready-profiles)
  - [1. Prepare & Ingest Profile Media](#1-prepare--ingest-profile-media)
  - [2. Run Local WD14 v3 GPU / CPU AI Tagging](#2-run-local-wd14-v3-gpu--cpu-ai-tagging)
  - [3. Upgrading Comment-Gated Telegram Posts to Full Kits (Telethon)](#3-upgrading-comment-gated-telegram-posts-to-full-kits-telethon)
  - [4. Media Budget & WebP / GIF Optimization](#4-media-budget--webp--gif-optimization)
- [Privacy & Rights](#privacy--rights)

## Highlights

- **Interactive Live Discord Nitro Profile Card** — Inspect any Ready Profile in **Live Card**, **Mockup**, or **Side by Side** mode (desktop `>= 1020px`), with a **Partner 1 / Partner 2** switcher on paired couple kits.
- **Live Nitro Theme Color Controls** — Copy Primary, Accent, or both `#RRGGBB` hex values in one click, or live-tweak the profile gradient directly on the card with native color pickers, **Swap**, and **Reset**.
- **Discord-Ready Downloads** — Full Kits download as lossless **PNG** via client-side `<canvas>` WebP→PNG conversion (single asset or one-click PFP + Banner / Partner 1 & 2 kit), while animated assets download directly as **GIF** so Discord preserves animation.
- **WD14 v3 GPU AI Tagging (`SmilingWolf/wd-swinv2-tagger-v3`)** — 100% AI tag coverage across both all **8,213** Explore images and all **1,439** Ready Profiles, generated locally via ONNX Runtime (Windows DirectML GPU or CPU) with zero cloud uploads.
- **Multi-Facet Sidebar Filters & Search**:
  - **Explore:** 12 Color buckets, Palette (`Multicolor`, `Limited palette`, `Monochrome`), searchable Tag picker, Order (`Discover`, `Newest first`, `Oldest first`, `Light to dark`, `Dark to light`, `Name`), density toggle (`Comfortable` / `Compact`), Surprise Me shuffle, and `48` / `96` / `192` per page.
  - **Ready Profiles:** 12 Color buckets, searchable AI + style Tag picker, Kit Status (`Full Kit` / `Preview Only`), Channel (`Yudzuru`, `God Profile`, `Discord Profile`), Order (`Featured`, `Newest first`, `Random`, `Name`), and multi-word AND search across tags, `#hex` codes, characters, channels, and profile numbers.
- **Saved Collection & Backups** — Save both **Images** and **Ready Profiles** locally in `localStorage` (`scarletpic-collection-v1`), browse them with the Saved tab switcher, add personal image tags, and export/import JSON backups (or custom AI tag files) from **Tags & tools**.
- **Buildless, CSP-Hardened Static Frontend** — Native HTML5, CSS3, and ES Modules with zero npm runtime dependencies, strict Content Security Policy (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`), self-hosted `Panchang` & `Pilcrow Rounded` fonts, Tabler SVG sprite, Lenis smooth scroll, low-power WebGL shader background, virtualized card grid, and a 4-concurrent viewport `IntersectionObserver` thumbnail loader.

## Collection Overview

### Explore Gallery

| Metric | Value |
| --- | --- |
| Total images | **8,213** WebP images (`media/images/` + `media/thumbs/`) |
| Color groups / Palettes | **12** color buckets · **3** palettes (`5,386` limited, `1,605` monochrome, `1,222` multicolor) |
| Default pagination | **86** pages at `96` images/page (also supports `48` and `192`) |
| WD14 v3 AI predictions | **105,299** tags across **8,213 / 8,213** images (**2,693** distinct tags) |

### Ready Profiles

| Source Channel | Display Label | Total | Full Kits | Paired Kits (`pfp2`) | Animated GIF Kits | Preview / Partial |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| [`t.me/yudzuruhub`](https://t.me/yudzuruhub) | Yudzuru | 277 | 275 | 13 | 0 | 2 preview-only |
| [`t.me/ketaksetamin`](https://t.me/ketaksetamin) | God Profile | 896 | 892 | 206 | 213 | 1 preview-only + 3 partial |
| [`t.me/dscrdprfl`](https://t.me/dscrdprfl) | Discord Profile | 266 | 266 | 86 | 225 | 0 |
| **Total** | **3 channels** | **1,439** | **1,433** | **305** | **438** | **3 preview-only + 3 partial** |

- **AI coverage:** **1,439 / 1,439** Ready Profiles tagged (**40,801** predictions, **2,348** distinct tags, **88** distinct character tags).
- **Style flags:** **440** animated-tagged profiles (**438** live downloadable animated `.gif` Full Kits) and **316** matching-tagged profiles (**305** paired multi-asset kits).

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `/` | Focus the search bar (when no modal is open) |
| `Left` / `Right` | Previous / next image or Ready Profile inside the viewer modal |
| `S` | Save or unsave the currently open image or Ready Profile |
| `Escape` | Close an open filter dropdown or modal dialog |

## Repository Layout

```text
.
├── CONTEXT.md                        Deep technical & AI-session handoff guide
├── README.md                         Project overview & contributor guide
├── netlify.toml                      Netlify build config, CSP, and cache headers
├── package.json                      Build & check scripts (zero npm dependencies)
├── site.config.json                  Optional fallback production origin
├── verification.json                 Recorded verification metadata
├── licenses/                         Third-party font & library notices
├── public/                           Static publish directory
│   ├── index.html                    App shell, image viewer & Ready Profile viewer
│   ├── 404.html                      Custom missing-page view
│   ├── _headers                      Netlify folder-deploy CSP & cache headers
│   ├── robots.txt                    Generated crawler rules & sitemap link
│   ├── rules.txt                     Advisory usage & polite-crawling notice
│   ├── sitemap.xml                   Generated paginated image sitemap
│   ├── assets/
│   │   ├── app.js                    Core state, routing, virtual grid & loaders
│   │   ├── gallery_logic.js          Pure filter, hash, tag & pagination helpers
│   │   ├── profiles_ui.js            Ready Profiles logic, card/modal UI & PNG/GIF export
│   │   ├── style.css                 Dark crimson glass theme & responsive styles
│   │   ├── icons.svg                 Self-hosted Tabler SVG icon sprite
│   │   ├── favicon.svg               Site icon
│   │   ├── fonts/                    Self-hosted Panchang & Pilcrow Rounded WOFF2
│   │   └── vendor/lenis.min.js       Smooth wheel scrolling
│   ├── data/
│   │   ├── catalogue.json            8,213 Explore images & color/palette metadata
│   │   ├── ai-tags.json              WD14 v3 AI tags for Explore images
│   │   ├── profiles.json             1,439 Ready Profiles & Nitro color metadata
│   │   └── profiles-ai-tags.json     WD14 v3 AI tags for Ready Profiles
│   └── media/
│       ├── thumbs/                   8,213 square 320px Explore thumbnails (.webp)
│       ├── images/                   8,213 full Explore viewer images (.webp)
│       └── profiles/                 6,073 Ready Profiles assets (5,200 .webp + 873 .gif)
└── tools/
    ├── build-site.mjs                Canonical tags, robots.txt & sitemap.xml generator
    ├── check-site.mjs                Dependency-free integrity & unit validation suite
    ├── ingest_profiles.py            3-channel Ready Profiles optimizer & JSON builder
    ├── tag_ai.py                     Resumable local WD14 v3 tagger for Explore images
    ├── tag_profiles_ai.py            Resumable local WD14 v3 tagger for Ready Profiles
    ├── requirements-ai.txt           CPU ONNX Runtime Python dependencies
    └── requirements-ai-directml.txt  Windows DirectML GPU Python dependencies
```

## Run Locally

No npm packages need to be installed. Serve `public/` over any local HTTP server (opening `public/index.html` directly via `file://` will fail due to ES modules and `fetch()`):

```sh
python -m http.server 8000 --directory public
```

Then open:
- Explore gallery: `http://localhost:8000`
- Ready Profiles: `http://localhost:8000/?view=profiles`
- Saved collection: `http://localhost:8000/?view=saved`

## Build & Validation

Requires **Node.js 20+** (tested on Node 24):

```sh
# Generate robots.txt, sitemap.xml, and canonical metadata
npm run build

# Run full dependency-free validation suite
npm run check

# Enforce 100% AI tag coverage on all Explore images (recommended before commits)
node tools/check-site.mjs --require-complete-ai
```

To build with an explicit origin locally:

```sh
node tools/build-site.mjs --site-url https://lucidity.lat
```

## Deploy to Netlify

The repository is configured for zero-dependency Netlify auto-deploys via `netlify.toml`:

| Setting | Value |
| --- | --- |
| Build command | `node tools/build-site.mjs` |
| Publish directory | `public` |
| Asset processing | `skip_processing = true` |

`tools/build-site.mjs` populates `robots.txt`, `sitemap.xml` (all 86 paginated image pages), and `<link rel="canonical">` / `og:url` using `SITE_URL`, Netlify's `URL`, or `site.config.json`. Both `netlify.toml` and `public/_headers` carry identical security headers and `Cache-Control` policies.

## Adding & Updating Ready Profiles

### 1. Prepare & Ingest Profile Media

`tools/ingest_profiles.py` reads scraped channel index files (`yudzuruhub/index.json`, `ketaksetamin/index.json`, and root `index.json` for `dscrdprfl`) from a dump folder, normalizes tags (including Russian→English translation), classifies ScarletPic color buckets & palettes, extracts harmonious Nitro gradient hex pairs when captions omit them, optimizes media into `public/media/profiles/<channel>/`, and writes `public/data/profiles.json`.

Requires Python 3.10+, `Pillow`, `numpy`, and `ffmpeg` on `PATH` (for video preview frame extraction and animated GIF conversion):

```sh
python tools/ingest_profiles.py \
  --dump-root <dump-root> \
  --sources yudzuruhub,ketaksetamin,dscrdprfl \
  --reuse-existing \
  --max-mb 500.0 \
  --workers 8
```

Key flags:
- `--dump-root <path>` — Directory containing scraped Telegram channel folders and `index.json` files.
- `--sources <csv>` — Comma-separated subset of `yudzuruhub,ketaksetamin,dscrdprfl`.
- `--max-mb <float>` — Total size ceiling (in MiB) for `public/media/profiles/` (default `500.0`).
- `--reuse-existing` — Preserve already-encoded WebP/GIF files on disk (pruning orphans at the end) to avoid unnecessary Git blob churn.
- `--no-clean` — Keep existing files in `public/media/profiles/` instead of wiping before ingest.

### 2. Run Local WD14 v3 GPU / CPU AI Tagging

Both `tools/tag_ai.py` (Explore images) and `tools/tag_profiles_ai.py` (Ready Profiles) run local ONNX inference using [`SmilingWolf/wd-swinv2-tagger-v3`](https://huggingface.co/SmilingWolf/wd-swinv2-tagger-v3), caching model weights in `.models/` (gitignored) and checkpointing every 32 items so runs can be interrupted and resumed cleanly.

**Important:** Never install `onnxruntime` and `onnxruntime-directml` in the same virtual environment — they share the `onnxruntime` Python package namespace.

#### Windows GPU (DirectML — AMD / Intel / NVIDIA)

```powershell
python -m venv <dml-venv>
<dml-venv>\Scripts\python.exe -m pip install -r tools/requirements-ai-directml.txt

# Incrementally tag new Ready Profiles (uses cached .models/ if --offline is passed)
<dml-venv>\Scripts\python.exe tools/tag_profiles_ai.py --provider auto --batch 4

# Or tag newly added Explore images
<dml-venv>\Scripts\python.exe tools/tag_ai.py --provider auto --batch 4
```

#### CPU Fallback (Linux / macOS / Windows)

```sh
python -m venv <cpu-venv>
<cpu-venv>/bin/python -m pip install -r tools/requirements-ai.txt

<cpu-venv>/bin/python tools/tag_profiles_ai.py --provider cpu --batch 4
<cpu-venv>/bin/python tools/tag_ai.py --provider cpu --batch 4
```

Useful flags on `tools/tag_profiles_ai.py`:
- `--offline` — Use already-cached `.models/` files without contacting Hugging Face.
- `--limit <N>` — Test on the first `N` untagged profiles.
- `--force` — Rebuild `public/data/profiles-ai-tags.json` from scratch (otherwise only newly added profile IDs are inferred and stale IDs are pruned automatically).
- `--threshold 0.35 --character-threshold 0.85` — Default general & character score thresholds (rating category `9` is always excluded).

After ingesting and tagging, always verify before committing:

```sh
npm run build
node tools/check-site.mjs --require-complete-ai
```

### 3. Upgrading Comment-Gated Telegram Posts to Full Kits (Telethon)

Public Telegram web previews expose full PFP + Banner albums for `t.me/yudzuruhub` (275/277 posts) and early `t.me/ketaksetamin` (`#1..#176`, 170 Full Kits), but Telegram's public web widget never exposes CDN download URLs for **Document attachments** inside post discussion threads (`t.me/dscrdprfl`, `t.me/ketaksetamin` `#177..#810`, `t.me/yudzuruhub` `#246`/`#247`) or web-hidden recent posts (`t.me/ketaksetamin` `#811+`).

To upgrade those preview-only posts to Full Kits locally:

1. Obtain personal Telegram API credentials (`<your-api-id>` and `<your-api-hash>`) from [my.telegram.org](https://my.telegram.org) — **never commit credentials or `.session` files to Git**.
2. Authenticate a local Telethon downloader in your scratch/dump workspace to fetch the linked discussion-group document replies (`pfp`, `banner`, and optional `pfp2`/`banner2`) and update the channel's `index.json` (`asset_paths` / `assets`).
3. Re-run `tools/ingest_profiles.py --dump-root <dump-root>` to encode the newly downloaded Full Kits into `public/media/profiles/` and regenerate `public/data/profiles.json`.
4. Run `tools/tag_profiles_ai.py --force --offline --provider auto --batch 4` (or delete the upgraded profile IDs from `profiles-ai-tags.json` so they re-tag against the actual PFP + Banner instead of the preview card).
5. Run `npm run build` and `node tools/check-site.mjs --require-complete-ai`.

### 4. Media Budget & WebP / GIF Optimization

All media is committed directly to Git (no Git LFS). `tools/ingest_profiles.py` enforces compact Discord-ready encoding automatically while supporting `--reuse-existing` so unchanged assets do not duplicate Git blobs:

- **Dimensions:** `thumb` `320×320` center-crop WebP · `preview` max `640px` WebP · `pfp`/`pfp2` max `512px` WebP (or `240px` GIF `<= 280 KB`) · `banner`/`banner2` max `960px` WebP (or `420px` GIF `<= 380 KB`, `ffmpeg` Lanczos + `palettegen=stats_mode=diff` + `bayer_scale=5:diff_mode=rectangle` + `-gifflags +transdiff`).
- **Quality tiers:** Defaults to WebP `q72/78/82/82` (`thumb`/`preview`/`pfp`/`banner`) and automatically tightens to `q68/74/80/80` when projected media exceeds 92% of `--max-mb`.
- **Priority:** Full Kits are encoded first (newest first), followed by any remaining preview-only entries interleaved across channels until `--max-mb` is reached.

## Privacy & Rights

ScarletPic has no user accounts, analytics, remote fonts, image uploads, or external AI API requests. Favorites, saved Ready Profiles, and personal tags remain in your browser until exported. Artwork rights remain with their respective creators; third-party font and library licenses are kept in [`licenses/`](./licenses/).
