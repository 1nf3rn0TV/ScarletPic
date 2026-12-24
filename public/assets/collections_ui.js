import {cleanTags, discoveryHash, downloadMediaAsset, inferItemStyle, isGifPath, mediaUrl} from './gallery_logic.js';
import {PROFILE_SWATCHES, normalizeHex} from './profiles_ui.js';
import {createMorphStage, attachSwipeNav} from './morph_stage.js';

const COLOR_ORDER = ['black', 'white', 'gray', 'red', 'pink', 'purple', 'blue', 'cyan', 'green', 'yellow', 'orange', 'brown'];
const PALETTE_NAMES = {multicolor: 'Multicolor', limited: 'Limited palette', monochrome: 'Monochrome'};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const icon = name => `<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${name}"/></svg>`;
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
const titleCase = text => text ? text[0].toUpperCase() + text.slice(1) : '';
const niceTag = tag => String(tag || '').replaceAll('_', ' ');

function normalizeAiList(rawAi) {
  if (!Array.isArray(rawAi)) return [];
  const seen = new Set();
  const out = [];
  for (const item of rawAi) {
    const rawTag = typeof item === 'string' ? item : item?.tag;
    if (typeof rawTag !== 'string') continue;
    const tag = rawTag.trim().toLowerCase().replace(/\s+/g, '_').slice(0, 50);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push({
      tag,
      score: typeof item?.score === 'number' ? item.score : null,
      category: item?.category || 'general'
    });
    if (out.length >= 100) break;
  }
  return out;
}

export function indexMatchingItem(item, aiTagsById = {}, sourcesMap = {}) {
  const sourceLabel = item.sourceLabel || sourcesMap[item.source]?.label || titleCase(item.source || 'Archive');
  const aiTags = normalizeAiList(aiTagsById[item.id]);
  const styleTags = cleanTags([...(Array.isArray(item.tags) ? item.tags : []), 'matching', 'duo']);
  const paletteColors = cleanTags([item.color, ...(Array.isArray(item.paletteColors) ? item.paletteColors : [])]);
  const color = String(item.color || '').toLowerCase();
  const palette = String(item.palette || '').toLowerCase();
  const tagSet = new Set([
    ...styleTags,
    ...aiTags.map(entry => entry.tag),
    ...(color ? [color] : []),
    ...paletteColors,
    ...(palette ? [palette] : [])
  ]);
  const dateMs = item.date ? Date.parse(item.date) : 0;
  const brightness = typeof item.brightness === 'number' && Number.isFinite(item.brightness) ? item.brightness : 0.5;
  const search = [
    item.name || '',
    item.id || '',
    item.source || '',
    sourceLabel,
    color,
    palette,
    paletteColors.join(' '),
    'matching pair duo couple',
    styleTags.join(' '),
    aiTags.map(entry => entry.tag).join(' ')
  ].join(' ').toLowerCase().replaceAll('_', ' ');

  return {
    ...item,
    color,
    palette,
    brightness,
    sourceLabel,
    styleTags,
    aiTags,
    paletteColors: paletteColors.length ? paletteColors : (color ? [color] : []),
    tagSet,
    dateMs: Number.isFinite(dateMs) ? dateMs : 0,
    search
  };
}

export function indexWallpaperItem(item, aiTagsById = {}, sourcesMap = {}) {
  const sourceLabel = item.sourceLabel || sourcesMap[item.source]?.label || titleCase(item.source || 'Archive');
  const aiTags = normalizeAiList(aiTagsById[item.id]);
  const styleTags = cleanTags([
    ...(Array.isArray(item.tags) ? item.tags : []),
    'wallpaper',
    'portrait',
    ...(typeof item.brightness === 'number' && item.brightness < 0.2 ? ['dark'] : typeof item.brightness === 'number' && item.brightness > 0.8 ? ['bright'] : [])
  ]);
  const paletteColors = cleanTags([item.color, ...(Array.isArray(item.paletteColors) ? item.paletteColors : [])]);
  const color = String(item.color || '').toLowerCase();
  const palette = String(item.palette || '').toLowerCase();
  const tagSet = new Set([
    ...styleTags,
    ...aiTags.map(entry => entry.tag),
    ...(color ? [color] : []),
    ...paletteColors,
    ...(palette ? [palette] : [])
  ]);
  const dateMs = item.date ? Date.parse(item.date) : 0;
  const brightness = typeof item.brightness === 'number' && Number.isFinite(item.brightness) ? item.brightness : 0.5;
  const search = [
    item.name || '',
    item.id || '',
    item.source || '',
    sourceLabel,
    color,
    palette,
    paletteColors.join(' '),
    'wallpaper phone lockscreen portrait',
    styleTags.join(' '),
    aiTags.map(entry => entry.tag).join(' ')
  ].join(' ').toLowerCase().replaceAll('_', ' ');

  return {
    ...item,
    color,
    palette,
    brightness,
    sourceLabel,
    styleTags,
    aiTags,
    paletteColors: paletteColors.length ? paletteColors : (color ? [color] : []),
    tagSet,
    dateMs: Number.isFinite(dateMs) ? dateMs : 0,
    search
  };
}

