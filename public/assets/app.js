import {
  cleanTags,
  computedTags,
  downloadMediaAsset,
  filterRows,
  isPfpAnimated,
  mediaUrl,
  paginateRows,
  pfpImagePath,
  pfpThumbPath,
  resolveRuntimeMediaBase,
  setMediaBase
} from './gallery_logic.js';
import {
  PROFILE_SWATCHES,
  indexProfile,
  buildProfileTagOptions,
  buildProfileColorCounts,
  filterProfiles,
  createProfileCard,
  createProfileViewer
} from './profiles_ui.js';
import {
  indexMatchingItem,
  indexWallpaperItem,
  indexBannerItem,
  extractBannersFromProfiles,
  filterMatchingItems,
  filterWallpaperItems,
  filterBannerItems,
  buildCollectionTagOptions,
  buildCollectionColorCounts,
  buildCollectionPaletteCounts,
  createMatchingCard,
  createWallpaperCard,
  createBannerCard,
  createMatchingViewer,
  createWallpaperViewer,
  createBannerViewer
} from './collections_ui.js';
import {createBuilderStudio} from './builder_ui.js';
import {createMorphStage, attachSwipeNav} from './morph_stage.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const icon = name => `<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${name}"/></svg>`;
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const titleCase = text => text ? text[0].toUpperCase() + text.slice(1) : '';
const niceTag = tag => tag.replaceAll('_', ' ');
const shortNumber = value => value >= 1000 ? `${Math.floor(value / 100) / 10}k` : String(value);
const paletteNames = {multicolor:'Multicolor', limited:'Limited palette', monochrome:'Monochrome'};
const kitNames = {full:'Full Kit', preview:'Preview Only'};
const swatches = PROFILE_SWATCHES;

const STORAGE_V2 = 'scarletpic-collection-v2';
const STORAGE_V1 = 'scarletpic-collection-v1';
const LEGACY_STORAGE = 'qualtz-collection-v1';
const CATEGORIES = ['pfps', 'profiles', 'matching', 'banners', 'wallpapers'];
const SAVED_TABS = ['pfps', 'profiles', 'matching', 'banners', 'wallpapers', 'combos'];
const styleNames = {anime: 'Anime', real: 'Real / IRL', art: 'Art / Misc', animated: 'Animated GIF'};

let manifest = {
  version: 1,
  brand: 'ScarletPic',
  mediaBase: '',
  categories: {
    pfps: {count: 0, data: 'data/catalogue.json', ai: 'data/ai-tags.json'},
    profiles: {count: 0, data: 'data/profiles.json', ai: 'data/profiles-ai-tags.json'},
    matching: {count: 0, data: 'data/matching.json', ai: 'data/matching-ai-tags.json'},
    banners: {count: 0, data: 'data/banners.json', ai: 'data/banners-ai-tags.json'},
    wallpapers: {count: 0, data: 'data/wallpapers.json', ai: 'data/wallpapers-ai-tags.json'}
  }
};

const categoryStatus = {pfps: 'idle', profiles: 'idle', matching: 'idle', banners: 'idle', wallpapers: 'idle'};
const categoryPromises = {};
let booted = false;

let catalogue = null, allImages = [], byId = new Map(), filtered = [], aiInfo = {model: null, images: {}};
let profilesMeta = {version: 1, brand: 'ScarletPic', count: 0, sources: {}, colors: {}, profiles: []};
let allProfiles = [], profilesById = new Map(), filteredProfiles = [], profilesAiInfo = {model: null, profiles: {}};
let profileTagOptions = [], profileColorCounts = {};

let matchingMeta = {version: 1, brand: 'ScarletPic', count: 0, sources: {}, colors: {}, items: []};
let allMatching = [], matchingById = new Map(), filteredMatching = [], matchingAiInfo = {model: null, items: {}};
let matchingTagOptions = [], matchingColorCounts = {}, matchingPaletteCounts = {};

let bannersMeta = {version: 1, brand: 'ScarletPic', count: 0, sources: {}, colors: {}, items: []};
let explicitBanners = [], allBanners = [], bannersById = new Map(), filteredBanners = [], bannersAiInfo = {model: null, items: {}};
let bannersTagOptions = [], bannersColorCounts = {};

let wallpapersMeta = {version: 1, brand: 'ScarletPic', count: 0, sources: {}, colors: {}, items: []};
let allWallpapers = [], wallpapersById = new Map(), filteredWallpapers = [], wallpapersAiInfo = {model: null, items: {}};
let wallpapersTagOptions = [], wallpapersColorCounts = {}, wallpapersPaletteCounts = {};

// Backward-compatible storage migration (v1 -> v2)
let persisted = {
  version: 2,
  savedByCategory: {pfps: [], profiles: [], matching: [], banners: [], wallpapers: []},
  savedCombos: [],
  tags: {},
  ai: {},
  aiModel: null
};
let migratedFromV1 = false;
try {
  const rawV2 = JSON.parse(localStorage.getItem(STORAGE_V2) || 'null');
  if (rawV2 && typeof rawV2 === 'object' && rawV2.savedByCategory && typeof rawV2.savedByCategory === 'object') {
    persisted = {
      version: 2,
      savedByCategory: {
        pfps: Array.isArray(rawV2.savedByCategory.pfps) ? rawV2.savedByCategory.pfps : [],
        profiles: Array.isArray(rawV2.savedByCategory.profiles) ? rawV2.savedByCategory.profiles : [],
        matching: Array.isArray(rawV2.savedByCategory.matching) ? rawV2.savedByCategory.matching : [],
        banners: Array.isArray(rawV2.savedByCategory.banners) ? rawV2.savedByCategory.banners : [],
        wallpapers: Array.isArray(rawV2.savedByCategory.wallpapers) ? rawV2.savedByCategory.wallpapers : []
      },
      savedCombos: Array.isArray(rawV2.savedCombos) ? rawV2.savedCombos.filter(c => c && typeof c.id === 'string') : [],
      tags: rawV2.tags && typeof rawV2.tags === 'object' ? rawV2.tags : {},
      ai: rawV2.ai && typeof rawV2.ai === 'object' ? rawV2.ai : {},
      aiModel: typeof rawV2.aiModel === 'string' ? rawV2.aiModel : null
    };
  } else {
    const rawV1 = JSON.parse(localStorage.getItem(STORAGE_V1) || localStorage.getItem(LEGACY_STORAGE) || 'null');
    if (rawV1 && typeof rawV1 === 'object') {
      persisted = {
        version: 2,
        savedByCategory: {
          pfps: Array.isArray(rawV1.saved) ? rawV1.saved : [],
          profiles: Array.isArray(rawV1.savedProfiles) ? rawV1.savedProfiles : [],
          matching: [],
          banners: [],
          wallpapers: []
        },
        savedCombos: [],
        tags: rawV1.tags && typeof rawV1.tags === 'object' ? rawV1.tags : {},
        ai: rawV1.ai && typeof rawV1.ai === 'object' ? rawV1.ai : {},
        aiModel: typeof rawV1.aiModel === 'string' ? rawV1.aiModel : null
      };
      migratedFromV1 = true;
    }
  }
} catch {}

const savedByCategory = {
  pfps: new Set(persisted.savedByCategory.pfps),
  profiles: new Set(persisted.savedByCategory.profiles),
  matching: new Set(persisted.savedByCategory.matching),
  banners: new Set(persisted.savedByCategory.banners),
  wallpapers: new Set(persisted.savedByCategory.wallpapers)
};
let savedCombos = [...persisted.savedCombos];
let manualTags = persisted.tags;
let importedAi = persisted.ai;

const params = new URLSearchParams(location.search);
const rawViewParam = params.get('view') || '';
const normalizedView = rawViewParam === 'pfps' ? 'all' : rawViewParam;
const initialView = ['all', 'profiles', 'builder', 'matching', 'banners', 'wallpapers', 'saved'].includes(normalizedView) ? normalizedView : 'all';
const rawSavedParam = params.get('saved') || '';
const normalizedSavedTab = rawSavedParam === 'images' ? 'pfps' : rawSavedParam;
const initialSavedTab = SAVED_TABS.includes(normalizedSavedTab) ? normalizedSavedTab : 'pfps';
const rawSort = params.get('sort') || '';

const state = {
  view: initialView,
  savedTab: initialSavedTab,
  query: params.get('q') || '',
  color: params.get('color') || '',
  palette: params.get('palette') || '',
  style: ['anime', 'real', 'art', 'animated'].includes(params.get('style')) ? params.get('style') : '',
  tag: params.get('tag') || '',
  kit: ['full', 'preview'].includes(params.get('kit')) ? params.get('kit') : '',
  source: params.get('source') || '',
  sort: ['discover', 'newest', 'oldest', 'bright', 'dark', 'name'].includes(rawSort) ? rawSort : 'discover',
  profileSort: ['featured', 'newest', 'random', 'name'].includes(rawSort) ? rawSort : 'featured',
  density: 'comfortable',
  seed: 17,
  page: Number(params.get('page')) || 1,
  pageSize: Number(params.get('size')) || 96
};

const activeCategory = () => {
  if (state.view === 'builder') return 'builder';
  if (state.view === 'saved') return state.savedTab;
  if (state.view === 'profiles' || state.view === 'matching' || state.view === 'banners' || state.view === 'wallpapers') return state.view;
  return 'pfps';
};

let pageView = paginateRows([], state.page, state.pageSize);
const viewport = $('#gallery-viewport'), scrollContent = $('#gallery-scroll-content'), grid = $('#gallery-grid');
const cards = new Map();
let layout = {columns: 1, width: 200, mediaHeight: 200, rowHeight: 252, gap: 16, aspect: 1}, lenis, renderPending = false;
let tagOptions = [], renderedFilterMode = null, openMenu = null, activeLoads = 0, queue = [], currentImage = null, viewerToken = 0;
let toastTimer = null, toastStarted = 0, toastRemaining = 3500;
let sidebarOpen = false;

function persist() {
  try {
    localStorage.setItem(STORAGE_V2, JSON.stringify({
      version: 2,
      savedByCategory: {
        pfps: [...savedByCategory.pfps],
        profiles: [...savedByCategory.profiles],
        matching: [...savedByCategory.matching],
        banners: [...savedByCategory.banners],
        wallpapers: [...savedByCategory.wallpapers]
      },
      savedCombos,
      tags: manualTags,
      ai: importedAi,
      aiModel: persisted.aiModel
    }));
    return true;
  } catch {
    toast('Kept for this session. Browser storage is full. Export a backup.');
    return false;
  }
}
if (migratedFromV1) persist();

function toast(message) {
  const element = $('#toast');
  clearTimeout(toastTimer); toastRemaining = 3500;
  $('span', element).textContent = message;
  if (element.showPopover && !element.matches(':popover-open')) { try { element.showPopover(); } catch {} }
  element.classList.remove('visible'); void element.offsetWidth;
  requestAnimationFrame(() => element.classList.add('visible'));
  toastStarted = performance.now(); toastTimer = setTimeout(hideToast, toastRemaining);
}
function hideToast() { $('#toast').classList.remove('visible'); setTimeout(() => { const el = $('#toast'); if (!el.classList.contains('visible')) { try { el.hidePopover?.(); } catch {} } }, 350); }
$('#toast').addEventListener('mouseenter', () => { clearTimeout(toastTimer); toastRemaining = Math.max(0, toastRemaining - (performance.now() - toastStarted)); });
$('#toast').addEventListener('mouseleave', () => { toastStarted = performance.now(); toastTimer = setTimeout(hideToast, toastRemaining); });
let toastX = 0; $('#toast').addEventListener('pointerdown', event => toastX = event.clientX);
$('#toast').addEventListener('pointerup', event => { if (Math.abs(event.clientX - toastX) > 45) hideToast(); });

const profileViewer = createProfileViewer({
  getFiltered: () => filteredProfiles,
  isSaved: id => savedByCategory.profiles.has(id),
  onToggleSave: id => toggleSavedInCategory('profiles', id),
  onFilterTag: tag => {
    if (activeCategory() !== 'profiles') state.view = 'profiles';
    state.tag = tag;
    applyFilters();
  },
  onFilterColor: color => {
    if (activeCategory() !== 'profiles') state.view = 'profiles';
    state.color = color;
    applyFilters();
  },
  toast,
  onPauseScroll: () => lenis?.stop(),
  onResumeScroll: () => lenis?.start()
});

const matchingViewer = createMatchingViewer({
  getFiltered: () => filteredMatching,
  isSaved: id => savedByCategory.matching.has(id),
  onToggleSave: id => toggleSavedInCategory('matching', id),
  onFilterTag: tag => {
    if (activeCategory() !== 'matching') state.view = 'matching';
    state.tag = tag;
    applyFilters();
  },
  onFilterColor: color => {
    if (activeCategory() !== 'matching') state.view = 'matching';
    state.color = color;
    applyFilters();
  },
  toast,
  onPauseScroll: () => lenis?.stop(),
  onResumeScroll: () => lenis?.start()
});

const wallpaperViewer = createWallpaperViewer({
  getFiltered: () => filteredWallpapers,
  isSaved: id => savedByCategory.wallpapers.has(id),
  onToggleSave: id => toggleSavedInCategory('wallpapers', id),
  onFilterTag: tag => {
    if (activeCategory() !== 'wallpapers') state.view = 'wallpapers';
    state.tag = tag;
    applyFilters();
  },
  onFilterColor: color => {
    if (activeCategory() !== 'wallpapers') state.view = 'wallpapers';
    state.color = color;
    applyFilters();
  },
  toast,
  onPauseScroll: () => lenis?.stop(),
  onResumeScroll: () => lenis?.start()
});

const bannerViewer = createBannerViewer({
  getFiltered: () => filteredBanners.length ? filteredBanners : allBanners,
  isSaved: id => savedByCategory.banners.has(id),
  onToggleSave: id => toggleSavedInCategory('banners', id),
  onFilterTag: tag => {
    if (activeCategory() !== 'banners') state.view = 'banners';
    state.tag = tag;
    applyFilters();
  },
  onFilterColor: color => {
    if (activeCategory() !== 'banners') state.view = 'banners';
    state.color = color;
    applyFilters();
  },
  onOpenInBuilder: item => openBuilderWithLockedBanner(item),
  toast,
  onPauseScroll: () => lenis?.stop(),
  onResumeScroll: () => lenis?.start()
});

const builderStudio = createBuilderStudio({
  getPfps: () => allImages,
  getBanners: () => allBanners,
  isComboSaved: id => savedCombos.some(entry => entry.id === id),
  onToggleSaveCombo: combo => toggleSavedCombo(combo),
  onOpenPfpSource: row => {
    if (row && byId.has(row.id)) openViewer(byId.get(row.id));
  },
  onOpenBannerSource: item => {
    if (item) bannerViewer.open(item);
  },
  toast
});

function closeAllViewers(except = '') {
  if (except !== 'pfps') closeViewer();
  if (except !== 'profiles') profileViewer.close();
  if (except !== 'matching') matchingViewer.close();
  if (except !== 'banners') bannerViewer.close();
  if (except !== 'wallpapers') wallpaperViewer.close();
}

function toggleSavedCombo(combo) {
  if (!combo?.id) return;
  const existingIdx = savedCombos.findIndex(item => item.id === combo.id);
  if (existingIdx >= 0) {
    savedCombos.splice(existingIdx, 1);
    if (persist()) toast('Removed combo from saved');
  } else {
    savedCombos.unshift(combo);
    if (persist()) toast('Saved custom combo to your collection');
  }
  builderStudio.syncSaveState();
  if (state.view === 'saved' && state.savedTab === 'combos') applyFilters(false);
  else updateHeader();
}

