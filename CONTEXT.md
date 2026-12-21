# ScarletPic — Technical & AI Context Guide

This document is the authoritative engineering reference for developers and AI agents resuming work on **ScarletPic** (`https://github.com/1nf3rn0TV/ScarletPic`, deployed at `https://lucidity.lat`). Every path, command, schema, and invariant below reflects the actual checked-in codebase.

---

## 1. Architecture, Stack & Deployment

| Layer | Implementation |
| --- | --- |
| **Runtime & Build** | Buildless native HTML5 / CSS3 / ES Modules (`"type": "module"`). Zero npm dependencies (`package.json` has scripts only). Requires Node `>=20` (verified on Node 24). |
| **Styling & Fonts** | Dark crimson glass UI (`public/assets/style.css`: `--bg: #060608`, `--red: #f2323a`, `--brand: #ca0005`, `--paper: #f2f3f5`). Self-hosted `Panchang` (display) & `Pilcrow Rounded` (body) WOFF2 fonts, self-hosted Tabler SVG sprite (`public/assets/icons.svg`), Lenis smooth wheel (`public/assets/vendor/lenis.min.js`), and low-power WebGL dither shader (`#waves`, throttled & paused when `document.hidden`). |
| **Hosting** | Netlify site `lucidityyyyy` → **`https://lucidity.lat`**, auto-deploying from `main` on `1nf3rn0TV/ScarletPic`. |
| **Netlify Build** | `netlify.toml`: `command = "node tools/build-site.mjs"`, `publish = "public"`, `skip_processing = true`. |
| **SEO Generation** | `tools/build-site.mjs` resolves origin via `--site-url` → `process.env.SITE_URL` → `process.env.URL` → `site.config.json`, then writes `public/robots.txt`, `public/sitemap.xml` (86 pages of 96 images in `discover` seed-17 order), and injects `<link rel="canonical" data-site-base="...">` + `<meta property="og:url">` into `public/index.html`. |
| **Line Endings & Git** | `.gitattributes` enforces `eol=lf` on all text/code/JSON/Markdown files and `binary` on `*.webp`, `*.gif`, `*.woff2`. `.gitignore` excludes `.models/`, `.venv/`, `.venv*/`, `__pycache__/`, `.netlify/`, `*.pyc`. |

### Security Headers & CSP (Dual-File Mirror)

Identical HTTP headers are declared in **both** `netlify.toml` (Git deploys) and `public/_headers` (folder/CLI deploys):

