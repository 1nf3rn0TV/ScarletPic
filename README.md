# lucidity.lat (ScarletPic)

**Live site:** [https://lucidity.lat](https://lucidity.lat) · **Profile Builder Studio:** [https://lucidity.lat/?view=builder](https://lucidity.lat/?view=builder) · **Ready Profiles:** [https://lucidity.lat/?view=profiles](https://lucidity.lat/?view=profiles)

**lucidity.lat** (repository `ScarletPic`) is a fast, buildless static web app with dark crimson glass styling hosted on **Cloudflare Pages** with media served from **Cloudflare R2** (`https://media.lucidity.lat`). It combines **84,902** AI-tagged assets across **5 curated collections** and an interactive **AI Profile Builder Studio** in one full-viewport interface:

- **PFPs** — **65,570** curated WebP/GIF avatars across **12** color groups, **3** palette classes, **6,039** grouped posts, and **1,016,141** WD14 v3 AI tag predictions across **7** sharded JSON files.
- **Ready Profiles** — **2,963** Discord profile themes (**2,945** downloadable Full Kits — **99.4%**, including **363** paired couple kits and **807** animated GIF kits — plus **7** partial kits and **11** preview-only entries) across **7** curated sources, with **76,486** WD14 v3 AI tag predictions.
- **Profile Builder Studio** — Compose custom Discord Nitro profiles from natural-language French or English prompts via a private same-origin **Cloudflare Pages Function** (`/api/compose` backed by **Workers AI** with deterministic bilingual fallback), WebGL2 **PromptBar** fluted-light composer, WebGL2 **RefineFrame** mipmap reveal shader, CIELAB/HSV color harmony pairing, Lock-and-Roll exploration, and one-click PNG/GIF kit export.
- **Matching Pairs** — **3,691** coordinated duo avatar sets (`7,382` full-size + `7,382` thumbnail assets, including **120** animated GIF pairs) across **3** sources, with **95,015** WD14 v3 AI tag predictions.
- **Banners** — **2,392** standalone profile banners (**951** anime, **925** art, **516** real/IRL, including **843** animated GIFs) plus banners surfaced from Ready Profiles, with **32,270** WD14 v3 AI tag predictions.
- **Wallpapers** — **10,286** high-resolution mobile/portrait wallpapers across **2** sources, with **94,324** WD14 v3 AI tag predictions.

> Looking for deep technical architecture, exact JSON schemas, CI/validation invariants, R2 media layout, or AI-session handoff notes? See **[CONTEXT.md](./CONTEXT.md)**.

## Table of Contents

- [Highlights](#highlights)
- [Collection Overview](#collection-overview)
- [Profile Builder Studio](#profile-builder-studio)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Repository Layout](#repository-layout)
- [Run Locally](#run-locally)
- [Build & Validation](#build--validation)
- [Cloudflare Pages & R2 Architecture](#cloudflare-pages--r2-architecture)
- [Ingesting & Tagging Media](#ingesting--tagging-media)
  - [1. Prepare & Ingest Profile Media](#1-prepare--ingest-profile-media)
  - [2. Run Local WD14 v3 GPU / CPU AI Tagging](#2-run-local-wd14-v3-gpu--cpu-ai-tagging)
  - [3. Upgrading Comment-Gated Telegram Posts to Full Kits (Telethon)](#3-upgrading-comment-gated-telegram-posts-to-full-kits-telethon)
  - [4. Media Budget & WebP / GIF Optimization](#4-media-budget--webp--gif-optimization)
- [Privacy & Rights](#privacy--rights)

## Highlights

- **Edge-to-Edge Full-Viewport UI & Floating Dock** — Undocked glass header featuring the bespoke **lucidity.lat** prism-star mark, dead-centered icon navigation that smoothly expands to reveal the active section's word and count on selection, frame-rate-independent lerp + scroll-velocity-extrapolation auto-hide/reappear, a collapsible animated floating Filters sidebar (`F` / `Esc`), and live hover-to-play animated `.gif` previews across PFPs, Banners, Matching Pairs, and Ready Profiles.
- **AI Profile Builder Studio (`?view=builder`)** — Describe a vibe in French or English (e.g., `sombre vampire anime rouge`, `clean irl monochrome girl`, `cute pastel pink cat animated`) or trigger `@Presets` and `/commands` inside the WebGL2 fluted-glass **PromptBar**. A private server-side **Cloudflare Pages Function** (`/api/compose`) translates prompts via **Workers AI** into structured style, color, mood tag, animation, and Nitro hex specs, pairing PFPs and Banners with perceptual CIELAB/HSV harmony scoring and animating reveals through the WebGL2 **RefineFrame** mipmap shader.
- **Interactive Live Discord Nitro Profile Card** — Inspect any Ready Profile or Builder combo in **Live Card**, **Mockup**, or **Side by Side** mode (desktop `>= 1020px`), with a **Partner 1 / Partner 2** switcher on paired couple kits, one-click `#RRGGBB` hex copy, live color pickers, **Swap**, and **Reset**.
- **Discord-Ready Downloads** — Static WebP assets download as lossless **PNG** via CORS-safe client-side `<canvas>` conversion (single asset or one-click full kit), while animated assets download directly as **GIF** so Discord preserves animation.
- **100% WD14 v3 GPU AI Tag Coverage (`SmilingWolf/wd-swinv2-tagger-v3`)** — All **84,902 / 84,902** assets across all 5 categories are tagged locally via ONNX Runtime DirectML GPU (**1,314,236** predictions, **6,293** distinct tags, **800** distinct character tags), stored in Cloudflare Pages-safe sharded JSON files (`<= 9.11 MiB` per AI shard, max data file `21.38 MiB`).
- **Cloudflare R2 + Cloudflare Pages Delivery** — All **183,471** media objects (**8.659 GB** / **8.064 GiB**, comfortably inside R2's 10 GB Free Tier) are served globally with immutable caching and CORS from `https://media.lucidity.lat`, keeping Git lean and deployments fast.
- **Saved Collection & Backups (`v2`)** — Save **PFPs**, **Ready Profiles**, **Matching Pairs**, **Banners**, **Wallpapers**, and custom **Builder Combos** locally in `localStorage` (`scarletpic-collection-v2`, auto-migrated from `v1`), add personal tags, and export/import JSON backups from **Tags & tools**.
- **Buildless, CSP-Hardened Static Frontend** — Native HTML5, CSS3, and ES Modules with zero npm runtime dependencies, strict Content Security Policy (`script-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, R2 origin allowlisted on `img-src`/`connect-src`), self-hosted `Panchang` & `Pilcrow Rounded` fonts, Tabler SVG sprite, Lenis smooth scroll, low-power WebGL shader background, virtualized card grid, and a 4-concurrent viewport `IntersectionObserver` thumbnail loader.

## Collection Overview

### Grand Totals (All 5 Categories)

| Category | Assets | AI-Tagged | WD14 v3 Predictions | Distinct Tags | Characters | Data File(s) |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| **PFPs** | **65,570** | 65,570 (100%) | 1,016,141 | 5,699 | 651 | `catalogue.json` (`21.38 MiB`) + **7** AI shards |
| **Ready Profiles** | **2,963** | 2,963 (100%) | 76,486 | 3,088 | 191 | `profiles.json` (`2.23 MiB`) + `profiles-ai-tags.json` (`4.14 MiB`) |
| **Matching Pairs** | **3,691** | 3,691 (100%) | 95,015 | 3,360 | 362 | `matching.json` (`2.33 MiB`) + `matching-ai-tags.json` (`5.19 MiB`) |
| **Banners** | **2,392** | 2,392 (100%) | 32,270 | 2,176 | 169 | `banners.json` (`1.24 MiB`) + `banners-ai-tags.json` (`1.81 MiB`) |
| **Wallpapers** | **10,286** | 10,286 (100%) | 94,324 | 2,026 | 53 | `wallpapers.json` (`4.11 MiB`) + `wallpapers-ai-tags.json` (`5.18 MiB`) |
| **Total** | **84,902** | **84,902 (100%)** | **1,314,236** | **6,293** | **800** | **17 JSON files (`103.59 MiB` total, max `21.38 MiB`)** |

### PFPs Gallery (`?view=all` / default)

| Metric | Value |
| --- | --- |
| Total PFPs | **65,570** (`64,626` WebP + `944` animated GIF) across **6,039** grouped posts (`8,213` original archive + `31,192` Your Profile + `26,165` Anilaev) |
| Color groups / Palettes | **12** color buckets · **3** palettes (`42,448` limited, `13,011` monochrome, `10,111` multicolor) |
| Default pagination | **684** pages at `96` images/page (also supports `48` and `192`) |
| Sharded WD14 v3 AI tags | **7** shards (`ai-tags.json`, `ai-tags-yp-1..3.json`, `ai-tags-anilaev-1..3.json`; every shard `<= 9.11 MiB`) |

### Ready Profiles (`?view=profiles`)

| Source | Display Label | Total | Full Kits | Paired Kits (`pfp2`/`banner2`) | Animated GIF Kits | Partial / Preview |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| [`t.me/yudzuruhub`](https://t.me/yudzuruhub) | Yudzuru | 277 | 275 | 13 | 2 | 2 preview-only |
| [`t.me/ketaksetamin`](https://t.me/ketaksetamin) | God Profile | 896 | 892 | 206 | 213 | 3 partial + 1 preview-only |
| [`t.me/dscrdprfl`](https://t.me/dscrdprfl) | Discord Profile | 266 | 266 | 86 | 225 | 0 |
| [`t.me/disocordprofile`](https://t.me/disocordprofile) | Discord Profile + | 205 | 197 | 21 | 7 | 8 preview-only |
| [`t.me/reicawi`](https://t.me/reicawi) | Reica | 290 | 286 | 4 | 29 | 4 partial |
| [`t.me/delhope_discord`](https://t.me/delhope_discord) | DelHope | 213 | 213 | 28 | 161 | 0 |
| Community Archive | Your Profile | 816 | 816 | 5 | 170 | 0 |
| **Total** | **7 sources** | **2,963** | **2,945 (99.4%)** | **363** | **807** | **7 partial + 11 preview-only** |

### Matching Pairs (`?view=matching`), Banners (`?view=banners`) & Wallpapers (`?view=wallpapers`)

- **Matching Pairs (`3,691` duos):** `1,416` from [`t.me/avatarka_oboi7`](https://t.me/avatarka_oboi7) (*Avatarka Pairs*), `480` from [`t.me/anilaev`](https://t.me/anilaev) (*Anilaev Pairs*), and `1,795` from *Your Profile* (including `120` animated GIF pairs). Each entry carries paired thumbnails and full-size avatars for instant side-by-side preview and dual PNG/GIF export.
- **Banners (`2,392` standalone + extracted profile banners):** `951` anime, `925` art, and `516` real/IRL banners (`843` animated GIFs) with dominant `#RRGGBB` and Nitro pair extraction.
- **Wallpapers (`10,286` vertical wallpapers):** `10,027` from [`t.me/iwals`](https://t.me/iwals) (*iWals*) and `259` from *Your Profile*, filterable by color, palette, brightness sort, source, and AI tags.

## Profile Builder Studio

Open **`?view=builder`** to compose harmonious Discord Nitro setups across the full 65k+ PFP and 5k+ combined Banner pools:

- **WebGL2 `PromptBar` (`public/assets/prompt_bar.js`)** — Fluted optical-glass light shader (`#version 300 es`), 5 harmony effort levels (`Wild`, `Loose`, `Balanced`, `Tight`, `Max`), style selector (`Any`, `Anime`, `Real / IRL`, `Art / Misc`, `Animated GIF`), `@Preset` quick chips, `/slash` commands (`/anime`, `/irl`, `/dark`, `/pastel`, `/animated`, `/neon`, `/monochrome`, `/random`), and morphing send/stop SVG glyph.
- **WebGL2 `RefineFrame` (`public/assets/refine_frame.js`)** — Diagonal ink/cloud/starlight reveal shader with progressive `textureLod` mipmap sharpening (`LINEAR_MIPMAP_LINEAR`), CORS-safe R2 texture upload (`crossOrigin = 'anonymous'`), and automatic CSS fallback.
- **Private Workers AI Endpoint (`functions/api/compose.js`)** — Same-origin `POST /api/compose` powered by Cloudflare Workers AI (`env.AI` binding) with strict JSON schema sanitization, 4.5s timeout guard, automatic deterministic bilingual FR/EN fallback, and zero client-exposed provider secrets or internals.
- **Wildcard Lock-and-Roll & Undo/Redo (`public/assets/builder_ui.js`)** — Lock PFP, Banner, or Nitro colors independently, roll harmonized candidates scored via sRGB→CIELAB ΔE + AI tag overlap, browse 30-step undo/redo history, save custom combos, and export Discord-ready PNG/GIF kits in one click.

## Keyboard Shortcuts

| Key | Context | Action |
| --- | --- | --- |
| `/` | Gallery views | Focus the search bar (when no modal is open) |
| `/` or `Ctrl/Cmd + K` | Profile Builder Studio | Focus the AI PromptBar |
| `R` or `Space` | Profile Builder Studio | Roll a new harmonized combo (respecting locks) |
| `Ctrl/Cmd + Z` / `Shift + Z` | Profile Builder Studio | Undo / redo combo history |
| `Left` / `Right` | Any viewer modal | Previous / next item in the active collection |
| `S` | Any viewer modal | Save or unsave the currently open item |
| `Escape` | Anywhere | Close an open filter dropdown or modal dialog |

## Repository Layout

```text
.
├── CONTEXT.md                        Deep technical, R2, Builder & AI handoff guide
├── README.md                         Project overview & contributor guide
├── wrangler.jsonc                    Cloudflare Pages config + Workers AI binding ("AI")
├── netlify.toml                      Mirrored security/CSP & cache header config
├── package.json                      Build & validation scripts (zero npm dependencies)
├── site.config.json                  Production siteUrl (lucidity.lat) & mediaBase (media.lucidity.lat)
├── verification.json                 Recorded verification metadata
├── licenses/                         Third-party font & library notices
├── functions/
│   └── api/
│       └── compose.js                Cloudflare Pages Function: POST /api/compose (Workers AI)
├── public/                           Static publish directory (deployed to Cloudflare Pages)
│   ├── index.html                    App shell, Profile Builder Studio & all 5 collection viewers
│   ├── 404.html                      Custom missing-page view
│   ├── _headers                      Cloudflare Pages CSP & Cache-Control headers
│   ├── robots.txt                    Generated crawler rules & sitemap link
│   ├── rules.txt                     Advisory usage & polite-crawling notice
│   ├── sitemap.xml                   Generated paginated image sitemap (pointing to R2 media)
│   ├── assets/
│   │   ├── app.js                    Core state, lazy category loader, sharded AI merge & virtual grid
│   │   ├── gallery_logic.js          Pure filter, hash, mediaUrl(), style & pagination helpers
│   │   ├── profiles_ui.js            Ready Profiles UI, live Nitro card & PNG/GIF export
│   │   ├── collections_ui.js         Matching Pairs, Banners & Wallpapers cards, filters & viewers
│   │   ├── builder_ui.js             Profile Builder Studio, CIELAB harmony scorer & lock-and-roll
│   │   ├── prompt_bar.js             WebGL2 fluted-glass PromptBar composer & slash/@preset menu
│   │   ├── refine_frame.js           WebGL2 mipmap diagonal reveal shader for Builder cards
│   │   ├── style.css                 Dark crimson glass theme & responsive styles
│   │   ├── icons.svg                 Self-hosted Tabler SVG icon sprite
│   │   ├── favicon.svg               Site icon
│   │   ├── fonts/                    Self-hosted Panchang & Pilcrow Rounded WOFF2
│   │   └── vendor/lenis.min.js       Smooth wheel scrolling
│   └── data/
│       ├── manifest.json             Category index, counts, mediaBase & AI shard paths
│       ├── catalogue.json            65,570 PFPs & color/palette/post metadata (21.38 MiB)
│       ├── ai-tags.json              WD14 v3 AI tags — original 8,213 PFPs (5.80 MiB)
│       ├── ai-tags-yp-1..3.json      WD14 v3 AI tags — 31,192 Your Profile PFPs (3 shards)
│       ├── ai-tags-anilaev-1..3.json WD14 v3 AI tags — 26,165 Anilaev PFPs (3 shards)
│       ├── profiles.json             2,963 Ready Profiles & Nitro color metadata
│       ├── profiles-ai-tags.json     WD14 v3 AI tags for Ready Profiles
│       ├── matching.json             3,691 Matching Pairs metadata
│       ├── matching-ai-tags.json     WD14 v3 AI tags for Matching Pairs
│       ├── banners.json              2,392 Standalone Banners metadata
│       ├── banners-ai-tags.json      WD14 v3 AI tags for Banners
│       ├── wallpapers.json           10,286 Wallpapers metadata
│       └── wallpapers-ai-tags.json   WD14 v3 AI tags for Wallpapers
└── tools/
    ├── build-site.mjs                Manifest sync, canonical/preconnect tags, robots.txt & sitemap.xml
    ├── check-site.mjs                Dependency-free integrity, CSP, Builder & shard validation suite
    ├── ingest_profiles.py            Multi-channel Ready Profiles optimizer & JSON builder
    ├── tag_ai.py                     Resumable local WD14 v3 tagger for legacy PFPs
    ├── tag_collection_ai.py          Sharded WD14 v3 GPU tagger for PFPs, Matching, Banners & Wallpapers
    ├── tag_profiles_ai.py            Resumable local WD14 v3 tagger for Ready Profiles
    ├── requirements-ai.txt           CPU ONNX Runtime Python dependencies
    └── requirements-ai-directml.txt  Windows DirectML GPU Python dependencies
```

> **Note:** `public/media/` is gitignored and hosted exclusively on **Cloudflare R2** (`https://media.lucidity.lat`), keeping the Git repository lean.

## Run Locally

No npm packages need to be installed. Because media is hosted on Cloudflare R2 (`https://media.lucidity.lat`), pass `?media=remote` on `localhost` (or place a local copy under `public/media/`).

```sh
python -m http.server 8000 --directory public
```

Or run with **Wrangler** to test both static assets and the live `/api/compose` Cloudflare Pages Function locally:

```sh
npx wrangler pages dev public
```

Then open:
- PFPs gallery: `http://localhost:8000/?media=remote`
- Profile Builder Studio: `http://localhost:8000/?view=builder&media=remote`
- Ready Profiles: `http://localhost:8000/?view=profiles&media=remote`
- Matching Pairs: `http://localhost:8000/?view=matching&media=remote`
- Banners: `http://localhost:8000/?view=banners&media=remote`
- Wallpapers: `http://localhost:8000/?view=wallpapers&media=remote`
- Saved collection: `http://localhost:8000/?view=saved&media=remote`

## Build & Validation

Requires **Node.js 20+** (verified on Node 24):

```sh
# Generate manifest.json, robots.txt, sitemap.xml, canonical & R2 preconnect tags
npm run build

# Run full dependency-free validation suite (auto-skips missing local media when mediaBase is configured)
npm run check

# Explicitly validate remote-media mode and enforce 100% AI tag coverage across all 65,570 PFPs
node tools/check-site.mjs --remote-media --require-complete-ai
```

To build with explicit origin and media CDN overrides:

```sh
CF_PAGES_URL=https://lucidity.lat MEDIA_BASE=https://media.lucidity.lat node tools/build-site.mjs
```

## Cloudflare Pages & R2 Architecture

ScarletPic deploys to **Cloudflare Pages** (`wrangler.jsonc`, project `scarletpic`, custom domain `https://lucidity.lat`) while serving all binary media from a dedicated **Cloudflare R2 Standard** bucket (`scarletpic-media` → `https://media.lucidity.lat`):

| Layer | Configuration |
| --- | --- |
| **Pages Project** | `scarletpic` (`https://scarletpic.pages.dev` → `https://lucidity.lat`) |
| **Build command** | `node tools/build-site.mjs` |
| **Publish directory** | `public` (every file strictly `< 24 MiB`, under Cloudflare Pages' `25 MiB` cap) |
| **Pages Function** | `functions/api/compose.js` (`POST /api/compose`) with `[ai] binding = "AI"` in `wrangler.jsonc` |
| **R2 Media Bucket** | `scarletpic-media` → `https://media.lucidity.lat` (**183,471** objects · **8.659 GB** / **8.064 GiB**, `1.341 GB` inside R2's 10 GB Free Tier) |
| **R2 Headers & CORS** | `Cache-Control: public, max-age=31536000, immutable`, `Access-Control-Allow-Origin` for `https://lucidity.lat` & `https://scarletpic.pages.dev` |

### R2 Bucket Breakdown (`scarletpic-media`)

| Prefix | Objects | Storage Size |
| --- | ---: | ---: |
| `media/images/` | 65,570 | 3,426.97 MiB |
| `media/thumbs/` | 65,570 | 705.80 MiB |
| `media/wallpapers/` | 20,572 | 2,753.49 MiB |
| `media/matching/` | 14,764 | 472.53 MiB |
| `media/profiles/` | 12,211 | 639.61 MiB |
| `media/banners/` | 4,784 | 259.17 MiB |
| **Total** | **183,471** | **8,257.57 MiB (8.064 GiB / 8.659 GB)** |

Deploy directly with Wrangler:

```sh
npx wrangler pages deploy public --project-name scarletpic --branch main
```

## Ingesting & Tagging Media

### 1. Prepare & Ingest Profile Media

`tools/ingest_profiles.py` reads scraped channel index files from a dump folder, normalizes tags (including Russian→English translation), classifies ScarletPic color buckets & palettes, extracts harmonious Nitro gradient hex pairs when captions omit them, optimizes media into `media/profiles/<channel>/`, and updates `public/data/profiles.json`.

Requires Python 3.10+, `Pillow`, `numpy`, and `ffmpeg` on `PATH`:

```sh
python tools/ingest_profiles.py \
  --dump-root <dump-root> \
  --sources yudzuruhub,ketaksetamin,dscrdprfl \
  --reuse-existing \
  --max-mb 500.0 \
  --workers 8
```

### 2. Run Local WD14 v3 GPU / CPU AI Tagging

`tools/tag_collection_ai.py` (PFPs with automatic sharding, Matching, Banners, Wallpapers) and `tools/tag_profiles_ai.py` (Ready Profiles) run local ONNX inference using [`SmilingWolf/wd-swinv2-tagger-v3`](https://huggingface.co/SmilingWolf/wd-swinv2-tagger-v3), caching model weights in `.models/` (gitignored) and checkpointing atomically so runs can resume cleanly.

**Important:** Never install `onnxruntime` and `onnxruntime-directml` in the same virtual environment — they share the `onnxruntime` Python package namespace.

#### Windows GPU (DirectML — AMD / Intel / NVIDIA)

```powershell
python -m venv <dml-venv>
<dml-venv>\Scripts\python.exe -m pip install -r tools/requirements-ai-directml.txt

# Tag Ready Profiles incrementally (point --media-root to local staging if public/media is offloaded)
<dml-venv>\Scripts\python.exe tools/tag_profiles_ai.py --offline --provider auto --batch 4

# Tag collections or sharded PFP batches (keeps every shard well below 25 MiB)
<dml-venv>\Scripts\python.exe tools/tag_collection_ai.py --collection matching --media-root <media-root> --offline --provider auto --batch 4
<dml-venv>\Scripts\python.exe tools/tag_collection_ai.py --collection pfps --media-root <media-root> --shard-prefix ai-tags-batch --max-items-per-shard 10000 --offline --provider auto --batch 4
```

#### CPU Fallback (Linux / macOS / Windows)

```sh
python -m venv <cpu-venv>
<cpu-venv>/bin/python -m pip install -r tools/requirements-ai.txt

<cpu-venv>/bin/python tools/tag_profiles_ai.py --provider cpu --batch 4
<cpu-venv>/bin/python tools/tag_collection_ai.py --collection wallpapers --media-root <media-root> --provider cpu --batch 4
```

After ingesting, tagging, and syncing new media objects to R2, always verify before committing:

```sh
npm run build
node tools/check-site.mjs --remote-media --require-complete-ai
```

### 3. Upgrading Comment-Gated Telegram Posts to Full Kits (Telethon)

Public Telegram web previews expose full PFP + Banner albums for early posts, while Telegram's web widget omits CDN download URLs for **Document attachments** in linked discussion threads. To upgrade preview-only posts locally:

1. Obtain personal Telegram API credentials (`<your-api-id>` and `<your-api-hash>`) from [my.telegram.org](https://my.telegram.org) — **never commit credentials or `.session` files to Git**.
2. Authenticate a local Telethon downloader in an external staging workspace to download linked discussion-group documents (`pfp`, `banner`, optional `pfp2`/`banner2`) and update the source `index.json`.
3. Re-run `tools/ingest_profiles.py`, sync encoded WebP/GIF files to Cloudflare R2 (`scarletpic-media`), and re-tag upgraded IDs with `tools/tag_profiles_ai.py`.
4. Run `npm run build` and `node tools/check-site.mjs --remote-media --require-complete-ai`.

### 4. Media Budget & WebP / GIF Optimization

Media binaries are stored in **Cloudflare R2** (`scarletpic-media`) and kept out of Git (`public/media/` is gitignored) to stay cleanly under R2's 10 GB Free Tier while keeping clone/deploy sizes minimal:

- **Dimensions:** `thumb` `320×320` center-crop WebP · `preview` max `640px` WebP · `pfp`/`pfp2` max `512px` WebP (or `240px` GIF `<= 280 KB`) · `banner`/`banner2` max `960px` WebP (or `420px` GIF `<= 380 KB`, `ffmpeg` Lanczos + `palettegen=stats_mode=diff` + `bayer_scale=5:diff_mode=rectangle` + `-gifflags +transdiff`).
- **Quality tiers:** Defaults to WebP `q72/78/82/82` (`thumb`/`preview`/`pfp`/`banner`) and automatically tightens to `q68/74/80/80` when projected media exceeds 92% of `--max-mb`.

## Privacy & Rights

ScarletPic has no user accounts, analytics, remote fonts, or image uploads. Favorites, saved collections, Builder combos, and personal tags remain in your browser (`localStorage`) until exported. Profile Builder prompts sent to `/api/compose` are processed transiently on Cloudflare's edge (`Cache-Control: no-store`) to return structured filter tags and are not stored. Artwork rights remain with their respective creators; third-party font and library licenses are kept in [`licenses/`](./licenses/).