async function ensureBuilderPools() {
  const tasks = [ensureCategoryLoaded('pfps'), ensureCategoryLoaded('profiles')];
  if (Number(manifest.categories?.banners?.count || 0) > 0) {
    tasks.push(ensureCategoryLoaded('banners'));
  }
  await Promise.all(tasks);
  rebuildBannersIndexes();
  builderStudio.syncPools(true);
}

async function openBuilderWithLockedPfp(row) {
  state.view = 'builder';
  applyFilters();
  try {
    await ensureBuilderPools();
    builderStudio.openWithLockedPfp(row);
  } catch (err) {
    toast(err?.message || 'Could not load Builder pools.');
  }
}

async function openBuilderWithLockedBanner(item) {
  state.view = 'builder';
  applyFilters();
  try {
    await ensureBuilderPools();
    builderStudio.openWithLockedBanner(item);
  } catch (err) {
    toast(err?.message || 'Could not load Builder pools.');
  }
}

async function openBuilderWithSavedCombo(combo) {
  state.view = 'builder';
  applyFilters();
  try {
    await ensureBuilderPools();
    builderStudio.loadSavedCombo(combo);
  } catch (err) {
    toast(err?.message || 'Could not load saved combo.');
  }
}

function aiTagsFor(row) {
  const values = importedAi[row.id] || aiInfo.images?.[row.id] || [];
  return Array.isArray(values) ? values.map(item => typeof item === 'string' ? {tag: item, score: null} : item).filter(item => item && typeof item.tag === 'string').slice(0, 100) : [];
}
function indexRow(row) {
  row.postTags = catalogue?.posts?.[row.post]?.tags || [];
  row.aiTags = aiTagsFor(row);
  row.computedTags = computedTags(row);
  row.userTags = cleanTags(manualTags[row.id]);
  row.tags = new Set([...row.postTags, ...row.aiTags.map(item => item.tag), ...row.computedTags, ...row.userTags]);
  row.search = `${row.name} ${row.id} ${[...row.tags].join(' ')}`.toLowerCase().replaceAll('_', ' ');
}
function rebuildTagOptions() {
  const counts = new Map();
  for (const row of allImages) for (const tag of row.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
  tagOptions = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value, count]) => ({value, label: niceTag(value), count}));
}
function rebuildProfileIndexes() {
  const aiMap = profilesAiInfo?.profiles || {};
  const srcMap = profilesMeta?.sources || {};
  allProfiles = (Array.isArray(profilesMeta?.profiles) ? profilesMeta.profiles : []).map(item => indexProfile(item, aiMap, srcMap));
  profilesById = new Map(allProfiles.map(item => [item.id, item]));
  if (allProfiles.length) {
    for (const id of [...savedByCategory.profiles]) if (!profilesById.has(id)) savedByCategory.profiles.delete(id);
  }
  profileTagOptions = buildProfileTagOptions(allProfiles);
  profileColorCounts = buildProfileColorCounts(allProfiles, profilesMeta?.colors);
  rebuildBannersIndexes();
}
function rebuildBannersIndexes() {
  const aiMap = bannersAiInfo?.items || bannersAiInfo?.images || {};
  const srcMap = bannersMeta?.sources || {};
  explicitBanners = (Array.isArray(bannersMeta?.items) ? bannersMeta.items : []).map(item => indexBannerItem(item, aiMap, srcMap));
  const merged = [...explicitBanners];
  const seenPaths = new Set(merged.map(item => item.image).filter(Boolean));
  if (allProfiles.length) {
    for (const extracted of extractBannersFromProfiles(allProfiles)) {
      if (extracted.image && !seenPaths.has(extracted.image)) {
        seenPaths.add(extracted.image);
        merged.push(extracted);
      }
    }
  }
  allBanners = merged;
  bannersById = new Map(allBanners.map(item => [item.id, item]));
  if (allBanners.length) {
    for (const id of [...savedByCategory.banners]) if (!bannersById.has(id)) savedByCategory.banners.delete(id);
  }
  bannersTagOptions = buildCollectionTagOptions(allBanners);
  bannersColorCounts = buildCollectionColorCounts(allBanners, bannersMeta?.colors);
  builderStudio.syncPools(true);
}
function rebuildMatchingIndexes() {
  const aiMap = matchingAiInfo?.items || matchingAiInfo?.images || {};
  const srcMap = matchingMeta?.sources || {};
  allMatching = (Array.isArray(matchingMeta?.items) ? matchingMeta.items : []).map(item => indexMatchingItem(item, aiMap, srcMap));
  matchingById = new Map(allMatching.map(item => [item.id, item]));
  if (allMatching.length) {
    for (const id of [...savedByCategory.matching]) if (!matchingById.has(id)) savedByCategory.matching.delete(id);
  }
  matchingTagOptions = buildCollectionTagOptions(allMatching);
  matchingColorCounts = buildCollectionColorCounts(allMatching, matchingMeta?.colors);
  matchingPaletteCounts = buildCollectionPaletteCounts(allMatching);
}
function rebuildWallpapersIndexes() {
  const aiMap = wallpapersAiInfo?.items || wallpapersAiInfo?.images || {};
  const srcMap = wallpapersMeta?.sources || {};
  allWallpapers = (Array.isArray(wallpapersMeta?.items) ? wallpapersMeta.items : []).map(item => indexWallpaperItem(item, aiMap, srcMap));
  wallpapersById = new Map(allWallpapers.map(item => [item.id, item]));
  if (allWallpapers.length) {
    for (const id of [...savedByCategory.wallpapers]) if (!wallpapersById.has(id)) savedByCategory.wallpapers.delete(id);
  }
  wallpapersTagOptions = buildCollectionTagOptions(allWallpapers);
  wallpapersColorCounts = buildCollectionColorCounts(allWallpapers, wallpapersMeta?.colors);
  wallpapersPaletteCounts = buildCollectionPaletteCounts(allWallpapers);
}

async function fetchMergedAi(aiSpec, fieldKey) {
  const rawList = Array.isArray(aiSpec) ? aiSpec : (typeof aiSpec === 'string' && aiSpec ? [aiSpec] : []);
  const urls = [...new Set(rawList.filter(url => typeof url === 'string' && url.trim()).map(url => url.trim()))];
  const merged = {};
  let model = null;
  let parameters = null;
  if (!urls.length) return {model, parameters, [fieldKey]: merged};

  const payloads = await Promise.all(urls.map(async url => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }));

  for (const shard of payloads) {
    if (!shard || typeof shard !== 'object' || Array.isArray(shard)) continue;
    if (!model && typeof shard.model === 'string') model = shard.model;
    if (!parameters && shard.parameters && typeof shard.parameters === 'object' && !Array.isArray(shard.parameters)) parameters = shard.parameters;
    const map = shard[fieldKey] && typeof shard[fieldKey] === 'object' && !Array.isArray(shard[fieldKey])
      ? shard[fieldKey]
      : (fieldKey === 'items' && shard.images && typeof shard.images === 'object' && !Array.isArray(shard.images) ? shard.images : null);
    if (map) Object.assign(merged, map);
  }
  return {model, parameters, [fieldKey]: merged};
}

async function ensureCategoryLoaded(cat) {
  if (!CATEGORIES.includes(cat)) return;
  if (categoryStatus[cat] === 'loaded') return;
  if (categoryPromises[cat]) return categoryPromises[cat];

  const entry = manifest.categories?.[cat];
  if (cat === 'banners' && entry && Number(entry.count) === 0) {
    categoryStatus.banners = 'loading';
    const promise = ensureCategoryLoaded('profiles').then(() => {
      rebuildBannersIndexes();
      categoryStatus.banners = 'loaded';
    }).finally(() => {
      delete categoryPromises.banners;
    });
    categoryPromises.banners = promise;
    return promise;
  }
  if (cat !== 'pfps' && entry && Number(entry.count) === 0) {
    categoryStatus[cat] = 'loaded';
    return;
  }

  categoryStatus[cat] = 'loading';
  const promise = (async () => {
    const dataPath = entry?.data || {
      pfps: 'data/catalogue.json',
      profiles: 'data/profiles.json',
      matching: 'data/matching.json',
      banners: 'data/banners.json',
      wallpapers: 'data/wallpapers.json'
    }[cat];
    const defaultAi = {
      pfps: 'data/ai-tags.json',
      profiles: 'data/profiles-ai-tags.json',
      matching: 'data/matching-ai-tags.json',
      banners: 'data/banners-ai-tags.json',
      wallpapers: 'data/wallpapers-ai-tags.json'
    }[cat];
    const rawAi = entry?.ai;
    const aiSpec = (Array.isArray(rawAi) ? rawAi.length > 0 : Boolean(rawAi)) ? rawAi : defaultAi;
    const fieldKey = cat === 'pfps' ? 'images' : cat === 'profiles' ? 'profiles' : 'items';

    const aiPromise = fetchMergedAi(aiSpec, fieldKey);
    const deferPfpAi = cat === 'pfps' && !state.query && !state.tag && state.view !== 'builder';

    if (cat === 'pfps') {
      const dataRes = await fetch(dataPath).catch(() => null);
      if (!dataRes || !dataRes.ok) throw new Error('The image catalogue could not load.');
      catalogue = await dataRes.json();
      if (!Array.isArray(catalogue.images) || !catalogue.images.length) throw new Error('The image catalogue is empty.');
      allImages = catalogue.images;
      byId = new Map(allImages.map(row => [row.id, row]));
      if (allImages.length) {
        for (const id of [...savedByCategory.pfps]) if (!byId.has(id)) savedByCategory.pfps.delete(id);
      }
      const applyPfpAi = aiData => {
        if (!aiData || typeof aiData.images !== 'object') return;
        aiInfo = aiData;
        allImages.forEach(indexRow);
        rebuildTagOptions();
        if (booted) {
          if (activeCategory() === 'pfps' && (state.query || state.tag)) {
            applyFilters(false, false);
          } else {
            updateHeader();
          }
          if (currentImage) updateViewerTags();
        }
      };
      if (deferPfpAi) {
        allImages.forEach(indexRow);
        rebuildTagOptions();
        aiPromise.then(applyPfpAi).catch(() => {});
      } else {
        const aiData = await aiPromise;
        if (aiData && typeof aiData.images === 'object') aiInfo = aiData;
        allImages.forEach(indexRow);
        rebuildTagOptions();
      }
    } else {
      const [dataRes, aiData] = await Promise.all([
        fetch(dataPath).catch(() => null),
        aiPromise
      ]);
      if (cat === 'profiles') {
        if (aiData && typeof aiData.profiles === 'object') profilesAiInfo = aiData;
        if (dataRes?.ok) {
          try {
            const pdata = await dataRes.json();
            if (pdata && Array.isArray(pdata.profiles)) profilesMeta = pdata;
          } catch {}
        }
        rebuildProfileIndexes();
      } else if (cat === 'matching') {
        if (aiData && typeof aiData.items === 'object') matchingAiInfo = aiData;
        if (dataRes?.ok) {
          try {
            const mdata = await dataRes.json();
            if (mdata && Array.isArray(mdata.items)) matchingMeta = mdata;
          } catch {}
        }
        rebuildMatchingIndexes();
      } else if (cat === 'banners') {
        if (aiData && typeof aiData.items === 'object') bannersAiInfo = aiData;
        if (dataRes?.ok) {
          try {
            const bdata = await dataRes.json();
            if (bdata && Array.isArray(bdata.items)) bannersMeta = bdata;
          } catch {}
        }
        rebuildBannersIndexes();
      } else if (cat === 'wallpapers') {
        if (aiData && typeof aiData.items === 'object') wallpapersAiInfo = aiData;
        if (dataRes?.ok) {
          try {
            const wdata = await dataRes.json();
            if (wdata && Array.isArray(wdata.items)) wallpapersMeta = wdata;
          } catch {}
        }
        rebuildWallpapersIndexes();
      }
    }
    categoryStatus[cat] = 'loaded';
  })().finally(() => {
    delete categoryPromises[cat];
  });

  categoryPromises[cat] = promise;
  return promise;
}

function getCategoryCount(cat) {
  if (cat === 'banners' && allBanners.length) return allBanners.length;
  if (categoryStatus[cat] === 'loaded') {
    if (cat === 'pfps') return allImages.length;
    if (cat === 'profiles') return allProfiles.length;
    if (cat === 'matching') return allMatching.length;
    if (cat === 'banners') return allBanners.length;
    if (cat === 'wallpapers') return allWallpapers.length;
  }
  return Number(manifest.categories?.[cat]?.count || 0);
}

function syncURL() {
  const query = new URLSearchParams();
  const cat = activeCategory();
  const entries = state.view === 'builder'
    ? {view: 'builder'}
    : cat === 'profiles'
      ? {
          view: state.view,
          saved: state.view === 'saved' ? 'profiles' : '',
          q: state.query,
          color: state.color,
          tag: state.tag,
          kit: state.kit,
          source: state.source,
          sort: state.profileSort === 'featured' ? '' : state.profileSort,
          page: state.page > 1 ? state.page : '',
          size: state.pageSize !== 96 ? state.pageSize : ''
        }
      : cat === 'banners'
        ? {
            view: state.view,
            saved: state.view === 'saved' ? 'banners' : '',
            q: state.query,
            color: state.color,
            style: state.style,
            tag: state.tag,
            source: state.source,
            sort: state.sort === 'discover' ? '' : state.sort,
            page: state.page > 1 ? state.page : '',
            size: state.pageSize !== 96 ? state.pageSize : ''
          }
        : cat === 'combos'
          ? {view: 'saved', saved: 'combos'}
          : cat === 'pfps'
            ? {
                view: state.view === 'saved' ? 'saved' : '',
                saved: state.view === 'saved' ? 'pfps' : '',
                q: state.query,
                color: state.color,
                palette: state.palette,
                tag: state.tag,
                sort: state.sort === 'discover' ? '' : state.sort,
                page: state.page > 1 ? state.page : '',
                size: state.pageSize !== 96 ? state.pageSize : ''
              }
            : {
                view: state.view,
                saved: state.view === 'saved' ? cat : '',
                q: state.query,
                color: state.color,
                palette: state.palette,
                tag: state.tag,
                source: state.source,
                sort: state.sort === 'discover' ? '' : state.sort,
                page: state.page > 1 ? state.page : '',
                size: state.pageSize !== 96 ? state.pageSize : ''
              };
  for (const [key, value] of Object.entries(entries)) if (value) query.set(key, value);
  const search = query.toString();
  history.replaceState(null, '', `${location.pathname}${search ? '?' + search : ''}${location.hash}`);
  const canonical = $('link[rel=canonical]');
  const specialized = Boolean(state.query || state.color || state.palette || state.style || state.tag || state.kit || state.source || state.view !== 'all' || state.sort !== 'discover' || state.pageSize !== 96);
  if (canonical) {
    const base = canonical.dataset.siteBase || canonical.href;
    const url = new URL(base);
    if (!specialized && state.page > 1) url.searchParams.set('page', state.page);
    canonical.href = url.href;
  }
  const robots = $('meta[name=robots]');
  if (robots) robots.content = specialized ? 'noindex,follow' : 'index,follow';
}

