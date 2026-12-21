import {cleanTags, discoveryHash} from './gallery_logic.js';

export const PROFILE_SWATCHES = {
  red: '#e54855', orange: '#ed8e4a', yellow: '#e4ca66', green: '#69ae84',
  cyan: '#67b5ba', blue: '#719cdd', purple: '#a48bd1', pink: '#d38fad',
  brown: '#9a735a', black: '#24232a', gray: '#92919c', white: '#eeedf1'
};

const COLOR_ORDER = ['black', 'white', 'gray', 'red', 'pink', 'purple', 'blue', 'cyan', 'green', 'yellow', 'orange', 'brown'];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const icon = name => `<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${name}"/></svg>`;
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[char]));
const titleCase = text => text ? text[0].toUpperCase() + text.slice(1) : '';
const niceTag = tag => String(tag || '').replaceAll('_', ' ');

export function normalizeHex(value, fallback = '#24232A') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  const short = /^#?([0-9a-f]{3})$/i.exec(trimmed);
  if (short) return `#${short[1].split('').map(c => c + c).join('').toUpperCase()}`;
  const full = /^#?([0-9a-f]{6})$/i.exec(trimmed);
  if (full) return `#${full[1].toUpperCase()}`;
  return fallback;
}

export function profileColors(profile) {
  const bucketFallback = normalizeHex(PROFILE_SWATCHES[profile?.color] || '#24232A', '#24232A');
  const raw = Array.isArray(profile?.colors) ? profile.colors : [];
  const primary = normalizeHex(raw[0], bucketFallback);
  const accent = normalizeHex(raw[1], raw[0] ? primary : '#8C1D24');
  return [primary, accent];
}

