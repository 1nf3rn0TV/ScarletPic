// ScarletPic Profile Builder Studio: AI PromptBar composer, Wildcard Lock-and-Roll,
// CIELAB/HSV Color Harmony scorer, Live Discord Nitro Card, and 1-Click Discord Kit downloads.

import {
  downloadMediaAsset,
  inferItemStyle,
  isGifPath,
  isPfpAnimated,
  mediaUrl,
  pfpImagePath,
  pfpThumbPath
} from './gallery_logic.js';
import {PROFILE_SWATCHES, normalizeHex} from './profiles_ui.js';
import {createPromptBar} from './prompt_bar.js';
import {createRefineFrame} from './refine_frame.js';

export const BUILDER_COLORS = Object.freeze([
  'black', 'white', 'gray', 'red', 'pink', 'purple',
  'blue', 'cyan', 'green', 'yellow', 'orange', 'brown'
]);

const COLOR_SET = new Set(BUILDER_COLORS);
const STYLE_SET = new Set(['anime', 'real', 'art', 'any']);
const ANIMATED_SET = new Set(['any', 'yes', 'no']);
const MAX_HISTORY = 30;

const GENERIC_TAGS = new Set([
  'solo', 'static', 'square', 'landscape', 'portrait', 'limited', 'multicolor',
  'monochrome', 'banner', 'your_profile', 'animated', 'matching', 'full_kit'
]);

const COLOR_NITRO_DEFAULTS = {
  red: ['#1A0B0E', '#D92638'],
  black: ['#111116', '#3A3A47'],
  pink: ['#2B1624', '#EB7FB2'],
  purple: ['#19122B', '#9D6CE6'],
  blue: ['#101A2E', '#4F89E8'],
  cyan: ['#0D2129', '#38C8D4'],
  green: ['#102119', '#4AB87D'],
  yellow: ['#241F0E', '#E3C34F'],
  orange: ['#26150D', '#E87E3C'],
  brown: ['#1F1612', '#9E7358'],
  gray: ['#18181D', '#9C9CA8'],
  white: ['#23242C', '#ECECF2']
};

const COLOR_KEYWORDS = [
  ['red', ['red', 'rouge', 'rouges', 'crimson', 'cramoisi', 'ecarlate', 'scarlet', 'sang', 'blood', 'bordeaux', 'burgundy', 'ruby', 'rubis', 'vampire', 'demon', 'devil', 'cerise', 'cherry']],
  ['black', ['black', 'noir', 'noire', 'noirs', 'noires', 'sombre', 'sombres', 'dark', 'goth', 'gothique', 'amoled', 'obsidian', 'ombre', 'shadow', 'nuit', 'night', 'midnight', 'minuit', 'abyss']],
  ['pink', ['pink', 'rose', 'roses', 'pastel', 'sakura', 'cerisier', 'kawaii', 'blush', 'magenta', 'fuchsia', 'bubblegum', 'coquette', 'girly']],
  ['purple', ['purple', 'violet', 'violette', 'violets', 'pourpre', 'lavande', 'lavender', 'amethyst', 'indigo', 'lilas', 'lilac', 'plum']],
  ['blue', ['blue', 'bleu', 'bleue', 'bleus', 'azur', 'azure', 'saphir', 'sapphire', 'ocean', 'mer', 'sea', 'ciel', 'sky', 'glace', 'ice', 'navy', 'marine', 'cobalt']],
  ['cyan', ['cyan', 'turquoise', 'aqua', 'teal', 'menthe', 'mint', 'neon', 'cyber', 'cyberpunk', 'electric', 'electrique', 'holographic']],
  ['green', ['green', 'vert', 'verte', 'verts', 'emeraude', 'emerald', 'foret', 'forest', 'nature', 'plante', 'plant', 'matcha', 'olive', 'jade', 'toxic', 'sage']],
  ['yellow', ['yellow', 'jaune', 'jaunes', 'gold', 'golden', 'dore', 'doree', 'soleil', 'sun', 'sunny', 'citron', 'lemon', 'miel', 'honey', 'amber', 'ambre']],
  ['orange', ['orange', 'sunset', 'coucher', 'feu', 'fire', 'flamme', 'flame', 'automne', 'autumn', 'fall', 'peche', 'peach', 'corail', 'coral', 'halloween', 'pumpkin']],
  ['brown', ['brown', 'marron', 'brun', 'brune', 'cafe', 'coffee', 'chocolat', 'chocolate', 'beige', 'creme', 'cream', 'caramel', 'bois', 'wood', 'cozy', 'chaleureux', 'vintage', 'sepia']],
  ['white', ['white', 'blanc', 'blanche', 'blancs', 'neige', 'snow', 'pur', 'pure', 'clean', 'propre', 'ange', 'angel', 'lumiere', 'light', 'bright', 'clair', 'claire', 'minimal', 'minimaliste', 'nuage', 'cloud']],
  ['gray', ['gray', 'grey', 'gris', 'grise', 'argent', 'silver', 'monochrome', 'mono', 'bw', 'greyscale', 'grayscale', 'smoke', 'fumee', 'ash', 'metallic']]
];

const STYLE_KEYWORDS = {
  real: ['irl', 'real', 'reel', 'reelle', 'vrai', 'vraie', 'photo', 'photography', 'photographie', 'realistic', 'photorealistic', 'realiste', 'humain', 'human', 'selfie', 'portrait', 'model', 'modele', 'celebrity', 'celeb', 'football', 'f1', 'women', 'men', 'femme', 'homme'],
  anime: ['anime', 'manga', 'weeb', 'otaku', '2d', 'waifu', 'husbando', 'chibi', 'shonen', 'seinen', 'genshin', 'naruto', 'jjk', 'chainsaw', 'evangelion', 'vtuber', 'cartoon', 'dessin', 'illustration'],
  art: ['art', '3d', 'abstract', 'abstrait', 'landscape', 'paysage', 'scenery', 'pixel', 'game', 'gaming', 'jeu', 'animal', 'animaux', 'car', 'voiture', 'architecture']
};

const ANIMATED_YES = ['animated', 'animee', 'animees', 'gif', 'gifs', 'mouvant', 'moving', 'loop', 'boucle', 'motion', 'dynamic', 'dynamique'];
const ANIMATED_NO = ['static', 'statique', 'fixe', 'still', 'png'];

const MOOD_SYNONYMS = [
  [['vampire', 'vamp', 'dracula', 'alucard'], ['vampire', 'dark', 'blood', 'red_eyes']],
  [['sombre', 'dark', 'goth', 'gothique', 'edgy', 'darkness', 'obscur'], ['dark', 'night', 'black_hair']],
  [['sang', 'blood', 'bloody', 'gore', 'crimson', 'scarlet'], ['blood', 'red_eyes', 'dark']],
  [['fille', 'girl', 'meuf', 'femme', 'woman', 'women', 'waifu'], ['1girl']],
  [['garcon', 'boy', 'mec', 'homme', 'man', 'men', 'husbando'], ['1boy']],
  [['couple', 'duo', 'matching', 'amour', 'love', 'cozy', 'chaleureux', 'romantic'], ['couple', 'heart', 'warm']],
  [['chat', 'cat', 'cats', 'neko', 'kitty', 'chaton'], ['cat', 'cat_ears', 'animal']],
  [['chien', 'dog', 'puppy', 'loup', 'wolf', 'renard', 'fox'], ['animal', 'animal_ears']],
  [['pastel', 'cute', 'mignon', 'mignonne', 'kawaii', 'doux', 'soft', 'coquette'], ['cute', 'blush', 'pastel', 'smile']],
  [['monochrome', 'mono', 'clean', 'propre', 'minimal', 'minimaliste', 'bw'], ['monochrome', 'greyscale', 'simple_background']],
  [['cyber', 'cyberpunk', 'neon', 'futuriste', 'sci-fi', 'scifi', 'synthwave'], ['cyberpunk', 'neon', 'glowing']],
  [['pluie', 'rain', 'rainy', 'triste', 'sad', 'melancolique', 'lonely'], ['rain', 'night', 'cloud']],
  [['fleur', 'fleurs', 'flower', 'flowers', 'sakura', 'cerisier', 'floral'], ['flower', 'cherry_blossoms', 'petals']],
  [['feu', 'fire', 'flame', 'flamme', 'demon', 'devil', 'enfer', 'hell'], ['fire', 'horns', 'red_eyes']],
  [['ange', 'angel', 'divin', 'heaven', 'ailes', 'wings'], ['wings', 'halo', 'white_hair']],
  [['lunettes', 'glasses'], ['glasses']],
  [['capuche', 'hoodie', 'hood', 'streetwear', 'street'], ['hoodie', 'hood']],
  [['epee', 'sword', 'katana', 'samurai', 'warrior', 'chevalier', 'knight'], ['sword', 'weapon']],
  [['espace', 'space', 'galaxie', 'galaxy', 'cosmos', 'etoile', 'star', 'stars', 'lune', 'moon'], ['moon', 'night_sky', 'starry_sky']],
  [['ville', 'city', 'urbain', 'urban', 'tokyo', 'building'], ['city', 'cityscape', 'night']],
  [['hiver', 'winter', 'neige', 'snow', 'glace', 'ice', 'froid', 'cold'], ['snow', 'winter', 'scarf']],
  [['automne', 'autumn', 'fall', 'halloween', 'citrouille', 'pumpkin'], ['autumn', 'halloween']],
  [['ete', 'summer', 'plage', 'beach', 'ocean', 'mer', 'soleil', 'sun'], ['sky', 'cloud', 'sunlight']],
  [['manga', 'panel', 'ink', 'encre'], ['manga', 'monochrome', 'comic']],
  [['masque', 'mask', 'masked'], ['mask']],
  [['casque', 'headphones', 'music', 'musique', 'lofi'], ['headphones', 'music']]
];