function updateModeChrome() {
  const cat = activeCategory();
  const isBuilder = state.view === 'builder';
  $('.app-shell').classList.toggle('builder-mode', isBuilder);
  $('#builder-studio').hidden = !isBuilder;
  if (isBuilder) {
    closeMenu();
    setSidebar(false);
    return;
  }

  const compactSidebar = cat === 'profiles' || cat === 'matching' || cat === 'banners' || cat === 'wallpapers';
  $('#sidebar').classList.toggle('profiles-mode', compactSidebar);
  grid.dataset.category = cat;

  if (cat === 'profiles') {
    $('#sidebar-title').innerHTML = 'Ready profiles<span class="red">.</span>';
    $('#sidebar-description').innerHTML = 'PFP, banner &amp; theme.<br>Ready for Discord.';
    const count = getCategoryCount('profiles');
    const fullKits = allProfiles.filter(item => item.hasKit).length;
    $('#collection-count').textContent = shortNumber(count);
    $('#collection-count').title = `${count.toLocaleString()} ready profiles${fullKits ? ` (${fullKits.toLocaleString()} full kits)` : ''}`;
    $('#collection-label').textContent = 'profiles ready';
    $('#workspace-title').innerHTML = state.view === 'saved' ? 'Saved <span>profiles.</span>' : 'Discord <span>profiles.</span>';
    $('#workspace-subtitle').textContent = state.view === 'saved'
      ? 'Your saved Ready Profiles, Nitro gradients, and kits.'
      : 'Matched PFP, banner, and Nitro theme colors — ready to apply.';
    $('#search').placeholder = 'Search tags, #hex, character, channel...';
  } else if (cat === 'matching') {
    $('#sidebar-title').innerHTML = 'Matching duos<span class="red">.</span>';
    $('#sidebar-description').innerHTML = 'Two frames.<br>One shared aesthetic.';
    const count = getCategoryCount('matching');
    $('#collection-count').textContent = shortNumber(count);
    $('#collection-count').title = `${count.toLocaleString()} matching pairs`;
    $('#collection-label').textContent = 'matching pairs';
    $('#workspace-title').innerHTML = state.view === 'saved' ? 'Saved <span>pairs.</span>' : 'Matching <span>PFPs.</span>';
    $('#workspace-subtitle').textContent = state.view === 'saved'
      ? 'Matching avatar pairs saved in this browser.'
      : 'Curated duo avatars with 1-click paired PNG downloads.';
    $('#search').placeholder = 'Search couple, anime, color, tag...';
  } else if (cat === 'banners') {
    $('#sidebar-title').innerHTML = 'Banners<span class="red">.</span>';
    $('#sidebar-description').innerHTML = 'Wide headers.<br>Framed for Discord.';
    const count = getCategoryCount('banners');
    $('#collection-count').textContent = shortNumber(count);
    $('#collection-count').title = `${count.toLocaleString()} banners`;
    $('#collection-label').textContent = 'banners ready';
    $('#workspace-title').innerHTML = state.view === 'saved' ? 'Saved <span>banners.</span>' : 'Profile <span>banners.</span>';
    $('#workspace-subtitle').textContent = state.view === 'saved'
      ? 'Discord banners saved in this browser.'
      : 'Wide static and animated GIF banners — lock any banner in Profile Builder.';
    $('#search').placeholder = 'Search anime, irl, gif, color, tag...';
  } else if (cat === 'wallpapers') {
    $('#sidebar-title').innerHTML = 'Wallpapers<span class="red">.</span>';
    $('#sidebar-description').innerHTML = 'Crisp portrait art.<br>Built for your lockscreen.';
    const count = getCategoryCount('wallpapers');
    $('#collection-count').textContent = shortNumber(count);
    $('#collection-count').title = `${count.toLocaleString()} phone wallpapers`;
    $('#collection-label').textContent = 'phone wallpapers';
    $('#workspace-title').innerHTML = state.view === 'saved' ? 'Saved <span>wallpapers.</span>' : 'Phone <span>wallpapers.</span>';
    $('#workspace-subtitle').textContent = state.view === 'saved'
      ? 'Phone wallpapers saved in this browser.'
      : 'High-res vertical wallpapers with instant iPhone lockscreen preview.';
    $('#search').placeholder = 'Search aesthetic, anime, dark, color...';
  } else if (cat === 'combos') {
    $('#sidebar-title').innerHTML = 'Studio combos<span class="red">.</span>';
    $('#sidebar-description').innerHTML = 'Custom builds.<br>Saved locally.';
    $('#collection-count').textContent = shortNumber(savedCombos.length);
    $('#collection-count').title = `${savedCombos.length.toLocaleString()} saved combos`;
    $('#collection-label').textContent = 'saved combos';
    $('#workspace-title').innerHTML = 'Saved <span>combos.</span>';
    $('#workspace-subtitle').textContent = 'Custom PFP + Banner + Nitro builds saved from Profile Builder Studio.';
    $('#search').placeholder = 'Search saved combos...';
  } else {
    $('#sidebar-title').innerHTML = 'The archive<span class="red">.</span>';
    $('#sidebar-description').innerHTML = 'A color. A feeling.<br>Your next favorite.';
    const count = getCategoryCount('pfps');
    $('#collection-count').textContent = shortNumber(count);
    $('#collection-count').title = `${count.toLocaleString()} PFPs`;
    $('#collection-label').textContent = 'PFPs to explore';
    $('#workspace-title').innerHTML = state.view === 'saved' ? 'Saved <span>PFPs.</span>' : 'Find your <span>frame.</span>';
    $('#workspace-subtitle').textContent = state.view === 'saved'
      ? 'PFPs you saved to this browser.'
      : 'Browse by color, palette, or tags.';
    $('#search').placeholder = 'Search anime, red, a tag...';
  }

  const showSavedSwitcher = state.view === 'saved';
  $('#saved-switcher').hidden = !showSavedSwitcher;
  if (showSavedSwitcher) {
    for (const key of SAVED_TABS) {
      const countVal = key === 'combos' ? savedCombos.length : savedByCategory[key].size;
      $(`#saved-tab-${key}-count`).textContent = shortNumber(countVal);
      const tabBtn = $(`#saved-tab-${key}`);
      const isSelected = state.savedTab === key;
      tabBtn.classList.toggle('active', isSelected);
      tabBtn.setAttribute('aria-selected', String(isSelected));
    }
  }

  if (renderedFilterMode !== cat) {
    closeMenu();
    renderedFilterMode = cat;
    $('#filter-controls').replaceChildren();
    createFilterControls();
  }
}

function getActiveFilteredList() {
  const cat = activeCategory();
  if (cat === 'profiles') return filteredProfiles;
  if (cat === 'matching') return filteredMatching;
  if (cat === 'banners') return filteredBanners;
  if (cat === 'wallpapers') return filteredWallpapers;
  if (cat === 'combos') {
    const q = state.query.trim().toLowerCase();
    return q ? savedCombos.filter(c => `${c.name} ${c.prompt || ''} ${(c.colors || []).join(' ')}`.toLowerCase().includes(q)) : savedCombos;
  }
  return filtered;
}

function applyFilters(reset = true, resetPage = reset) {
  if (!booted) return;
  const cat = activeCategory();
  const isSavedView = state.view === 'saved';
  updateModeChrome();

  if (state.view === 'builder') {
    syncURL();
    updateHeader();
    builderStudio.ensureInitialized();
    return;
  }

  let activeList;
  if (cat === 'profiles') {
    activeList = filteredProfiles = filterProfiles(allProfiles, {
      query: state.query,
      color: state.color,
      tag: state.tag,
      kit: state.kit,
      source: state.source,
      sort: state.profileSort,
      seed: state.seed
    }, savedByCategory.profiles, isSavedView);
  } else if (cat === 'matching') {
    activeList = filteredMatching = filterMatchingItems(allMatching, {
      query: state.query,
      color: state.color,
      palette: state.palette,
      tag: state.tag,
      source: state.source,
      sort: state.sort,
      seed: state.seed
    }, savedByCategory.matching, isSavedView);
  } else if (cat === 'banners') {
    activeList = filteredBanners = filterBannerItems(allBanners, {
      query: state.query,
      color: state.color,
      style: state.style,
      tag: state.tag,
      source: state.source,
      sort: state.sort,
      seed: state.seed
    }, savedByCategory.banners, isSavedView);
  } else if (cat === 'wallpapers') {
    activeList = filteredWallpapers = filterWallpaperItems(allWallpapers, {
      query: state.query,
      color: state.color,
      palette: state.palette,
      tag: state.tag,
      source: state.source,
      sort: state.sort,
      seed: state.seed
    }, savedByCategory.wallpapers, isSavedView);
  } else if (cat === 'combos') {
    activeList = getActiveFilteredList();
  } else {
    activeList = filtered = filterRows(allImages, {...state, view: isSavedView ? 'saved' : 'all'}, savedByCategory.pfps);
  }

  if (resetPage) state.page = 1;
  pageView = paginateRows(activeList, state.page, state.pageSize);
  state.page = pageView.page; state.pageSize = pageView.pageSize;
  syncURL(); updateHeader(); updateFilterTriggers(); renderActiveFilters();
  if (reset) {
    if (lenis) lenis.scrollTo(0, {immediate: true});
    else viewport.scrollTop = 0;
    headerController.reveal(true);
  }
  for (const card of cards.values()) destroyCard(card); cards.clear();
  calculateLayout();
  const empty = activeList.length === 0;
  $('#empty-state').hidden = !empty;
  grid.hidden = empty;

  const isLoadingCat = categoryStatus[cat] === 'loading';
  const catSavedSize = cat === 'combos' ? savedCombos.length : (savedByCategory[cat]?.size || 0);
  const catTotal = cat === 'pfps' ? allImages.length : cat === 'profiles' ? allProfiles.length : cat === 'matching' ? allMatching.length : cat === 'banners' ? allBanners.length : cat === 'combos' ? savedCombos.length : allWallpapers.length;

  if (isLoadingCat) {
    $('#empty-title').textContent = `Loading ${cat === 'pfps' ? 'PFPs' : titleCase(cat)}...`;
    $('#empty-description').textContent = 'Fetching collection metadata and tags.';
    $('#empty-reset').textContent = 'Browse PFPs';
  } else if (isSavedView && !catSavedSize) {
    const labelMap = {pfps: 'PFPs', profiles: 'Ready Profiles', matching: 'matching pairs', banners: 'banners', wallpapers: 'wallpapers', combos: 'Builder combos'};
    $('#empty-title').textContent = `No saved ${labelMap[cat]} yet.`;
    $('#empty-description').textContent = cat === 'combos'
      ? 'Compose a PFP + Banner combo in Profile Builder Studio and click Save Combo to keep it here.'
      : `Tap the heart on any ${cat === 'matching' ? 'matching pair' : cat === 'banners' ? 'banner' : cat === 'wallpapers' ? 'wallpaper' : cat === 'profiles' ? 'Ready Profile' : 'PFP'} to keep it here.`;
    $('#empty-reset').textContent = cat === 'combos' ? 'Open Profile Builder' : `Browse ${cat === 'pfps' ? 'PFPs' : titleCase(cat)}`;
  } else if (!catTotal) {
    const comingTitles = {
      pfps: 'Archive unavailable.',
      profiles: 'No Ready Profiles yet.',
      matching: 'Matching PFPs coming soon.',
      banners: 'Banners coming soon.',
      wallpapers: 'Wallpapers coming soon.'
    };
    const comingDesc = {
      pfps: 'The image catalogue has not been loaded yet.',
      profiles: 'Ready Discord profiles will appear here once synced.',
      matching: 'Curated couple and duo PFP pairs will appear here as soon as the drop lands.',
      banners: 'Standalone static and animated Discord banners will appear here soon.',
      wallpapers: 'High-resolution vertical phone wallpapers will appear here as soon as the drop lands.'
    };
    $('#empty-title').textContent = comingTitles[cat] || 'Nothing here yet.';
    $('#empty-description').textContent = comingDesc[cat] || '';
    $('#empty-reset').textContent = 'Browse PFPs';
  } else {
    const emptyNoun = {pfps: 'PFPs', profiles: 'profiles', matching: 'matching pairs', banners: 'banners', wallpapers: 'wallpapers', combos: 'saved combos'}[cat] || 'items';
    $('#empty-title').textContent = `No ${emptyNoun} match.`;
    $('#empty-description').textContent = 'Try another color, filter, or a shorter search.';
    $('#empty-reset').textContent = 'Clear filters';
  }

  renderWindow(); lenis?.resize();
  if (profileViewer.isOpen()) profileViewer.syncNavState();
  if (matchingViewer.isOpen()) matchingViewer.syncNavState();
  if (bannerViewer.isOpen()) bannerViewer.syncNavState();
  if (wallpaperViewer.isOpen()) wallpaperViewer.syncNavState();
}

function updateHeader() {
  const totalSaved = CATEGORIES.reduce((sum, key) => sum + savedByCategory[key].size, 0) + savedCombos.length;
  $('#nav-saved-count').textContent = shortNumber(totalSaved);
  $('#nav-saved').title = `${savedByCategory.pfps.size} PFPs, ${savedByCategory.profiles.size} Profiles, ${savedByCategory.matching.size} Matching, ${savedByCategory.banners.size} Banners, ${savedByCategory.wallpapers.size} Wallpapers, ${savedCombos.length} Combos saved`;

  for (const cat of CATEGORIES) {
    const count = getCategoryCount(cat);
    const badge = $(`#nav-${cat}-count`);
    if (badge) {
      badge.textContent = shortNumber(count);
      badge.hidden = (cat === 'matching' || cat === 'banners' || cat === 'wallpapers') && count === 0;
    }
  }

  for (const button of $$('[data-view]')) {
    const active = button.dataset.view === state.view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }

  const glider = $('#nav-glider');
  const activeBrowse = $('.nav-track [data-view].active');
  if (activeBrowse) {
    glider.classList.remove('hidden-glider');
    trackNavGlider(!booted);
    if (innerWidth <= 760) activeBrowse.scrollIntoView({inline: 'center', block: 'nearest'});
  } else {
    glider.classList.add('hidden-glider');
  }

  const cat = activeCategory();
  if (cat !== 'builder') {
    const activeCount = getActiveFilteredList().length;
    const nouns = {
      pfps: activeCount === 1 ? 'PFP' : 'PFPs',
      profiles: activeCount === 1 ? 'profile' : 'profiles',
      matching: activeCount === 1 ? 'pair' : 'pairs',
      banners: activeCount === 1 ? 'banner' : 'banners',
      wallpapers: activeCount === 1 ? 'wallpaper' : 'wallpapers',
      combos: activeCount === 1 ? 'combo' : 'combos'
    };
    $('#result-count').replaceChildren();
    if (categoryStatus[cat] === 'loading') {
      $('#result-count').textContent = `Loading ${cat === 'pfps' ? 'PFPs' : cat}...`;
    } else {
      const strong = document.createElement('strong');
      strong.textContent = activeCount.toLocaleString();
      $('#result-count').append(strong, ` ${nouns[cat] || 'items'}${state.view === 'saved' ? ' saved' : ''}`);
    }
    renderPagination();
  }

  const entries = {...(aiInfo.images || {}), ...importedAi};
  const processed = Object.keys(entries).length;
  const count = Object.values(entries).filter(tags => Array.isArray(tags) && tags.length > 0).length;
  const profileAiCount = Object.values(profilesAiInfo.profiles || {}).filter(tags => Array.isArray(tags) && tags.length > 0).length;
  const matchingAiCount = Object.values(matchingAiInfo.items || {}).filter(tags => Array.isArray(tags) && tags.length > 0).length;
  const bannersAiCount = Object.values(bannersAiInfo.items || {}).filter(tags => Array.isArray(tags) && tags.length > 0).length;
  const wallpapersAiCount = Object.values(wallpapersAiInfo.items || {}).filter(tags => Array.isArray(tags) && tags.length > 0).length;
  const extras = [
    profileAiCount ? `${profileAiCount.toLocaleString()} Profiles` : '',
    matchingAiCount ? `${matchingAiCount.toLocaleString()} Matching` : '',
    bannersAiCount ? `${bannersAiCount.toLocaleString()} Banners` : '',
    wallpapersAiCount ? `${wallpapersAiCount.toLocaleString()} Wallpapers` : ''
  ].filter(Boolean);
  $('#about-ai-status').textContent = processed || extras.length
    ? `${processed.toLocaleString()} PFPs processed (${count.toLocaleString()} tagged)${extras.length ? ` · ${extras.join(', ')} AI-tagged` : ''}.`
    : 'AI tags load automatically with each category.';
}