function filterCollectionItems(items, cState, savedSet = new Set(), savedOnly = false) {
  const terms = String(cState.query || '').trim().toLowerCase().replaceAll('_', ' ').split(/\s+/).filter(Boolean);
  const result = items.filter(item => {
    if (savedOnly && !savedSet.has(item.id)) return false;
    if (cState.color && item.color !== cState.color) return false;
    if (cState.palette && item.palette !== cState.palette) return false;
    if (cState.tag && !item.tagSet.has(cState.tag)) return false;
    if (cState.source && item.source !== cState.source) return false;
    if (terms.length && !terms.every(term => item.search.includes(term))) return false;
    return true;
  });

  switch (cState.sort) {
    case 'newest':
      result.sort((a, b) => (b.dateMs - a.dateMs) || b.id.localeCompare(a.id));
      break;
    case 'oldest':
      result.sort((a, b) => (a.dateMs - b.dateMs) || a.id.localeCompare(b.id));
      break;
    case 'bright':
      result.sort((a, b) => (b.brightness - a.brightness) || b.id.localeCompare(a.id));
      break;
    case 'dark':
      result.sort((a, b) => (a.brightness - b.brightness) || b.id.localeCompare(a.id));
      break;
    case 'name':
      result.sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, {numeric: true}));
      break;
    default: {
      const scores = new Map(result.map(item => [item.id, discoveryHash(item.id, cState.seed || 17)]));
      result.sort((a, b) => scores.get(a.id) - scores.get(b.id));
      break;
    }
  }
  return result;
}

export const filterMatchingItems = (items, mState, savedSet = new Set(), savedOnly = false) =>
  filterCollectionItems(items, mState, savedSet, savedOnly);

export const filterWallpaperItems = (items, wState, savedSet = new Set(), savedOnly = false) =>
  filterCollectionItems(items, wState, savedSet, savedOnly);

export function indexBannerItem(item, aiTagsById = {}, sourcesMap = {}) {
  const sourceLabel = item.sourceLabel || sourcesMap[item.source]?.label || titleCase(item.source || 'Archive');
  const aiTags = normalizeAiList(aiTagsById[item.id] || item.aiTags);
  const animated = Boolean(item.animated || isGifPath(item.image));
  const styleTags = cleanTags([
    ...(Array.isArray(item.tags) ? item.tags : []),
    'banner',
    animated ? 'animated' : 'static',
    ...(typeof item.brightness === 'number' && item.brightness < 0.2 ? ['dark'] : typeof item.brightness === 'number' && item.brightness > 0.8 ? ['bright'] : [])
  ]);
  const color = String(item.color || '').toLowerCase();
  const palette = String(item.palette || '').toLowerCase();
  const paletteColors = cleanTags([color, ...(Array.isArray(item.paletteColors) ? item.paletteColors : [])]);
  const rawColors = Array.isArray(item.colors) ? item.colors : [];
  const primaryHex = normalizeHex(rawColors[0] || item.hex || PROFILE_SWATCHES[color] || '#24232A', '#24232A');
  const accentHex = normalizeHex(rawColors[1] || '', primaryHex === '#24232A' ? '#8C1D24' : primaryHex);
  const style = inferItemStyle({...item, styleTags, aiTags});

  const tagSet = new Set([
    ...styleTags,
    style,
    ...aiTags.map(entry => entry.tag),
    ...(color ? [color] : []),
    ...paletteColors,
    ...(palette ? [palette] : [])
  ]);
  const dateMs = item.date ? Date.parse(item.date) : 0;
  const brightness = typeof item.brightness === 'number' && Number.isFinite(item.brightness) ? item.brightness : 0.45;
  const search = [
    item.name || '',
    item.id || '',
    item.source || '',
    sourceLabel,
    style,
    animated ? 'animated gif' : 'static',
    color,
    palette,
    paletteColors.join(' '),
    primaryHex,
    accentHex,
    'banner header discord',
    styleTags.join(' '),
    aiTags.map(entry => entry.tag).join(' ')
  ].join(' ').toLowerCase().replaceAll('_', ' ');

  return {
    ...item,
    color,
    palette,
    hex: primaryHex,
    colors: [primaryHex, accentHex],
    brightness,
    animated,
    style,
    sourceLabel,
    styleTags,
    aiTags,
    paletteColors: paletteColors.length ? paletteColors : (color ? [color] : []),
    tagSet,
    dateMs: Number.isFinite(dateMs) ? dateMs : 0,
    search
  };
}

export function extractBannersFromProfiles(profiles = []) {
  const seenPaths = new Set();
  const out = [];
  for (const profile of profiles) {
    const candidates = [
      {path: profile.banner, suffix: '', label: profile.name ? `${profile.name} Banner` : `Banner #${profile.number || profile.id}`},
      {path: profile.banner2, suffix: '-p2', label: profile.name ? `${profile.name} Banner 2` : `Banner #${profile.number || profile.id} (2)`}
    ];
    for (const cand of candidates) {
      if (!cand.path || seenPaths.has(cand.path)) continue;
      seenPaths.add(cand.path);
      const colors = Array.isArray(profile.resolvedColors) ? profile.resolvedColors : (Array.isArray(profile.colors) ? profile.colors : []);
      const indexed = indexBannerItem({
        id: `pb-${profile.id}${cand.suffix}`,
        profileId: profile.id,
        source: profile.source,
        sourceLabel: profile.sourceLabel,
        name: cand.label,
        date: profile.date || '',
        postUrl: profile.postUrl || '',
        thumb: cand.path,
        image: cand.path,
        width: profile.bannerWidth || 960,
        height: profile.bannerHeight || 420,
        hex: colors[0] || PROFILE_SWATCHES[profile.color] || '#24232A',
        colors: colors.length >= 2 ? colors : [colors[0] || '#24232A', '#8C1D24'],
        color: profile.color || '',
        palette: profile.palette || 'limited',
        paletteColors: profile.paletteColors || [],
        brightness: profile.brightness,
        animated: isGifPath(cand.path),
        tags: profile.styleTags || profile.tags || [],
        aiTags: profile.aiTags || []
      });
      out.push(indexed);
    }
  }
  return out;
}