export function isGifPath(assetPath) {
  if (typeof assetPath !== 'string') return false;
  return /\.gif(?:[?#].*)?$/i.test(assetPath.trim());
}

export function profileThumbPath(profile) {
  return profile?.thumb || profile?.preview || profile?.pfp || '';
}

export function canRenderLiveCard(profile) {
  return Boolean(profile && (profile.pfp || profile.pfp2));
}

export function resolveAvatarSrc(profile, usePartner2 = false) {
  if (!profile) return '';
  return usePartner2 ? (profile.pfp2 || profile.pfp || '') : (profile.pfp || profile.pfp2 || '');
}

export function resolveStageMode(profile, requestedMode = 'split', viewportWidth = 1440) {
  if (!canRenderLiveCard(profile)) return 'mockup';
  const hasMockup = Boolean(profile?.preview || profile?.thumb);
  const canSplit = viewportWidth >= 1020 && hasMockup;
  if (requestedMode === 'split' && !canSplit) return 'live';
  if (requestedMode === 'mockup' && !hasMockup) return 'live';
  return ['live', 'mockup', 'split'].includes(requestedMode) ? requestedMode : (canSplit ? 'split' : 'live');
}

export function indexProfile(profile, aiTagsById = {}, sourcesMap = {}) {
  const colors = profileColors(profile);
  const sourceLabel = profile.sourceLabel || sourcesMap[profile.source]?.label || titleCase(profile.source || 'Archive');
  const rawAi = aiTagsById[profile.id] || [];
  const aiTags = Array.isArray(rawAi)
    ? rawAi
      .map(item => typeof item === 'string' ? {tag: item, score: null, category: 'general'} : item)
      .filter(item => item && typeof item.tag === 'string' && item.tag.trim())
      .map(item => ({tag: item.tag.trim().toLowerCase().replace(/\s+/g, '_'), score: typeof item.score === 'number' ? item.score : null, category: item.category || 'general'}))
      .slice(0, 100)
    : [];

  const baseStyleTags = cleanTags([
    ...(Array.isArray(profile.tags) ? profile.tags : []),
    profile.matching ? 'matching' : 'solo',
    profile.animated ? 'animated' : 'static'
  ]);

  const paletteColors = cleanTags([
    profile.color,
    ...(Array.isArray(profile.paletteColors) ? profile.paletteColors : [])
  ]);
  const tagSet = new Set([
    ...baseStyleTags,
    ...aiTags.map(item => item.tag),
    ...(profile.color ? [String(profile.color).toLowerCase()] : []),
    ...paletteColors,
    ...(profile.palette ? [String(profile.palette).toLowerCase()] : [])
  ]);

  const dateMs = profile.date ? Date.parse(profile.date) : 0;
  const numericNum = Number.parseInt(String(profile.number || '').replace(/\D+/g, ''), 10);
  const hasKit = Boolean(profile.hasKit && profile.pfp && profile.banner);
  const hasPartner2 = Boolean(profile.pfp2 || profile.banner2);

  const search = [
    profile.name || '',
    profile.id || '',
    profile.number || '',
    profile.source || '',
    sourceLabel,
    profile.color || '',
    profile.palette || '',
    paletteColors.join(' '),
    colors.join(' '),
    hasKit ? 'full kit pfp banner' : 'preview only',
    profile.animated ? 'animated gif' : 'static',
    profile.matching ? 'matching couple duo' : 'solo',
    baseStyleTags.join(' '),
    aiTags.map(item => item.tag).join(' ')
  ].join(' ').toLowerCase().replaceAll('_', ' ');

  return {
    ...profile,
    hasKit,
    hasPartner2,
    sourceLabel,
    resolvedColors: colors,
    styleTags: baseStyleTags,
    aiTags,
    paletteColors: paletteColors.length ? paletteColors : (profile.color ? [profile.color] : []),
    tagSet,
    dateMs: Number.isFinite(dateMs) ? dateMs : 0,
    numericNum: Number.isFinite(numericNum) ? numericNum : 0,
    search
  };
}

export function buildProfileTagOptions(profiles) {
  const counts = new Map();
  for (const profile of profiles) {
    const seen = new Set();
    for (const tag of profile.styleTags || []) seen.add(tag);
    for (const item of profile.aiTags || []) seen.add(item.tag);
    for (const tag of seen) counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([value, count]) => ({value, label: niceTag(value), count}));
}

export function buildProfileColorCounts(profiles, declaredColors = null) {
  const counts = {};
  for (const profile of profiles) {
    const bucket = String(profile.color || '').toLowerCase();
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

export function filterProfiles(profiles, pState, savedProfiles = new Set(), savedOnly = false) {
  const terms = String(pState.query || '').trim().toLowerCase().replaceAll('_', ' ').split(/\s+/).filter(Boolean);
  const result = profiles.filter(profile => {
    if (savedOnly && !savedProfiles.has(profile.id)) return false;
    if (pState.color && profile.color !== pState.color) return false;
    if (pState.tag && !profile.tagSet.has(pState.tag)) return false;
    if (pState.kit === 'full' && !profile.hasKit) return false;
    if (pState.kit === 'preview' && profile.hasKit) return false;
    if (pState.source && profile.source !== pState.source) return false;
    if (terms.length && !terms.every(term => profile.search.includes(term))) return false;
    return true;
  });

  switch (pState.sort) {
    case 'newest':
      result.sort((a, b) => (b.dateMs - a.dateMs) || (b.numericNum - a.numericNum) || b.id.localeCompare(a.id));
      break;
    case 'random': {
      const scores = new Map(result.map(item => [item.id, discoveryHash(item.id, pState.seed || 17)]));
      result.sort((a, b) => scores.get(a.id) - scores.get(b.id));
      break;
    }
    case 'name':
      result.sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}));
      break;
    default: // 'featured' — Full Kits first, then newest
      result.sort((a, b) =>
        (Number(b.hasKit) - Number(a.hasKit)) ||
        (b.dateMs - a.dateMs) ||
        (b.numericNum - a.numericNum) ||
        b.id.localeCompare(a.id)
      );
      break;
  }
  return result;
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = async () => {
      try { await img.decode(); } catch {}
      resolve(img);
    };
    img.onerror = () => reject(new Error('Could not load asset for conversion.'));
    img.src = src;
  });
}

export async function downloadDiscordAsset(assetUrl, baseFilename) {
  if (!assetUrl) throw new Error('Asset URL is missing.');
  const safeBase = String(baseFilename || 'ScarletPic-profile').replace(/[^a-zA-Z0-9._-]+/g, '-');

  // Keep GIFs directly as GIF so Discord preserves animation.
  if (isGifPath(assetUrl)) {
    const response = await fetch(assetUrl);
    if (!response.ok) throw new Error('Could not fetch animated GIF.');
    const blob = await response.blob();
    triggerBlobDownload(blob, `${safeBase}.gif`);
    return 'GIF';
  }

  // Convert static WebP/other formats client-side to lossless PNG for Discord compatibility.
  try {
    const img = await loadImageElement(assetUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) throw new Error('Empty image dimensions.');
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    ctx.drawImage(img, 0, 0, width, height);
    const pngBlob = await new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG export failed.')), 'image/png');
    });
    triggerBlobDownload(pngBlob, `${safeBase}.png`);
    return 'PNG';
  } catch {
    const response = await fetch(assetUrl);
    if (!response.ok) throw new Error('Download failed.');
    const blob = await response.blob();
    const ext = assetUrl.split('?')[0].split('.').pop()?.toLowerCase() || 'webp';
    triggerBlobDownload(blob, `${safeBase}.${ext}`);
    return ext.toUpperCase();
  }
}