function renderPagination() {
  const cat = activeCategory();
  $('#pagination').hidden = pageView.total === 0;
  $('#pagination-status').textContent = pageView.total
    ? `Showing ${(pageView.start + 1).toLocaleString()}-${pageView.end.toLocaleString()} of ${pageView.total.toLocaleString()}`
    : `No ${cat}`;
  $('#page-size-label').textContent = `${pageView.pageSize} / page`;
  $('#page-previous').disabled = pageView.page <= 1;
  $('#page-next').disabled = pageView.page >= pageView.pageCount;

  const miniPager = $('#mini-pager');
  if (miniPager) {
    miniPager.hidden = pageView.pageCount <= 1;
    $('#mini-page-label').textContent = `${pageView.page} / ${pageView.pageCount}`;
    $('#mini-prev').disabled = pageView.page <= 1;
    $('#mini-next').disabled = pageView.page >= pageView.pageCount;
  }

  const container = $('#page-numbers'), glider = $('#page-glider');
  $$('button,.page-ellipsis', container).forEach(element => element.remove());
  const radius = innerWidth < 761 ? 1 : 2;
  const values = new Set([1, pageView.pageCount]);
  for (let i = Math.max(1, pageView.page - radius); i <= Math.min(pageView.pageCount, pageView.page + radius); i++) values.add(i);
  let previous = 0;
  for (const number of [...values].sort((a, b) => a - b)) {
    if (previous && number - previous > 1) {
      const gap = document.createElement('span'); gap.className = 'page-ellipsis'; gap.textContent = '...'; gap.setAttribute('aria-hidden', 'true'); container.append(gap);
    }
    const button = document.createElement('button'); button.className = 'page-number'; button.textContent = number; button.setAttribute('aria-label', `Page ${number}`);
    if (number === pageView.page) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => goToPage(number)); container.append(button); previous = number;
  }
  requestAnimationFrame(() => {
    const current = $('[aria-current=page]', container);
    if (current) { glider.style.width = `${current.offsetWidth}px`; glider.style.transform = `translateX(${current.offsetLeft}px)`; }
  });
}
function goToPage(page) {
  const clampedTarget = Math.max(1, Math.min(pageView.pageCount || 1, page));
  const maxScroll = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
  const scrollRatio = maxScroll > 0 ? Math.min(1, Math.max(0, viewport.scrollTop / maxScroll)) : 0;
  state.page = clampedTarget;
  applyFilters(false, false);
  const restoreScroll = () => {
    const nextMax = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    const targetTop = Math.round(scrollRatio * nextMax);
    if (lenis) {
      lenis.resize();
      lenis.scrollTo(targetTop, {immediate: true, force: true});
    } else {
      viewport.scrollTop = targetTop;
    }
    renderWindow();
    headerController.onScroll(viewport.scrollTop);
  };
  restoreScroll();
  requestAnimationFrame(restoreScroll);
  viewport.focus({preventScroll: true});
}
$('#page-previous').addEventListener('click', () => goToPage(state.page - 1));
$('#page-next').addEventListener('click', () => goToPage(state.page + 1));
$('#mini-prev').addEventListener('click', () => goToPage(state.page - 1));
$('#mini-next').addEventListener('click', () => goToPage(state.page + 1));
const pageSizeDefinition = {key: 'pageSize', label: 'Items per page', options: () => [48, 96, 192].map(value => ({value, label: `${value} per page`}))};
$('#page-size-trigger').addEventListener('click', () => { const trigger = $('#page-size-trigger'); if (openMenu?.trigger === trigger) closeMenu(); else showMenu(pageSizeDefinition, trigger); });
$('#page-size-trigger').addEventListener('keydown', event => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); showMenu(pageSizeDefinition, event.currentTarget); } });

function renderActiveFilters() {
  const target = $('#active-filters'); target.replaceChildren();
  const cat = activeCategory();
  const sourcesMeta = cat === 'profiles' ? profilesMeta?.sources : cat === 'matching' ? matchingMeta?.sources : cat === 'banners' ? bannersMeta?.sources : cat === 'wallpapers' ? wallpapersMeta?.sources : {};
  const chips = cat === 'profiles'
    ? [
        ['color', titleCase(state.color)],
        ['tag', niceTag(state.tag)],
        ['kit', kitNames[state.kit] || ''],
        ['source', sourcesMeta?.[state.source]?.label || titleCase(state.source)]
      ]
    : cat === 'banners'
      ? [
          ['color', titleCase(state.color)],
          ['style', styleNames[state.style] || ''],
          ['tag', niceTag(state.tag)],
          ['source', sourcesMeta?.[state.source]?.label || titleCase(state.source)]
        ]
      : cat === 'pfps'
        ? [
            ['color', titleCase(state.color)],
            ['palette', paletteNames[state.palette]],
            ['tag', niceTag(state.tag)]
          ]
        : cat === 'combos'
          ? []
          : [
              ['color', titleCase(state.color)],
              ['palette', paletteNames[state.palette]],
              ['tag', niceTag(state.tag)],
              ['source', sourcesMeta?.[state.source]?.label || titleCase(state.source)]
            ];
  let activeFilterCount = 0;
  for (const [key, label] of chips) {
    if (!state[key]) continue;
    activeFilterCount++;
    const button = document.createElement('button'); button.className = 'active-filter'; button.title = `Remove ${key} filter`; button.innerHTML = `${escapeHTML(label)} ${icon('x')}`;
    button.addEventListener('click', () => { state[key] = ''; applyFilters(); }); target.append(button);
  }
  const badge = $('#filter-badge');
  const toggleBtn = $('#filter-toggle');
  if (badge && toggleBtn) {
    badge.textContent = String(activeFilterCount);
    badge.hidden = activeFilterCount === 0;
    toggleBtn.classList.toggle('has-active', activeFilterCount > 0);
  }
}

function buildSourceOptions(items, metaSources) {
  const counts = new Map();
  for (const item of items) if (item.source) counts.set(item.source, (counts.get(item.source) || 0) + 1);
  const out = [];
  for (const [key, info] of Object.entries(metaSources || {})) {
    const count = counts.get(key) ?? info?.count ?? 0;
    if (count > 0 || items.length === 0) out.push({value: key, label: info?.label || titleCase(key), count});
  }
  for (const [key, count] of counts) {
    if (!metaSources?.[key]) out.push({value: key, label: titleCase(key), count});
  }
  return [{value: '', label: 'All channels', count: items.length}, ...out];
}

const imageFilterDefinitions = [
  {key: 'color', label: 'Color', icon: 'palette', empty: 'All colors', options: () => [{value: '', label: 'All colors', count: allImages.length}, ...Object.entries(catalogue?.colors || {}).map(([value, count]) => ({value, label: titleCase(value), count, swatch: swatches[value]}))]},
  {key: 'palette', label: 'Palette', icon: 'photo', empty: 'All palettes', options: () => [{value: '', label: 'All palettes', count: allImages.length}, ...Object.entries(paletteNames).map(([value, label]) => ({value, label, count: catalogue?.palettes?.[value] || 0}))]},
  {key: 'tag', label: 'Tag', icon: 'tag', empty: 'Any tag', search: true, options: () => [{value: '', label: 'Any tag', count: allImages.length}, ...tagOptions]},
  {key: 'sort', label: 'Order', icon: 'adjustments-horizontal', empty: 'Discover', options: () => [{value: 'discover', label: 'Discover'}, {value: 'newest', label: 'Newest first'}, {value: 'oldest', label: 'Oldest first'}, {value: 'bright', label: 'Light to dark'}, {value: 'dark', label: 'Dark to light'}, {value: 'name', label: 'Name'}]}
];

const profileFilterDefinitions = [
  {key: 'color', label: 'Color', icon: 'palette', empty: 'All colors', options: () => [{value: '', label: 'All colors', count: allProfiles.length}, ...Object.entries(profileColorCounts).map(([value, count]) => ({value, label: titleCase(value), count, swatch: swatches[value]}))]},
  {key: 'tag', label: 'Tag', icon: 'tag', empty: 'Any tag', search: true, options: () => [{value: '', label: 'Any tag', count: allProfiles.length}, ...profileTagOptions]},
  {key: 'kit', label: 'Kit Status', icon: 'photo', empty: 'All profiles', options: () => {
    const fullCount = allProfiles.filter(item => item.hasKit).length;
    const previewCount = allProfiles.length - fullCount;
    return [
      {value: '', label: 'All profiles', count: allProfiles.length},
      {value: 'full', label: 'Full Kit (PFP + Banner)', count: fullCount},
      {value: 'preview', label: 'Preview Only', count: previewCount}
    ];
  }},
  {key: 'source', label: 'Channel', icon: 'folder', empty: 'All channels', options: () => buildSourceOptions(allProfiles, profilesMeta?.sources)},
  {key: 'profileSort', label: 'Order', icon: 'adjustments-horizontal', empty: 'Featured', options: () => [
    {value: 'featured', label: 'Featured (Full Kits)'},
    {value: 'newest', label: 'Newest first'},
    {value: 'random', label: 'Random'},
    {value: 'name', label: 'Name'}
  ]}
];

const matchingFilterDefinitions = [
  {key: 'color', label: 'Color', icon: 'palette', empty: 'All colors', options: () => [{value: '', label: 'All colors', count: allMatching.length}, ...Object.entries(matchingColorCounts).map(([value, count]) => ({value, label: titleCase(value), count, swatch: swatches[value]}))]},
  {key: 'palette', label: 'Palette', icon: 'photo', empty: 'All palettes', options: () => [{value: '', label: 'All palettes', count: allMatching.length}, ...Object.entries(paletteNames).map(([value, label]) => ({value, label, count: matchingPaletteCounts[value] || 0}))]},
  {key: 'tag', label: 'Tag', icon: 'tag', empty: 'Any tag', search: true, options: () => [{value: '', label: 'Any tag', count: allMatching.length}, ...matchingTagOptions]},
  {key: 'source', label: 'Channel', icon: 'folder', empty: 'All channels', options: () => buildSourceOptions(allMatching, matchingMeta?.sources)},
  {key: 'sort', label: 'Order', icon: 'adjustments-horizontal', empty: 'Discover', options: () => [{value: 'discover', label: 'Discover'}, {value: 'newest', label: 'Newest first'}, {value: 'oldest', label: 'Oldest first'}, {value: 'bright', label: 'Light to dark'}, {value: 'dark', label: 'Dark to light'}, {value: 'name', label: 'Name'}]}
];

const bannerFilterDefinitions = [
  {key: 'color', label: 'Color', icon: 'palette', empty: 'All colors', options: () => [{value: '', label: 'All colors', count: allBanners.length}, ...Object.entries(bannersColorCounts).map(([value, count]) => ({value, label: titleCase(value), count, swatch: swatches[value]}))]},
  {key: 'style', label: 'Style', icon: 'sparkles', empty: 'All styles', options: () => {
    const animeC = allBanners.filter(b => b.style === 'anime').length;
    const realC = allBanners.filter(b => b.style === 'real').length;
    const artC = allBanners.filter(b => b.style === 'art').length;
    const animC = allBanners.filter(b => b.animated).length;
    return [
      {value: '', label: 'All styles', count: allBanners.length},
      {value: 'anime', label: 'Anime', count: animeC},
      {value: 'real', label: 'Real / IRL', count: realC},
      {value: 'art', label: 'Art / Misc', count: artC},
      {value: 'animated', label: 'Animated GIF', count: animC}
    ];
  }},
  {key: 'tag', label: 'Tag', icon: 'tag', empty: 'Any tag', search: true, options: () => [{value: '', label: 'Any tag', count: allBanners.length}, ...bannersTagOptions]},
  {key: 'sort', label: 'Order', icon: 'adjustments-horizontal', empty: 'Discover', options: () => [{value: 'discover', label: 'Discover'}, {value: 'newest', label: 'Newest first'}, {value: 'oldest', label: 'Oldest first'}, {value: 'bright', label: 'Light to dark'}, {value: 'dark', label: 'Dark to light'}, {value: 'name', label: 'Name'}]}
];

const wallpaperFilterDefinitions = [
  {key: 'color', label: 'Color', icon: 'palette', empty: 'All colors', options: () => [{value: '', label: 'All colors', count: allWallpapers.length}, ...Object.entries(wallpapersColorCounts).map(([value, count]) => ({value, label: titleCase(value), count, swatch: swatches[value]}))]},
  {key: 'palette', label: 'Palette', icon: 'photo', empty: 'All palettes', options: () => [{value: '', label: 'All palettes', count: allWallpapers.length}, ...Object.entries(paletteNames).map(([value, label]) => ({value, label, count: wallpapersPaletteCounts[value] || 0}))]},
  {key: 'tag', label: 'Tag', icon: 'tag', empty: 'Any tag', search: true, options: () => [{value: '', label: 'Any tag', count: allWallpapers.length}, ...wallpapersTagOptions]},
  {key: 'sort', label: 'Order', icon: 'adjustments-horizontal', empty: 'Discover', options: () => [{value: 'discover', label: 'Discover'}, {value: 'newest', label: 'Newest first'}, {value: 'oldest', label: 'Oldest first'}, {value: 'bright', label: 'Light to dark'}, {value: 'dark', label: 'Dark to light'}, {value: 'name', label: 'Name'}]}
];

const activeFilterDefinitions = () => {
  const cat = activeCategory();
  if (cat === 'profiles') return profileFilterDefinitions;
  if (cat === 'matching') return matchingFilterDefinitions;
  if (cat === 'banners') return bannerFilterDefinitions;
  if (cat === 'wallpapers') return wallpaperFilterDefinitions;
  if (cat === 'combos') return [];
  return imageFilterDefinitions;
};