export function filterBannerItems(items, bState, savedSet = new Set(), savedOnly = false) {
  const base = items.filter(item => {
    if (bState.style === 'animated') return item.animated;
    if (bState.style && bState.style !== 'any' && item.style !== bState.style) return false;
    return true;
  });
  return filterCollectionItems(base, bState, savedSet, savedOnly);
}

export function buildCollectionTagOptions(items) {
  const counts = new Map();
  for (const item of items) {
    const seen = new Set();
    for (const tag of item.styleTags || []) seen.add(tag);
    for (const entry of item.aiTags || []) seen.add(entry.tag);
    for (const tag of seen) counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([value, count]) => ({value, label: niceTag(value), count}));
}

export function buildCollectionColorCounts(items, declaredColors = null) {
  const counts = {};
  for (const item of items) {
    const bucket = String(item.color || '').toLowerCase();
    if (!bucket) continue;
    counts[bucket] = (counts[bucket] || 0) + 1;
  }
  const source = Object.keys(counts).length ? counts : (declaredColors || {});
  const ordered = {};
  const keys = Object.keys(source).sort((a, b) => {
    const diff = (source[b] || 0) - (source[a] || 0);
    if (diff !== 0) return diff;
    const ai = COLOR_ORDER.indexOf(a), bi = COLOR_ORDER.indexOf(b);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
  for (const key of keys) {
    if ((source[key] || 0) > 0) ordered[key] = source[key];
  }
  return ordered;
}

export function buildCollectionPaletteCounts(items) {
  const counts = {multicolor: 0, limited: 0, monochrome: 0};
  for (const item of items) {
    if (Object.hasOwn(counts, item.palette)) counts[item.palette]++;
  }
  return counts;
}

export function createMatchingCard(item, {isSaved, onOpen, onToggleSave, onRetry}) {
  const thumb1 = mediaUrl(item.thumb1 || item.image1 || '');
  const thumb2 = mediaUrl(item.thumb2 || item.image2 || '');
  const anim1 = isGifPath(item.image1) ? mediaUrl(item.image1) : '';
  const anim2 = isGifPath(item.image2) ? mediaUrl(item.image2) : '';
  const hasAnim = Boolean(anim1 || anim2);
  const card = document.createElement('article');
  card.className = 'image-card matching-card';
  card.dataset.id = item.id;
  card.setAttribute('role', 'listitem');

  const subtitle = [item.sourceLabel, PALETTE_NAMES[item.palette] || titleCase(item.color)].filter(Boolean).join(' · ');
  card.innerHTML = `
    <button class="image-open matching-open${hasAnim ? ' has-gif' : ''}" aria-label="Open ${escapeHTML(item.name)}" data-id="${escapeHTML(item.id)}" data-thumb-src="${escapeHTML(thumb1)}" data-thumb-src2="${escapeHTML(thumb2)}"${anim1 ? ` data-anim-src="${escapeHTML(anim1)}"` : ''}${anim2 ? ` data-anim-src2="${escapeHTML(anim2)}"` : ''}>
      <span class="skeleton" aria-hidden="true"></span>
      <span class="matching-duo-stage">
        <span class="matching-half"><img width="320" height="320" alt="${escapeHTML(item.name)} partner 1" decoding="async"></span>
        <span class="matching-divider" aria-hidden="true"><span class="matching-heart-badge">${icon('heart')}</span></span>
        <span class="matching-half"><img width="320" height="320" alt="${escapeHTML(item.name)} partner 2" decoding="async"></span>
      </span>
      <span class="card-error">${icon('refresh')} Retry pair</span>
      <span class="profile-badges" aria-hidden="true"><span class="p-badge p-badge-match">Duo Pair</span>${hasAnim ? '<span class="p-badge p-badge-anim">GIF</span>' : ''}</span>
    </button>
    <div class="card-caption">
      <div class="caption-meta">
        <span class="card-name">${escapeHTML(item.name)}</span>
        <span class="card-palette">${escapeHTML(subtitle)}</span>
      </div>
      <button class="card-save ${isSaved ? 'saved' : ''}" aria-label="${isSaved ? 'Unsave' : 'Save'} ${escapeHTML(item.name)}" aria-pressed="${isSaved}">${icon('heart')}</button>
    </div>`;

  $('.image-open', card).addEventListener('click', event => {
    if (event.currentTarget.classList.contains('failed')) onRetry(event.currentTarget);
    else onOpen(item);
  });
  $('.card-save', card).addEventListener('click', () => onToggleSave(item.id));
  return card;
}

export function createBannerCard(item, {isSaved, onOpen, onToggleSave, onRetry}) {
  const thumbSrc = mediaUrl(item.thumb || item.image || '');
  const animSrc = (item.animated || isGifPath(item.image)) && item.image && isGifPath(item.image) && item.image !== item.thumb
    ? mediaUrl(item.image)
    : '';
  const [p1, p2] = Array.isArray(item.colors) && item.colors.length >= 2
    ? item.colors
    : [item.hex || '#24232A', '#8C1D24'];
  const card = document.createElement('article');
  card.className = 'image-card banner-card';
  card.dataset.id = item.id;
  card.setAttribute('role', 'listitem');
  card.style.setProperty('--p1', p1);
  card.style.setProperty('--p2', p2);

  const badges = [];
  if (item.animated || animSrc) badges.push('<span class="p-badge p-badge-anim">GIF</span>');
  if (item.style) badges.push(`<span class="p-badge">${escapeHTML(item.style === 'real' ? 'IRL' : titleCase(item.style))}</span>`);

  const resLabel = item.width && item.height ? `${item.width}×${item.height}` : '';
  const subtitle = [item.sourceLabel, titleCase(item.color)].filter(Boolean).join(' · ');
  card.innerHTML = `
    <button class="image-open banner-open${animSrc ? ' has-gif' : ''}" aria-label="Open ${escapeHTML(item.name)}" data-id="${escapeHTML(item.id)}" data-thumb-src="${escapeHTML(thumbSrc)}"${animSrc ? ` data-anim-src="${escapeHTML(animSrc)}"` : ''}>
      <span class="skeleton" aria-hidden="true"></span>
      <img width="480" height="218" alt="${escapeHTML(item.name)}" decoding="async">
      <span class="card-error">${icon('refresh')} Retry banner</span>
      ${badges.length ? `<span class="profile-badges" aria-hidden="true">${badges.join('')}</span>` : ''}
      ${resLabel ? `<span class="wallpaper-res-badge" aria-hidden="true">${escapeHTML(resLabel)}</span>` : ''}
    </button>
    <div class="card-caption">
      <div class="caption-meta">
        <span class="card-name">${escapeHTML(item.name)}</span>
        <span class="profile-sub-meta">
          <span class="color-duo" aria-hidden="true"><i class="duo-a"></i><i class="duo-b"></i></span>
          <span class="card-palette">${escapeHTML(subtitle)}</span>
        </span>
      </div>
      <button class="card-save ${isSaved ? 'saved' : ''}" aria-label="${isSaved ? 'Unsave' : 'Save'} ${escapeHTML(item.name)}" aria-pressed="${isSaved}">${icon('heart')}</button>
    </div>`;

  $('.image-open', card).addEventListener('click', event => {
    if (event.currentTarget.classList.contains('failed')) onRetry(event.currentTarget);
    else onOpen(item);
  });
  $('.card-save', card).addEventListener('click', () => onToggleSave(item.id));
  return card;
}

export function createWallpaperCard(item, {isSaved, onOpen, onToggleSave, onRetry}) {
  const thumbSrc = mediaUrl(item.thumb || item.image || '');
  const card = document.createElement('article');
  card.className = 'image-card wallpaper-card';
  card.dataset.id = item.id;
  card.setAttribute('role', 'listitem');

  const resLabel = item.width && item.height ? `${item.width}×${item.height}` : '';
  const subtitle = [resLabel, item.sourceLabel || PALETTE_NAMES[item.palette]].filter(Boolean).join(' · ');
  card.innerHTML = `
    <button class="image-open wallpaper-open" aria-label="Open ${escapeHTML(item.name)}" data-id="${escapeHTML(item.id)}" data-thumb-src="${escapeHTML(thumbSrc)}">
      <span class="skeleton" aria-hidden="true"></span>
      <img width="320" height="568" alt="${escapeHTML(item.name)}" decoding="async">
      <span class="card-error">${icon('refresh')} Retry wallpaper</span>
      ${resLabel ? `<span class="wallpaper-res-badge" aria-hidden="true">${escapeHTML(resLabel)}</span>` : ''}
    </button>
    <div class="card-caption">
      <div class="caption-meta">
        <span class="card-name">${escapeHTML(item.name)}</span>
        <span class="card-palette">${escapeHTML(subtitle)}</span>
      </div>
      <button class="card-save ${isSaved ? 'saved' : ''}" aria-label="${isSaved ? 'Unsave' : 'Save'} ${escapeHTML(item.name)}" aria-pressed="${isSaved}">${icon('heart')}</button>
    </div>`;

  $('.image-open', card).addEventListener('click', event => {
    if (event.currentTarget.classList.contains('failed')) onRetry(event.currentTarget);
    else onOpen(item);
  });
  $('.card-save', card).addEventListener('click', () => onToggleSave(item.id));
  return card;
}

function renderPaletteTokens(container, item, onPickColor) {
  container.replaceChildren();
  const colors = item.paletteColors?.length ? item.paletteColors : (item.color ? [item.color] : []);
  for (const color of colors) {
    const btn = document.createElement('button');
    btn.className = 'palette-token';
    btn.innerHTML = `<span class="swatch" style="--swatch:${PROFILE_SWATCHES[color] || '#666'}"></span>${escapeHTML(titleCase(color))}`;
    btn.title = `Filter by ${color}`;
    btn.addEventListener('click', () => onPickColor(color));
    container.append(btn);
  }
}

function renderTagButtons(container, tags, onPickTag, isAi = false) {
  container.replaceChildren();
  for (const entry of tags) {
    const tag = typeof entry === 'string' ? entry : entry.tag;
    const score = typeof entry?.score === 'number' ? entry.score : null;
    const span = document.createElement('span');
    span.className = 'tag';
    const btn = document.createElement('button');
    btn.textContent = niceTag(tag);
    btn.style.padding = '0';
    btn.title = isAi
      ? `AI prediction${score !== null ? ` (${Math.round(score * 100)}%)` : ''}`
      : `Filter by ${niceTag(tag)}`;
    btn.addEventListener('click', () => onPickTag(tag));
    span.append(btn);
    container.append(span);
  }
}

export function createMatchingViewer({
  getFiltered,
  isSaved,
  onToggleSave,
  onFilterTag,
  onFilterColor,
  toast,
  onPauseScroll,
  onResumeScroll
}) {
  const dialog = $('#matching-viewer');
  const stage = $('#mv-stage');
  const img1 = $('#mv-img-1');
  const img2 = $('#mv-img-2');
  const errBox = $('#mv-error');

  let currentItem = null;
  let openToken = 0;
  let shapeMode = 'square'; // 'square' | 'circle'

  function applyShapeMode() {
    stage.dataset.shape = shapeMode;
    for (const btn of $$('[data-mv-shape]', $('#mv-shape-track'))) {
      const active = btn.dataset.mvShape === shapeMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function loadPairImages(item, retry = false) {
    openToken++;
    const token = openToken;
    const suffix = retry ? `?retry=${Date.now()}` : '';
    const src1 = mediaUrl(item.image1 || item.thumb1 || '');
    const src2 = mediaUrl(item.image2 || item.thumb2 || '');
    stage.classList.remove('loaded');
    errBox.hidden = true;

    let loadedCount = 0;
    let failed = false;
    const targets = [
      [img1, src1, `${item.name} partner 1`],
      [img2, src2, `${item.name} partner 2`]
    ];
    for (const [img, src, alt] of targets) {
      img.onload = img.onerror = null;
      img.alt = alt;
      if (!src) {
        failed = true;
        errBox.hidden = false;
        continue;
      }
      img.onload = async () => {
        try { await img.decode(); } catch {}
        if (token !== openToken) return;
        loadedCount++;
        if (loadedCount === 2 && !failed) stage.classList.add('loaded');
      };
      img.onerror = () => {
        if (token !== openToken) return;
        failed = true;
        errBox.hidden = false;
      };
      img.src = src + (suffix ? (src.includes('?') ? '&' : '?') + `retry=${Date.now()}` : '');
    }
  }

  function updateSaveButton() {
    if (!currentItem) return;
    const active = isSaved(currentItem.id);
    const btn = $('#mv-save');
    $('span', btn).textContent = active ? 'Saved' : 'Save';
    btn.classList.toggle('is-saved', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  function updateNavButtons() {
    if (!currentItem) return;
    const list = getFiltered();
    const pos = list.findIndex(entry => entry.id === currentItem.id);
    $('#mv-prev').disabled = pos <= 0;
    $('#mv-next').disabled = pos < 0 || pos >= list.length - 1;
  }

  function open(item, updateHistory = true) {
    if (!item) return;
    currentItem = item;
    applyShapeMode();

    $('#mv-title').textContent = item.name;
    const meta = [item.sourceLabel];
    if (item.width1 && item.height1) meta.push(`P1 ${item.width1}×${item.height1}`);
    if (item.width2 && item.height2) meta.push(`P2 ${item.width2}×${item.height2}`);
    $('#mv-meta').textContent = meta.filter(Boolean).join(' · ');

    const tgLink = $('#mv-telegram-link');
    if (item.postUrl) {
      tgLink.href = item.postUrl;
      tgLink.hidden = false;
    } else {
      tgLink.removeAttribute('href');
      tgLink.hidden = true;
    }

    loadPairImages(item, false);
    updateSaveButton();
    updateNavButtons();

    renderPaletteTokens($('#mv-palette'), item, color => { close(); onFilterColor(color); });
    renderTagButtons($('#mv-tags'), item.styleTags || [], tag => { close(); onFilterTag(tag); }, false);
    renderTagButtons($('#mv-ai-tags'), item.aiTags || [], tag => { close(); onFilterTag(tag); }, true);
    $('#mv-ai-note').hidden = (item.aiTags?.length || 0) > 0;
    $('#mv-ai-source-label').textContent = item.aiTags?.length ? 'WD14 v3' : '';

    if (!dialog.open) {
      dialog.showModal();
      onPauseScroll?.();
    }
    if (updateHistory) {
      history.replaceState(null, '', `${location.pathname}${location.search}#matching=${encodeURIComponent(item.id)}`);
    }
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  function navigate(direction) {
    if (!currentItem) return;
    const list = getFiltered();
    const idx = list.findIndex(entry => entry.id === currentItem.id);
    const next = list[idx + direction];
    if (next) open(next);
  }

  async function runDownload(button, label, fn) {
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `${icon('download')} Preparing...`;
    try {
      await fn();
    } catch (err) {
      toast(err?.message || `Could not download ${label}`);
    } finally {
      button.disabled = false;
      button.innerHTML = original;
    }
  }

  $('#close-matching-viewer').addEventListener('click', close);
  $('#mv-prev').addEventListener('click', () => navigate(-1));
  $('#mv-next').addEventListener('click', () => navigate(1));
  attachSwipeNav(stage, navigate);
  $('#mv-save').addEventListener('click', () => { if (currentItem) onToggleSave(currentItem.id); });
  $('#mv-retry').addEventListener('click', () => { if (currentItem) loadPairImages(currentItem, true); });

  for (const btn of $$('[data-mv-shape]', $('#mv-shape-track'))) {
    btn.addEventListener('click', () => {
      shapeMode = btn.dataset.mvShape === 'circle' ? 'circle' : 'square';
      applyShapeMode();
    });
  }

  $('#mv-download-both').addEventListener('click', event => {
    if (!currentItem) return;
    const item = currentItem;
    const base = `lucidity-${item.id}`;
    runDownload(event.currentTarget, 'both avatars', async () => {
      const f1 = await downloadMediaAsset(item.image1 || item.thumb1, `${base}-partner1`, {format: 'png'});
      await new Promise(resolve => setTimeout(resolve, 280));
      const f2 = await downloadMediaAsset(item.image2 || item.thumb2, `${base}-partner2`, {format: 'png'});
      toast(`Downloaded both avatars (${f1} + ${f2})`);
    });
  });

  $('#mv-download-1').addEventListener('click', event => {
    if (!currentItem) return;
    const item = currentItem;
    runDownload(event.currentTarget, 'Partner 1', async () => {
      const fmt = await downloadMediaAsset(item.image1 || item.thumb1, `lucidity-${item.id}-partner1`, {format: 'png'});
      toast(`Downloaded Partner 1 (${fmt})`);
    });
  });

  $('#mv-download-2').addEventListener('click', event => {
    if (!currentItem) return;
    const item = currentItem;
    runDownload(event.currentTarget, 'Partner 2', async () => {
      const fmt = await downloadMediaAsset(item.image2 || item.thumb2, `lucidity-${item.id}-partner2`, {format: 'png'});
      toast(`Downloaded Partner 2 (${fmt})`);
    });
  });

  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', () => {
    currentItem = null;
    openToken++;
    for (const img of [img1, img2]) {
      img.onload = img.onerror = null;
      img.removeAttribute('src');
    }
    onResumeScroll?.();
    if (location.hash.startsWith('#matching=')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  });

  return {
    open,
    close,
    navigate,
    isOpen: () => dialog.open,
    getCurrentId: () => currentItem?.id || null,
    syncSaveState: updateSaveButton,
    syncNavState: updateNavButtons
  };
}

export function createWallpaperViewer({
  getFiltered,
  isSaved,
  onToggleSave,
  onFilterTag,
  onFilterColor,
  toast,
  onPauseScroll,
  onResumeScroll
}) {
  const dialog = $('#wallpaper-viewer');
  const stage = $('#wv-stage');
  const img = $('#wv-image');
  const errBox = $('#wv-error');
  const lockToggle = $('#wv-lockscreen-toggle');

  let currentItem = null;
  let openToken = 0;
  let lockscreen = false;

  function updateLockClock() {
    const now = new Date();
    try {
      const dateStr = new Intl.DateTimeFormat('en-US', {weekday: 'long', month: 'long', day: 'numeric'}).format(now);
      const timeStr = `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, '0')}`;
      $('#wv-lock-date').textContent = dateStr;
      $('#wv-lock-time').textContent = timeStr;
    } catch {
      $('#wv-lock-date').textContent = 'Thursday, December 24';
      $('#wv-lock-time').textContent = '9:41';
    }
  }

  function applyLockscreen() {
    stage.dataset.lockscreen = String(lockscreen);
    lockToggle.classList.toggle('active', lockscreen);
    lockToggle.setAttribute('aria-pressed', String(lockscreen));
    if (lockscreen) updateLockClock();
  }

  const wvMorph = createMorphStage($('#wv-frame'), {
    intensity: 0.55,
    aberration: 0.35,
    drift: 0.40,
    duration: 560,
    targetImgSelector: '#wv-image'
  });

  function loadImage(item, retry = false, morphDirection = 0) {
    openToken++;
    const token = openToken;
    const src = mediaUrl(item.image || item.thumb || '');
    const finalSrc = retry ? `${src}${src.includes('?') ? '&' : '?'}retry=${Date.now()}` : src;
    errBox.hidden = true;
    img.onload = img.onerror = null;
    img.alt = item.name;
    if (!src) {
      wvMorph.reset();
      stage.classList.remove('loaded');
      errBox.hidden = false;
      return;
    }
    if (dialog.open && morphDirection !== 0 && !retry) {
      wvMorph.transitionTo(finalSrc, morphDirection);
      img.onload = async () => {
        try { await img.decode(); } catch {}
        if (token === openToken) stage.classList.add('loaded');
      };
      img.onerror = () => {
        if (token === openToken) { wvMorph.cancel(); errBox.hidden = false; }
      };
      img.src = finalSrc;
    } else {
      wvMorph.reset();
      stage.classList.remove('loaded');
      img.onload = async () => {
        try { await img.decode(); } catch {}
        if (token === openToken) stage.classList.add('loaded');
      };
      img.onerror = () => {
        if (token === openToken) errBox.hidden = false;
      };
      img.src = finalSrc;
      wvMorph.setCurrent(finalSrc);
    }
  }

  function updateSaveButton() {
    if (!currentItem) return;
    const active = isSaved(currentItem.id);
    const btn = $('#wv-save');
    $('span', btn).textContent = active ? 'Saved' : 'Save';
    btn.classList.toggle('is-saved', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  function updateNavButtons() {
    if (!currentItem) return;
    const list = getFiltered();
    const pos = list.findIndex(entry => entry.id === currentItem.id);
    $('#wv-prev').disabled = pos <= 0;
    $('#wv-next').disabled = pos < 0 || pos >= list.length - 1;
  }

  function open(item, updateHistory = true, morphDirection = 0) {
    if (!item) return;
    currentItem = item;
    applyLockscreen();

    $('#wv-title').textContent = item.name;
    const meta = [item.sourceLabel];
    if (item.width && item.height) meta.push(`${item.width.toLocaleString()} × ${item.height.toLocaleString()} px`);
    $('#wv-meta').textContent = meta.filter(Boolean).join(' · ');

    const tgLink = $('#wv-telegram-link');
    if (item.postUrl) {
      tgLink.href = item.postUrl;
      tgLink.hidden = false;
    } else {
      tgLink.removeAttribute('href');
      tgLink.hidden = true;
    }

    loadImage(item, false, morphDirection);
    updateSaveButton();
    updateNavButtons();

    renderPaletteTokens($('#wv-palette'), item, color => { close(); onFilterColor(color); });
    renderTagButtons($('#wv-tags'), item.styleTags || [], tag => { close(); onFilterTag(tag); }, false);
    renderTagButtons($('#wv-ai-tags'), item.aiTags || [], tag => { close(); onFilterTag(tag); }, true);
    $('#wv-ai-note').hidden = (item.aiTags?.length || 0) > 0;
    $('#wv-ai-source-label').textContent = item.aiTags?.length ? 'WD14 v3' : '';

    if (!dialog.open) {
      dialog.showModal();
      onPauseScroll?.();
    }
    if (updateHistory) {
      history.replaceState(null, '', `${location.pathname}${location.search}#wallpaper=${encodeURIComponent(item.id)}`);
    }
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  function navigate(direction) {
    if (!currentItem) return;
    const list = getFiltered();
    const idx = list.findIndex(entry => entry.id === currentItem.id);
    const next = list[idx + direction];
    if (next) open(next, true, direction);
  }
  attachSwipeNav(stage, navigate);

  async function runDownload(button, format) {
    if (!currentItem) return;
    const item = currentItem;
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `${icon('download')} Preparing...`;
    try {
      const outFmt = await downloadMediaAsset(item.image || item.thumb, `lucidity-${item.id}`, {format});
      toast(`Downloaded wallpaper (${outFmt})`);
    } catch (err) {
      toast(err?.message || 'Could not download wallpaper');
    } finally {
      button.disabled = false;
      button.innerHTML = original;
    }
  }

  $('#close-wallpaper-viewer').addEventListener('click', close);
  $('#wv-prev').addEventListener('click', () => navigate(-1));
  $('#wv-next').addEventListener('click', () => navigate(1));
  $('#wv-save').addEventListener('click', () => { if (currentItem) onToggleSave(currentItem.id); });
  $('#wv-retry').addEventListener('click', () => { if (currentItem) loadImage(currentItem, true); });
  lockToggle.addEventListener('click', () => {
    lockscreen = !lockscreen;
    applyLockscreen();
  });
  $('#wv-download-png').addEventListener('click', event => runDownload(event.currentTarget, 'png'));
  $('#wv-download-webp').addEventListener('click', event => runDownload(event.currentTarget, 'original'));

  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', () => {
    currentItem = null;
    openToken++;
    wvMorph.reset();
    img.onload = img.onerror = null;
    img.removeAttribute('src');
    onResumeScroll?.();
    if (location.hash.startsWith('#wallpaper=')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  });

  return {
    open,
    close,
    navigate,
    isOpen: () => dialog.open,
    getCurrentId: () => currentItem?.id || null,
    syncSaveState: updateSaveButton,
    syncNavState: updateNavButtons
  };
}

export function createBannerViewer({
  getFiltered,
  isSaved,
  onToggleSave,
  onFilterTag,
  onFilterColor,
  onOpenInBuilder,
  toast,
  onPauseScroll,
  onResumeScroll
}) {
  const dialog = $('#banner-viewer');
  const stage = $('#bv-stage');
  const cropCard = $('#bv-crop-card');
  const cropImg = $('#bv-banner-img');
  const fullImg = $('#bv-full-img');
  const errBox = $('#bv-error');

  let currentItem = null;
  let openToken = 0;
  let mode = 'crop'; // 'crop' | 'full'

  function applyMode() {
    stage.dataset.mode = mode;
    for (const btn of $$('[data-bv-mode]', $('#bv-crop-track'))) {
      const active = btn.dataset.bvMode === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  const bvFullMorph = createMorphStage(fullImg.parentElement, {
    intensity: 0.55,
    aberration: 0.35,
    drift: 0.40,
    duration: 560,
    targetImgSelector: '#bv-full-img'
  });
  const bvCropMorph = createMorphStage(cropImg.parentElement, {
    intensity: 0.55,
    aberration: 0.35,
    drift: 0.40,
    duration: 560,
    fit: 'cover',
    targetImgSelector: '#bv-banner-img'
  });

  function loadImages(item, retry = false, morphDirection = 0) {
    openToken++;
    const token = openToken;
    const src = mediaUrl(item.image || item.thumb || '');
    errBox.hidden = true;
    const finalSrc = src ? (retry ? `${src}${src.includes('?') ? '&' : '?'}retry=${Date.now()}` : src) : '';

    for (const img of [cropImg, fullImg]) {
      img.onload = img.onerror = null;
      img.alt = `${item.name} banner`;
    }
    if (!finalSrc) {
      bvFullMorph.reset();
      bvCropMorph.reset();
      stage.classList.remove('loaded');
      errBox.hidden = false;
      return;
    }

    const doMorph = dialog.open && morphDirection !== 0 && !retry;
    if (doMorph) {
      if (mode === 'full') bvFullMorph.transitionTo(finalSrc, morphDirection);
      else bvCropMorph.transitionTo(finalSrc, morphDirection);
    } else {
      bvFullMorph.reset();
      bvCropMorph.reset();
      stage.classList.remove('loaded');
      bvFullMorph.setCurrent(finalSrc);
      bvCropMorph.setCurrent(finalSrc);
    }

    let settled = false;
    const markLoaded = () => {
      if (token !== openToken || settled) return;
      settled = true;
      stage.classList.add('loaded');
    };
    cropImg.onload = async () => { try { await cropImg.decode(); } catch {} markLoaded(); };
    fullImg.onload = async () => { try { await fullImg.decode(); } catch {} markLoaded(); };
    cropImg.onerror = () => { if (token === openToken) { bvFullMorph.cancel(); bvCropMorph.cancel(); errBox.hidden = false; } };
    cropImg.src = finalSrc;
    fullImg.src = finalSrc;
  }

  function updateSaveButton() {
    if (!currentItem) return;
    const active = isSaved(currentItem.id);
    const btn = $('#bv-save');
    $('span', btn).textContent = active ? 'Saved' : 'Save';
    btn.classList.toggle('is-saved', active);
    btn.setAttribute('aria-pressed', String(active));
  }

  function updateNavButtons() {
    if (!currentItem) return;
    const list = getFiltered();
    const pos = list.findIndex(entry => entry.id === currentItem.id);
    $('#bv-prev').disabled = pos <= 0;
    $('#bv-next').disabled = pos < 0 || pos >= list.length - 1;
  }

  function open(item, updateHistory = true, morphDirection = 0) {
    if (!item) return;
    currentItem = item;
    applyMode();

    const [p1, p2] = Array.isArray(item.colors) && item.colors.length >= 2
      ? item.colors
      : [item.hex || '#24232A', '#8C1D24'];
    cropCard.style.setProperty('--nitro-primary', p1);
    cropCard.style.setProperty('--nitro-accent', p2);

    $('#bv-title').textContent = item.name;
    const meta = [item.sourceLabel, item.style === 'real' ? 'Real / IRL' : titleCase(item.style || 'Art')];
    if (item.animated) meta.push('Animated GIF');
    if (item.width && item.height) meta.push(`${item.width.toLocaleString()} × ${item.height.toLocaleString()} px`);
    $('#bv-meta').textContent = meta.filter(Boolean).join(' · ');

    const tgLink = $('#bv-telegram-link');
    if (item.postUrl) {
      tgLink.href = item.postUrl;
      tgLink.hidden = false;
    } else {
      tgLink.removeAttribute('href');
      tgLink.hidden = true;
    }

    const isGif = Boolean(item.animated || isGifPath(item.image));
    $('#bv-download').innerHTML = `${icon('download')} Download Banner (${isGif ? 'GIF' : 'PNG'})`;
    $('#bv-download-original').hidden = isGif;

    loadImages(item, false, morphDirection);
    updateSaveButton();
    updateNavButtons();

    renderPaletteTokens($('#bv-palette'), item, color => { close(); onFilterColor(color); });
    renderTagButtons($('#bv-tags'), item.styleTags || [], tag => { close(); onFilterTag(tag); }, false);
    renderTagButtons($('#bv-ai-tags'), item.aiTags || [], tag => { close(); onFilterTag(tag); }, true);
    $('#bv-ai-note').hidden = (item.aiTags?.length || 0) > 0;
    $('#bv-ai-source-label').textContent = item.aiTags?.length ? 'WD14 v3' : '';

    if (!dialog.open) {
      dialog.showModal();
      onPauseScroll?.();
    }
    if (updateHistory) {
      history.replaceState(null, '', `${location.pathname}${location.search}#banner=${encodeURIComponent(item.id)}`);
    }
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  function navigate(direction) {
    if (!currentItem) return;
    const list = getFiltered();
    const idx = list.findIndex(entry => entry.id === currentItem.id);
    const next = list[idx + direction];
    if (next) open(next, true, direction);
  }
  attachSwipeNav(stage, navigate);

  async function runDownload(button, format) {
    if (!currentItem) return;
    const item = currentItem;
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `${icon('download')} Preparing...`;
    try {
      const outFmt = await downloadMediaAsset(item.image || item.thumb, `lucidity-${item.id}`, {format});
      toast(`Downloaded banner (${outFmt})`);
    } catch (err) {
      toast(err?.message || 'Could not download banner');
    } finally {
      button.disabled = false;
      button.innerHTML = original;
    }
  }

  $('#close-banner-viewer').addEventListener('click', close);
  $('#bv-prev').addEventListener('click', () => navigate(-1));
  $('#bv-next').addEventListener('click', () => navigate(1));
  $('#bv-save').addEventListener('click', () => { if (currentItem) onToggleSave(currentItem.id); });
  $('#bv-retry').addEventListener('click', () => { if (currentItem) loadImages(currentItem, true); });
  $('#bv-download').addEventListener('click', event => runDownload(event.currentTarget, 'png'));
  $('#bv-download-original').addEventListener('click', event => runDownload(event.currentTarget, 'original'));
  $('#bv-open-builder').addEventListener('click', () => {
    if (!currentItem) return;
    const picked = currentItem;
    close();
    onOpenInBuilder?.(picked);
  });

  for (const btn of $$('[data-bv-mode]', $('#bv-crop-track'))) {
    btn.addEventListener('click', () => {
      mode = btn.dataset.bvMode === 'full' ? 'full' : 'crop';
      applyMode();
    });
  }

  dialog.addEventListener('click', event => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', () => {
    currentItem = null;
    openToken++;
    bvFullMorph.reset();
    bvCropMorph.reset();
    for (const img of [cropImg, fullImg]) {
      img.onload = img.onerror = null;
      img.removeAttribute('src');
    }
    onResumeScroll?.();
    if (location.hash.startsWith('#banner=')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  });

  return {
    open,
    close,
    navigate,
    isOpen: () => dialog.open,
    getCurrentId: () => currentItem?.id || null,
    syncSaveState: updateSaveButton,
    syncNavState: updateNavButtons
  };
}