export function createProfileCard(profile, {isSaved, onOpen, onToggleSave, onRetry}) {
  const [primary, accent] = profile.resolvedColors || profileColors(profile);
  const thumbSrc = profileThumbPath(profile);
  const card = document.createElement('article');
  card.className = 'image-card profile-card';
  card.dataset.id = profile.id;
  card.setAttribute('role', 'listitem');
  card.style.setProperty('--p1', primary);
  card.style.setProperty('--p2', accent);

  const badges = [];
  if (profile.hasKit) badges.push('<span class="p-badge p-badge-kit">Full Kit</span>');
  else badges.push('<span class="p-badge p-badge-preview">Preview</span>');
  if (profile.animated) badges.push('<span class="p-badge p-badge-anim">GIF</span>');
  if (profile.matching) badges.push('<span class="p-badge p-badge-match">Matching</span>');

  card.innerHTML = `
    <button class="image-open profile-open" aria-label="Open ${escapeHTML(profile.name)}" data-id="${escapeHTML(profile.id)}" data-thumb-src="${escapeHTML(thumbSrc)}">
      <span class="skeleton" aria-hidden="true"></span>
      <img width="320" height="320" alt="${escapeHTML(profile.name)}" decoding="async">
      <span class="card-error">${icon('refresh')} Retry image</span>
      <span class="profile-badges" aria-hidden="true">${badges.join('')}</span>
      <span class="profile-hover-colors" aria-hidden="true">
        <span class="profile-gradient-pill"></span>
        <span class="profile-hex-pair">${escapeHTML(primary)} · ${escapeHTML(accent)}</span>
      </span>
    </button>
    <div class="card-caption profile-caption">
      <div class="caption-meta">
        <span class="card-name">${escapeHTML(profile.name)}</span>
        <span class="profile-sub-meta">
          <span class="color-duo" aria-hidden="true"><i class="duo-a"></i><i class="duo-b"></i></span>
          <span class="card-palette">${escapeHTML(profile.sourceLabel)}</span>
        </span>
      </div>
      <button class="card-save ${isSaved ? 'saved' : ''}" aria-label="${isSaved ? 'Unsave' : 'Save'} ${escapeHTML(profile.name)}" aria-pressed="${isSaved}">${icon('heart')}</button>
    </div>`;

  $('.image-open', card).addEventListener('click', event => {
    if (event.currentTarget.classList.contains('failed')) onRetry(event.currentTarget);
    else onOpen(profile);
  });
  $('.card-save', card).addEventListener('click', () => onToggleSave(profile.id));
  return card;
}