function createFilterControls() {
  const parent = $('#filter-controls');
  for (const definition of activeFilterDefinitions()) {
    const field = document.createElement('div'); field.className = 'filter-field';
    const label = document.createElement('label'); label.className = 'filter-label'; label.textContent = definition.label; label.htmlFor = `filter-${definition.key}`;
    const trigger = document.createElement('button'); trigger.className = 'filter-trigger'; trigger.id = label.htmlFor; trigger.dataset.filter = definition.key; trigger.setAttribute('aria-haspopup', 'listbox'); trigger.setAttribute('aria-expanded', 'false');
    trigger.addEventListener('click', () => { if (openMenu?.trigger === trigger) closeMenu(); else showMenu(definition, trigger); });
    trigger.addEventListener('keydown', event => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); showMenu(definition, trigger); } });
    field.append(label, trigger); parent.append(field);
  }
  updateFilterTriggers();
}
function updateFilterTriggers() {
  for (const definition of activeFilterDefinitions()) {
    const trigger = $(`#filter-${definition.key}`); if (!trigger) continue;
    const selected = definition.options().find(option => option.value === state[definition.key]);
    const leading = selected?.swatch ? `<span class="swatch" style="--swatch:${selected.swatch}"></span>` : icon(definition.icon);
    trigger.innerHTML = `${leading}<span class="trigger-text">${escapeHTML(selected?.label || definition.empty)}</span>${icon('chevron-down')}`;
  }
}
function closeMenu(returnFocus = false) { if (!openMenu) return; const {element, trigger} = openMenu; trigger.setAttribute('aria-expanded', 'false'); element.remove(); openMenu = null; if (returnFocus) trigger.focus(); }
function showMenu(definition, trigger) {
  closeMenu(); const element = document.createElement('div'); element.className = 'popover'; element.setAttribute('role', 'presentation');
  const list = document.createElement('div'); list.className = 'popover-list'; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', definition.label);
  const glider = document.createElement('div'); glider.className = 'menu-glider'; list.append(glider);
  let search;
  if (definition.search) { const wrap = document.createElement('div'); wrap.className = 'menu-search-wrap'; wrap.dataset.smoothCaret = ''; search = document.createElement('input'); search.className = 'menu-search'; search.placeholder = 'Find a tag'; search.setAttribute('aria-label', 'Find a tag'); const caret = document.createElement('span'); caret.className = 'smooth-caret'; caret.setAttribute('aria-hidden', 'true'); wrap.append(search, caret); element.append(wrap); attachCaret(wrap); }
  function glide(button) { if (!button) { glider.style.opacity = '0'; return; } glider.style.opacity = '1'; glider.style.transform = `translateY(${button.offsetTop}px)`; }
  function fill(query = '') {
    $$('[role=option],.menu-empty', list).forEach(option => option.remove());
    const options = definition.options().filter(option => !query || niceTag(option.value).includes(query.toLowerCase()) || option.label.toLowerCase().includes(query.toLowerCase())).slice(0, 160);
    for (const option of options) {
      const button = document.createElement('button'); button.className = 'menu-option'; button.setAttribute('role', 'option'); button.setAttribute('aria-selected', String(option.value === state[definition.key])); button.tabIndex = -1;
      button.innerHTML = `${option.swatch ? `<span class="swatch" style="--swatch:${option.swatch}"></span>` : ''}<span class="option-label">${escapeHTML(option.label)}</span>${option.count !== undefined ? `<span class="option-count" title="${option.count.toLocaleString()}">${shortNumber(option.count)}</span>` : ''}`;
      button.addEventListener('pointerenter', () => glide(button)); button.addEventListener('focus', () => glide(button));
      button.addEventListener('click', () => { state[definition.key] = option.value; closeMenu(true); applyFilters(); }); list.append(button);
    }
    if (!options.length) { const p = document.createElement('p'); p.className = 'menu-empty'; p.textContent = 'No options found'; list.append(p); }
    requestAnimationFrame(() => glide($('[aria-selected=true]', list) || $('[role=option]', list)));
  }
  if (search) search.addEventListener('input', () => fill(search.value.trim()));
  element.append(list); document.body.append(element); trigger.setAttribute('aria-expanded', 'true'); openMenu = {element, trigger};
  const bounds = trigger.getBoundingClientRect(); const width = Math.max(bounds.width, definition.search ? 255 : 220); const finalWidth = Math.min(width, innerWidth - 24); element.style.width = `${finalWidth}px`;
  element.style.left = `${Math.min(Math.max(12, bounds.left), innerWidth - finalWidth - 12)}px`;
  fill();
  const menuHeight = element.getBoundingClientRect().height;
  const top = innerHeight - bounds.bottom > menuHeight + 18 ? bounds.bottom + 7 : bounds.top - menuHeight - 7;
  element.style.top = `${Math.max(12, Math.min(top, innerHeight - menuHeight - 12))}px`;
  element.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(true); return; }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); const options = $$('[role=option]', list); if (!options.length) return; const index = options.indexOf(document.activeElement); let next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : event.key === 'ArrowDown' ? (index + 1) % options.length : (index <= 0 ? options.length - 1 : index - 1); options[next].focus(); options[next].scrollIntoView({block: 'nearest'});
    }
  });
  requestAnimationFrame(() => { if (search) search.focus(); else ($('[aria-selected=true]', list) || $('[role=option]', list))?.focus(); });
}
document.addEventListener('pointerdown', event => { if (openMenu && !openMenu.element.contains(event.target) && !openMenu.trigger.contains(event.target)) closeMenu(); });

function calculateLayout() {
  const cat = activeCategory();
  const mobile = innerWidth < 761;
  const compact = state.density === 'compact';
  const width = Math.max(100, grid.clientWidth || (Math.min(1920, viewport.clientWidth) - (mobile ? 24 : 44)));
  const gap = mobile ? 10 : 16;

  let aspect = 1.0;
  let target = compact ? (mobile ? 115 : 164) : (mobile ? 170 : 228);
  let minCols = 2;
  let captionExtra = mobile ? 41 : 45;

  if (cat === 'profiles') {
    aspect = 1.0;
    captionExtra = mobile ? 48 : 52;
  } else if (cat === 'matching' || cat === 'combos') {
    aspect = 1.65;
    target = compact ? (mobile ? 165 : 250) : (mobile ? 300 : 350);
    minCols = mobile && !compact ? 1 : 2;
    captionExtra = mobile ? 42 : 46;
  } else if (cat === 'banners') {
    aspect = 2.2;
    target = compact ? (mobile ? 210 : 290) : (mobile ? 320 : 395);
    minCols = mobile ? 1 : 2;
    captionExtra = mobile ? 44 : 48;
  } else if (cat === 'wallpapers') {
    aspect = 0.58;
    target = compact ? (mobile ? 112 : 158) : (mobile ? 165 : 216);
    minCols = 2;
    captionExtra = mobile ? 41 : 45;
  }

  const columns = Math.max(minCols, Math.floor((width + gap) / (target + gap)));
  const cardWidth = (width - gap * (columns - 1)) / columns;
  const mediaHeight = Math.round(cardWidth / aspect);
  const rowHeight = mediaHeight + captionExtra;
  layout = {columns, width: cardWidth, mediaHeight, rowHeight, gap, aspect};
  const rows = Math.ceil(pageView.items.length / columns);
  grid.style.height = `${Math.max(0, rows * layout.rowHeight)}px`;
  grid.style.setProperty('--media-height', `${mediaHeight}px`);
  grid.style.setProperty('--card-aspect', String(aspect));
}

function scheduleRender() { if (renderPending) return; renderPending = true; requestAnimationFrame(() => { renderPending = false; renderWindow(); }); }
viewport.addEventListener('scroll', () => {
  scheduleRender();
  headerController.onScroll(viewport.scrollTop);
}, {passive: true});

function renderWindow() {
  if (!booted) return;
  const cat = activeCategory();
  const totalCount = getActiveFilteredList().length;
  const gridTop = grid.offsetTop;
  const scrollOffset = Math.max(0, viewport.scrollTop - gridTop);
  const visibleEnd = Math.max(0, viewport.scrollTop + viewport.clientHeight - gridTop);
  const firstRow = Math.max(0, Math.floor(scrollOffset / layout.rowHeight) - 1);
  const lastRow = Math.min(Math.ceil(pageView.items.length / layout.columns), Math.ceil(visibleEnd / layout.rowHeight) + 1);
  const first = firstRow * layout.columns, last = Math.min(pageView.items.length, lastRow * layout.columns), needed = new Set();
  for (let index = first; index < last; index++) {
    const row = pageView.items[index]; needed.add(row.id); let card = cards.get(row.id);
    if (!card) {
      if (cat === 'profiles') {
        card = createProfileCard(row, {
          isSaved: savedByCategory.profiles.has(row.id),
          onOpen: profile => profileViewer.open(profile),
          onToggleSave: id => toggleSavedInCategory('profiles', id),
          onRetry: button => enqueueThumb(button, true)
        });
      } else if (cat === 'matching') {
        card = createMatchingCard(row, {
          isSaved: savedByCategory.matching.has(row.id),
          onOpen: item => matchingViewer.open(item),
          onToggleSave: id => toggleSavedInCategory('matching', id),
          onRetry: button => enqueueThumb(button, true)
        });
      } else if (cat === 'banners') {
        card = createBannerCard(row, {
          isSaved: savedByCategory.banners.has(row.id),
          onOpen: item => bannerViewer.open(item),
          onToggleSave: id => toggleSavedInCategory('banners', id),
          onRetry: button => enqueueThumb(button, true)
        });
      } else if (cat === 'combos') {
        card = createComboCard(row);
      } else if (cat === 'wallpapers') {
        card = createWallpaperCard(row, {
          isSaved: savedByCategory.wallpapers.has(row.id),
          onOpen: item => wallpaperViewer.open(item),
          onToggleSave: id => toggleSavedInCategory('wallpapers', id),
          onRetry: button => enqueueThumb(button, true)
        });
      } else {
        card = createCard(row);
      }
      cards.set(row.id, card);
      grid.append(card);
      const openBtn = $('.image-open', card);
      imageObserver.observe(openBtn);
      if (openBtn.classList.contains('has-gif')) bindGifHover(openBtn);
    }
    card.style.setProperty('--card-width', `${layout.width}px`);
    card.style.setProperty('--card-height', `${layout.rowHeight}px`);
    card.style.setProperty('--media-height', `${layout.mediaHeight}px`);
    card.style.setProperty('--x', `${(index % layout.columns) * (layout.width + layout.gap)}px`);
    card.style.setProperty('--y', `${Math.floor(index / layout.columns) * layout.rowHeight}px`);
    card.setAttribute('aria-posinset', pageView.start + index + 1);
    card.setAttribute('aria-setsize', totalCount);
  }
  for (const [id, card] of cards) if (!needed.has(id)) { destroyCard(card); cards.delete(id); }
  viewport.dataset.rendered = String(cards.size);
}

function startGifPreview(button) {
  if (!button?.isConnected || button.classList.contains('failed')) return;
  const anim1 = button.dataset.animSrc || '';
  const anim2 = button.dataset.animSrc2 || '';
  if (!anim1 && !anim2) return;

  const token = (button._gifToken = (button._gifToken || 0) + 1);
  if (button._gifCleanupTimer) {
    clearTimeout(button._gifCleanupTimer);
    button._gifCleanupTimer = null;
  }

  const halves = $$('.matching-half', button);
  if (halves.length >= 2) {
    const sources = [anim1, anim2];
    let pending = 0;
    for (let i = 0; i < 2; i++) {
      const src = sources[i];
      if (!src) continue;
      pending++;
      let gifImg = $('.gif-preview', halves[i]);
      if (!gifImg) {
        gifImg = document.createElement('img');
        gifImg.className = 'gif-preview';
        gifImg.alt = '';
        gifImg.decoding = 'async';
        gifImg.setAttribute('aria-hidden', 'true');
        halves[i].append(gifImg);
      }
      const onReady = () => {
        if (!button.isConnected || button._gifToken !== token) return;
        gifImg.classList.add('ready');
        button.classList.add('gif-playing');
        pending--;
        if (pending <= 0) button.classList.remove('gif-loading');
      };
      gifImg.onload = onReady;
      gifImg.onerror = () => {
        if (button._gifToken !== token) return;
        pending--;
        if (pending <= 0) button.classList.remove('gif-loading');
      };
      if (gifImg.getAttribute('src') !== src) {
        gifImg.classList.remove('ready');
        gifImg.src = src;
      }
      if (gifImg.complete && gifImg.naturalWidth > 0) onReady();
    }
    if (pending > 0) button.classList.add('gif-loading');
    return;
  }

  let gifImg = $('.gif-preview', button);
  if (!gifImg) {
    gifImg = document.createElement('img');
    gifImg.className = 'gif-preview';
    gifImg.alt = '';
    gifImg.decoding = 'async';
    gifImg.setAttribute('aria-hidden', 'true');
    const baseImg = $('img:not(.gif-preview)', button);
    if (baseImg) baseImg.after(gifImg);
    else button.append(gifImg);
  }
  const onReady = () => {
    if (!button.isConnected || button._gifToken !== token) return;
    button.classList.remove('gif-loading');
    button.classList.add('gif-playing');
  };
  gifImg.onload = onReady;
  gifImg.onerror = () => {
    if (button._gifToken === token) button.classList.remove('gif-loading');
  };
  button.classList.add('gif-loading');
  if (gifImg.getAttribute('src') !== anim1) gifImg.src = anim1;
  if (gifImg.complete && gifImg.naturalWidth > 0) onReady();
}

function stopGifPreview(button, immediate = false) {
  if (!button) return;
  const token = (button._gifToken = (button._gifToken || 0) + 1);
  if (button._gifCleanupTimer) {
    clearTimeout(button._gifCleanupTimer);
    button._gifCleanupTimer = null;
  }
  button.classList.remove('gif-loading', 'gif-playing');
  const teardown = () => {
    if (!immediate && button._gifToken !== token) return;
    for (const img of $$('.gif-preview', button)) {
      img.onload = img.onerror = null;
      img.removeAttribute('src');
      img.remove();
    }
  };
  if (immediate) teardown();
  else button._gifCleanupTimer = setTimeout(teardown, 240);
}

function bindGifHover(button) {
  button.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    startGifPreview(button);
  });
  button.addEventListener('pointerleave', () => stopGifPreview(button));
  button.addEventListener('focus', () => startGifPreview(button));
  button.addEventListener('blur', () => stopGifPreview(button));
}

function createCard(row) {
  const card = document.createElement('article'); card.className = 'image-card'; card.dataset.id = row.id; card.setAttribute('role', 'listitem');
  const isSaved = savedByCategory.pfps.has(row.id);
  const thumbSrc = mediaUrl(pfpThumbPath(row));
  const animated = isPfpAnimated(row);
  const animSrc = animated ? mediaUrl(pfpImagePath(row)) : '';
  card.innerHTML = `<button class="image-open${animated ? ' has-gif' : ''}" aria-label="Open ${escapeHTML(row.name)}" data-id="${escapeHTML(row.id)}" data-thumb-src="${escapeHTML(thumbSrc)}"${animSrc ? ` data-anim-src="${escapeHTML(animSrc)}"` : ''}><span class="skeleton" aria-hidden="true"></span><img width="320" height="320" alt="${escapeHTML(row.name)}" decoding="async"><span class="card-error">${icon('refresh')} Retry image</span>${animated ? '<span class="profile-badges" aria-hidden="true"><span class="p-badge p-badge-anim">GIF</span></span>' : ''}</button><div class="card-caption"><div class="caption-meta"><span class="card-name">${escapeHTML(row.name)}</span><span class="card-palette">${paletteNames[row.palette] || titleCase(row.color)}</span></div><button class="card-save ${isSaved ? 'saved' : ''}" aria-label="${isSaved ? 'Unsave' : 'Save'} ${escapeHTML(row.name)}" aria-pressed="${isSaved}">${icon('heart')}</button></div>`;
  $('.image-open', card).addEventListener('click', event => { if (event.currentTarget.classList.contains('failed')) enqueueThumb(event.currentTarget, true); else openViewer(row); });
  $('.card-save', card).addEventListener('click', () => toggleSavedInCategory('pfps', row.id));
  return card;
}

