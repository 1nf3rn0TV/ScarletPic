# lucidity.lat (ScarletPic) — Technical & AI Context Guide

This document is the authoritative engineering reference for developers and AI agents resuming work on **lucidity.lat** (repo `https://github.com/1nf3rn0TV/ScarletPic`, deployed on **Cloudflare Pages** at `https://lucidity.lat` / `https://scarletpic.pages.dev`, with binary media served from **Cloudflare R2** at `https://media.lucidity.lat`). Every path, command, schema, and invariant below reflects the actual checked-in codebase.

---

## 1. Architecture, Stack & Deployment

| Layer | Implementation |
| --- | --- |
| **Runtime & Build** | Buildless native HTML5 / CSS3 / ES Modules (`"type": "module"`). Zero npm dependencies (`package.json` has scripts only). Requires Node `>=20` (verified on Node 24). |
| **Styling & Fonts** | Dark crimson glass UI (`public/assets/style.css`: `--bg: #060608`, `--red: #f2323a`, `--brand: #ca0005`, `--paper: #f2f3f5`). Self-hosted `Panchang` (display) & `Pilcrow Rounded` (body) WOFF2 fonts, self-hosted Tabler SVG sprite (`public/assets/icons.svg`), Lenis smooth wheel (`public/assets/vendor/lenis.min.js`), low-power WebGL background shader (`#waves`, throttled & paused when `document.hidden`), plus WebGL2 shaders in Profile Builder Studio (`PromptBar` & `RefineFrame`). |
| **Hosting (Frontend + API)** | **Cloudflare Pages** project `scarletpic` (`https://scarletpic.pages.dev` → custom domain **`https://lucidity.lat`**), configured via `wrangler.jsonc` (`pages_build_output_dir = "public"`, `compatibility_date = "2026-12-23"`, `[ai] binding = "AI"`). |
| **Server-Side AI Function** | `functions/api/compose.js` (`POST /api/compose`) — Cloudflare Pages Function invoking Workers AI (`context.env.AI`) with structured JSON output, 4.5s timeout, secondary model fallback, and deterministic bilingual FR/EN fallback. |
| **Media CDN (R2)** | **Cloudflare R2 Standard** bucket `scarletpic-media` mapped to **`https://media.lucidity.lat`** (**183,471** objects, **8,658,685,682 B** = **8.064 GiB** / **8.659 GB**, `1.341 GB` headroom under R2's 10 GB Free Tier). CORS allows `https://lucidity.lat` and `https://scarletpic.pages.dev` so `<canvas>` WebP→PNG export, GIF fetch, and WebGL2 `RefineFrame` texture uploads succeed cleanly. |
| **SEO & Manifest Build** | `tools/build-site.mjs` resolves origin via `--site-url` → `SITE_URL` → `CF_PAGES_URL` → `URL` → `site.config.json`, and media base via `--media-base` → `MEDIA_BASE` → `site.config.json`. Writes `public/robots.txt`, `public/sitemap.xml` (684 pages, 24,590 capped `<image:loc>` entries using `https://media.lucidity.lat/media/images/...`, `2.94 MiB`), syncs `public/data/manifest.json` (preserving & auto-discovering sharded AI tag files), and injects `<link rel="canonical">`, `<meta property="og:url">`, `<meta name="scarletpic-media-base">`, and `<link rel="preconnect" href="https://media.lucidity.lat" crossorigin>` into `public/index.html`. |
| **Line Endings & Git** | `.gitattributes` enforces `eol=lf` on all text/code/JSON/Markdown files and `binary` on `*.webp`, `*.gif`, `*.woff2`. `.gitignore` excludes `public/media/`, `.models/`, `.venv/`, `.venv*/`, `__pycache__/`, `.netlify/`, `*.pyc`. Historical `public/media/` blobs were stripped via `git-filter-repo` so `.git` stays lean. |

### Security Headers & CSP (Dual-File Parity)

Identical HTTP headers are declared in **both** `public/_headers` (Cloudflare Pages) and `netlify.toml` (enforced identical by `tools/check-site.mjs`):

```text
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https://media.lucidity.lat data: blob:; font-src 'self'; connect-src 'self' https://media.lucidity.lat; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
X-Frame-Options: DENY
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

Cache rules:
- `/media/*` → `public, max-age=31536000, immutable` (also applied directly on every R2 object)
- `/assets/*` → `public, max-age=3600, must-revalidate`
- `/data/*` and `/` → `public, max-age=0, must-revalidate`
- `/api/compose` → `Cache-Control: no-store`

### Runtime Media Base Resolution (`gallery_logic.js`)

`resolveRuntimeMediaBase(metaBase, manifestBase, locationLike)`:
- On production hosts (e.g. `lucidity.lat`, `scarletpic.pages.dev`), resolves `https://media.lucidity.lat/` from `<meta name="scarletpic-media-base">` or `manifest.json`.
- On `localhost` / `127.0.0.1`, defaults to `''` (local `public/media/`) unless `?media=remote` is passed in the query string (which activates `https://media.lucidity.lat/`). Passing `?media=local` on any host forces relative local paths.
- `mediaUrl(rel)` prefixes relative `media/...` paths with the active `mediaBase`, leaving `https://`, `data:`, and `blob:` URLs untouched.

---

## 2. Exact `tools/check-site.mjs` Invariants (DO NOT BREAK)

Run `npm run check` or `node tools/check-site.mjs --remote-media --require-complete-ai` after every change. Every check below is enforced with `node:assert/strict`:

1. **`mediaUrl` & Media Path Helpers (`public/assets/gallery_logic.js`)**
   - `normalizeMediaBase`, `mediaUrl`, `resolveRuntimeMediaBase` (`localhost`, `?media=remote`, `?media=local`), `pfpImagePath` (`.webp` / `.gif` / explicit `row.image`), `pfpThumbPath`, `isPfpAnimated`, and `inferItemStyle` (`real`, `anime`, `art`).
2. **PFPs Catalogue Integrity (`public/data/catalogue.json`)**
   - `brand === "ScarletPic"`, `Number.isInteger(count) && count > 0`, `images.length === count` (`65,570`), unique `row.id` values.
   - `Set(images.map(r => r.post))` must deeply equal `Set(Object.keys(posts))` (`6,039` posts).
   - `colors` and `palettes` aggregate counts must match actual image tallies exactly.
   - Pure logic unit tests for `filterRows`, `cleanTags`, and `paginateRows` across page sizes `[48, 96, 192]`.
3. **SEO, Sitemap Cap & Shard Resolution (`tools/build-site.mjs`)**
   - `SITEMAP_IMAGE_CAP_THRESHOLD = 25000`, `SITEMAP_MAX_BYTES = 18 MiB`, `CF_PAGES_SAFETY_BYTES = 24 MiB`.
   - Verifies `generateSeo()` page count, seed-17 ordering, `<image:loc>` capping for large catalogues (`> 25,000` images), `mediaBase` prefixing, `robots.txt`, empty-origin behavior, and rejection of invalid/credentialed URLs.
   - Verifies `resolveCategoryAi()` natural-sort discovery of sharded `data/*-*.json` files (ignoring `.tmp` files) and `validateAiShards()` duplicate-ID & score-threshold checks.
4. **Local vs Remote Media Mode**
   - When `--remote-media` is passed OR (`site.config.json` defines `mediaBase` and `public/media/` is absent), local disk existence checks for media files are skipped while strict relative `media/...` format checks remain enforced across every dataset.
5. **Static HTML, JS, CSS, Cloudflare Pages & Builder Checks**
   - `public/index.html` contains `<title>lucidity.lat`, zero static `<img ... src=...>`, zero duplicate `id="..."` attributes, and every literal `$('#some-id')` across `app.js`, `profiles_ui.js`, `collections_ui.js`, `builder_ui.js`, `prompt_bar.js`, and `refine_frame.js` exists in `public/index.html`.
   - **Banned-substring guard:** Case-insensitive regex scans all served HTML/JS/CSS and all 5 collection JSON datasets to guarantee zero legacy attribution/platform substrings (`BANNED_SUBSTRINGS` in `tools/ingest_profiles.py` and `tools/tag_collection_ai.py`) appear anywhere.
   - **Required literals in `app.js`:** `rootMargin:'0px',threshold:.01`, `while(activeLoads<4&&queue.length)`, `button.dataset.visible!=='true'`, and `fetchMergedAi(aiSpec, fieldKey)`.
   - **No redirects:** `netlify.toml` and all served files must not contain `[[redirects]]`, `http-equiv="refresh"`, `location.assign(`, or `location.replace(`.
   - **Cloudflare Pages & Builder invariants:** `wrangler.jsonc` defines `pages_build_output_dir = "public"` and Workers AI binding `"AI"`; `functions/api/compose.js` uses `context.env?.AI` in `onRequestPost`; `builder_ui.js` calls same-origin `fetch('/api/compose'` with zero external AI provider URLs; `prompt_bar.js` contains the `#version 300 es` fluted shader (`flute`, `lens`, `shine`, `bloom`, `grain`) and morphing `ARROW_UP`/`SQUARE` paths; `refine_frame.js` contains `#version 300 es`, `textureLod`, `LINEAR_MIPMAP_LINEAR`, and `crossOrigin = 'anonymous'`.
   - **Dual-file CSP parity:** `netlify.toml` and `public/_headers` `Content-Security-Policy` headers must match identically and allow `'self'` + `https://media.lucidity.lat` (and configured `site.config.json` `mediaBase`) in both `img-src` and `connect-src`.
   - **Cloudflare Pages 25 MiB per-file safety guard:** Every file in `public/data/` and `public/sitemap.xml` must be strictly `< 24 MiB` (`25,165,824` bytes). Currently max file is `public/data/catalogue.json` at `22,418,989 B` (`21.38 MiB`).
6. **Manifest & Sharded AI Tags Validation (All 5 Categories)**
   - Validates `public/data/manifest.json` (`version === 1`, `brand === "ScarletPic"`, exact category counts, valid relative `data/*.json` paths, valid string or non-empty shard array for each `ai` spec).
   - Validates every AI shard across all 5 categories: known IDs only, **0 duplicate IDs across shards**, unique tags per item, `category` in `['general', 'character']`, `score` in `[0, 1]`, `score + 0.00005 >= threshold`, sorted descending.
   - `--require-complete-ai` requires `aiCoverage === catalogue.count` (`65,570 / 65,570`).
7. **Unit Tests for Ready Profiles, Matching, Banners, Wallpapers, Builder & `/api/compose`**
   - Tests `profiles_ui.js` (`normalizeHex`, `profileColors`, `isGifPath`, `filterProfiles`, `canRenderLiveCard`, `resolveStageMode`), `collections_ui.js` (`indexMatchingItem`, `filterMatchingItems`, `indexWallpaperItem`, `filterWallpaperItems`, `extractBannersFromProfiles`, `filterBannerItems`), `builder_ui.js` (`parsePromptLocally`, `hexToLab`, `deltaE`, `scoreHarmony`, `pickHarmonizedPair`, `extractComboNitroColors`), and `functions/api/compose.js` (`sanitizeComposeSpec`, mocked Workers AI `onRequestPost`, 400 on empty prompt, 200 fallback on AI failure with zero leaked internals).

---

## 3. Exact JSON Schemas (`public/data/` — 17 files, 103.59 MiB total)

### 3.1 `public/data/manifest.json` (`930 B`)

```json
{
  "version": 1,
  "brand": "ScarletPic",
  "mediaBase": "https://media.lucidity.lat",
  "categories": {
    "pfps": {
      "count": 65570,
      "data": "data/catalogue.json",
      "ai": [
        "data/ai-tags.json",
        "data/ai-tags-yp-1.json",
        "data/ai-tags-yp-2.json",
        "data/ai-tags-yp-3.json",
        "data/ai-tags-anilaev-1.json",
        "data/ai-tags-anilaev-2.json",
        "data/ai-tags-anilaev-3.json"
      ]
    },
    "profiles": {
      "count": 2963,
      "data": "data/profiles.json",
      "ai": "data/profiles-ai-tags.json"
    },
    "matching": {
      "count": 3691,
      "data": "data/matching.json",
      "ai": "data/matching-ai-tags.json"
    },
    "banners": {
      "count": 2392,
      "data": "data/banners.json",
      "ai": "data/banners-ai-tags.json"
    },
    "wallpapers": {
      "count": 10286,
      "data": "data/wallpapers.json",
      "ai": "data/wallpapers-ai-tags.json"
    }
  }
}
```

### 3.2 `public/data/catalogue.json` (`21.38 MiB` · `65,570` PFPs · `6,039` posts)

- **Composition:** `8,213` original archive (`<post>-<nn>`) + `31,192` *Your Profile* (`yp-...`) + `26,165` *Anilaev* (`anilaev-...`).
- **Palettes:** `limited: 42,448`, `monochrome: 13,011`, `multicolor: 10,111`.
- **Colors:** `black: 3,632`, `blue: 7,174`, `brown: 7,991`, `cyan: 1,465`, `gray: 26,037`, `green: 1,181`, `orange: 6,347`, `pink: 1,822`, `purple: 1,966`, `red: 6,472`, `white: 581`, `yellow: 902`.
- **Styles:** `anime: 41,550`, `real: 12,828`, `art: 2,979`, inferred from AI tags for the `8,213` original archive rows. `944` rows are animated `.gif` (`ext: "gif"` / `animated: true`).

```json
{
  "id": "anilaev-47042-01",
  "name": "gray #0001",
  "color": "gray",
  "hex": "#c0c5d2",
  "palette": "limited",
  "paletteColors": ["blue", "purple", "pink"],
  "width": 588,
  "height": 592,
  "displayWidth": 588,
  "displayHeight": 592,
  "post": "anilaev-47042",
  "brightness": 0.783,
  "style": "anime",
  "animated": false,
  "source": "anilaev",
  "sourceLabel": "Anilaev"
}
```

### 3.3 Sharded PFP AI Tags (`7` shards · `65,570 / 65,570` · `1,016,141` predictions · `5,699` tags · `651` characters)

| Shard File | PFPs Covered | File Size |
| --- | ---: | ---: |
| `public/data/ai-tags.json` | 8,213 | 5.80 MiB |
| `public/data/ai-tags-yp-1.json` | 10,400 | 8.54 MiB |
| `public/data/ai-tags-yp-2.json` | 10,400 | 8.99 MiB |
| `public/data/ai-tags-yp-3.json` | 10,392 | 9.11 MiB |
| `public/data/ai-tags-anilaev-1.json` | 8,722 | 7.51 MiB |
| `public/data/ai-tags-anilaev-2.json` | 8,722 | 8.02 MiB |
| `public/data/ai-tags-anilaev-3.json` | 8,721 | 8.02 MiB |

Every shard shares the schema `{ "model": "SmilingWolf/wd-swinv2-tagger-v3", "parameters": { "threshold": 0.35, "character_threshold": 0.85 }, "images": { "<id>": [ { "tag": "...", "score": 0.95, "category": "general" } ] }, ... }` and is merged in parallel by `fetchMergedAi(aiSpec, 'images')` in `app.js`.

### 3.4 `public/data/profiles.json` (`2.23 MiB` · `2,963` profiles) & `profiles-ai-tags.json` (`4.14 MiB`)

- **Totals:** `2,963` profiles (`2,945` Full Kits / `99.4%`, `363` paired kits, `807` animated GIF kits, `7` partial, `11` preview-only) across **7** sources: `yudzuruhub` (277), `ketaksetamin` (896), `dscrdprfl` (266), `disocordprofile` (205), `reicawi` (290), `delhope_discord` (213), `community` (*Your Profile*, 816).
- **AI Tags:** `2,963 / 2,963` profiles tagged (`76,486` predictions, `3,088` distinct tags, `191` distinct characters) under root key `"profiles"`.
- **Path rule:** `pfp`, `banner`, `pfp2`, `banner2` must be relative `media/profiles/...` paths and must never point to `*-preview.*` or `*-thumb.*`.

### 3.5 `public/data/matching.json` (`2.33 MiB` · `3,691` pairs) & `matching-ai-tags.json` (`5.19 MiB`)

- **Sources:** `avatarka_oboi7` (*Avatarka Pairs*, 1,416), `anilaev` (*Anilaev Pairs*, 480), `community` (*Your Profile*, 1,795; `120` animated GIF pairs).
- **Item fields:** `id`, `source`, `sourceLabel`, `name`, `date`, `postUrl`, `thumb1`, `thumb2`, `image1`, `image2`, `width1`, `height1`, `width2`, `height2`, `color`, `palette`, `paletteColors`, `brightness`, `tags`.
- **AI Tags:** `3,691 / 3,691` items tagged (`95,015` predictions, `3,360` distinct tags, `362` distinct characters) under root key `"items"` (merged across `image1` + `image2` by max score per tag).

### 3.6 `public/data/banners.json` (`1.24 MiB` · `2,392` items) & `banners-ai-tags.json` (`1.81 MiB`)

- **Sources:** `community` (*Your Profile*, 2,392: `951` anime, `925` art, `516` real, `843` animated GIFs). At runtime, `app.js` also surfaces banners extracted from `profiles.json` (`extractBannersFromProfiles`).
- **Item fields:** `id`, `source`, `sourceLabel`, `name`, `date`, `style`, `animated`, `thumb`, `image`, `width`, `height`, `hex`, `colors` (`[primary, accent]` Nitro pair), `color`, `palette`, `paletteColors`, `brightness`, `tags`.
- **AI Tags:** `2,392 / 2,392` items tagged (`32,270` predictions, `2,176` distinct tags, `169` distinct characters) under root key `"items"`.

### 3.7 `public/data/wallpapers.json` (`4.11 MiB` · `10,286` items) & `wallpapers-ai-tags.json` (`5.18 MiB`)

- **Sources:** `iwals` (*iWals*, 10,027), `community` (*Your Profile*, 259).
- **Item fields:** `id`, `source`, `sourceLabel`, `name`, `date`, `postUrl`, `thumb`, `image`, `width`, `height`, `color`, `palette`, `paletteColors`, `brightness`, `tags`.
- **AI Tags:** `10,286 / 10,286` items tagged (`94,324` predictions, `2,026` distinct tags, `53` distinct characters) under root key `"items"`.

---

## 4. Profile Builder Studio & Workers AI `/api/compose`

### Architecture

1. **`public/assets/prompt_bar.js` (`PromptBar`):**
   - Renders a custom WebGL2 fluted-light optical lens backdrop (`#version 300 es`, uniforms `resolution`, `time`, `power`, `accent`) with graceful fallback when WebGL2 is unavailable.
   - Supports 5 harmony effort levels (`wild`, `loose`, `balanced`, `tight`, `max`), 5 style modes (`any`, `anime`, `real`, `art`, `animated`), 8 `@Quick Presets`, 8 `/slash` commands, and 12-vertex smooth `requestAnimationFrame` SVG path morphing (`ARROW_UP` ↔ `SQUARE`).
2. **`public/assets/refine_frame.js` (`RefineFrame`):**
   - WebGL2 (`#version 300 es`) progressive reveal overlay for Builder PFP & Banner slots: loads R2 images with `crossOrigin = 'anonymous'`, generates mipmaps (`LINEAR_MIPMAP_LINEAR`), and sweeps a 3-octave FBM diagonal ink/cloud veil from blurry `textureLod` (`mipLevel = 4.6`) to crisp (`0.0`) with a luminous leading edge. Falls back to CSS transitions if WebGL2 or CORS texture upload is unavailable.
3. **`functions/api/compose.js` (`POST /api/compose`):**
   - Private Cloudflare Pages Function bound to `env.AI` in `wrangler.jsonc`.
   - Enforces a `4,096 B` bounded request body read and `300`-char prompt limit.
   - Calls `@cf/meta/llama-3.1-8b-instruct-fast` with structured `response_format: { type: 'json_schema', json_schema }` (`4,500 ms` timeout), falling back to `@cf/meta/llama-3.2-3b-instruct`, and finally to `parsePromptFallback()` (deterministic bilingual FR/EN keyword + synonym parser).
   - `sanitizeComposeSpec()` guarantees strict output shape `{ style, colors, moodTags, animated, nitroColors }` with allowlisted colors, sanitized tags (banned substrings stripped), valid uppercase `#RRGGBB` Nitro hex pairs, and **zero leaked model/provider/error internals**.
4. **`public/assets/builder_ui.js`:**
   - Calls same-origin `POST /api/compose` (falling back seamlessly to `parsePromptLocally()` offline or if static hosting has no `/api/compose`).
   - Scores PFP + Banner pairs (`scoreHarmony`) via sRGB→CIELAB perceptual `deltaE`, dominant/palette color overlap, AI mood tag affinity, style consistency, and effort tightness (`pickHarmonizedPair`).
   - Provides independent PFP / Banner / Nitro Color locks, 30-step undo/redo history, custom combo saving (`savedCombos` in `localStorage` v2), and one-click Discord PNG/GIF exports.

---

## 5. GPU AI Tagging Pipeline (`tools/tag_collection_ai.py` & `tools/tag_profiles_ai.py`)

- **Model:** `SmilingWolf/wd-swinv2-tagger-v3` (`model.onnx` ~467 MB + `selected_tags.csv` ~308 KB), cached offline in `<repo-root>/.models/` (gitignored).
- **Preprocessing:** Open image (`seek(0)` for animated GIF/WebP) → `exif_transpose()` → `RGB` → center-paste on white square canvas → `448×448` `BICUBIC` resize → `float32 [0..255]` → RGB→**BGR**.
- **Thresholds:** `general` (`category == 0`): `0.35`; `character` (`category == 4`): `0.85`; rating (`category == 9`): **excluded**. Scores rounded to 4 decimals, sorted descending, banned substrings stripped.
- **DirectML Runtime:** Keep separate venvs for `tools/requirements-ai-directml.txt` and `tools/requirements-ai.txt`. DirectML uses `enable_mem_pattern = False`, `ORT_SEQUENTIAL`, static `batch_size` override (`--batch 4`), and `DmlExecutionProvider` (`~13.5–13.8 imgs/sec` verified on consumer Radeon GPU), with automatic CPU fallback.
- **Sharding (`tools/tag_collection_ai.py`):** Supports `--media-root <dir>` (reading media from external staging once `public/media/` is offloaded to R2), `--existing-shards` (skip already-tagged IDs), and `--shard-prefix <name> --max-items-per-shard <N>` so no AI JSON shard approaches Cloudflare Pages' 25 MiB per-file ceiling.

---

## 6. Frontend Architecture (`public/assets/`)

### Module Breakdown

| File | Responsibility |
| --- | --- |
| `public/index.html` | Topbar (`.nav-track` with `#nav-glider` across `PFPs`, `Profiles`, `Builder`, `Matching`, `Banners`, `Wallpapers`, plus `#nav-saved` pill & `#about-button`), `.sidebar` (`#filter-controls`), `.workspace` (`#saved-switcher` with 6 tabs, `#search`, `.density-track`, `#gallery-viewport` > `#gallery-grid`, `#pagination`, `#builder-studio`), 5 `<dialog>` viewers (`#viewer`, `#profile-viewer`, `#matching-viewer`, `#banner-viewer`, `#wallpaper-viewer`), `#about-dialog`, `#toast`. |
| `public/assets/app.js` | Manifest-driven lazy category loader (`ensureCategoryLoaded`), parallel sharded AI tag merger (`fetchMergedAi`), URL & hash deep-link router, `localStorage` `v2` migration & backup export/import, virtualized card grid (`calculateLayout`, `renderWindow`), 4-concurrent `IntersectionObserver` loader, keyboard shortcuts, WebGL `#waves` shader. |
| `public/assets/gallery_logic.js` | Pure exported helpers tested by `check-site.mjs`: `normalizeMediaBase`, `setMediaBase`, `getMediaBase`, `mediaUrl`, `resolveRuntimeMediaBase`, `pfpImagePath`, `pfpThumbPath`, `isPfpAnimated`, `inferItemStyle`, `downloadMediaAsset`, `cleanTags`, `computedTags`, `discoveryHash` (FNV-1a 32-bit), `filterRows`, `paginateRows`. |
| `public/assets/profiles_ui.js` | Ready Profiles indexing, filtering, interactive Discord Nitro card (`split` / `live` / `mockup`), Partner 1/2 switching, and lossless PNG / direct GIF exports. |
| `public/assets/collections_ui.js` | Matching Pairs, Banners (including Ready Profile banner extraction), and Wallpapers indexing, filters, virtual cards, and modal viewers. |
| `public/assets/builder_ui.js` | Profile Builder Studio controller, CIELAB/HSV harmony engine, Lock-and-Roll, history stack, live Nitro card, and combo kit download/save. |
| `public/assets/prompt_bar.js` | WebGL2 fluted-light composer bar, effort/style controls, `@Presets`, `/slash` command palette, and morphing send glyph. |
| `public/assets/refine_frame.js` | WebGL2 mipmap diagonal reveal shader (`textureLod`) with CORS-safe R2 texture loading and CSS fallback. |
| `public/assets/style.css` | Full dark crimson glass design system, Builder studio layout, Nitro gradient card styles, and responsive breakpoints. |

### Boot & Lazy Loading

`boot()` fetches `data/manifest.json` first, resolves `mediaBase` via `<meta name="scarletpic-media-base">` + `manifest.mediaBase` + `location`, then loads **only** the active view's category JSON + sharded AI tags (plus any hash deep-link category, or `pfps` + `profiles` + `banners` when opening `?view=builder`). Switching tabs loads other categories on demand and caches promises in `categoryPromises`.

### URL Routing & Deep-Links (`syncURL()` & `syncFromHash()`)

- **PFPs (default):** `?q=&color=&palette=&tag=&sort=&page=&size=` (`sort`: `discover`, `newest`, `oldest`, `bright`, `dark`, `name`).
- **Ready Profiles:** `?view=profiles&q=&color=&tag=&kit=&source=&sort=&page=&size=` (`kit`: `full` | `preview`; `sort`: `featured`, `newest`, `random`, `name`).
- **Profile Builder Studio:** `?view=builder`.
- **Matching Pairs:** `?view=matching&q=&color=&palette=&tag=&source=&sort=&page=&size=`.
- **Banners:** `?view=banners&q=&color=&style=&tag=&source=&sort=&page=&size=`.
- **Wallpapers:** `?view=wallpapers&q=&color=&palette=&tag=&source=&sort=&page=&size=`.
- **Saved collection:** `?view=saved&saved=<pfps|profiles|matching|banners|wallpapers|combos>`.
- **Modal hash deep-links:** `#image=<id>`, `#profile=<id>`, `#matching=<id>`, `#banner=<id>`, `#wallpaper=<id>`.
- **Dynamic SEO meta:** Any non-default view/filter sets `<meta name="robots" content="noindex,follow">`; default PFPs pages set `index,follow` and update `<link rel="canonical">` with `?page=N` for `page > 1`.

### `localStorage` & User Backup Schema (`v2`)

- **Storage key:** `scarletpic-collection-v2` (auto-migrates `scarletpic-collection-v1` and the legacy fallback key in `app.js` on first load).
- **Export / Import (`Tags & tools`):** Exports `ScarletPic-my-collection.json` (`schema: "scarletpic-user-data-v2"`) containing `savedByCategory` (`pfps`, `profiles`, `matching`, `banners`, `wallpapers`), `savedCombos`, `tags`, `ai`, and `aiModel`, plus backward-compatible `saved` / `savedProfiles` arrays. Import accepts files `<= 25 MB` (v2/v1 backups or raw WD14 `ai-tags.json`).

---

## 7. Storage Split: Lean Git + Cloudflare R2 (`scarletpic-media`)

All binary media was migrated off Git onto **Cloudflare R2 Standard** (`https://media.lucidity.lat`), and historical `public/media/` blobs were pruned via `git-filter-repo`.

| Store | Contents | Objects / Files | Size | Free-Tier / Cap Headroom |
| --- | --- | ---: | ---: | --- |
| **Cloudflare R2 (`scarletpic-media`)** | `media/images/` (65,570), `media/thumbs/` (65,570), `media/wallpapers/` (20,572), `media/matching/` (14,764), `media/profiles/` (12,211), `media/banners/` (4,784) | **183,471 objects** | **8.659 GB** (`8.064 GiB`) | `1.341 GB` under R2's 10 GB Standard Free Tier |
| **Cloudflare Pages (`public/` + `functions/`)** | HTML/CSS/JS/fonts + `public/data/` (17 JSONs, `103.59 MiB`) + `sitemap.xml` (`2.94 MiB`) + `/api/compose` | ~36 files | ~107 MiB total | Max single file `21.38 MiB` (`< 24 MiB` guard / `< 25 MiB` CF Pages cap) |
| **Git Repository (`.git`)** | Source code, tools, functions, docs, and JSON datasets (`public/media/` gitignored) | — | Lean (text/JSON only) | Well below GitHub's 1 GB soft recommendation |

### Adding Future Assets Safely

1. Encode new WebP/GIF assets into an external staging directory mirroring `media/<category>/...` (never re-add `public/media/` to Git).
2. Upload new objects to R2 `scarletpic-media` with `Cache-Control: public, max-age=31536000, immutable` and verify total bucket usage stays under 10 GB.
3. Run `tools/tag_collection_ai.py --media-root <staging-dir>` (or `tools/tag_profiles_ai.py`), using `--shard-prefix` + `--max-items-per-shard` whenever an AI tag file would exceed ~10 MiB (and keep `catalogue.json` strictly `< 24 MiB`).
4. Run `npm run build` and `node tools/check-site.mjs --remote-media --require-complete-ai` before committing and deploying via `npx wrangler pages deploy public --project-name scarletpic --branch main`.