export function createProfileViewer({
  getFiltered,
  isSaved,
  onToggleSave,
  onFilterTag,
  onFilterColor,
  toast,
  onPauseScroll,
  onResumeScroll
}) {
  const dialog = $('#profile-viewer');
  const stage = $('#pv-stage');
  const discordCard = $('#pv-discord-card');
  const discordWrap = discordCard.parentElement;
  const bannerImg = $('#pv-banner-img');
  const bannerFallback = $('#pv-banner-fallback');
  const avatarImg = $('#pv-avatar-img');
  const mockupWrap = $('#pv-mockup-wrap');
  const mockupImg = $('#pv-mockup-img');
  const mockupError = $('#pv-mockup-error');
  const primaryPicker = $('#pv-primary-picker');
  const accentPicker = $('#pv-accent-picker');

  const mockupNitroBar = document.createElement('div');
  mockupNitroBar.className = 'pv-mockup-nitro';
  mockupNitroBar.hidden = true;
  mockupNitroBar.innerHTML = `
    <div class="pv-mockup-nitro-gradient" aria-hidden="true"></div>
    <div class="pv-mockup-nitro-footer">
      <div class="pv-mockup-nitro-title">
        <span class="pv-mockup-nitro-badge">Nitro Theme</span>
        <span class="pv-mockup-nitro-hint">Mockup Preview</span>
      </div>
      <div class="pv-mockup-nitro-chips"></div>
    </div>`;
  const mockupNitroChips = $('.pv-mockup-nitro-chips', mockupNitroBar);
  mockupWrap.append(mockupNitroBar);

  let currentProfile = null;
  let openToken = 0;
  let viewMode = 'split'; // 'live' | 'mockup' | 'split'
  let userPickedMode = false;
  let activePartner = 1; // 1 | 2
  let liveColors = ['#292829', '#D0CCCE'];

  function effectiveMode() {
    if (!currentProfile) return 'mockup';
    return resolveStageMode(currentProfile, viewMode, window.innerWidth);
  }

  function applyStageMode() {
    if (!currentProfile) return;
    const canLive = canRenderLiveCard(currentProfile);
    const hasMockup = Boolean(currentProfile.preview || currentProfile.thumb);
    const mode = effectiveMode();
    stage.dataset.mode = mode;
    stage.dataset.previewOnly = canLive ? 'false' : 'true';
    discordWrap.hidden = !canLive;
    mockupNitroBar.hidden = canLive;

    for (const btn of $$('[data-pv-mode]', $('#pv-mode-track'))) {
      const btnMode = btn.dataset.pvMode;
      if (btnMode === 'live' || btnMode === 'split') btn.hidden = !canLive;
      else if (btnMode === 'mockup') btn.hidden = !hasMockup;
      const active = btnMode === mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
      btn.tabIndex = (!canLive && btnMode === 'mockup') ? -1 : 0;
    }
  }

  function applyLiveColors(primary, accent) {
    const p1 = normalizeHex(primary, '#24232A');
    const p2 = normalizeHex(accent, '#8C1D24');
    liveColors = [p1, p2];

    for (const el of [stage, discordCard, mockupWrap, $('#pv-gradient-bar')]) {
      el.style.setProperty('--nitro-primary', p1);
      el.style.setProperty('--nitro-accent', p2);
    }
    $('#pv-primary-swatch').style.setProperty('--swatch', p1);
    $('#pv-accent-swatch').style.setProperty('--swatch', p2);
    $('#pv-primary-hex').textContent = p1;
    $('#pv-accent-hex').textContent = p2;
    primaryPicker.value = p1.toLowerCase();
    accentPicker.value = p2.toLowerCase();

    const chipsMarkup = `<span class="dc-chip"><i style="background:${p1}"></i>${p1}</span><span class="dc-chip"><i style="background:${p2}"></i>${p2}</span>`;
    $('#pv-card-chips').innerHTML = chipsMarkup;
    mockupNitroChips.innerHTML = chipsMarkup;

    const orig = currentProfile ? currentProfile.resolvedColors : [p1, p2];
    const modified = p1 !== orig[0] || p2 !== orig[1];
    $('#pv-reset-colors').hidden = !modified;
  }

  function renderPartnerAssets(token) {
    if (!currentProfile) return;
    const p = currentProfile;
    const canLive = canRenderLiveCard(p);
    const usePartner2 = activePartner === 2 && p.hasPartner2;

    if (!canLive) {
      bannerImg.onload = bannerImg.onerror = null;
      bannerImg.hidden = true;
      bannerImg.removeAttribute('src');
      bannerFallback.hidden = true;
      $('#pv-banner-box').classList.remove('has-image');
      avatarImg.onload = avatarImg.onerror = null;
      avatarImg.classList.remove('loaded');
      avatarImg.removeAttribute('src');
      return;
    }

    const pfpSrc = resolveAvatarSrc(p, usePartner2);
    const bannerSrc = usePartner2 ? (p.banner2 || p.banner || '') : (p.banner || '');

    for (const btn of $$('[data-pv-partner]', $('#pv-partner-track'))) {
      const active = Number(btn.dataset.pvPartner) === (usePartner2 ? 2 : 1);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }

    $('#pv-card-name').textContent = p.name;
    $('#pv-card-handle').textContent = p.matching && p.hasPartner2
      ? `@${p.source}_${p.number || 'kit'} · partner ${usePartner2 ? '2' : '1'}`
      : `@${p.source}_${p.number || p.id.split('-').pop()}`;

    const badgeParts = [];
    badgeParts.push(`<span class="dc-badge ${p.hasKit ? 'kit' : ''}">${p.hasKit ? 'Nitro Kit' : 'Preview'}</span>`);
    if (p.animated) badgeParts.push('<span class="dc-badge anim">GIF</span>');
    if (p.matching) badgeParts.push(`<span class="dc-badge match">${p.hasPartner2 ? `Partner ${usePartner2 ? '2' : '1'}` : 'Matching'}</span>`);
    $('#pv-card-badges').innerHTML = badgeParts.join('');

    // Banner image
    const bannerBox = $('#pv-banner-box');
    bannerBox.classList.remove('has-image');
    bannerImg.onload = bannerImg.onerror = null;
    if (bannerSrc) {
      bannerImg.hidden = false;
      bannerFallback.hidden = true;
      bannerImg.alt = `${p.name} banner`;
      bannerImg.onload = async () => {
        try { await bannerImg.decode(); } catch {}
        if (token === openToken) bannerBox.classList.add('has-image');
      };
      bannerImg.onerror = () => {
        if (token === openToken) {
          bannerImg.hidden = true;
          bannerFallback.hidden = false;
        }
      };
      bannerImg.src = bannerSrc;
    } else {
      bannerImg.hidden = true;
      bannerImg.removeAttribute('src');
      bannerFallback.hidden = false;
    }

    // Avatar image
    avatarImg.onload = avatarImg.onerror = null;
    if (pfpSrc) {
      avatarImg.alt = `${p.name} avatar`;
      avatarImg.classList.remove('loaded');
      avatarImg.onload = async () => {
        try { await avatarImg.decode(); } catch {}
        if (token === openToken) avatarImg.classList.add('loaded');
      };
      avatarImg.src = pfpSrc;
    } else {
      avatarImg.removeAttribute('src');
    }
  }

  function renderDownloads(profile) {
    const container = $('#pv-downloads');
    container.replaceChildren();
    const formatNote = $('#pv-download-format-label');

    const safePrefix = `ScarletPic-${profile.id}`;
    const extLabel = url => isGifPath(url) ? 'GIF' : 'PNG';

    async function handleSingleDownload(button, url, suffix, label) {
      const original = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `${icon('download')} Preparing...`;
      try {
        const format = await downloadDiscordAsset(url, `${safePrefix}-${suffix}`);
        toast(`Downloaded ${label} (${format})`);
      } catch (err) {
        toast(err?.message || `Could not download ${label}`);
      } finally {
        button.disabled = false;
        button.innerHTML = original;
      }
    }

    async function handleKitDownload(button, pfpUrl, bannerUrl, prefixSuffix, kitLabel) {
      const original = button.innerHTML;
      button.disabled = true;
      button.innerHTML = `${icon('download')} Converting kit...`;
      try {
        const f1 = await downloadDiscordAsset(pfpUrl, `${safePrefix}-${prefixSuffix}pfp`);
        await new Promise(resolve => setTimeout(resolve, 280));
        const f2 = await downloadDiscordAsset(bannerUrl, `${safePrefix}-${prefixSuffix}banner`);
        toast(`Downloaded ${kitLabel} (${f1} + ${f2})`);
      } catch (err) {
        toast(err?.message || 'Could not download kit');
      } finally {
        button.disabled = false;
        button.innerHTML = original;
      }
    }

    if (profile.hasKit) {
      const anyGif = isGifPath(profile.pfp) || isGifPath(profile.banner) || isGifPath(profile.pfp2) || isGifPath(profile.banner2);
      formatNote.textContent = anyGif ? 'Discord-ready PNG / GIF' : 'Auto-converted to PNG';

      const kitBtn = document.createElement('button');
      kitBtn.className = 'key pv-kit-btn';
      kitBtn.innerHTML = `${icon('download')} ${profile.hasPartner2 ? 'Download Partner 1 Kit' : 'Download Kit (PFP + Banner)'}`;
      kitBtn.addEventListener('click', () => handleKitDownload(kitBtn, profile.pfp, profile.banner, '', profile.hasPartner2 ? 'Partner 1 Kit' : 'PFP + Banner'));
      container.append(kitBtn);

      const pairRow = document.createElement('div');
      pairRow.className = 'pv-dl-grid';

      const pfpBtn = document.createElement('button');
      pfpBtn.className = 'secondary-button';
      pfpBtn.innerHTML = `${icon('download')} PFP <span class="dl-ext">${extLabel(profile.pfp)}</span>`;
      pfpBtn.addEventListener('click', () => handleSingleDownload(pfpBtn, profile.pfp, 'pfp', 'PFP'));

      const bannerBtn = document.createElement('button');
      bannerBtn.className = 'secondary-button';
      bannerBtn.innerHTML = `${icon('download')} Banner <span class="dl-ext">${extLabel(profile.banner)}</span>`;
      bannerBtn.addEventListener('click', () => handleSingleDownload(bannerBtn, profile.banner, 'banner', 'Banner'));

      pairRow.append(pfpBtn, bannerBtn);
      container.append(pairRow);

      if (profile.hasPartner2) {
        const subHead = document.createElement('div');
        subHead.className = 'pv-dl-subhead';
        subHead.textContent = profile.banner2 ? 'Partner 2 assets' : 'Partner 2 (shared banner)';
        container.append(subHead);

        const p2Row = document.createElement('div');
        p2Row.className = 'pv-dl-grid';

        if (profile.pfp2) {
          const b = document.createElement('button');
          b.className = 'secondary-button';
          b.innerHTML = `${icon('download')} PFP 2 <span class="dl-ext">${extLabel(profile.pfp2)}</span>`;
          b.addEventListener('click', () => handleSingleDownload(b, profile.pfp2, 'partner2-pfp', 'Partner 2 PFP'));
          p2Row.append(b);
        }
        if (profile.banner2) {
          const b = document.createElement('button');
          b.className = 'secondary-button';
          b.innerHTML = `${icon('download')} Banner 2 <span class="dl-ext">${extLabel(profile.banner2)}</span>`;
          b.addEventListener('click', () => handleSingleDownload(b, profile.banner2, 'partner2-banner', 'Partner 2 Banner'));
          p2Row.append(b);
        } else if (profile.pfp2 && profile.banner) {
          const kit2Btn = document.createElement('button');
          kit2Btn.className = 'secondary-button';
          kit2Btn.innerHTML = `${icon('download')} Partner 2 Kit`;
          kit2Btn.addEventListener('click', () => handleKitDownload(kit2Btn, profile.pfp2, profile.banner, 'partner2-', 'Partner 2 Kit'));
          p2Row.append(kit2Btn);
        }
        if (p2Row.children.length === 1) p2Row.classList.add('single-col');
        container.append(p2Row);

        if (profile.pfp2 && profile.banner2) {
          const kit2Btn = document.createElement('button');
          kit2Btn.className = 'secondary-button pv-kit-btn';
          kit2Btn.innerHTML = `${icon('download')} Download Partner 2 Kit`;
          kit2Btn.addEventListener('click', () => handleKitDownload(kit2Btn, profile.pfp2, profile.banner2, 'partner2-', 'Partner 2 Kit'));
          container.append(kit2Btn);
        }
      }
    } else {
      formatNote.textContent = 'Preview only';
      if (profile.postUrl) {
        const tgBtn = document.createElement('a');
        tgBtn.className = 'key pv-kit-btn';
        tgBtn.href = profile.postUrl;
        tgBtn.target = '_blank';
        tgBtn.rel = 'noopener noreferrer';
        tgBtn.innerHTML = `${icon('external-link')} Get PFP & Banner on Telegram`;
        container.append(tgBtn);
      }

      const singleRow = document.createElement('div');
      singleRow.className = 'pv-dl-grid single-col';
      if (profile.pfp) {
        const b = document.createElement('button');
        b.className = 'secondary-button';
        b.innerHTML = `${icon('download')} Download PFP <span class="dl-ext">${extLabel(profile.pfp)}</span>`;
        b.addEventListener('click', () => handleSingleDownload(b, profile.pfp, 'pfp', 'PFP'));
        singleRow.append(b);
      }
      if (profile.banner) {
        const b = document.createElement('button');
        b.className = 'secondary-button';
        b.innerHTML = `${icon('download')} Download Banner <span class="dl-ext">${extLabel(profile.banner)}</span>`;
        b.addEventListener('click', () => handleSingleDownload(b, profile.banner, 'banner', 'Banner'));
        singleRow.append(b);
      }
      const previewAsset = profile.preview || profile.thumb;
      if (previewAsset) {
        const prevBtn = document.createElement('button');
        prevBtn.className = 'secondary-button';
        prevBtn.innerHTML = `${icon('download')} Download Preview <span class="dl-ext">${extLabel(previewAsset)}</span>`;
        prevBtn.addEventListener('click', () => handleSingleDownload(prevBtn, previewAsset, 'preview', 'Preview'));
        singleRow.append(prevBtn);
      }
      if (singleRow.children.length) container.append(singleRow);
    }
  }

  function updateSaveButton() {
    if (!currentProfile) return;
    const savedNow = isSaved(currentProfile.id);
    const btn = $('#pv-save');
    $('span', btn).textContent = savedNow ? 'Saved' : 'Save';
    btn.classList.toggle('is-saved', savedNow);
    btn.setAttribute('aria-pressed', String(savedNow));
  }

  function updateNavButtons() {
    if (!currentProfile) return;
    const list = getFiltered();
    const pos = list.findIndex(item => item.id === currentProfile.id);
    $('#pv-prev').disabled = pos <= 0;
    $('#pv-next').disabled = pos < 0 || pos >= list.length - 1;
  }

  function open(profile, updateHistory = true) {
    if (!profile) return;
    currentProfile = profile;
    openToken++;
    const token = openToken;
    activePartner = 1;

    if (!userPickedMode) {
      viewMode = window.innerWidth >= 1020 ? 'split' : 'live';
    }

    // Header & metadata
    $('#pv-title').textContent = profile.name;
    const metaParts = [profile.sourceLabel, profile.hasKit ? 'Full Kit' : 'Preview Only'];
    if (profile.pfpWidth && profile.pfpHeight) metaParts.push(`PFP ${profile.pfpWidth}×${profile.pfpHeight}`);
    if (profile.bannerWidth && profile.bannerHeight) metaParts.push(`Banner ${profile.bannerWidth}×${profile.bannerHeight}`);
    $('#pv-meta').textContent = metaParts.join(' · ');

    const tgLink = $('#pv-telegram-link');
    if (profile.postUrl) {
      tgLink.href = profile.postUrl;
      tgLink.hidden = false;
    } else {
      tgLink.removeAttribute('href');
      tgLink.hidden = true;
    }

    // Partner switch visibility
    $('#pv-partner-track').hidden = !(profile.hasPartner2 && canRenderLiveCard(profile));

    // Colors
    $('#pv-colors-source').textContent = profile.colorsSource === 'caption' ? 'from post' : 'extracted';
    applyLiveColors(profile.resolvedColors[0], profile.resolvedColors[1]);

    // Discord Card about preview text (deduplicated across style + AI tags)
    const previewTags = [...new Set([
      ...profile.styleTags.slice(0, 2),
      ...profile.aiTags.slice(0, 6).map(item => item.tag)
    ])].slice(0, 4).map(niceTag);
    $('#pv-card-about').textContent = previewTags.length
      ? `${previewTags.join(' · ')} — styled with ScarletPic Ready Profiles.`
      : `${profile.sourceLabel} Nitro profile theme — ready for Discord.`;

    // Render live card assets
    renderPartnerAssets(token);

    // Original mockup
    const mockupSrc = profile.preview || profile.thumb || profile.pfp || '';
    mockupWrap.classList.remove('loaded');
    mockupError.hidden = true;
    mockupImg.onload = mockupImg.onerror = null;
    if (mockupSrc) {
      mockupImg.alt = `${profile.name} preview`;
      mockupImg.onload = async () => {
        try { await mockupImg.decode(); } catch {}
        if (token === openToken) mockupWrap.classList.add('loaded');
      };
      mockupImg.onerror = () => {
        if (token === openToken) mockupError.hidden = false;
      };
      mockupImg.src = mockupSrc;
    } else {
      mockupImg.removeAttribute('src');
      mockupError.hidden = false;
    }

    applyStageMode();
    renderDownloads(profile);
    updateSaveButton();
    updateNavButtons();

    // Palette buckets
    const paletteEl = $('#pv-palette');
    paletteEl.replaceChildren();
    const colorList = profile.paletteColors.length ? profile.paletteColors : (profile.color ? [profile.color] : []);
    for (const color of colorList) {
      const btn = document.createElement('button');
      btn.className = 'palette-token';
      btn.innerHTML = `<span class="swatch" style="--swatch:${PROFILE_SWATCHES[color] || '#666'}"></span>${escapeHTML(titleCase(color))}`;
      btn.title = `Filter profiles by ${color}`;
      btn.addEventListener('click', () => {
        close();
        onFilterColor(color);
      });
      paletteEl.append(btn);
    }

    // Style & channel tags
    const styleEl = $('#pv-style-tags');
    styleEl.replaceChildren();
    for (const tag of profile.styleTags) {
      const span = document.createElement('span');
      span.className = 'tag';
      const btn = document.createElement('button');
      btn.textContent = niceTag(tag);
      btn.style.padding = '0';
      btn.title = `Filter profiles by ${niceTag(tag)}`;
      btn.addEventListener('click', () => {
        close();
        onFilterTag(tag);
      });
      span.append(btn);
      styleEl.append(span);
    }

    // AI tags
    const aiEl = $('#pv-ai-tags');
    aiEl.replaceChildren();
    for (const item of profile.aiTags) {
      const span = document.createElement('span');
      span.className = 'tag';
      const btn = document.createElement('button');
      btn.textContent = niceTag(item.tag);
      btn.style.padding = '0';
      btn.title = `AI prediction${typeof item.score === 'number' ? ` (${Math.round(item.score * 100)}%)` : ''}`;
      btn.addEventListener('click', () => {
        close();
        onFilterTag(item.tag);
      });
      span.append(btn);
      aiEl.append(span);
    }
    $('#pv-ai-note').hidden = profile.aiTags.length > 0;
    $('#pv-ai-source-label').textContent = profile.aiTags.length ? 'WD14 v3' : '';

    if (!dialog.open) {
      dialog.showModal();
      onPauseScroll?.();
    }
    if (updateHistory) {
      history.replaceState(null, '', `${location.pathname}${location.search}#profile=${encodeURIComponent(profile.id)}`);
    }
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  function navigate(direction) {
    if (!currentProfile) return;
    const list = getFiltered();
    const idx = list.findIndex(item => item.id === currentProfile.id);
    const next = list[idx + direction];
    if (next) open(next);
  }

  async function copyHex(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      toast(`Copied ${label}: ${text}`);
    } catch {
      toast(`${label}: ${text}`);
    }
  }

  // Wire up modal event listeners once
  $('#close-profile-viewer').addEventListener('click', close);
  $('#pv-prev').addEventListener('click', () => navigate(-1));
  $('#pv-next').addEventListener('click', () => navigate(1));
  $('#pv-save').addEventListener('click', () => {
    if (currentProfile) onToggleSave(currentProfile.id);
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) close();
  });
  dialog.addEventListener('close', () => {
    currentProfile = null;
    openToken++;
    for (const img of [bannerImg, avatarImg, mockupImg]) {
      img.onload = img.onerror = null;
      img.removeAttribute('src');
    }
    onResumeScroll?.();
    if (location.hash.startsWith('#profile=')) {
      history.replaceState(null, '', location.pathname + location.search);
    }
  });

  for (const btn of $$('[data-pv-mode]', $('#pv-mode-track'))) {
    btn.addEventListener('click', () => {
      if (!canRenderLiveCard(currentProfile)) return;
      viewMode = btn.dataset.pvMode;
      userPickedMode = true;
      applyStageMode();
    });
  }

  for (const btn of $$('[data-pv-partner]', $('#pv-partner-track'))) {
    btn.addEventListener('click', () => {
      activePartner = Number(btn.dataset.pvPartner) === 2 ? 2 : 1;
      openToken++;
      renderPartnerAssets(openToken);
    });
  }

  $('#pv-retry-mockup').addEventListener('click', () => {
    if (!currentProfile) return;
    const src = currentProfile.preview || currentProfile.thumb || currentProfile.pfp;
    if (!src) return;
    mockupError.hidden = true;
    mockupImg.src = `${src}${src.includes('?') ? '&' : '?'}retry=${Date.now()}`;
  });

  primaryPicker.addEventListener('input', () => applyLiveColors(primaryPicker.value, liveColors[1]));
  accentPicker.addEventListener('input', () => applyLiveColors(liveColors[0], accentPicker.value));
  $('#pv-copy-primary').addEventListener('click', () => copyHex(liveColors[0], 'Primary'));
  $('#pv-copy-accent').addEventListener('click', () => copyHex(liveColors[1], 'Accent'));
  $('#pv-copy-both').addEventListener('click', () => copyHex(`${liveColors[0]}, ${liveColors[1]}`, 'Nitro colors'));
  $('#pv-swap-colors').addEventListener('click', () => {
    applyLiveColors(liveColors[1], liveColors[0]);
    toast('Swapped Primary & Accent');
  });
  $('#pv-reset-colors').addEventListener('click', () => {
    if (!currentProfile) return;
    applyLiveColors(currentProfile.resolvedColors[0], currentProfile.resolvedColors[1]);
    toast('Reset to profile colors');
  });

  window.addEventListener('resize', () => {
    if (dialog.open) applyStageMode();
  }, {passive: true});

  return {
    open,
    close,
    navigate,
    isOpen: () => dialog.open,
    getCurrentId: () => currentProfile?.id || null,
    syncSaveState: updateSaveButton,
    syncNavState: updateNavButtons
  };
}