function createComboCard(combo) {
  const [p1, p2] = Array.isArray(combo.colors) && combo.colors.length >= 2 ? combo.colors : ['#1A0B0E', '#D92638'];
  const thumb1 = mediaUrl(combo.pfpThumb || combo.pfpSrc || '');
  const thumb2 = mediaUrl(combo.bannerThumb || combo.bannerSrc || '');
  const card = document.createElement('article');
  card.className = 'image-card matching-card combo-card';
  card.dataset.id = combo.id;
  card.setAttribute('role', 'listitem');
  card.style.setProperty('--p1', p1);
  card.style.setProperty('--p2', p2);
  card.innerHTML = `
    <button class="image-open matching-open" aria-label="Open saved combo ${escapeHTML(combo.name)}" data-id="${escapeHTML(combo.id)}" data-thumb-src="${escapeHTML(thumb1)}" data-thumb-src2="${escapeHTML(thumb2)}">
      <span class="skeleton" aria-hidden="true"></span>
      <span class="matching-duo-stage">
        <span class="matching-half"><img width="320" height="320" alt="${escapeHTML(combo.name)} PFP" decoding="async"></span>
        <span class="matching-half"><img width="480" height="218" alt="${escapeHTML(combo.name)} Banner" decoding="async"></span>
      </span>
      <span class="card-error">${icon('refresh')} Retry combo</span>
      <span class="profile-badges" aria-hidden="true"><span class="p-badge p-badge-kit">${combo.harmony ? `${combo.harmony}% Match` : 'Studio'}</span></span>
    </button>
    <div class="card-caption">
      <div class="caption-meta">
        <span class="card-name">${escapeHTML(combo.name)}</span>
        <span class="profile-sub-meta">
          <span class="color-duo" aria-hidden="true"><i class="duo-a"></i><i class="duo-b"></i></span>
          <span class="card-palette">${escapeHTML(combo.prompt || 'Open in Studio')}</span>
        </span>
      </div>
      <button class="card-save saved" aria-label="Remove saved combo ${escapeHTML(combo.name)}" aria-pressed="true">${icon('heart')}</button>
    </div>`;
  $('.image-open', card).addEventListener('click', event => {
    if (event.currentTarget.classList.contains('failed')) enqueueThumb(event.currentTarget, true);
    else openBuilderWithSavedCombo(combo);
  });
  $('.card-save', card).addEventListener('click', () => toggleSavedCombo(combo));
  return card;
}

function destroyCard(card) {
  const button = $('.image-open', card);
  imageObserver.unobserve(button);
  stopGifPreview(button, true);
  button._release?.();
  for (const image of $$('img', button)) {
    image.onload = image.onerror = null;
    image.removeAttribute('src');
  }
  card.remove();
}

const imageObserver = new IntersectionObserver(entries => {
  for (const entry of entries) { entry.target.dataset.visible = String(entry.isIntersecting); if (entry.isIntersecting) enqueueThumb(entry.target); }
}, {root:viewport,rootMargin:'0px',threshold:.01});

function enqueueThumb(button, retry = false) {
  if (button.dataset.fetching === 'true' || button.classList.contains('loaded') || (!retry && button.classList.contains('failed'))) return;
  if (button.dataset.queued === 'true') return;
  button.dataset.queued = 'true';
  queue.push({button, retry});
  pumpImages();
}

function pumpImages() {
  while(activeLoads<4&&queue.length){
    const {button, retry} = queue.shift(); button.dataset.queued = 'false';
    if(!button.isConnected||button.dataset.visible!=='true')continue;
    const bounds = button.getBoundingClientRect(), visible = viewport.getBoundingClientRect();
    if (bounds.bottom <= visible.top || bounds.top >= visible.bottom || bounds.right <= visible.left || bounds.left >= visible.right) continue;
    const images = $$('img:not(.gif-preview)', button);
    let released = false; activeLoads++; button.dataset.fetching = 'true'; button.classList.remove('failed');
    const release = () => { if (released) return; released = true; activeLoads--; button.dataset.fetching = 'false'; button._release = null; queueMicrotask(pumpImages); };
    button._release = release;
    button.dataset.requestedWhileVisible = 'true';

    if (images.length >= 2) {
      const srcs = [mediaUrl(button.dataset.thumbSrc || ''), mediaUrl(button.dataset.thumbSrc2 || '')];
      let settled = 0, failed = false;
      const finishOne = ok => {
        if (!ok) failed = true;
        settled++;
        if (settled < 2) return;
        if (button.isConnected) {
          if (failed) button.classList.add('failed');
          else { button.classList.add('loaded'); button.dataset.loaded = 'true'; imageObserver.unobserve(button); }
        }
        release();
      };
      for (let i = 0; i < 2; i++) {
        const img = images[i];
        const src = srcs[i];
        if (!src) { finishOne(false); continue; }
        img.onload = async () => { try { await img.decode(); } catch {} finishOne(true); };
        img.onerror = () => finishOne(false);
        img.src = `${src}${retry ? (src.includes('?') ? '&' : '?') + 'retry=' + Date.now() : ''}`;
      }
    } else {
      const image = images[0];
      image.onload = async () => { try { await image.decode(); } catch {} if (button.isConnected) { button.classList.add('loaded'); button.dataset.loaded = 'true'; imageObserver.unobserve(button); } release(); };
      image.onerror = () => { button.classList.add('failed'); release(); };
      const thumbSrc = mediaUrl(button.dataset.thumbSrc || `media/thumbs/${button.dataset.id}.webp`);
      image.src = `${thumbSrc}${retry ? (thumbSrc.includes('?') ? '&' : '?') + 'retry=' + Date.now() : ''}`;
    }
  }
}

new ResizeObserver(() => {
  if (!booted) return;
  closeMenu();
  calculateLayout();
  renderWindow();
  for (const card of cards.values()) { const btn = $('.image-open', card); if (btn?.dataset.visible === 'true') enqueueThumb(btn); }
  lenis?.resize();
  updateHeader();
}).observe(viewport);
window.addEventListener('resize', () => { if (booted) updateHeader(); }, {passive: true});

function toggleSavedInCategory(cat, id) {
  const bucket = savedByCategory[cat];
  if (!bucket) return;
  const wasSaved = bucket.has(id);
  if (wasSaved) bucket.delete(id); else bucket.add(id);
  const stored = persist();
  const labels = {pfps: 'PFP', profiles: 'profile', matching: 'matching pair', banners: 'banner', wallpapers: 'wallpaper'};
  if (stored) toast(wasSaved ? `Removed ${labels[cat]} from saved` : `Saved ${labels[cat]} to your collection`);

  if (state.view === 'saved' && state.savedTab === cat) {
    applyFilters(false);
  } else {
    const card = cards.get(id);
    if (card && activeCategory() === cat) {
      const button = $('.card-save', card);
      const lookup = cat === 'pfps' ? byId : cat === 'profiles' ? profilesById : cat === 'matching' ? matchingById : cat === 'banners' ? bannersById : wallpapersById;
      const item = lookup.get(id);
      button.classList.toggle('saved', !wasSaved);
      button.setAttribute('aria-pressed', String(!wasSaved));
      button.setAttribute('aria-label', `${!wasSaved ? 'Unsave' : 'Save'} ${item?.name || labels[cat]}`);
    }
    updateHeader();
  }

  if (cat === 'pfps' && currentImage?.id === id) updateViewerSave();
  if (cat === 'profiles' && profileViewer.getCurrentId() === id) profileViewer.syncSaveState();
  if (cat === 'matching' && matchingViewer.getCurrentId() === id) matchingViewer.syncSaveState();
  if (cat === 'banners' && bannerViewer.getCurrentId() === id) bannerViewer.syncSaveState();
  if (cat === 'wallpapers' && wallpaperViewer.getCurrentId() === id) wallpaperViewer.syncSaveState();
}

function setFilterTag(tag) { state.tag = tag; closeViewer(); applyFilters(); }
function addTagButton(parent, tag, source, remove = false) {
  const outer = document.createElement('span'); outer.className = 'tag' + (remove ? ' user-tag' : '');
  const button = document.createElement('button'); button.textContent = niceTag(tag); button.style.padding = '0'; button.title = source; button.addEventListener('click', () => setFilterTag(tag)); outer.append(button);
  if (remove) {
    const cross = document.createElement('button'); cross.className = 'remove-tag'; cross.innerHTML = icon('x'); cross.setAttribute('aria-label', `Remove tag ${niceTag(tag)}`);
    cross.addEventListener('click', () => {
      manualTags[currentImage.id] = cleanTags(manualTags[currentImage.id]).filter(value => value !== tag); indexRow(currentImage); persist(); rebuildTagOptions(); updateViewerTags(); applyFilters(false);
    });
    outer.append(cross);
  }
  parent.append(outer);
}
function updateViewerTags() {
  if (!currentImage) return; const row = currentImage;
  for (const name of ['computed', 'ai', 'post', 'manual']) $(`#viewer-${name}-tags`).replaceChildren();
  for (const tag of row.computedTags) addTagButton($('#viewer-computed-tags'), tag, 'Measured image attribute');
  for (const item of row.aiTags) addTagButton($('#viewer-ai-tags'), item.tag, `AI prediction${typeof item.score === 'number' ? ' (' + Math.round(item.score * 100) + '%)' : ''}`);
  $('#ai-tag-note').hidden = row.aiTags.length > 0;
  $('#ai-tag-note').textContent = Object.hasOwn(importedAi, row.id) || Object.hasOwn(aiInfo.images || {}, row.id) ? 'No predictions met the chosen thresholds.' : 'No AI tags generated for this image.';
  $('#ai-source-label').textContent = row.aiTags.length ? 'predicted' : '';
  for (const tag of row.postTags) addTagButton($('#viewer-post-tags'), tag, 'Original post hashtag');
  if (!row.postTags.length) { const span = document.createElement('span'); span.className = 'detail-note'; span.textContent = 'No post hashtags.'; $('#viewer-post-tags').append(span); }
  for (const tag of row.userTags) addTagButton($('#viewer-manual-tags'), tag, 'Your tag', true);
}
function updateViewerSave() { if (!currentImage) return; const button = $('#viewer-save'); const active = savedByCategory.pfps.has(currentImage.id); $('span', button).textContent = active ? 'Saved' : 'Save'; button.setAttribute('aria-pressed', String(active)); }

const pfpMorphStage = createMorphStage($('#viewer-stage'), {
  intensity: 0.55,
  aberration: 0.35,
  drift: 0.40,
  duration: 560,
  targetImgSelector: '#viewer-image'
});

function openViewer(row, updateHistory = true, morphDirection = 0) {
  if (!row) return;
  closeMenu(); closeAllViewers('pfps');
  const wasOpen = $('#viewer').open;
  currentImage = row; viewerToken++; const token = viewerToken;
  const viewer = $('#viewer'), stage = $('#viewer-stage'), image = $('#viewer-image');
  const nextSrc = mediaUrl(pfpImagePath(row));
  $('#viewer-image-error').hidden = true; image.alt = row.name;

  if (wasOpen && morphDirection !== 0) {
    pfpMorphStage.transitionTo(nextSrc, morphDirection);
    image.onload = async () => { try { await image.decode(); } catch {} if (token === viewerToken) stage.classList.add('loaded'); };
    image.onerror = () => { if (token === viewerToken) { pfpMorphStage.cancel(); $('#viewer-image-error').hidden = false; } };
    image.src = nextSrc;
  } else {
    pfpMorphStage.reset();
    stage.classList.remove('loaded');
    image.onload = async () => { try { await image.decode(); } catch {} if (token === viewerToken) stage.classList.add('loaded'); };
    image.onerror = () => { if (token === viewerToken) $('#viewer-image-error').hidden = false; };
    image.src = nextSrc;
    pfpMorphStage.setCurrent(nextSrc);
  }
  $('#viewer-title').textContent = row.name;
  $('#viewer-dimensions').textContent = `${(row.displayWidth || row.width).toLocaleString()} × ${(row.displayHeight || row.height).toLocaleString()} px${isPfpAnimated(row) ? ' · Animated GIF' : ''}`;
  $('#viewer-download').innerHTML = `${icon('download')}<span>${isPfpAnimated(row) ? 'GIF' : 'WebP'}</span>`;

  const palette = $('#viewer-palette'); palette.replaceChildren();
  const names = row.paletteColors.length ? row.paletteColors : [row.color];
  for (const color of names) {
    const button = document.createElement('button'); button.className = 'palette-token';
    button.innerHTML = `<span class="swatch" style="--swatch:${swatches[color]}"></span>${escapeHTML(titleCase(color))}`;
    button.title = `Filter average color: ${color}`;
    button.addEventListener('click', () => { state.color = color; closeViewer(); applyFilters(); });
    palette.append(button);
  }
  $('#viewer-average-swatch').style.setProperty('--swatch', row.hex);
  $('#copy-color').textContent = row.hex.toUpperCase();
  updateViewerSave(); updateViewerTags(); $('#tag-input').value = '';
  if (!viewer.open) { viewer.showModal(); lenis?.stop(); }
  const position = filtered.findIndex(item => item.id === row.id);
  $('#previous-image').disabled = position <= 0;
  $('#next-image').disabled = position < 0 || position >= filtered.length - 1;
  if (position > 0) pfpMorphStage.prefetch(mediaUrl(pfpImagePath(filtered[position - 1])));
  if (position >= 0 && position < filtered.length - 1) pfpMorphStage.prefetch(mediaUrl(pfpImagePath(filtered[position + 1])));
  if (updateHistory) history.replaceState(null, '', `${location.pathname}${location.search}#image=${encodeURIComponent(row.id)}`);
}
function closeViewer() { if ($('#viewer').open) $('#viewer').close(); }
$('#viewer').addEventListener('close', () => {
  currentImage = null; viewerToken++;
  pfpMorphStage.reset();
  const image = $('#viewer-image'); image.onload = image.onerror = null; image.removeAttribute('src');
  lenis?.start();
  if (location.hash.startsWith('#image=')) history.replaceState(null, '', location.pathname + location.search);
});
function navigateViewer(direction) { if (!currentImage) return; const index = filtered.findIndex(row => row.id === currentImage.id); const next = filtered[index + direction]; if (next) openViewer(next, true, direction); }
attachSwipeNav($('#viewer-stage'), navigateViewer);
$('#close-viewer').addEventListener('click', closeViewer);
$('#previous-image').addEventListener('click', () => navigateViewer(-1));
$('#next-image').addEventListener('click', () => navigateViewer(1));
$('#viewer-save').addEventListener('click', () => currentImage && toggleSavedInCategory('pfps', currentImage.id));
$('#viewer-open-builder').addEventListener('click', () => {
  if (!currentImage) return;
  const picked = currentImage;
  closeViewer();
  openBuilderWithLockedPfp(picked);
});
$('#viewer-download').addEventListener('click', async event => {
  if (!currentImage) return;
  const row = currentImage;
  const btn = event.currentTarget;
  const original = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `${icon('download')}<span>Preparing...</span>`;
  try {
    const fmt = await downloadMediaAsset(pfpImagePath(row), row.name, {format: 'original'});
    toast(`Downloaded ${row.name} (${fmt})`);
  } catch (err) {
    toast(err?.message || 'Could not download image');
  } finally {
    btn.disabled = false;
    btn.innerHTML = original;
  }
});
$('#retry-viewer-image').addEventListener('click', () => {
  if (!currentImage) return;
  $('#viewer-image-error').hidden = true;
  const src = mediaUrl(pfpImagePath(currentImage));
  $('#viewer-image').src = `${src}${src.includes('?') ? '&' : '?'}retry=${Date.now()}`;
});
$('#viewer').addEventListener('click', event => { if (event.target === $('#viewer')) closeViewer(); });
$('#copy-color').addEventListener('click', async () => { if (!currentImage) return; try { await navigator.clipboard.writeText(currentImage.hex); toast(`Copied ${currentImage.hex.toUpperCase()}`); } catch { toast(`Color: ${currentImage.hex.toUpperCase()}`); } });
$('#add-tag-form').addEventListener('submit', event => {
  event.preventDefault(); if (!currentImage) return;
  const tags = cleanTags([$('#tag-input').value]); if (!tags.length) return;
  manualTags[currentImage.id] = cleanTags([...currentImage.userTags, ...tags]);
  indexRow(currentImage); const stored = persist(); rebuildTagOptions(); updateViewerTags(); applyFilters(false);
  $('#tag-input').value = ''; $('#tag-input').dispatchEvent(new Event('input'));
  if (stored) toast('Tag added');
});