const $ = (selector, root = document) => root.querySelector(selector);
const icon = name => `<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${name}"/></svg>`;
const escapeHTML = value => String(value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));
const titleCase = text => text ? text[0].toUpperCase() + text.slice(1) : '';
const niceTag = tag => String(tag || '').replaceAll('_', ' ');
const shortNumber = value => value >= 1000 ? `${Math.floor(value / 100) / 10}k` : String(value);

function stripAccents(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

// --- Perceptual Color Science (sRGB -> CIELAB & HSV) ---
export function hexToRgb(hex) {
  const norm = normalizeHex(hex, '#24232A');
  const num = parseInt(norm.slice(1), 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function rgbToHex(r, g, b) {
  const clamp = v => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

export function rgbToHsv(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return [h, s, max];
}

export function hsvToRgb(h, s, v) {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let r = 0, g = 0, b = 0;
  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

export function hexToLab(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = (r * 0.2126729 + g * 0.7151522 + b * 0.0721750);
  const z = (r * 0.0193339 + g * 0.1191920 + b * 0.9503041) / 1.08883;
  const f = t => t > 0.008856 ? Math.cbrt(t) : (7.787 * t) + 16 / 116;
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function deltaE(labA, labB) {
  const dL = labA[0] - labB[0];
  const da = labA[1] - labB[1];
  const db = labA[2] - labB[2];
  return Math.sqrt(dL * dL + da * da + db * db);
}

function hueDistance(h1, h2) {
  const diff = Math.abs(h1 - h2) % 360;
  return diff > 180 ? 360 - diff : diff;
}

// --- Bilingual FR/EN Instant Prompt Parser Fallback ---
export function parsePromptLocally(prompt, styleHint = 'any') {
  const cleaned = stripAccents(String(prompt || '').slice(0, 300)).toLowerCase();
  const rawTokens = cleaned.replace(/[^a-z0-9#&_/\-\s]+/g, ' ').split(/\s+/).filter(Boolean);
  const tokenSet = new Set(rawTokens.map(t => t.replace(/^[/@#]+/, '')));

  const colors = [];
  for (const [bucket, words] of COLOR_KEYWORDS) {
    if (words.some(w => tokenSet.has(w) || (w.length >= 4 && cleaned.includes(w)))) {
      if (!colors.includes(bucket)) colors.push(bucket);
    }
    if (colors.length >= 3) break;
  }

  let style = STYLE_SET.has(styleHint) ? styleHint : 'any';
  if (styleHint === 'animated') style = 'any';
  if (STYLE_KEYWORDS.real.some(w => tokenSet.has(w))) style = 'real';
  else if (STYLE_KEYWORDS.anime.some(w => tokenSet.has(w))) style = 'anime';
  else if (STYLE_KEYWORDS.art.some(w => tokenSet.has(w)) && style === 'any') style = 'art';

  let animated = styleHint === 'animated' ? 'yes' : 'any';
  if (ANIMATED_YES.some(w => tokenSet.has(w))) animated = 'yes';
  else if (ANIMATED_NO.some(w => tokenSet.has(w))) animated = 'no';

  const moodTags = [];
  const pushTag = tag => {
    const norm = String(tag || '').trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_-]/g, '').slice(0, 32);
    if (!norm || moodTags.includes(norm)) return;
    moodTags.push(norm);
  };

  for (const [triggers, mapped] of MOOD_SYNONYMS) {
    if (triggers.some(w => tokenSet.has(w) || (w.length >= 5 && cleaned.includes(w)))) {
      for (const tag of mapped) pushTag(tag);
    }
  }

  const stopWords = new Set([
    'a', 'an', 'the', 'and', 'or', 'of', 'for', 'with', 'in', 'on', 'to', 'my', 'me', 'profile', 'discord', 'pfp', 'banner', 'theme', 'vibe', 'style',
    'un', 'une', 'des', 'le', 'la', 'les', 'de', 'du', 'et', 'ou', 'avec', 'pour', 'sur', 'mon', 'ma', 'mes', 'profil', 'banniere', 'fond', 'tres', 'plus'
  ]);
  for (const tok of tokenSet) {
    if (moodTags.length >= 8) break;
    if (tok.length < 3 || tok.startsWith('#') || stopWords.has(tok) || COLOR_SET.has(tok)) continue;
    if (STYLE_KEYWORDS.anime.includes(tok) || STYLE_KEYWORDS.real.includes(tok) || ANIMATED_YES.includes(tok) || ANIMATED_NO.includes(tok)) continue;
    pushTag(tok);
  }

  const hexes = [...String(prompt || '').matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)]
    .map(m => normalizeHex(m[0], ''))
    .filter(Boolean);
  const first = colors[0] || '';
  const second = colors[1] || '';
  const derived = first && second && COLOR_NITRO_DEFAULTS[first] && COLOR_NITRO_DEFAULTS[second]
    ? [COLOR_NITRO_DEFAULTS[first][0], COLOR_NITRO_DEFAULTS[second][1]]
    : (COLOR_NITRO_DEFAULTS[first] || ['#1A0F14', '#D92638']);
  const nitroColors = hexes.length >= 2
    ? [hexes[0], hexes[1]]
    : hexes.length === 1
      ? [hexes[0], derived[1] === hexes[0] ? derived[0] : derived[1]]
      : derived;

  return {
    style,
    colors: colors.slice(0, 3),
    moodTags: moodTags.slice(0, 8),
    animated,
    nitroColors
  };
}

function sanitizeClientSpec(raw, fallback) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const style = STYLE_SET.has(String(obj.style || '').toLowerCase()) ? String(obj.style).toLowerCase() : fallback.style;
  const colors = Array.isArray(obj.colors)
    ? [...new Set(obj.colors.map(c => String(c || '').toLowerCase()).filter(c => COLOR_SET.has(c)))].slice(0, 3)
    : [];
  const moodTags = Array.isArray(obj.moodTags)
    ? [...new Set(obj.moodTags.map(t => stripAccents(t).toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_-]/g, '').slice(0, 32)).filter(Boolean))].slice(0, 8)
    : [];
  const animated = ANIMATED_SET.has(String(obj.animated || '').toLowerCase()) ? String(obj.animated).toLowerCase() : fallback.animated;
  const rawNitro = Array.isArray(obj.nitroColors) ? obj.nitroColors.map(h => normalizeHex(h, '')).filter(Boolean).slice(0, 2) : [];
  return {
    style,
    colors: colors.length ? colors : fallback.colors,
    moodTags: moodTags.length ? moodTags : fallback.moodTags,
    animated,
    nitroColors: rawNitro.length === 2 ? rawNitro : fallback.nitroColors
  };
}

// --- Builder Pool Normalization ---
export function prepareBuilderPfp(row) {
  const hex = normalizeHex(row.hex || PROFILE_SWATCHES[row.color] || '#24232A', '#24232A');
  const rgb = hexToRgb(hex);
  const tagSet = new Set();
  if (row.tags instanceof Set) for (const t of row.tags) tagSet.add(t);
  else if (Array.isArray(row.tags)) for (const t of row.tags) tagSet.add(t);
  for (const t of row.postTags || []) tagSet.add(t);
  for (const entry of row.aiTags || []) tagSet.add(typeof entry === 'string' ? entry : entry.tag);
  const color = String(row.color || '').toLowerCase();
  const paletteColors = [...new Set([color, ...(Array.isArray(row.paletteColors) ? row.paletteColors : [])].filter(c => COLOR_SET.has(c)))];
  const meaningfulTags = [...tagSet].filter(t => t && !GENERIC_TAGS.has(t));
  const animated = isPfpAnimated(row);
  return {
    id: row.id,
    kind: 'pfp',
    name: row.name || row.id,
    image: pfpImagePath(row),
    thumb: pfpThumbPath(row),
    color,
    palette: String(row.palette || ''),
    paletteColors,
    hex,
    rgb,
    hsv: rgbToHsv(...rgb),
    lab: hexToLab(hex),
    brightness: typeof row.brightness === 'number' && Number.isFinite(row.brightness) ? row.brightness : 0.45,
    style: inferItemStyle(row),
    animated,
    sourceLabel: row.sourceLabel || 'ScarletPic Archive',
    tagSet,
    meaningfulTags,
    search: row.search || `${row.name || ''} ${row.id} ${[...tagSet].join(' ')}`.toLowerCase().replaceAll('_', ' '),
    raw: row
  };
}

export function prepareBuilderBanner(item) {
  const rawColors = Array.isArray(item.colors) ? item.colors : (Array.isArray(item.resolvedColors) ? item.resolvedColors : []);
  const hex = normalizeHex(item.hex || rawColors[0] || PROFILE_SWATCHES[item.color] || '#24232A', '#24232A');
  const accentHex = normalizeHex(rawColors[1] || '', '');
  const rgb = hexToRgb(hex);
  const tagSet = new Set();
  if (item.tagSet instanceof Set) for (const t of item.tagSet) tagSet.add(t);
  if (Array.isArray(item.styleTags)) for (const t of item.styleTags) tagSet.add(t);
  if (Array.isArray(item.tags)) for (const t of item.tags) tagSet.add(t);
  for (const entry of item.aiTags || []) tagSet.add(typeof entry === 'string' ? entry : entry.tag);
  const color = String(item.color || '').toLowerCase();
  const paletteColors = [...new Set([color, ...(Array.isArray(item.paletteColors) ? item.paletteColors : [])].filter(c => COLOR_SET.has(c)))];
  const meaningfulTags = [...tagSet].filter(t => t && !GENERIC_TAGS.has(t));
  const animated = Boolean(item.animated || isGifPath(item.image));
  return {
    id: item.id,
    kind: 'banner',
    name: item.name || item.id,
    image: item.image || item.thumb || '',
    thumb: item.thumb || item.image || '',
    color,
    palette: String(item.palette || ''),
    paletteColors,
    hex,
    accentHex,
    colors: accentHex ? [hex, accentHex] : [hex],
    rgb,
    hsv: rgbToHsv(...rgb),
    lab: hexToLab(hex),
    brightness: typeof item.brightness === 'number' && Number.isFinite(item.brightness) ? item.brightness : 0.45,
    style: inferItemStyle(item),
    animated,
    sourceLabel: item.sourceLabel || 'ScarletPic Archive',
    profileId: item.profileId || null,
    tagSet,
    meaningfulTags,
    search: item.search || `${item.name || ''} ${item.id} ${[...tagSet].join(' ')}`.toLowerCase().replaceAll('_', ' '),
    raw: item
  };
}

// --- Harmonious 2-Color Discord Nitro Gradient Extractor ---
export function extractComboNitroColors(pfp, banner, preferredColors = null) {
  if (Array.isArray(preferredColors) && preferredColors.length === 2) {
    const a = normalizeHex(preferredColors[0], '');
    const b = normalizeHex(preferredColors[1], '');
    if (a && b) return [a, b];
  }

  const pHex = pfp?.hex || '#24232A';
  const bHex = banner?.hex || '#18141A';
  const bAccent = banner?.accentHex || '';

  const pHsv = pfp?.hsv || rgbToHsv(...hexToRgb(pHex));
  const bHsv = banner?.hsv || rgbToHsv(...hexToRgb(bHex));

  // Primary: deep atmospheric anchor derived from darker/banner tone
  const baseHsv = bHsv[2] <= pHsv[2] ? bHsv : pHsv;
  const primaryV = Math.max(0.11, Math.min(0.42, baseHsv[2] * 0.62 + 0.08));
  const primaryS = Math.min(0.75, Math.max(0.14, baseHsv[1] * 0.85));
  const primary = rgbToHex(...hsvToRgb(baseHsv[0], primaryS, primaryV));

  // Accent: vibrant partner highlight from banner's curated accent or PFP's chroma
  let accent;
  if (bAccent && deltaE(hexToLab(primary), hexToLab(bAccent)) > 16) {
    accent = bAccent;
  } else {
    const accentSrc = pHsv[1] >= bHsv[1] ? pHsv : bHsv;
    const accentS = accentSrc[1] < 0.14 ? accentSrc[1] : Math.max(0.42, Math.min(0.86, accentSrc[1] * 1.15));
    const accentV = Math.max(0.48, Math.min(0.88, accentSrc[2] * 0.9 + 0.24));
    const accentH = accentSrc[1] < 0.12 ? accentSrc[0] : (accentSrc[0] + (hueDistance(pHsv[0], bHsv[0]) < 12 ? 12 : 0)) % 360;
    accent = rgbToHex(...hsvToRgb(accentH, accentS, accentV));
  }

  return [primary, accent];
}

// --- CIELAB + HSV + AI Tag Harmony Scorer ---
export function scoreItemForSpec(item, spec = {}, lockedColors = []) {
  if (!item) return 0;
  let score = 0.5;
  const activeColors = lockedColors?.length ? lockedColors : (spec.colors || []);

  if (spec.style && spec.style !== 'any') {
    score += item.style === spec.style ? 0.28 : -0.35;
  }
  if (spec.animated === 'yes') {
    score += item.animated ? 0.24 : -0.25;
  } else if (spec.animated === 'no') {
    score += !item.animated ? 0.12 : -0.2;
  }

  if (activeColors.length) {
    if (activeColors.includes(item.color)) score += 0.34;
    else if (item.paletteColors?.some(c => activeColors.includes(c))) score += 0.16;
    else score -= 0.28;
  }

  const moodTags = spec.moodTags || [];
  if (moodTags.length) {
    let hits = 0;
    for (const tag of moodTags) {
      if (item.tagSet?.has(tag)) hits += 1;
      else if (item.search?.includes(tag.replaceAll('_', ' '))) hits += 0.65;
    }
    score += Math.min(0.42, (hits / Math.min(3, moodTags.length)) * 0.42);
  }

  return Math.max(0, Math.min(1.4, score));
}

export function scoreHarmony(pfp, banner, spec = {}, effort = 'balanced') {
  if (!pfp || !banner) return {total: 0, colorScore: 0, tagScore: 0, styleScore: 0, promptScore: 0};

  // 1. Perceptual CIELAB + HSV Color Harmony
  const dE = deltaE(pfp.lab, banner.lab);
  const labCompat = Math.exp(-Math.pow(dE / 52, 1.55)); // smooth 1 -> 0
  const [h1, s1] = pfp.hsv;
  const [h2, s2] = banner.hsv;
  const hDist = hueDistance(h1, h2);

  let hueCompat = 0.55;
  if (s1 < 0.16 && s2 < 0.16) {
    hueCompat = 0.94; // Clean monochrome duo
  } else if (s1 < 0.16 || s2 < 0.16) {
    hueCompat = 0.84; // Neutral anchor + chromatic hero
  } else if (hDist <= 38) {
    hueCompat = 0.96 - (hDist / 38) * 0.14; // Analogous harmony
  } else if (hDist >= 148 && hDist <= 180) {
    hueCompat = 0.80; // Complementary tension
  } else if (hDist >= 105 && hDist < 148) {
    hueCompat = 0.66; // Triadic
  } else {
    hueCompat = 0.42;
  }

  const lumCompat = Math.max(0, 1 - Math.abs(pfp.brightness - banner.brightness) * 0.85);
  let bucketBonus = 0;
  if (pfp.color && pfp.color === banner.color) bucketBonus = 0.14;
  else if (pfp.paletteColors?.some(c => banner.paletteColors?.includes(c))) bucketBonus = 0.08;

  const colorScore = Math.max(0, Math.min(1, labCompat * 0.44 + hueCompat * 0.34 + lumCompat * 0.16 + bucketBonus));

  // 2. AI + Style Tag Cohesion
  let overlap = 0;
  const small = pfp.meaningfulTags.length <= banner.meaningfulTags.length ? pfp.meaningfulTags : banner.meaningfulTags;
  const otherSet = pfp.meaningfulTags.length <= banner.meaningfulTags.length ? banner.tagSet : pfp.tagSet;
  for (let i = 0; i < small.length; i++) {
    if (otherSet.has(small[i])) overlap++;
  }
  const tagScore = Math.min(1, overlap / 4);

  // 3. Style Cohesion
  const styleScore = pfp.style === banner.style ? 1 : (pfp.style === 'art' || banner.style === 'art' ? 0.62 : 0.25);

  // 4. Prompt / Spec Alignment
  const pSpec = Math.min(1, scoreItemForSpec(pfp, spec) / 1.15);
  const bSpec = Math.min(1, scoreItemForSpec(banner, spec) / 1.15);
  const promptScore = (pSpec + bSpec) * 0.5;

  const effortTightness = {wild: 0.85, loose: 0.92, balanced: 1.0, tight: 1.04, max: 1.07}[effort] || 1.0;
  const raw = colorScore * 0.52 + tagScore * 0.22 + styleScore * 0.14 + promptScore * 0.12;
  const boosted = Math.min(0.99, Math.max(0.28, raw * effortTightness + 0.14));
  const total = Math.round(boosted * 100);

  return {total, colorScore, tagScore, styleScore, promptScore};
}

function effortParams(effort) {
  switch (effort) {
    case 'wild': return {poolCap: 160, exponent: 1.1};
    case 'loose': return {poolCap: 75, exponent: 2.0};
    case 'tight': return {poolCap: 12, exponent: 5.5};
    case 'max': return {poolCap: 5, exponent: 9.0};
    default: return {poolCap: 34, exponent: 3.2}; // balanced
  }
}

function weightedSample(scoredList, poolCap, exponent, rng = Math.random) {
  if (!scoredList.length) return null;
  const slice = scoredList.slice(0, Math.max(1, Math.min(poolCap, scoredList.length)));
  let sum = 0;
  const weights = new Float64Array(slice.length);
  for (let i = 0; i < slice.length; i++) {
    const w = Math.pow(Math.max(0.05, slice[i].score), exponent);
    weights[i] = w;
    sum += w;
  }
  let r = rng() * sum;
  for (let i = 0; i < slice.length; i++) {
    r -= weights[i];
    if (r <= 0) return slice[i].item;
  }
  return slice[0].item;
}

function filterCandidates(items, spec, lockedColors) {
  const activeColors = lockedColors?.length ? lockedColors : (spec.colors || []);
  const wantStyle = spec.style && spec.style !== 'any' ? spec.style : '';
  const wantAnim = spec.animated === 'yes' ? true : spec.animated === 'no' ? false : null;

  const colorMatch = item => !activeColors.length || activeColors.includes(item.color) || item.paletteColors?.some(c => activeColors.includes(c));
  const strictColorMatch = item => !activeColors.length || activeColors.includes(item.color);

  // Progressive narrowing so strict color/style/animated works without ever hitting an empty dead end
  const passes = [
    item => strictColorMatch(item) && (!wantStyle || item.style === wantStyle) && (wantAnim === null || item.animated === wantAnim),
    item => colorMatch(item) && (!wantStyle || item.style === wantStyle) && (wantAnim === null || item.animated === wantAnim),
    item => colorMatch(item) && (!wantStyle || item.style === wantStyle),
    item => colorMatch(item),
    item => (!wantStyle || item.style === wantStyle),
    () => true
  ];
  for (const predicate of passes) {
    const out = items.filter(predicate);
    if (out.length >= 6 || (out.length > 0 && predicate === passes[passes.length - 1])) return out;
    if (out.length > 0 && activeColors.length && lockedColors?.length) return out;
  }
  return items;
}

export function rankPartners(candidates, anchor, spec = {}, effort = 'balanced', lockedColors = [], avoidIds = new Set()) {
  const filtered = filterCandidates(candidates, spec, lockedColors);
  const scored = [];
  for (let i = 0; i < filtered.length; i++) {
    const cand = filtered[i];
    const specScore = scoreItemForSpec(cand, spec, lockedColors);
    let combined;
    if (anchor) {
      const h = anchor.kind === 'pfp'
        ? scoreHarmony(anchor, cand, spec, effort)
        : scoreHarmony(cand, anchor, spec, effort);
      combined = (h.total / 100) * 0.72 + Math.min(1, specScore) * 0.28;
    } else {
      combined = Math.min(1.2, specScore);
    }
    if (avoidIds?.has(cand.id)) combined *= 0.45;
    scored.push({item: cand, score: combined});
  }
  scored.sort((a, b) => b.score - a.score);
  return scored;
}

export function pickHarmonizedPair({
  pfps,
  banners,
  spec = {},
  effort = 'balanced',
  lockedPfp = null,
  lockedBanner = null,
  lockedColors = [],
  avoidPfpIds = new Set(),
  avoidBannerIds = new Set(),
  rng = Math.random
}) {
  if (!pfps?.length || !banners?.length) return null;
  const {poolCap, exponent} = effortParams(effort);

  let pfp = lockedPfp;
  let banner = lockedBanner;

  if (pfp && !banner) {
    const rankedBanners = rankPartners(banners, pfp, spec, effort, lockedColors, avoidBannerIds);
    banner = weightedSample(rankedBanners, poolCap, exponent, rng) || banners[0];
  } else if (banner && !pfp) {
    const rankedPfps = rankPartners(pfps, banner, spec, effort, lockedColors, avoidPfpIds);
    pfp = weightedSample(rankedPfps, poolCap, exponent, rng) || pfps[0];
  } else if (!pfp && !banner) {
    const rankedPfps = rankPartners(pfps, null, spec, effort, lockedColors, avoidPfpIds);
    pfp = weightedSample(rankedPfps, Math.max(poolCap, 40), Math.max(1.4, exponent * 0.7), rng) || pfps[0];
    const rankedBanners = rankPartners(banners, pfp, spec, effort, lockedColors, avoidBannerIds);
    banner = weightedSample(rankedBanners, poolCap, exponent, rng) || banners[0];
  }

  const harmony = scoreHarmony(pfp, banner, spec, effort);
  const altPfps = rankPartners(pfps, banner, spec, effort, lockedColors, new Set([pfp.id])).slice(0, 5).map(e => ({
    item: e.item,
    harmony: scoreHarmony(e.item, banner, spec, effort).total
  }));
  const altBanners = rankPartners(banners, pfp, spec, effort, lockedColors, new Set([banner.id])).slice(0, 5).map(e => ({
    item: e.item,
    harmony: scoreHarmony(pfp, e.item, spec, effort).total
  }));

  return {pfp, banner, harmony, altPfps, altBanners};
}

// --- Studio Controller ---
export function createBuilderStudio({
  getPfps,
  getBanners,
  isComboSaved,
  onToggleSaveCombo,
  onOpenPfpSource,
  onOpenBannerSource,
  toast
}) {
  let pfpPool = [];
  let bannerPool = [];
  let pfpById = new Map();
  let bannerById = new Map();
  let poolsReady = false;

  let currentPfp = null;
  let currentBanner = null;
  let currentHarmony = {total: 92, colorScore: 0.9, tagScore: 0.6, styleScore: 1, promptScore: 0.8};
  let altPfps = [];
  let altBanners = [];
  let nitroColors = ['#1A0B0E', '#D92638'];

  let lockPfp = false;
  let lockBanner = false;
  let lockColors = false;
  let selectedColors = []; // up to 2 strict color buckets
  let currentSpec = {style: 'any', colors: [], moodTags: [], animated: 'any', nitroColors: ['#1A0B0E', '#D92638']};
  let currentPrompt = '';
  let effort = 'balanced';
  let styleFilter = 'any';

  let historyStack = [];
  let historyIndex = -1;
  let recentPfpIds = [];
  let recentBannerIds = [];
  let composeAbort = null;
  let lastRenderedPfpId = null;
  let lastRenderedBannerId = null;

  const bannerRefine = createRefineFrame($('#builder-banner-box'), $('#builder-banner-img'), {
    showChip: true,
    onRetry: () => {
      if (currentBanner) {
        bannerRefine.loadImage(mediaUrl(currentBanner.image), {
          alt: `${currentBanner.name} banner`,
          tintHex: currentBanner.hex || nitroColors[1],
          animateReveal: true
        });
      }
    }
  });

  const pfpRefine = createRefineFrame($('#builder-pfp-box'), $('#builder-pfp-img'), {
    showChip: false,
    onRetry: () => {
      if (currentPfp) {
        pfpRefine.loadImage(mediaUrl(currentPfp.image), {
          alt: `${currentPfp.name} avatar`,
          tintHex: currentPfp.hex || nitroColors[1],
          animateReveal: true
        });
      }
    }
  });

  // Mount PromptBar inside #builder-prompt-host
  const promptBar = createPromptBar($('#builder-prompt-host'), {
    initialStyle: styleFilter,
    initialEffort: effort,
    onSubmit: ({prompt, style, effort: eff}) => handleComposePrompt(prompt, style, eff),
    onCancel: () => {
      if (composeAbort) {
        composeAbort.abort();
        composeAbort = null;
      }
      promptBar.setBusy(false);
      if (currentBanner) bannerRefine.setStage('complete');
      if (currentPfp) pfpRefine.setStage('complete');
      toast('Compose cancelled');
    },
    onStyleChange: nextStyle => {
      styleFilter = nextStyle;
      currentSpec = {
        ...currentSpec,
        style: nextStyle === 'animated' ? 'any' : nextStyle,
        animated: nextStyle === 'animated' ? 'yes' : (currentSpec.animated === 'yes' && nextStyle !== 'any' ? 'any' : currentSpec.animated)
      };
      renderIntentChips();
      if (poolsReady) rollCombo({mode: 'unlocked'});
    },
    onEffortChange: nextEffort => {
      effort = nextEffort;
      if (poolsReady && currentPfp && currentBanner) {
        currentHarmony = scoreHarmony(currentPfp, currentBanner, currentSpec, effort);
        updateHarmonyBadge();
        refreshRunnerUps();
      }
    },
    onRandom: () => rollCombo({mode: 'unlocked', wildcard: true})
  });

  // Build compact 12-color swatch pills once
  const swatchContainer = $('#builder-color-swatches');
  swatchContainer.replaceChildren();
  const swatchButtons = new Map();
  for (const color of BUILDER_COLORS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'builder-swatch-pill';
    btn.dataset.color = color;
    btn.title = `Filter by ${titleCase(color)}`;
    btn.setAttribute('aria-pressed', 'false');
    btn.innerHTML = `<span class="swatch" style="--swatch:${PROFILE_SWATCHES[color]}"></span><span>${escapeHTML(titleCase(color))}</span>`;
    btn.addEventListener('click', () => toggleColorBucket(color));
    swatchContainer.append(btn);
    swatchButtons.set(color, btn);
  }

  function syncPools(force = false) {
    const rawPfps = getPfps?.() || [];
    const rawBanners = getBanners?.() || [];
    if (!force && poolsReady && rawPfps.length === pfpPool.length && rawBanners.length === bannerPool.length) return;
    pfpPool = rawPfps.map(prepareBuilderPfp);
    bannerPool = rawBanners.map(prepareBuilderBanner);
    pfpById = new Map(pfpPool.map(p => [p.id, p]));
    bannerById = new Map(bannerPool.map(b => [b.id, b]));
    poolsReady = pfpPool.length > 0 && bannerPool.length > 0;
    $('#builder-pool-stats').textContent = `${shortNumber(pfpPool.length)} PFPs · ${shortNumber(bannerPool.length)} Banners`;
  }

  function comboKey(pfp = currentPfp, banner = currentBanner) {
    if (!pfp || !banner) return '';
    return `combo:${pfp.id}::${banner.id}`;
  }

  function currentComboPayload() {
    if (!currentPfp || !currentBanner) return null;
    return {
      id: comboKey(),
      name: `${currentPfp.name} × ${currentBanner.name}`,
      pfpId: currentPfp.id,
      pfpSrc: currentPfp.image,
      pfpThumb: currentPfp.thumb,
      bannerId: currentBanner.id,
      bannerSrc: currentBanner.image,
      bannerThumb: currentBanner.thumb,
      colors: [...nitroColors],
      harmony: currentHarmony.total,
      prompt: currentPrompt,
      savedAt: new Date().toISOString()
    };
  }

  function pushHistory() {
    if (!currentPfp || !currentBanner) return;
    const snap = {
      pfpId: currentPfp.id,
      bannerId: currentBanner.id,
      colors: [...nitroColors],
      spec: {...currentSpec, colors: [...currentSpec.colors], moodTags: [...currentSpec.moodTags], nitroColors: [...currentSpec.nitroColors]},
      prompt: currentPrompt
    };
    const prev = historyStack[historyIndex];
    if (prev && prev.pfpId === snap.pfpId && prev.bannerId === snap.bannerId && prev.colors[0] === snap.colors[0] && prev.colors[1] === snap.colors[1]) {
      return;
    }
    historyStack = historyStack.slice(0, historyIndex + 1);
    historyStack.push(snap);
    if (historyStack.length > MAX_HISTORY) {
      historyStack.shift();
    }
    historyIndex = historyStack.length - 1;
    updateHistoryControls();
  }

  function updateHistoryControls() {
    $('#builder-undo').disabled = historyIndex <= 0;
    $('#builder-redo').disabled = historyIndex < 0 || historyIndex >= historyStack.length - 1;
    $('#builder-history-label').textContent = historyStack.length ? `${historyIndex + 1} / ${historyStack.length}` : '0 / 0';
  }

  function applyNitroColors(primary, accent) {
    const p1 = normalizeHex(primary, '#1A0B0E');
    const p2 = normalizeHex(accent, '#D92638');
    nitroColors = [p1, p2];

    const card = $('#builder-discord-card');
    const bar = $('#builder-gradient-bar');
    for (const el of [card, bar]) {
      el.style.setProperty('--nitro-primary', p1);
      el.style.setProperty('--nitro-accent', p2);
    }
    $('#builder-primary-swatch').style.setProperty('--swatch', p1);
    $('#builder-accent-swatch').style.setProperty('--swatch', p2);
    $('#builder-primary-hex').textContent = p1;
    $('#builder-accent-hex').textContent = p2;
    $('#builder-primary-picker').value = p1.toLowerCase();
    $('#builder-accent-picker').value = p2.toLowerCase();
    $('#builder-card-chips').innerHTML = `<span class="dc-chip"><i style="background:${p1}"></i>${p1}</span><span class="dc-chip"><i style="background:${p2}"></i>${p2}</span>`;
    promptBar.setAccentColor(p2);
  }

  function updateLockControls() {
    const syncBtn = (btn, locked, label) => {
      btn.classList.toggle('is-locked', locked);
      btn.setAttribute('aria-pressed', String(locked));
      btn.innerHTML = `${icon(locked ? 'lock' : 'lock-open')}<span>${locked ? `${label} Locked` : `Lock ${label}`}</span>`;
    };
    syncBtn($('#builder-lock-pfp'), lockPfp, 'PFP');
    syncBtn($('#builder-lock-banner'), lockBanner, 'Banner');
    syncBtn($('#builder-lock-colors'), lockColors, 'Colors');
    $('#builder-roll-pfp').disabled = lockPfp;
    $('#builder-roll-banner').disabled = lockBanner;
    $('#builder-clear-colors').hidden = selectedColors.length === 0;
    for (const [color, btn] of swatchButtons) {
      const active = selectedColors.includes(color);
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  }

  function updateSaveButton() {
    const key = comboKey();
    const saved = Boolean(key && isComboSaved?.(key));
    const btn = $('#builder-save-combo');
    btn.classList.toggle('is-saved', saved);
    btn.setAttribute('aria-pressed', String(saved));
    $('span', btn).textContent = saved ? 'Combo Saved' : 'Save Combo';
  }

  function updateHarmonyBadge() {
    const score = currentHarmony?.total || 0;
    $('#builder-harmony-score').textContent = `${score}% Match`;
    const pill = $('#builder-harmony-pill');
    pill.dataset.tier = score >= 88 ? 'high' : score >= 74 ? 'mid' : 'wild';
  }

  function renderIntentChips() {
    const host = $('#builder-intent-chips');
    host.replaceChildren();
    const chips = [];
    if (currentSpec.style && currentSpec.style !== 'any') {
      chips.push({label: currentSpec.style === 'real' ? 'Real / IRL' : titleCase(currentSpec.style), remove: () => { currentSpec.style = 'any'; styleFilter = 'any'; promptBar.setStyle('any'); renderIntentChips(); }});
    }
    if (currentSpec.animated === 'yes') {
      chips.push({label: 'Animated GIF', remove: () => { currentSpec.animated = 'any'; if (styleFilter === 'animated') { styleFilter = 'any'; promptBar.setStyle('any'); } renderIntentChips(); }});
    } else if (currentSpec.animated === 'no') {
      chips.push({label: 'Static only', remove: () => { currentSpec.animated = 'any'; renderIntentChips(); }});
    }
    for (const color of currentSpec.colors || []) {
      chips.push({label: titleCase(color), swatch: PROFILE_SWATCHES[color], remove: () => { currentSpec.colors = currentSpec.colors.filter(c => c !== color); renderIntentChips(); }});
    }
    for (const tag of (currentSpec.moodTags || []).slice(0, 6)) {
      chips.push({label: niceTag(tag), remove: () => { currentSpec.moodTags = currentSpec.moodTags.filter(t => t !== tag); renderIntentChips(); }});
    }
    host.hidden = chips.length === 0;
    for (const chip of chips) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'active-filter builder-intent-chip';
      btn.innerHTML = `${chip.swatch ? `<span class="swatch" style="--swatch:${chip.swatch}"></span>` : ''}${escapeHTML(chip.label)} ${icon('x')}`;
      btn.title = `Remove ${chip.label}`;
      btn.addEventListener('click', () => {
        chip.remove();
        if (poolsReady) rollCombo({mode: 'unlocked'});
      });
      host.append(btn);
    }
  }

  function renderRunnerUps() {
    const pfpStrip = $('#builder-alt-pfps');
    const bannerStrip = $('#builder-alt-banners');
    pfpStrip.replaceChildren();
    bannerStrip.replaceChildren();

    for (const entry of altPfps) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'builder-pick-thumb builder-pick-pfp';
      btn.title = `Swap PFP to ${entry.item.name} (${entry.harmony}% match)`;
      const img = document.createElement('img');
      img.alt = entry.item.name;
      img.decoding = 'async';
      img.src = mediaUrl(entry.item.thumb || entry.item.image);
      const badge = document.createElement('span');
      badge.className = 'builder-pick-score';
      badge.textContent = `${entry.harmony}%`;
      btn.append(img, badge);
      btn.addEventListener('click', () => swapPfp(entry.item));
      pfpStrip.append(btn);
    }

    for (const entry of altBanners) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'builder-pick-thumb builder-pick-banner';
      btn.title = `Swap Banner to ${entry.item.name} (${entry.harmony}% match)`;
      const img = document.createElement('img');
      img.alt = entry.item.name;
      img.decoding = 'async';
      img.src = mediaUrl(entry.item.thumb || entry.item.image);
      const badge = document.createElement('span');
      badge.className = 'builder-pick-score';
      badge.textContent = `${entry.harmony}%`;
      btn.append(img, badge);
      btn.addEventListener('click', () => swapBanner(entry.item));
      bannerStrip.append(btn);
    }
  }

  function refreshRunnerUps() {
    if (!poolsReady || !currentPfp || !currentBanner) return;
    const lockedColorFilter = lockColors || selectedColors.length ? selectedColors : [];
    altPfps = rankPartners(pfpPool, currentBanner, currentSpec, effort, lockedColorFilter, new Set([currentPfp.id])).slice(0, 5).map(e => ({
      item: e.item,
      harmony: scoreHarmony(e.item, currentBanner, currentSpec, effort).total
    }));
    altBanners = rankPartners(bannerPool, currentPfp, currentSpec, effort, lockedColorFilter, new Set([currentBanner.id])).slice(0, 5).map(e => ({
      item: e.item,
      harmony: scoreHarmony(currentPfp, e.item, currentSpec, effort).total
    }));
    renderRunnerUps();
  }

  function renderStage({animatePfp = true, animateBanner = true, immediate = false} = {}) {
    if (!currentPfp || !currentBanner) return;

    const pfpChanged = currentPfp.id !== lastRenderedPfpId;
    const bannerChanged = currentBanner.id !== lastRenderedBannerId;
    const shouldAnimatePfp = animatePfp && pfpChanged && !lockPfp;
    const shouldAnimateBanner = animateBanner && bannerChanged && !lockBanner;

    // Load PFP through RefineFrame (supports animated GIF seamlessly once complete)
    if (pfpChanged || immediate) {
      lastRenderedPfpId = currentPfp.id;
      pfpRefine.loadImage(mediaUrl(currentPfp.image), {
        alt: `${currentPfp.name} avatar`,
        tintHex: currentPfp.hex || nitroColors[1],
        animateReveal: shouldAnimatePfp,
        immediate: immediate || !shouldAnimatePfp
      });
    }

    // Load Banner through RefineFrame (keeps locked banner crisp while rolling PFP!)
    const bannerBox = $('#builder-banner-box');
    bannerBox.classList.add('has-image');
    if (bannerChanged || immediate) {
      lastRenderedBannerId = currentBanner.id;
      bannerRefine.loadImage(mediaUrl(currentBanner.image), {
        alt: `${currentBanner.name} banner`,
        tintHex: currentBanner.hex || nitroColors[1],
        animateReveal: shouldAnimateBanner,
        immediate: immediate || !shouldAnimateBanner
      });
    }

    // Slot mini previews
    const pfpMini = $('#builder-pfp-mini');
    pfpMini.alt = currentPfp.name;
    pfpMini.src = mediaUrl(currentPfp.thumb || currentPfp.image);
    $('#builder-pfp-name').textContent = currentPfp.name;

    const bannerMini = $('#builder-banner-mini');
    bannerMini.alt = currentBanner.name;
    bannerMini.src = mediaUrl(currentBanner.thumb || currentBanner.image);
    $('#builder-banner-name').textContent = currentBanner.name;

    // Discord Card identity, badges, about
    const styleLabel = currentPfp.style === 'real' ? 'IRL' : titleCase(currentPfp.style);
    $('#builder-card-name').textContent = currentPrompt ? titleCase(currentPrompt.slice(0, 26)) : 'Scarlet Studio';
    $('#builder-card-handle').textContent = `@scarletpic · ${currentPfp.color || 'custom'} × ${currentBanner.color || 'custom'}`;

    const badges = ['<span class="dc-badge kit">Studio</span>'];
    badges.push(`<span class="dc-badge">${escapeHTML(styleLabel)}</span>`);
    if (currentPfp.animated || currentBanner.animated) badges.push('<span class="dc-badge anim">GIF</span>');
    $('#builder-card-badges').innerHTML = badges.join('');

    const sharedTags = currentPfp.meaningfulTags.filter(t => currentBanner.tagSet.has(t));
    const displayTags = [...new Set([...sharedTags, ...(currentSpec.moodTags || []), ...currentPfp.meaningfulTags.slice(0, 3)])].slice(0, 4).map(niceTag);
    $('#builder-card-about').textContent = displayTags.length
      ? `${displayTags.join(' · ')} — composed live in ScarletPic Profile Builder.`
      : 'Custom PFP, banner & Nitro theme composed in ScarletPic Studio.';

    // Clickable source credits
    const creditsEl = $('#builder-credits');
    creditsEl.replaceChildren();
    const pfpCredit = document.createElement('button');
    pfpCredit.type = 'button';
    pfpCredit.className = 'builder-credit-link';
    pfpCredit.innerHTML = `PFP: <strong>${escapeHTML(currentPfp.name)}</strong>`;
    pfpCredit.addEventListener('click', () => onOpenPfpSource?.(currentPfp.raw));

    const sep = document.createElement('span');
    sep.className = 'builder-credit-sep';
    sep.textContent = '·';

    const bannerCredit = document.createElement('button');
    bannerCredit.type = 'button';
    bannerCredit.className = 'builder-credit-link';
    bannerCredit.innerHTML = `Banner: <strong>${escapeHTML(currentBanner.name)}</strong>`;
    bannerCredit.addEventListener('click', () => onOpenBannerSource?.(currentBanner.raw));

    creditsEl.append(pfpCredit, sep, bannerCredit);

    // Download button labels (PNG vs GIF)
    $('#builder-download-pfp').innerHTML = `${icon('download')} PFP <span class="dl-ext">${currentPfp.animated ? 'GIF' : 'PNG'}</span>`;
    $('#builder-download-banner').innerHTML = `${icon('download')} Banner <span class="dl-ext">${currentBanner.animated ? 'GIF' : 'PNG'}</span>`;

    updateHarmonyBadge();
    updateLockControls();
    updateSaveButton();
    renderRunnerUps();
  }

  function rememberRecent(pfp, banner) {
    if (pfp) {
      recentPfpIds.push(pfp.id);
      if (recentPfpIds.length > 14) recentPfpIds.shift();
    }
    if (banner) {
      recentBannerIds.push(banner.id);
      if (recentBannerIds.length > 14) recentBannerIds.shift();
    }
  }

  function rollCombo({mode = 'unlocked', wildcard = false, preferredNitro = null} = {}) {
    syncPools();
    if (!poolsReady) return;

    const effectiveSpec = wildcard
      ? {
          style: styleFilter === 'animated' ? 'any' : styleFilter,
          colors: selectedColors.length ? [...selectedColors] : [],
          moodTags: [],
          animated: styleFilter === 'animated' ? 'yes' : 'any',
          nitroColors: currentSpec.nitroColors
        }
      : currentSpec;

    if (wildcard) {
      currentSpec = effectiveSpec;
      renderIntentChips();
    }

    const useLockedPfp = mode === 'banner' ? currentPfp : (mode === 'pfp' ? null : (lockPfp ? currentPfp : null));
    const useLockedBanner = mode === 'pfp' ? currentBanner : (mode === 'banner' ? null : (lockBanner ? currentBanner : null));
    const lockedColorFilter = selectedColors.length ? selectedColors : [];

    const avoidP = new Set(recentPfpIds);
    const avoidB = new Set(recentBannerIds);
    if (currentPfp) avoidP.add(currentPfp.id);
    if (currentBanner) avoidB.add(currentBanner.id);

    const picked = pickHarmonizedPair({
      pfps: pfpPool,
      banners: bannerPool,
      spec: effectiveSpec,
      effort: wildcard ? 'wild' : effort,
      lockedPfp: useLockedPfp,
      lockedBanner: useLockedBanner,
      lockedColors: lockedColorFilter,
      avoidPfpIds: avoidP,
      avoidBannerIds: avoidB
    });

    if (!picked) return;
    currentPfp = picked.pfp;
    currentBanner = picked.banner;
    currentHarmony = picked.harmony;
    altPfps = picked.altPfps;
    altBanners = picked.altBanners;
    rememberRecent(currentPfp, currentBanner);

    if (!lockColors) {
      const nextNitro = extractComboNitroColors(currentPfp, currentBanner, preferredNitro);
      applyNitroColors(nextNitro[0], nextNitro[1]);
    }

    renderStage({animatePfp: !lockPfp, animateBanner: !lockBanner});
    pushHistory();
    promptBar.pulse(0.42);
  }

  function swapPfp(nextPfp) {
    if (!nextPfp) return;
    currentPfp = nextPfp;
    currentHarmony = scoreHarmony(currentPfp, currentBanner, currentSpec, effort);
    if (!lockColors) {
      const nextNitro = extractComboNitroColors(currentPfp, currentBanner);
      applyNitroColors(nextNitro[0], nextNitro[1]);
    }
    refreshRunnerUps();
    renderStage({animatePfp: true, animateBanner: false});
    pushHistory();
    promptBar.pulse(0.28);
  }

  function swapBanner(nextBanner) {
    if (!nextBanner) return;
    currentBanner = nextBanner;
    currentHarmony = scoreHarmony(currentPfp, currentBanner, currentSpec, effort);
    if (!lockColors) {
      const nextNitro = extractComboNitroColors(currentPfp, currentBanner);
      applyNitroColors(nextNitro[0], nextNitro[1]);
    }
    refreshRunnerUps();
    renderStage({animatePfp: false, animateBanner: true});
    pushHistory();
    promptBar.pulse(0.28);
  }

  function toggleColorBucket(color) {
    if (selectedColors.includes(color)) {
      selectedColors = selectedColors.filter(c => c !== color);
    } else {
      selectedColors = selectedColors.length >= 2 ? [selectedColors[1], color] : [...selectedColors, color];
    }
    updateLockControls();
    if (poolsReady) rollCombo({mode: 'unlocked'});
  }

  async function handleComposePrompt(promptText, styleChoice, effortChoice) {
    syncPools();
    if (!poolsReady) {
      toast('Loading ScarletPic pools...');
      return;
    }
    currentPrompt = promptText.slice(0, 300);
    styleFilter = styleChoice || styleFilter;
    effort = effortChoice || effort;

    if (composeAbort) composeAbort.abort();
    const controller = new AbortController();
    composeAbort = controller;
    promptBar.setBusy(true);
    if (!lockBanner) bannerRefine.startMatchingPulse('Matching palette…');
    if (!lockPfp) pfpRefine.startMatchingPulse('Matching palette…');

    const localFallback = parsePromptLocally(currentPrompt, styleFilter);
    let finalSpec = localFallback;

    try {
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const response = await fetch('/api/compose', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({prompt: currentPrompt, style: styleFilter, effort}),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      if (response.ok) {
        const data = await response.json();
        finalSpec = sanitizeClientSpec(data, localFallback);
      }
    } catch (err) {
      if (err?.name === 'AbortError' && composeAbort !== controller) return;
      // Seamless local bilingual FR/EN fallback when Pages Function isn't running
      finalSpec = localFallback;
    } finally {
      if (composeAbort === controller) {
        composeAbort = null;
        promptBar.setBusy(false);
      }
    }

    // Apply explicit UI style override if user selected one in the pill
    if (styleFilter === 'animated') finalSpec.animated = 'yes';
    else if (styleFilter !== 'any' && finalSpec.style === 'any') finalSpec.style = styleFilter;

    currentSpec = finalSpec;
    if (!lockColors && finalSpec.colors?.length) {
      selectedColors = finalSpec.colors.slice(0, 2);
    }
    renderIntentChips();
    updateLockControls();
    rollCombo({mode: 'unlocked', preferredNitro: lockColors ? null : finalSpec.nitroColors});
  }

  function restoreHistory(nextIndex) {
    if (nextIndex < 0 || nextIndex >= historyStack.length) return;
    syncPools();
    const snap = historyStack[nextIndex];
    const p = pfpById.get(snap.pfpId);
    const b = bannerById.get(snap.bannerId);
    if (!p || !b) return;
    historyIndex = nextIndex;
    currentPfp = p;
    currentBanner = b;
    currentPrompt = snap.prompt || '';
    currentSpec = {...snap.spec};
    currentHarmony = scoreHarmony(currentPfp, currentBanner, currentSpec, effort);
    applyNitroColors(snap.colors[0], snap.colors[1]);
    renderIntentChips();
    refreshRunnerUps();
    renderStage();
    updateHistoryControls();
  }

  async function runDownload(button, fn) {
    const original = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `${icon('download')} Preparing...`;
    try {
      await fn();
    } catch (err) {
      toast(err?.message || 'Could not download asset');
    } finally {
      button.disabled = false;
      button.innerHTML = original;
    }
  }

  // Wire controls
  $('#builder-lock-pfp').addEventListener('click', () => {
    lockPfp = !lockPfp;
    updateLockControls();
  });
  $('#builder-lock-banner').addEventListener('click', () => {
    lockBanner = !lockBanner;
    updateLockControls();
  });
  $('#builder-lock-colors').addEventListener('click', () => {
    lockColors = !lockColors;
    updateLockControls();
  });
  $('#builder-clear-colors').addEventListener('click', () => {
    selectedColors = [];
    currentSpec.colors = [];
    renderIntentChips();
    updateLockControls();
    if (poolsReady) rollCombo({mode: 'unlocked'});
  });

  $('#builder-roll-pfp').addEventListener('click', () => rollCombo({mode: 'pfp'}));
  $('#builder-roll-banner').addEventListener('click', () => rollCombo({mode: 'banner'}));
  $('#builder-randomize').addEventListener('click', () => rollCombo({mode: 'unlocked', wildcard: true}));
  $('#builder-undo').addEventListener('click', () => restoreHistory(historyIndex - 1));
  $('#builder-redo').addEventListener('click', () => restoreHistory(historyIndex + 1));

  $('#builder-primary-picker').addEventListener('input', event => {
    applyNitroColors(event.target.value, nitroColors[1]);
  });
  $('#builder-accent-picker').addEventListener('input', event => {
    applyNitroColors(nitroColors[0], event.target.value);
  });
  $('#builder-swap-colors').addEventListener('click', () => {
    applyNitroColors(nitroColors[1], nitroColors[0]);
    toast('Swapped Primary & Accent');
  });
  $('#builder-auto-colors').addEventListener('click', () => {
    if (!currentPfp || !currentBanner) return;
    const auto = extractComboNitroColors(currentPfp, currentBanner);
    applyNitroColors(auto[0], auto[1]);
    toast(`Auto-extracted Nitro theme: ${auto[0]}, ${auto[1]}`);
  });
  $('#builder-copy-hexes').addEventListener('click', async () => {
    const text = `${nitroColors[0]}, ${nitroColors[1]}`;
    try {
      await navigator.clipboard.writeText(text);
      toast(`Copied Nitro colors: ${text}`);
    } catch {
      toast(`Nitro colors: ${text}`);
    }
  });

  $('#builder-download-kit').addEventListener('click', event => {
    if (!currentPfp || !currentBanner) return;
    const pfp = currentPfp, banner = currentBanner;
    runDownload(event.currentTarget, async () => {
      const f1 = await downloadMediaAsset(pfp.image, `ScarletPic-studio-${pfp.id}-pfp`, {format: 'png'});
      await new Promise(resolve => setTimeout(resolve, 280));
      const f2 = await downloadMediaAsset(banner.image, `ScarletPic-studio-${banner.id}-banner`, {format: 'png'});
      toast(`Downloaded Studio Kit (${f1} + ${f2})`);
    });
  });

  $('#builder-download-pfp').addEventListener('click', event => {
    if (!currentPfp) return;
    const pfp = currentPfp;
    runDownload(event.currentTarget, async () => {
      const fmt = await downloadMediaAsset(pfp.image, `ScarletPic-studio-${pfp.id}-pfp`, {format: 'png'});
      toast(`Downloaded PFP (${fmt})`);
    });
  });

  $('#builder-download-banner').addEventListener('click', event => {
    if (!currentBanner) return;
    const banner = currentBanner;
    runDownload(event.currentTarget, async () => {
      const fmt = await downloadMediaAsset(banner.image, `ScarletPic-studio-${banner.id}-banner`, {format: 'png'});
      toast(`Downloaded Banner (${fmt})`);
    });
  });

  $('#builder-save-combo').addEventListener('click', () => {
    const payload = currentComboPayload();
    if (!payload) return;
    onToggleSaveCombo?.(payload);
    updateSaveButton();
  });

  function ensureInitialized() {
    syncPools();
    if (!poolsReady) return;
    if (!currentPfp || !currentBanner) {
      rollCombo({mode: 'unlocked'});
    } else {
      renderStage();
    }
  }

  function openWithLockedPfp(rawPfp) {
    syncPools();
    if (!poolsReady || !rawPfp) return;
    const prepared = pfpById.get(rawPfp.id) || prepareBuilderPfp(rawPfp);
    currentPfp = prepared;
    lockPfp = true;
    lockBanner = false;
    selectedColors = [];
    currentSpec = {style: 'any', colors: [], moodTags: [], animated: 'any', nitroColors: currentSpec.nitroColors};
    renderIntentChips();
    rollCombo({mode: 'banner'});
    toast(`Locked PFP "${prepared.name}" — rolling matching banners`);
  }

  function openWithLockedBanner(rawBanner) {
    syncPools();
    if (!poolsReady || !rawBanner) return;
    const prepared = bannerById.get(rawBanner.id) || prepareBuilderBanner(rawBanner);
    currentBanner = prepared;
    lockBanner = true;
    lockPfp = false;
    selectedColors = [];
    currentSpec = {style: 'any', colors: [], moodTags: [], animated: 'any', nitroColors: currentSpec.nitroColors};
    renderIntentChips();
    rollCombo({mode: 'pfp'});
    toast(`Locked Banner "${prepared.name}" — rolling matching PFPs`);
  }

  function loadSavedCombo(combo) {
    syncPools();
    if (!poolsReady || !combo) return;
    const p = pfpById.get(combo.pfpId) || (combo.pfpSrc ? prepareBuilderPfp({id: combo.pfpId, name: combo.pfpId, image: combo.pfpSrc, thumb: combo.pfpThumb, color: 'gray', hex: combo.colors?.[0]}) : null);
    const b = bannerById.get(combo.bannerId) || (combo.bannerSrc ? prepareBuilderBanner({id: combo.bannerId, name: combo.bannerId, image: combo.bannerSrc, thumb: combo.bannerThumb, color: 'gray', hex: combo.colors?.[1]}) : null);
    if (!p || !b) return;
    currentPfp = p;
    currentBanner = b;
    currentPrompt = combo.prompt || '';
    promptBar.setValue(currentPrompt);
    lockPfp = false;
    lockBanner = false;
    currentHarmony = scoreHarmony(currentPfp, currentBanner, currentSpec, effort);
    if (Array.isArray(combo.colors) && combo.colors.length === 2) {
      applyNitroColors(combo.colors[0], combo.colors[1]);
    }
    refreshRunnerUps();
    renderStage();
    pushHistory();
  }

  return {
    syncPools,
    ensureInitialized,
    rollCombo,
    randomize: () => rollCombo({mode: 'unlocked', wildcard: true}),
    undo: () => restoreHistory(historyIndex - 1),
    redo: () => restoreHistory(historyIndex + 1),
    openWithLockedPfp,
    openWithLockedBanner,
    loadSavedCombo,
    syncSaveState: updateSaveButton,
    getPromptBar: () => promptBar,
    getRefineFrames: () => ({pfp: pfpRefine, banner: bannerRefine}),
    getCurrentState: () => ({pfp: currentPfp, banner: currentBanner, harmony: currentHarmony, nitroColors, lockPfp, lockBanner, lockColors, effort})
  };
}