```text
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
X-Frame-Options: DENY
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

Cache rules:
- `/media/*` → `public, max-age=31536000, immutable`
- `/assets/*` → `public, max-age=3600, must-revalidate`
- `/data/*` and `/` → `public, max-age=0, must-revalidate`

> **Gotcha:** Self-hosted media under `public/media/` works under `'self'` automatically. If you ever offload media to an external CDN or R2 bucket, you **must** update `img-src` and `connect-src` (for client-side `fetch()`/`canvas` PNG conversion and GIF downloads) in **both** `netlify.toml` and `public/_headers`.

---

## 2. Exact `tools/check-site.mjs` Invariants (DO NOT BREAK)

Run `npm run check` (or `node tools/check-site.mjs --require-complete-ai`) after every change. Every check below is enforced with `node:assert/strict`:

1. **Catalogue Integrity (`public/data/catalogue.json`)**
   - `brand === "ScarletPic"`, `Number.isInteger(count) && count > 0`, `images.length === count`, unique `row.id` values.
   - `Set(images.map(r => r.post))` must deeply equal `Set(Object.keys(posts))`.
   - `colors` and `palettes` aggregate counts must match actual image tallies exactly.
2. **Explore Media Directory Exact Parity**
   - `public/media/thumbs/` and `public/media/images/` must each contain **exact** file count `=== catalogue.count` (`8,213`), with every `<id>.webp` file existing and `size > 12` bytes.
   - **Rule:** Never place Ready Profiles or auxiliary assets inside `thumbs/` or `images/`; keep all profile assets under `public/media/profiles/`.
3. **Pure Logic Unit Tests**
   - `public/assets/gallery_logic.js`: `discoveryHash` determinism & seed variance, `filterRows` (color+palette, multi-word AND search, `anime` caption tag > 0, saved view), `cleanTags`, and `paginateRows` across page sizes `[48, 96, 192]` plus out-of-range/invalid clamping.
   - `tools/build-site.mjs`: `generateSeo()` page count, `<url>` / `<image:loc>` ordering (seed 17), `robots.txt` sitemap line, empty-origin behavior, and rejection of non-HTTP(S), credentialed, or path/query origins.
   - `public/assets/profiles_ui.js`: `normalizeHex`, `profileColors`, `isGifPath`, `indexProfile`, `filterProfiles` (`featured`, `newest`, `kit: 'full'|'preview'`, query/color/tag/source, `savedOnly`), `buildProfileTagOptions`, `buildProfileColorCounts`.
4. **Static HTML, JS & Config Invariants**
   - `public/index.html` must contain `<title>ScarletPic`.
   - **Banned-substring guard (lines 88 & 162):** A case-insensitive regex scans `public/index.html`, `public/assets/app.js`, `public/assets/profiles_ui.js`, `public/assets/style.css`, `public/data/catalogue.json`, `public/404.html`, and `public/data/profiles.json` to ensure no legacy platform/handle/attribution strings (`BANNED_SUBSTRINGS` in `tools/ingest_profiles.py` and `tools/tag_profiles_ai.py`) appear anywhere in served assets.
   - **Zero static `<img ... src=...>` in `public/index.html`:** Every `<img>` element in `index.html` must omit `src` so nothing fetches eagerly on first paint; JS sets `src` dynamically.
   - **Required viewport-loader literals in `public/assets/app.js`:** Must preserve the exact substrings `rootMargin:'0px',threshold:.01`, `while(activeLoads<4&&queue.length)`, and `button.dataset.visible!=='true'`.
   - **No redirects:** `netlify.toml` and all served files must not contain `[[redirects]]`, `http-equiv="refresh"`, `location.assign(`, or `location.replace(`.
   - **Unique & bound DOM IDs:** Zero duplicate `id="..."` values in `public/index.html`. Every literal `$('#some-id')` match in **both** `public/assets/app.js` and `public/assets/profiles_ui.js` must exist as `id="some-id"` in `public/index.html`.
   - **Valid relative links & required public files:** Every non-HTTP/data relative `href`/`src` in `public/index.html` must exist in `public/`. `public/` must contain `rules.txt`, `robots.txt`, `sitemap.xml`, `404.html`, `_headers`.
5. **Explore AI Tags (`public/data/ai-tags.json`)**
   - Every key in `ai.images` must exist in `catalogue.images`.
   - Each tag list must have unique `tag` names, `category` in `['general', 'character']`, finite `score` in `[0, 1]`, `score + 0.00005 >= threshold`, sorted descending by `score`.
   - Passing `--require-complete-ai` requires `Object.keys(ai.images).length === catalogue.count`.
6. **Ready Profiles Data Validation (when `public/data/profiles.json` exists)**
   - Passes banned-substring check, `brand === "ScarletPic"`, `profiles.length === count`, unique `id`s.
   - Every non-null path in `thumb`, `preview`, `pfp`, `banner`, `pfp2`, `banner2` must exist on disk under `public/`.
   - Counts entries in `public/data/profiles-ai-tags.json` if present.

---

## 3. Exact JSON Schemas (`public/data/`)

### 3.1 `public/data/catalogue.json` (~2.02 MB · 8,213 images · 398 posts)

```json
{
  "version": 1,
  "brand": "ScarletPic",
  "count": 8213,
  "colors": {
    "black": 1040, "blue": 1494, "brown": 643, "cyan": 248,
    "gray": 2314, "green": 225, "orange": 415, "pink": 285,
    "purple": 472, "red": 942, "white": 52, "yellow": 83
  },
  "palettes": { "limited": 5386, "monochrome": 1605, "multicolor": 1222 },
  "posts": {
    "7284274130143186222": { "tags": ["anime"] }
  },
  "notes": {},
  "images": [
    {
      "id": "7284274130143186222-01",
      "name": "pink #0001",
      "color": "pink",
      "hex": "#785765",
      "palette": "multicolor",
      "paletteColors": ["purple", "orange", "yellow", "red", "blue"],
      "width": 1080,
      "height": 1080,
      "displayWidth": 1080,
      "displayHeight": 1080,
      "post": "7284274130143186222",
      "brightness": 0.402
    }
  ]
}
```

### 3.2 `public/data/ai-tags.json` (~5.80 MB · 8,213 images · 105,299 predictions · 2,693 distinct tags)

```json
{
  "model": "SmilingWolf/wd-swinv2-tagger-v3",
  "parameters": { "threshold": 0.35, "character_threshold": 0.85 },
  "images": {
    "7284274130143186222-01": [
      { "tag": "1girl", "score": 0.9785, "category": "general" },
      { "tag": "1boy", "score": 0.9669, "category": "general" }
    ]
  },
  "runtime": {
    "provider": "directml",
    "processed_this_run": 43,
    "elapsed_seconds": 4.45,
    "images_per_second": 9.67,
    "batch_size": 4
  },
  "runs": [],
  "updates": [],
  "last_updated_at": "2026-12-06T20:24:00+00:00"
}
```

### 3.3 `public/data/profiles.json` (~907.8 KB · 1,346 profiles · 445 Full Kits · 48 paired kits)

Top-level keys: `version`, `brand`, `count`, `sources`, `colors`, `profiles`.

```json
{
  "version": 1,
  "brand": "ScarletPic",
  "count": 1346,
  "sources": {
    "yudzuruhub":   { "label": "Yudzuru",         "url": "https://t.me/yudzuruhub",   "count": 277 },
    "ketaksetamin": { "label": "God Profile",     "url": "https://t.me/ketaksetamin", "count": 806 },
    "dscrdprfl":    { "label": "Discord Profile", "url": "https://t.me/dscrdprfl",    "count": 263 }
  },
  "colors": {
    "black": 158, "blue": 278, "brown": 36, "cyan": 39,
    "gray": 590, "green": 20, "orange": 26, "pink": 40,
    "purple": 54, "red": 69, "white": 32, "yellow": 4
  },
  "profiles": [
    {
      "id": "ketaksetamin-47",
      "source": "ketaksetamin",
      "sourceLabel": "God Profile",
      "number": "47",
      "name": "Profile #47",
      "postUrl": "https://t.me/ketaksetamin/177",
      "date": "2024-08-25T16:18:35+00:00",
      "hasKit": true,
      "animated": false,
      "matching": true,
      "preview": "media/profiles/ketaksetamin/ketaksetamin-47-preview.webp",
      "thumb": "media/profiles/ketaksetamin/ketaksetamin-47-thumb.webp",
      "pfp": "media/profiles/ketaksetamin/ketaksetamin-47-pfp.webp",
      "banner": "media/profiles/ketaksetamin/ketaksetamin-47-banner.webp",
      "pfp2": "media/profiles/ketaksetamin/ketaksetamin-47-pfp2.webp",
      "banner2": null,
      "pfpWidth": 512,
      "pfpHeight": 512,
      "bannerWidth": 800,
      "bannerHeight": 450,
      "colors": ["#2B3670", "#232A39"],
      "colorsSource": "caption",
      "color": "blue",
      "palette": "limited",
      "paletteColors": ["blue"],
      "tags": ["matching", "static"],
      "brightness": 0.464
    }
  ]
}
```

Field notes:
- `id`: `<source>-<number>` (collision fallback `<source>-<number>-<msg_id>`, or `<source>-m<msg_id>` if unnumbered).
- `hasKit`: `true` iff both `pfp` and `banner` are non-null files on disk. Partial kits (`pfp` without `banner`, e.g., `ketaksetamin` `#53` ver 1/2 and `#170`) have `hasKit: false` while still exposing their available `pfp` download button.
- `pfp` / `banner` / `pfp2` / `banner2`: relative to `public/`. Static assets use `.webp`; animated assets use `.gif` (e.g. `ketaksetamin-54-banner.gif`).
- `colors`: 2-element uppercase `[primary, accent]` `#RRGGBB` pair. `colorsSource` is `"caption"` when parsed from the post caption or `"extracted"` when generated by clustering.
- `tags`: canonical ASCII `snake_case`, mutually exclusive `solo` vs `matching` and `static` vs `animated`, deduplicated and sorted, with all banned substrings stripped.

### 3.4 `public/data/profiles-ai-tags.json` (~1.35 MB · 1,346 profiles · 24,759 predictions · 1,781 distinct tags · 75 character tags)

```json
{
  "model": "SmilingWolf/wd-swinv2-tagger-v3",
  "parameters": { "threshold": 0.35, "character_threshold": 0.85 },
  "profiles": {
    "ketaksetamin-47": [
      { "tag": "astronaut", "score": 0.9713, "category": "general" },
      { "tag": "1girl", "score": 0.9563, "category": "general" },
      { "tag": "long_hair", "score": 0.9388, "category": "general" },
      { "tag": "spacesuit", "score": 0.9299, "category": "general" }
    ]
  },
  "runtime": {
    "provider": "directml",
    "processed_profiles": 806,
    "processed_images": 1012,
    "elapsed_seconds": 82.39,
    "images_per_second": 12.28,
    "batch_size": 4
  },
  "last_updated_at": "2026-12-21T19:07:32+00:00"
}
```

---

## 4. Telegram Sources & Ingestion Pipeline (`tools/ingest_profiles.py`)

### Channel Quirks & Availability Matrix

1. **`t.me/yudzuruhub` (*Yudzuru*) — 277 ingested (275 Full Kits · 13 paired · 2 preview-only)**
   - Public channel posts are **3–4 photo albums**: preview card + PFP (+ optional second PFP) + banner.
   - **Classification quirk:** Many albums have identical aspect ratios for PFP and banner, and ~21 posts place the banner *before* the PFP in album order. Scrapers classify album slots via **OpenCV multi-scale template matching** directly against the preview card's banner strip and avatar circle(s) (275/275 matched, 0 fallbacks).
   - **Color quirk:** 0 captions contain Nitro hex codes; all entries use harmonious 2-color Nitro gradients extracted via k-means / median-cut clustering (`colorsSource: "extracted"`).
   - Posts `#246` and `#247` are video previews whose standalone assets are Telegram document-gated in `Yudzuru chat` comments.

2. **`t.me/ketaksetamin` (*God Profile*) — 806 ingested (170 Full Kits · 35 paired · 3 partial · 633 preview-only)**
   - **Early album era (`#1..#176`):** Public album photos yielded **170 Full Kits** (135 solo + 35 paired `pfp2`, including `#54` whose `.mp4` banner was encoded into a 644.7 KB animated `.gif`) + **3 partial kits** (`#53` ver 1/2, `#170`), classified via OpenCV preview ROI matching + aspect tie-breaker.
   - **Comment-gated era (`#177..#810`):** **633** preview-only posts (including 256 two-slide showcase+Discord preview albums and 175 animated `.mp4` previews ingested via static `preview_thumb_rel`). Telegram `?embed=1&discussion=1` reveals document filenames (`.jpg`, `.png`, `.rar`, `.zip`) without CDN download URLs; post `download` links point to a Discord server invite rather than direct files.
   - **Skipped at ingest:** 8 Boosty/Patreon exclusive posts (`#237..#244`, `is_exclusive: true`) and 90 recent web-hidden posts (`#811..#900`, `web_hidden: true`, where `/s/ketaksetamin` returns *"Please open Telegram to view this post"* and only `og:description` metadata is publicly visible).
   - **Caption & tag quirks:** Captions include `#RRGGBB`, `##RRGGBB`, bare 6-hex codes without `#` under `Background gradient`, and 5-digit typos (`#fffff` → `#FFFFFF`). `ingest_profiles.py` normalizes Russian hashtags into English via `TAG_TRANSLATIONS` plus stem prefixes (`одиноч*` → `solo`, `парн*` → `matching`, `аним*` → `animated`, `статич*`/`статик*` → `static`), drops channel/generic filler via `SKIP_TAGS`, and strips banned substrings.

3. **`t.me/dscrdprfl` (*Discord Profile*) — 263 ingested (0 Full Kits · 263 preview-only)**
   - Public web posts provide preview cards and caption Nitro hex codes (`colorsSource: "caption"`).
   - All official PFP/banner assets are uploaded as **Telegram Documents** in post comment threads (`tgme_widget_message_document_wrap`), which have no public CDN download URLs without an authenticated Telethon user session.

### Exact Color, Palette & Optimization Rules in `tools/ingest_profiles.py`

- **Analysis image:** For Full Kits, pastes `pfp` (128×128) + `banner` (128×128) side-by-side into a 256×128 RGB canvas; otherwise uses `pfp || banner || preview`.
- **12 Color buckets (`color_name`):** Exact mirror of Explore's HSV classifier on mean RGB: `value < 0.18` → `black`; `sat < 0.15` → `white` (`min(r,g,b) > 0.85`) else `gray`; `15 <= hue < 65 && val < 0.58 && sat > 0.20` → `brown`; hue boundaries `red` (`<15` or `>=345`), `orange` (`<45`), `yellow` (`<70`), `green` (`<165`), `cyan` (`<200`), `blue` (`<260`), `purple` (`<315`), `pink` (`<345`).
- **3 Palettes (`palette_of`):** 96×96 box sample; chromatic pixels require `sat > 0.25 && max > 0.16`. `< 5.5%` valid → `monochrome`; `>= 3` hue groups with `>= 6.5%` share each → `multicolor`; else `limited`. `paletteColors` retains up to 5 hue groups with `>= 2.5%` share.
- **Harmonious Nitro extraction (`extract_harmonious_colors`):** 10-color `MEDIANCUT` quantization on 96×96 RGB; picks dominant atmosphere primary (`weight * (1 + 0.35*s) * (1.15 if 0.08<=v<=0.72 else 0.9)`) and a contrasting accent cluster (`weighted RGB distance >= 55`, `weight >= 0.025`), falling back to a value-shifted partner tone.
- **Media sizing & budget:**
  - `thumb`: `320×320` LANCZOS center-crop WebP
  - `preview`: max `640×640` WebP
  - `pfp` / `pfp2`: max `512×512` WebP (or `280px` GIF `<= 420 KB`)
  - `banner` / `banner2`: max `960×960` WebP (or `440px` GIF `<= 420 KB`, 5s clip via `ffmpeg` Lanczos + `palettegen`/`paletteuse`)
  - Quality preset: `72/78/82/82` (switches to `68/74/80/80` if projected size exceeds `0.92 * --max-mb`). Default `--max-mb 88.0`; Full Kits always run first with a 115 MiB soft cap before preview-only entries are interleaved across channels.

### Re-Ingestion & Incremental Tagging Workflow

```sh
# 1. Re-ingest updated dump folders (e.g., after Telethon downloads comment-gated kits)
python tools/ingest_profiles.py --dump-root <dump-root> --max-mb 88.0

# 2. Incrementally GPU-tag new profile IDs (prunes removed IDs automatically)
<dml-venv>/Scripts/python.exe tools/tag_profiles_ai.py --offline --provider auto --batch 4

# Note: if existing preview-only IDs were upgraded to Full Kits, pass --force
# (or remove those IDs from public/data/profiles-ai-tags.json) so AI tags
# re-run on the new PFP + Banner assets instead of the old preview card.

# 3. Rebuild SEO files and verify all invariants
npm run build
node tools/check-site.mjs --require-complete-ai
```

---

## 5. GPU AI Tagging Pipeline (`tools/tag_ai.py` & `tools/tag_profiles_ai.py`)

- **Model:** `SmilingWolf/wd-swinv2-tagger-v3` (`model.onnx` ~467 MB + `selected_tags.csv` ~308 KB), cached offline in `<repo-root>/.models/` (gitignored). Pass `--offline` once cached to avoid Hugging Face network calls.
- **Exact WD14 v3 Preprocessing:**
  1. Open image; for animated GIF/WebP call `seek(0)` (first frame only); apply `ImageOps.exif_transpose()` and convert to `RGB`.
  2. Center-paste onto a white square canvas (`max(w, h) × max(w, h)`).
  3. Resize to `448×448` (`Image.Resampling.BICUBIC`).
  4. Convert to `float32` in `[0..255]` (no ImageNet/CLIP mean/std scaling) and reverse RGB → **BGR** (`[:,:,::-1]`), respecting model layout (`NHWC` vs `NCHW`).
- **Thresholds & Merging:**
  - `category == 0` (`general`): threshold `0.35`.
  - `category == 4` (`character`): threshold `0.85`.
  - `category == 9` (rating labels): **excluded**.
  - Scores rounded to 4 decimals, sorted descending (`(-score, tag)` in `tag_profiles_ai.py`).
  - `tag_profiles_ai.py` infers `pfp`, `banner`, `pfp2`, `banner2` (falling back to `preview` / `thumb` when no kit assets exist), merges predictions across a profile's assets by **max score per tag**, filters out `BANNED_SUBSTRINGS`, and atomically checkpoints (`*.json.tmp` → replace) every 32 profiles.
- **DirectML vs CPU Runtime:**
  - Keep **separate** venvs for `tools/requirements-ai-directml.txt` and `tools/requirements-ai.txt` (`onnxruntime` and `onnxruntime-directml` conflict in the same venv).
  - DirectML session options: `enable_mem_pattern = False`, `execution_mode = ORT_SEQUENTIAL`, `add_free_dimension_override_by_name('batch_size', batch)` (compiles graph once; trailing partial batches are padded and extra rows discarded), `providers = [('DmlExecutionProvider', {'device_id': device_id}), 'CPUExecutionProvider']`, `session.disable_fallback()`.
  - With `--provider auto --batch 4`, DirectML achieves ~10–13.5 images/sec on consumer Radeon GPUs and falls back automatically to CPU if initialization or a batch fails.

---

## 6. Frontend Architecture

### Module Breakdown

| File | Responsibility |
| --- | --- |
| `public/index.html` | Topbar (`.nav-track` with `#nav-glider` across `Explore`, `Ready Profiles`, `Saved`), `.sidebar` (`#filter-controls`), `.workspace` (`#saved-switcher`, `#search`, `.density-track`, `#gallery-viewport` > `#gallery-grid`, `#pagination`), `<dialog id="viewer">`, `<dialog id="profile-viewer">`, `<dialog id="about-dialog">`, `#toast`. |
| `public/assets/app.js` | Boot loader, state & URL sync, `localStorage` persistence & export/import, dynamic filter menus (`imageFilterDefinitions` / `profileFilterDefinitions`), virtualized grid (`calculateLayout`, `renderWindow`), 4-concurrent `IntersectionObserver` loader, Explore `#viewer` modal, keyboard shortcuts, WebGL `#waves` shader. |
| `public/assets/gallery_logic.js` | Pure exported helpers tested by `check-site.mjs`: `cleanTags`, `computedTags`, `discoveryHash` (FNV-1a 32-bit), `filterRows`, `paginateRows`. |
| `public/assets/profiles_ui.js` | Pure exported helpers (`PROFILE_SWATCHES`, `normalizeHex`, `profileColors`, `isGifPath`, `profileThumbPath`, `indexProfile`, `buildProfileTagOptions`, `buildProfileColorCounts`, `filterProfiles`), `downloadDiscordAsset` (client-side `<canvas>` WebP→PNG or direct GIF fetch), `createProfileCard`, and `createProfileViewer` (`#profile-viewer` controller). |
| `public/assets/style.css` | Full visual system, modal/card animations, Nitro gradient card styling (`--nitro-primary`, `--nitro-accent`), and responsive breakpoints (`1150px`, `1050px`, `1019px` modal split cutoff, `760px`, `520px`, `370px`, `360px`, plus `max-height: 830px` and `prefers-reduced-transparency: reduce`). |

### Boot & Data Loading

`boot()` fetches all 4 JSON files in parallel via `Promise.all`:
- `data/catalogue.json` (required; failure shows retry screen)
- `data/ai-tags.json`, `data/profiles.json`, `data/profiles-ai-tags.json` (optional; graceful empty fallback if absent or malformed)

After indexing images & profiles, `boot()` initializes Lenis (`lerp: 0.075`), waits for the WebGL shader's first frame + `document.fonts.ready` (1s timeout cap), fades out `#loading-cover`, sets `document.body.dataset.ready = 'true'`, and invokes `syncFromHash()`.

### URL Routing & Deep-Links (`syncURL()` & `syncFromHash()`)

- **Explore mode:** `?q=&color=&palette=&tag=&sort=&page=&size=` (`sort`: `discover` [default/omitted], `newest`, `oldest`, `bright`, `dark`, `name`).
- **Ready Profiles mode:** `?view=profiles&q=&color=&tag=&kit=&source=&sort=&page=&size=` (`kit`: `full` | `preview`; `sort`: `featured` [default/omitted], `newest`, `random`, `name`).
- **Saved mode:** `?view=saved` (Explore saved images) or `?view=saved&saved=profiles` (Saved Ready Profiles; auto-selects `profiles` if saved images is empty and saved profiles > 0).
- **Modal hash deep-links:** `#image=<id>` opens `#viewer`; `#profile=<id>` opens `#profile-viewer`. Cleared cleanly on modal close and kept in sync via `hashchange`.
- **Dynamic SEO meta:** Any non-default view/filter sets `<meta name="robots" content="noindex,follow">`; default Explore pages set `index,follow` and update `<link rel="canonical">` with `?page=N` for `page > 1`.

### `localStorage` & User Backup Schema

- **Storage key:** `scarletpic-collection-v1` (reads legacy fallback key from `app.js:23` if primary is absent).
- **Stored object:**
  ```json
  {
    "saved": ["7284274130143186222-01"],
    "savedProfiles": ["ketaksetamin-47"],
    "tags": { "7284274130143186222-01": ["favorite_scene"] },
    "ai": {},
    "aiModel": null
  }
  ```
- **Export / Import (`Tags & tools`):** Exports `ScarletPic-my-collection.json` with `schema: "scarletpic-user-data-v1"`. Import accepts files `<= 25 MB` matching either a user backup schema or a raw `ai-tags.json` (`{ model, images }`) file and merges into existing browser state.

### Virtualized Grid & 4-Concurrent Loader

- `calculateLayout()` derives `columns`, `cardWidth`, `rowHeight` (adds extra caption height in Profiles mode: `60px` desktop / `54px` mobile vs `52px` / `46px` for Explore), and sets `#gallery-grid` height to `rows * rowHeight`.
- `renderWindow()` mounts only rows in `[firstRow - 1, lastRow + 1]`, positioning cards via CSS custom properties (`--card-width`, `--card-height`, `--x`, `--y`) and destroying scrolled-out cards cleanly (unobserving, aborting release hooks, stripping `img.src`).
- `imageObserver` (`root: viewport, rootMargin: '0px', threshold: .01`) marks `button.dataset.visible` and enqueues visible cards; `pumpImages()` maintains `activeLoads < 4`, re-validating DOM connection, `dataset.visible === 'true'`, and viewport bounding rect intersection before setting `image.src` (`button.dataset.thumbSrc` for Ready Profiles or `media/thumbs/<id>.webp` for Explore).

### Interactive Ready Profile Modal (`createProfileViewer`)

- **Stage modes (`data-mode`):** `split` (Live Card + Original Mockup side-by-side when `window.innerWidth >= 1020`), `live` (Interactive Discord Nitro Card), and `mockup` (original preview). Auto-collapses `split` to `live` (Full Kits) or `mockup` (Preview Only) on viewports `< 1020px`.
- **Partner switching:** Shown when `profile.hasPartner2` (`Boolean(pfp2 || banner2)`). Toggles `Partner 1` / `Partner 2` live on the Discord card and exposes separate Partner 2 download buttons (sharing Partner 1's banner when `banner2` is null).
- **Downloads (`downloadDiscordAsset`):** Fetches `.gif` paths directly as `image/gif` blobs; draws static `.webp` assets onto an offscreen `<canvas>` at natural dimensions and exports lossless `image/png` blobs (falling back to raw file download only if canvas export fails).

---

## 7. Repository Size & GitHub ~1 GB Budget Guidelines

All media currently lives directly inside Git (no Git LFS):

| Directory / File | Files | Size |
| --- | ---: | ---: |
| `public/media/images/` | 8,213 `.webp` | 738.83 MiB |
| `public/media/thumbs/` | 8,213 `.webp` | 86.97 MiB |
| `public/media/profiles/` | 3,634 (3,633 `.webp` + 1 `.gif`) | 75.89 MiB |
| `public/data/` | 4 `.json` | 10.05 MiB |
| **Total `.git` object store** | — | **~903.15 MiB** |

### Planning Future Expansions

GitHub recommends keeping repositories under **~1 GB** (and blocks individual files `> 100 MB` as well as overly large single pushes). With `.git` at ~903 MiB:

1. **Small incremental additions (tens of kits):** Keep `--max-mb` tight in `tools/ingest_profiles.py`, avoid unoptimized GIFs (stay under `420 KB` / 5s per GIF), and never commit `.models/` or `.venv*/`.
2. **Large Telethon upgrades (hundreds of new Full Kits / animated banners):** Moving `public/media/` (or `public/media/profiles/`) to external object storage (e.g., Cloudflare R2 with a custom domain) is strongly recommended before exceeding ~1 GB. To migrate cleanly:
   - Update `img-src` and `connect-src` in **both** `netlify.toml` and `public/_headers` to allow the media CDN origin (with CORS `Access-Control-Allow-Origin` enabled so `<canvas>` WebP→PNG conversion and `fetch()` GIF downloads succeed).
   - Update `tools/check-site.mjs` media existence checks if local files are replaced by remote URLs.