let searchTimer;
$('#search').value = state.query;
$('#search').addEventListener('input', () => { clearTimeout(searchTimer); $('#clear-search').hidden = !$('#search').value; searchTimer = setTimeout(() => { state.query = $('#search').value; applyFilters(); }, 100); });
$('#clear-search').hidden = !state.query;
$('#clear-search').addEventListener('click', () => { $('#search').value = ''; state.query = ''; $('#clear-search').hidden = true; applyFilters(); $('#search').focus(); $('#search').dispatchEvent(new Event('input')); });

function reset() {
  state.query = state.color = state.palette = state.style = state.tag = state.kit = state.source = '';
  $('#search').value = ''; $('#clear-search').hidden = true;
  applyFilters();
}
$('#reset-filters').addEventListener('click', reset);
$('#empty-reset').addEventListener('click', () => {
  const cat = activeCategory();
  if (cat === 'combos') {
    switchView('builder');
    return;
  }
  const catTotal = cat === 'pfps' ? allImages.length : cat === 'profiles' ? allProfiles.length : cat === 'matching' ? allMatching.length : cat === 'banners' ? allBanners.length : allWallpapers.length;
  if (state.view === 'saved' && !savedByCategory[cat]?.size) {
    switchView(cat === 'pfps' ? 'all' : cat);
    return;
  }
  if (!catTotal && cat !== 'pfps') {
    switchView('all');
    return;
  }
  reset();
});

function sanitizeCategoryFilters(cat) {
  if (cat === 'builder' || cat === 'combos') return;
  const tagOpts = cat === 'profiles' ? profileTagOptions : cat === 'matching' ? matchingTagOptions : cat === 'banners' ? bannersTagOptions : cat === 'wallpapers' ? wallpapersTagOptions : tagOptions;
  const colorMap = cat === 'profiles' ? profileColorCounts : cat === 'matching' ? matchingColorCounts : cat === 'banners' ? bannersColorCounts : cat === 'wallpapers' ? wallpapersColorCounts : (catalogue?.colors || {});
  if (state.tag && tagOpts.length && !tagOpts.some(opt => opt.value === state.tag)) state.tag = '';
  if (state.color && Object.keys(colorMap).length && !colorMap[state.color]) state.color = '';
  if (cat === 'profiles') {
    state.palette = '';
    state.style = '';
    if (state.source && !profilesMeta?.sources?.[state.source] && !allProfiles.some(p => p.source === state.source)) state.source = '';
  } else if (cat === 'banners') {
    state.palette = '';
    state.kit = '';
    if (state.style && !['anime', 'real', 'art', 'animated'].includes(state.style)) state.style = '';
  } else {
    state.kit = '';
    state.style = '';
    if (cat === 'pfps') state.source = '';
    if (state.palette && !['limited', 'multicolor', 'monochrome'].includes(state.palette)) state.palette = '';
  }
}

async function activateCategoryAndRender(prevCat) {
  const nextCat = activeCategory();
  if (nextCat === 'builder') {
    applyFilters();
    try {
      await ensureBuilderPools();
      if (state.view === 'builder') {
        builderStudio.ensureInitialized();
        updateHeader();
      }
    } catch (err) {
      toast(err?.message || 'Could not load Builder pools.');
    }
    return;
  }
  if (prevCat !== nextCat) {
    if (categoryStatus[nextCat] === 'loaded') sanitizeCategoryFilters(nextCat);
    else { state.tag = ''; state.color = ''; state.source = ''; state.kit = ''; state.palette = ''; state.style = ''; }
  }
  applyFilters();
  if (nextCat !== 'combos' && categoryStatus[nextCat] !== 'loaded') {
    try {
      await ensureCategoryLoaded(nextCat);
      if (activeCategory() === nextCat) {
        sanitizeCategoryFilters(nextCat);
        applyFilters(true, false);
      } else {
        updateHeader();
      }
    } catch (err) {
      toast(err?.message || 'Could not load category.');
    }
  }
}

function switchView(nextView) {
  const prevCat = activeCategory();
  state.view = nextView;
  if (nextView === 'saved') {
    const activeCount = state.savedTab === 'combos' ? savedCombos.length : (savedByCategory[state.savedTab]?.size || 0);
    if (activeCount === 0) {
      const nonEmpty = CATEGORIES.find(key => savedByCategory[key].size > 0) || (savedCombos.length ? 'combos' : '');
      if (nonEmpty) state.savedTab = nonEmpty;
    }
  }
  activateCategoryAndRender(prevCat);
}

// Smooth lerp nav glider that tracks unfolding active word width frame-by-frame
let navGliderState = {x: 4, w: 42, initialized: false, raf: 0, lastTs: 0, trackUntil: 0};
function trackNavGlider(snap = false) {
  const glider = $('#nav-glider');
  const activeBrowse = $('.nav-track [data-view].active');
  if (!glider || !activeBrowse) return;
  if (snap || !navGliderState.initialized) {
    navGliderState.x = activeBrowse.offsetLeft;
    navGliderState.w = activeBrowse.offsetWidth;
    navGliderState.initialized = true;
    glider.classList.add('is-instant');
    glider.style.width = `${navGliderState.w}px`;
    glider.style.transform = `translateX(${navGliderState.x}px)`;
    return;
  }
  glider.classList.add('is-instant');
  navGliderState.trackUntil = Math.max(navGliderState.trackUntil, performance.now() + 480);
  if (navGliderState.raf) return;
  navGliderState.lastTs = performance.now();
  const step = now => {
    navGliderState.raf = 0;
    const targetBtn = $('.nav-track [data-view].active');
    if (!targetBtn) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - navGliderState.lastTs) / 1000));
    navGliderState.lastTs = now;
    const alpha = 1 - Math.exp(-dt * 20);
    const tx = targetBtn.offsetLeft;
    const tw = targetBtn.offsetWidth;
    navGliderState.x += (tx - navGliderState.x) * alpha;
    navGliderState.w += (tw - navGliderState.w) * alpha;
    glider.style.width = `${navGliderState.w.toFixed(2)}px`;
    glider.style.transform = `translateX(${navGliderState.x.toFixed(2)}px)`;
    if (now < navGliderState.trackUntil || Math.abs(tx - navGliderState.x) > 0.25 || Math.abs(tw - navGliderState.w) > 0.25) {
      navGliderState.raf = requestAnimationFrame(step);
    } else {
      navGliderState.x = tx;
      navGliderState.w = tw;
      glider.style.width = `${tw}px`;
      glider.style.transform = `translateX(${tx}px)`;
    }
  };
  navGliderState.raf = requestAnimationFrame(step);
}
if (typeof ResizeObserver !== 'undefined') {
  const navTrackEl = $('.nav-track');
  if (navTrackEl) {
    new ResizeObserver(() => { if (booted) trackNavGlider(false); }).observe(navTrackEl);
  }
}

// Floating undocked header with frame-rate independent lerp + scroll velocity extrapolation
const headerController = (() => {
  const topbar = $('#topbar');
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  let currentY = 0;
  let targetY = 0;
  let velocity = 0;
  let glideMomentum = 0;
  let lastScrollTop = 0;
  let scrollAccum = 0;
  let hidden = false;
  let pointerNearTop = false;
  let headerHovered = false;
  let headerFocused = false;
  let raf = 0;
  let lastTs = 0;
  const hideDist = () => Math.max(88, (topbar?.offsetHeight || 56) + 32);

  function applyTransform() {
    if (!topbar) return;
    const maxHide = hideDist();
    const renderY = clamp(currentY + glideMomentum, -maxHide - 6, 6);
    const progress = clamp(Math.abs(Math.min(0, renderY)) / maxHide, 0, 1);
    const scale = 1 - progress * 0.042;
    const opacity = clamp(1 - Math.pow(progress, 1.3), 0, 1);
    topbar.style.transform = `translate3d(-50%, ${renderY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    topbar.style.opacity = opacity.toFixed(3);
    topbar.classList.toggle('is-hidden', progress > 0.84);
  }

  function ensureLoop() {
    if (raf) return;
    lastTs = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function tick(now) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    const speed = hidden ? 9.2 : 13.5;
    const alpha = 1 - Math.exp(-dt * speed);
    currentY += (targetY - currentY) * alpha;
    glideMomentum *= Math.exp(-dt * 11);
    velocity *= Math.exp(-dt * 10);
    applyTransform();
    if (Math.abs(targetY - currentY) > 0.12 || Math.abs(glideMomentum) > 0.08) {
      raf = requestAnimationFrame(tick);
    } else {
      currentY = targetY;
      glideMomentum = 0;
      applyTransform();
    }
  }

  function isPinnedOpen() {
    return headerHovered || headerFocused || pointerNearTop || sidebarOpen || Boolean(openMenu);
  }

  function onScroll(scrollTop) {
    if (!topbar) return;
    const st = Math.max(0, scrollTop || 0);
    const delta = st - lastScrollTop;
    lastScrollTop = st;
    topbar.classList.toggle('is-scrolled', st > 22);

    if (Math.abs(delta) < 0.1) return;
    velocity = velocity * 0.7 + delta * 0.3;
    const extrapolatedTop = st + velocity * 4.5;

    if (st <= 24 || isPinnedOpen()) {
      hidden = false;
      scrollAccum = 0;
      targetY = 0;
      glideMomentum = clamp(-velocity * 0.18, -4, 4);
      ensureLoop();
      return;
    }

    if (delta > 0) {
      scrollAccum = Math.max(0, scrollAccum) + delta;
      if (extrapolatedTop > 72 && scrollAccum > 16) {
        if (!hidden) {
          hidden = true;
          glideMomentum = clamp(-velocity * 0.34, -10, 0);
        }
        targetY = -hideDist();
      } else if (!hidden) {
        // Subtle velocity-coupled anticipation drift before full undock hide
        targetY = -Math.min(12, scrollAccum * 0.55);
      }
    } else {
      scrollAccum = Math.min(0, scrollAccum) + delta;
      if (scrollAccum < -8 || -velocity > 5.5) {
        if (hidden) {
          hidden = false;
          // Buoyant upward-scroll extrapolation glide on reappearance
          glideMomentum = clamp(-velocity * 0.32, 0, 5.5);
        }
        targetY = 0;
      }
    }
    ensureLoop();
  }

  function reveal(immediate = false) {
    hidden = false;
    scrollAccum = 0;
    targetY = 0;
    if (immediate) {
      currentY = 0;
      glideMomentum = 0;
      velocity = 0;
      lastScrollTop = 0;
      topbar?.classList.remove('is-scrolled');
      applyTransform();
    } else {
      ensureLoop();
    }
  }

  if (topbar) {
    topbar.addEventListener('pointerenter', () => { headerHovered = true; reveal(false); });
    topbar.addEventListener('pointerleave', () => { headerHovered = false; });
    topbar.addEventListener('focusin', () => { headerFocused = true; reveal(false); });
    topbar.addEventListener('focusout', event => {
      if (!topbar.contains(event.relatedTarget)) headerFocused = false;
    });
  }
  window.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    const near = event.clientY <= 38;
    if (near !== pointerNearTop) {
      pointerNearTop = near;
      if (near && hidden) reveal(false);
    }
  }, {passive: true});
  $('#builder-studio')?.addEventListener('scroll', event => {
    if (state.view === 'builder') onScroll(event.currentTarget.scrollTop);
  }, {passive: true});

  return {onScroll, reveal};
})();

for (const button of $$('.nav-track [data-view]')) {
  button.addEventListener('click', () => {
    switchView(button.dataset.view);
    headerController.reveal(false);
  });
}
$('#nav-saved').addEventListener('click', () => {
  switchView('saved');
  headerController.reveal(false);
});

for (const button of $$('[data-saved-tab]')) {
  button.addEventListener('click', () => {
    const target = button.dataset.savedTab;
    if (!SAVED_TABS.includes(target) || state.savedTab === target) return;
    const prevCat = activeCategory();
    state.savedTab = target;
    activateCategoryAndRender(prevCat);
  });
}

for (const button of $$('[data-density]')) {
  button.addEventListener('click', () => {
    state.density = button.dataset.density;
    for (const option of $$('[data-density]')) {
      const active = option === button;
      option.classList.toggle('active', active);
      option.setAttribute('aria-pressed', String(active));
    }
    calculateLayout(); renderWindow(); lenis?.resize();
  });
}

$('#shuffle-button').addEventListener('click', () => {
  state.seed = Math.floor(Math.random() * 2147483646) + 1;
  if (activeCategory() === 'profiles') state.profileSort = 'random'; else state.sort = 'discover';
  applyFilters();
});

function setSidebar(open) {
  sidebarOpen = Boolean(open);
  const sidebar = $('#sidebar');
  sidebar.classList.toggle('open', sidebarOpen);
  sidebar.setAttribute('aria-hidden', String(!sidebarOpen));
  $('#sidebar-scrim').hidden = !sidebarOpen;
  $('#filter-toggle')?.setAttribute('aria-expanded', String(sidebarOpen));
  if (sidebarOpen) headerController.reveal(false);
  else closeMenu();
}
$('#filter-toggle').addEventListener('click', () => setSidebar(!sidebarOpen));
$('#close-filters').addEventListener('click', () => setSidebar(false));
$('#sidebar-scrim').addEventListener('click', () => setSidebar(false));
$('#about-button').addEventListener('click', () => { closeMenu(); $('#about-dialog').showModal(); lenis?.stop(); });
$('#close-about').addEventListener('click', () => $('#about-dialog').close());
$('#about-dialog').addEventListener('close', () => lenis?.start());
$('#about-dialog').addEventListener('click', event => { if (event.target === $('#about-dialog')) $('#about-dialog').close(); });

$('#export-data').addEventListener('click', () => {
  const payload = {
    schema: 'scarletpic-user-data-v2',
    exportedAt: new Date().toISOString(),
    savedByCategory: {
      pfps: [...savedByCategory.pfps],
      profiles: [...savedByCategory.profiles],
      matching: [...savedByCategory.matching],
      banners: [...savedByCategory.banners],
      wallpapers: [...savedByCategory.wallpapers]
    },
    savedCombos,
    saved: [...savedByCategory.pfps],
    savedProfiles: [...savedByCategory.profiles],
    tags: manualTags,
    ai: importedAi,
    aiModel: persisted.aiModel
  };
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'}));
  const link = document.createElement('a'); link.href = url; link.download = 'lucidity-my-collection.json'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Collection backup exported');
});

$('#import-data').addEventListener('click', () => $('#import-file').click());
$('#import-file').addEventListener('change', async event => {
  const file = event.target.files[0]; if (!file) return;
  try {
    if (file.size > 25 * 1024 * 1024) throw new Error('Choose a JSON file under 25 MB.');
    const data = JSON.parse(await file.text());
    if (['lucidity-user-data-v2', 'scarletpic-user-data-v2', 'scarletpic-user-data-v1', 'qualtz-user-data-v1'].includes(data.schema)) {
      if (data.savedByCategory && typeof data.savedByCategory === 'object') {
        for (const cat of CATEGORIES) {
          for (const id of Array.isArray(data.savedByCategory[cat]) ? data.savedByCategory[cat] : []) {
            if (typeof id === 'string' && id) savedByCategory[cat].add(id);
          }
        }
        if (Array.isArray(data.savedCombos)) {
          const existing = new Set(savedCombos.map(c => c.id));
          for (const combo of data.savedCombos) {
            if (combo && typeof combo.id === 'string' && !existing.has(combo.id)) {
              savedCombos.push(combo);
              existing.add(combo.id);
            }
          }
        }
      } else {
        for (const id of Array.isArray(data.saved) ? data.saved : []) if (!allImages.length || byId.has(id)) savedByCategory.pfps.add(id);
        for (const id of Array.isArray(data.savedProfiles) ? data.savedProfiles : []) if (!allProfiles.length || profilesById.has(id)) savedByCategory.profiles.add(id);
      }
      for (const [id, tags] of Object.entries(data.tags || {})) if (!allImages.length || byId.has(id)) manualTags[id] = cleanTags([...cleanTags(manualTags[id]), ...cleanTags(tags)]);
      for (const [id, tags] of Object.entries(data.ai || {})) if (!allImages.length || byId.has(id)) importedAi[id] = cleanTags(tags);
      if (typeof data.aiModel === 'string') persisted.aiModel = data.aiModel;
    } else if (data.images && typeof data.images === 'object') {
      await ensureCategoryLoaded('pfps');
      let count = 0;
      for (const [id, values] of Object.entries(data.images)) {
        if (!byId.has(id) || !Array.isArray(values)) continue;
        importedAi[id] = cleanTags(values.map(value => typeof value === 'string' ? value : value?.tag));
        count++;
      }
      if (!count) throw new Error('No matching image IDs were found in that AI tags file.');
      persisted.aiModel = typeof data.model === 'string' ? data.model : 'Imported AI tags';
    } else {
      throw new Error('Use a collection backup or an AI tags JSON file from the included tagger.');
    }
    if (allImages.length) { allImages.forEach(indexRow); rebuildTagOptions(); }
    const stored = persist(); applyFilters();
    if (currentImage) updateViewerTags();
    if (stored) toast('Tags and saved items imported');
  } catch (error) {
    toast(error instanceof SyntaxError ? 'That file is not valid JSON.' : error.message);
  } finally {
    event.target.value = '';
  }
});

document.addEventListener('keydown', event => {
  const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target.isContentEditable;
  if (event.key === 'Escape' && openMenu) { event.preventDefault(); closeMenu(true); return; }
  if (event.key === 'Escape' && sidebarOpen) { event.preventDefault(); setSidebar(false); return; }
  if (typing) return;
  const anyDialogOpen = $('#viewer').open || profileViewer.isOpen() || matchingViewer.isOpen() || bannerViewer.isOpen() || wallpaperViewer.isOpen() || $('#about-dialog').open;
  if (event.key.toLowerCase() === 'f' && !event.ctrlKey && !event.metaKey && !event.altKey && !anyDialogOpen && state.view !== 'builder') {
    event.preventDefault();
    setSidebar(!sidebarOpen);
    return;
  }
  if (state.view === 'builder' && !anyDialogOpen) {
    if (event.key === '/' || event.key === 'k' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      builderStudio.getPromptBar().focus();
      return;
    }
    if ((event.key === ' ' || event.key.toLowerCase() === 'r') && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (!(event.target instanceof HTMLButtonElement)) {
        event.preventDefault();
        builderStudio.randomize();
        return;
      }
    }
    if (event.key.toLowerCase() === 'z' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      if (event.shiftKey) builderStudio.redo();
      else builderStudio.undo();
      return;
    }
  }
  if (event.key === '/' && !anyDialogOpen && state.view !== 'builder') { event.preventDefault(); $('#search').focus(); }
  if ($('#viewer').open) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); navigateViewer(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); navigateViewer(1); }
    if (event.key.toLowerCase() === 's' && currentImage) { event.preventDefault(); toggleSavedInCategory('pfps', currentImage.id); }
  } else if (profileViewer.isOpen()) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); profileViewer.navigate(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); profileViewer.navigate(1); }
    if (event.key.toLowerCase() === 's' && profileViewer.getCurrentId()) { event.preventDefault(); toggleSavedInCategory('profiles', profileViewer.getCurrentId()); }
  } else if (matchingViewer.isOpen()) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); matchingViewer.navigate(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); matchingViewer.navigate(1); }
    if (event.key.toLowerCase() === 's' && matchingViewer.getCurrentId()) { event.preventDefault(); toggleSavedInCategory('matching', matchingViewer.getCurrentId()); }
  } else if (bannerViewer.isOpen()) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); bannerViewer.navigate(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); bannerViewer.navigate(1); }
    if (event.key.toLowerCase() === 's' && bannerViewer.getCurrentId()) { event.preventDefault(); toggleSavedInCategory('banners', bannerViewer.getCurrentId()); }
  } else if (wallpaperViewer.isOpen()) {
    if (event.key === 'ArrowLeft') { event.preventDefault(); wallpaperViewer.navigate(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); wallpaperViewer.navigate(1); }
    if (event.key.toLowerCase() === 's' && wallpaperViewer.getCurrentId()) { event.preventDefault(); toggleSavedInCategory('wallpapers', wallpaperViewer.getCurrentId()); }
  }
});

async function syncFromHash() {
  if (!booted) return;
  const hashParams = new URLSearchParams(location.hash.slice(1));
  const imageId = hashParams.get('image');
  const profileId = hashParams.get('profile');
  const matchingId = hashParams.get('matching');
  const bannerId = hashParams.get('banner');
  const wallpaperId = hashParams.get('wallpaper');
  if (imageId) {
    await ensureCategoryLoaded('pfps').catch(() => {});
    if (byId.has(imageId)) { closeAllViewers('pfps'); openViewer(byId.get(imageId), false); return; }
  } else if (profileId) {
    await ensureCategoryLoaded('profiles').catch(() => {});
    if (profilesById.has(profileId)) { closeAllViewers('profiles'); profileViewer.open(profilesById.get(profileId), false); return; }
  } else if (matchingId) {
    await ensureCategoryLoaded('matching').catch(() => {});
    if (matchingById.has(matchingId)) { closeAllViewers('matching'); matchingViewer.open(matchingById.get(matchingId), false); return; }
  } else if (bannerId) {
    await ensureCategoryLoaded('banners').catch(() => {});
    if (bannersById.has(bannerId)) { closeAllViewers('banners'); bannerViewer.open(bannersById.get(bannerId), false); return; }
  } else if (wallpaperId) {
    await ensureCategoryLoaded('wallpapers').catch(() => {});
    if (wallpapersById.has(wallpaperId)) { closeAllViewers('wallpapers'); wallpaperViewer.open(wallpapersById.get(wallpaperId), false); return; }
  }
  closeAllViewers();
}
window.addEventListener('hashchange', () => { syncFromHash(); });

function attachCaret(wrapper) {
  const input = $('input', wrapper), caret = $('.smooth-caret', wrapper); if (!input || !caret) return;
  const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
  function move() {
    requestAnimationFrame(() => {
      if (!wrapper.isConnected) return;
      const style = getComputedStyle(input); context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      let selection; try { selection = input.selectionStart; } catch {}
      if (selection === null || selection === undefined) selection = input.value.length;
      const offset = input.offsetLeft + parseFloat(style.paddingLeft || 0) + context.measureText(input.value.slice(0, selection)).width - input.scrollLeft;
      caret.style.transform = `translateX(${Math.min(wrapper.clientWidth - 9, Math.max(input.offsetLeft, offset))}px)`;
    });
  }
  for (const event of ['input', 'keyup', 'click', 'focus', 'select', 'scroll']) input.addEventListener(event, move);
  document.addEventListener('selectionchange', () => { if (document.activeElement === input) move(); });
  move();
}
$$('[data-smooth-caret]').forEach(attachCaret);

function startBackground() {
  const canvas = $('#waves'), gl = canvas.getContext('webgl', {alpha: false, antialias: false, powerPreference: 'low-power'}); if (!gl) return Promise.resolve();
  const vertex = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
  const fragment = `precision mediump float;uniform vec2 size;uniform float time;uniform vec2 pointer;void main(){vec2 uv=gl_FragCoord.xy/size;vec2 q=uv-pointer;float bend=exp(-dot(q,q)*13.);float wave=sin(uv.x*8.+uv.y*5.+time*.24+bend*1.7)+sin(uv.y*12.-uv.x*3.-time*.18)*.6;float veil=smoothstep(.1,1.8,wave)*(.45+uv.y*.3);vec2 cell=floor(gl_FragCoord.xy/2.);float d=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);float tone=floor((veil+d*.13)*11.)/11.;vec3 col=vec3(.021,.019,.027)+tone*vec3(.16,.004,.014);gl_FragColor=vec4(col,1.);}`;
  function shader(type, source) { const item = gl.createShader(type); gl.shaderSource(item, source); gl.compileShader(item); if (!gl.getShaderParameter(item, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(item)); return item; }
  try {
    const program = gl.createProgram(); gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment)); gl.linkProgram(program); gl.useProgram(program);
    const buffer = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW); const location = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location, 2, gl.FLOAT, false, 0, 0);
    const size = gl.getUniformLocation(program, 'size'), time = gl.getUniformLocation(program, 'time'), pointer = gl.getUniformLocation(program, 'pointer'); let target = [.5, .5], current = [.5, .5], last = 0;
    function resize() { canvas.width = Math.min(1440, Math.round(innerWidth * .8)); canvas.height = Math.round(innerHeight * canvas.width / innerWidth); gl.viewport(0, 0, canvas.width, canvas.height); } resize(); window.addEventListener('resize', resize, {passive: true});
    window.addEventListener('pointermove', event => { target = [event.clientX / innerWidth, 1 - event.clientY / innerHeight]; }, {passive: true});
    return new Promise(resolve => { let first = true; function frame(timestamp) { requestAnimationFrame(frame); if (document.hidden || timestamp - last < 42) return; last = timestamp; current = current.map((value, index) => value + (target[index] - value) * .035); gl.uniform2f(size, canvas.width, canvas.height); gl.uniform1f(time, timestamp / 1000); gl.uniform2f(pointer, ...current); gl.drawArrays(gl.TRIANGLES, 0, 6); if (first) { first = false; resolve(); } } requestAnimationFrame(frame); });
  } catch { canvas.hidden = true; return Promise.resolve(); }
}
const backgroundReady = startBackground();
const progressBarState = {shown: 0.04, target: 0.04, raf: 0, lastTs: 0};
function progress(value) {
  progressBarState.target = Math.max(0.04, Math.min(1, value));
  if (progressBarState.raf) return;
  progressBarState.lastTs = performance.now();
  const step = now => {
    progressBarState.raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - progressBarState.lastTs) / 1000));
    progressBarState.lastTs = now;
    const alpha = 1 - Math.exp(-dt * 11.5);
    progressBarState.shown += (progressBarState.target - progressBarState.shown) * alpha;
    const bar = $('#loading-progress');
    if (bar) bar.style.transform = `scaleX(${progressBarState.shown.toFixed(4)})`;
    if (Math.abs(progressBarState.target - progressBarState.shown) > 0.002) {
      progressBarState.raf = requestAnimationFrame(step);
    } else {
      progressBarState.shown = progressBarState.target;
      if (bar) bar.style.transform = `scaleX(${progressBarState.shown})`;
    }
  };
  progressBarState.raf = requestAnimationFrame(step);
}

async function boot() {
  progress(.12); $('#boot-retry').hidden = true;
  try {
    const manifestRes = await fetch('data/manifest.json').catch(() => null);
    if (manifestRes?.ok) {
      try {
        const parsed = await manifestRes.json();
        if (parsed && typeof parsed.categories === 'object') manifest = {...manifest, ...parsed, categories: {...manifest.categories, ...parsed.categories}};
      } catch {}
    }
    const metaBase = $('meta[name="scarletpic-media-base"]')?.getAttribute('content') || '';
    setMediaBase(resolveRuntimeMediaBase(metaBase, manifest.mediaBase || '', location));

    if (state.view === 'saved' && !params.get('saved')) {
      const currentSavedCount = state.savedTab === 'combos' ? savedCombos.length : (savedByCategory[state.savedTab]?.size || 0);
      if (currentSavedCount === 0) {
        const nonEmpty = CATEGORIES.find(key => savedByCategory[key].size > 0) || (savedCombos.length ? 'combos' : '');
        if (nonEmpty) state.savedTab = nonEmpty;
      }
    }

    progress(.35);
    const bootCategories = new Set();
    const initCat = activeCategory();
    if (initCat === 'builder') {
      bootCategories.add('pfps');
      bootCategories.add('profiles');
      if (Number(manifest.categories?.banners?.count || 0) > 0) bootCategories.add('banners');
    } else if (initCat !== 'combos') {
      bootCategories.add(initCat);
    }
    const hashParams = new URLSearchParams(location.hash.slice(1));
    if (hashParams.get('image')) bootCategories.add('pfps');
    if (hashParams.get('profile')) bootCategories.add('profiles');
    if (hashParams.get('matching')) bootCategories.add('matching');
    if (hashParams.get('banner')) bootCategories.add('banners');
    if (hashParams.get('wallpaper')) bootCategories.add('wallpapers');

    await Promise.all([...bootCategories].map(cat => ensureCategoryLoaded(cat)));
    if (initCat === 'builder') builderStudio.syncPools(true);
    progress(.72);

    sanitizeCategoryFilters(activeCategory());
    booted = true;
    renderedFilterMode = null;
    applyFilters(true, false);
    progress(.9);

    if (window.Lenis && !lenis) {
      lenis = new window.Lenis({wrapper: viewport, content: scrollContent, lerp: .075, smoothWheel: true, autoRaf: true, gestureOrientation: 'vertical'});
      lenis.on?.('scroll', () => {
        scheduleRender();
        headerController.onScroll(viewport.scrollTop);
      });
    }
    await Promise.all([backgroundReady, Promise.race([document.fonts.ready, new Promise(resolve => setTimeout(resolve, 1000))])]);
    updateHeader(); trackNavGlider(true); progress(1);
    requestAnimationFrame(() => requestAnimationFrame(() => { $('#loading-cover').classList.add('leaving'); document.body.dataset.ready = 'true'; }));
    await syncFromHash();
  } catch (error) {
    $('#loading-message').textContent = `${error.message} Serve the public folder over HTTP, or retry.`;
    $('#boot-retry').hidden = false; progress(.2);
  }
}
$('#boot-retry').addEventListener('click', boot);
boot();
