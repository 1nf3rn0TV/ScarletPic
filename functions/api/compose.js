// Private server-side Cloudflare Pages Function: POST /api/compose
// Translates bilingual FR/EN profile prompts into sanitized ScarletPic Builder specs via Workers AI.

export const VALID_COLORS = Object.freeze([
  'black', 'blue', 'brown', 'cyan', 'gray', 'green',
  'orange', 'pink', 'purple', 'red', 'white', 'yellow'
]);

export const VALID_STYLES = Object.freeze(['anime', 'real', 'art', 'any']);
export const VALID_ANIMATED = Object.freeze(['any', 'yes', 'no']);

const COLOR_SET = new Set(VALID_COLORS);
const STYLE_SET = new Set(VALID_STYLES);
const ANIMATED_SET = new Set(VALID_ANIMATED);
const BANNED_RE = /tiktok|imqualtz|source-credit|viewer-source/i;

const MAX_PROMPT_LENGTH = 300;
const MAX_BODY_BYTES = 4096;
const AI_TIMEOUT_MS = 4500;

const RESPONSE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff'
};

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
  ['black', ['black', 'noir', 'noire', 'noirs', 'noires', 'sombre', 'sombres', 'dark', 'goth', 'gothique', 'amoled', 'obsidian', 'ombre', 'shadow', 'nuit', 'night', 'midnight', 'minuit', 'abyss', 'noir-et-blanc']],
  ['pink', ['pink', 'rose', 'roses', 'pastel', 'sakura', 'cerisier', 'kawaii', 'blush', 'magenta', 'fuchsia', 'bubblegum', 'coquette', 'girly']],
  ['purple', ['purple', 'violet', 'violette', 'violets', 'pourpre', 'lavande', 'lavender', 'amethyst', 'indigo', 'lilas', 'lilac', 'plum']],
  ['blue', ['blue', 'bleu', 'bleue', 'bleus', 'azur', 'azure', 'saphir', 'sapphire', 'ocean', 'mer', 'sea', 'ciel', 'sky', 'glace', 'ice', 'navy', 'marine', 'cobalt', 'midnight_blue']],
  ['cyan', ['cyan', 'turquoise', 'aqua', 'teal', 'menthe', 'mint', 'neon', 'cyber', 'cyberpunk', 'electric', 'electrique', 'holographic', 'holo']],
  ['green', ['green', 'vert', 'verte', 'verts', 'emeraude', 'emerald', 'foret', 'forest', 'nature', 'plante', 'plant', 'matcha', 'olive', 'jade', 'toxic', 'sage']],
  ['yellow', ['yellow', 'jaune', 'jaunes', 'gold', 'golden', 'dore', 'doree', 'soleil', 'sun', 'sunny', 'citron', 'lemon', 'miel', 'honey', 'amber', 'ambre']],
  ['orange', ['orange', 'sunset', 'coucher', 'feu', 'fire', 'flamme', 'flame', 'automne', 'autumn', 'fall', 'peche', 'peach', 'corail', 'coral', 'halloween', 'pumpkin']],
  ['brown', ['brown', 'marron', 'brun', 'brune', 'cafe', 'coffee', 'chocolat', 'chocolate', 'beige', 'creme', 'cream', 'caramel', 'bois', 'wood', 'cozy', 'chaleureux', 'vintage', 'sepia']],
  ['white', ['white', 'blanc', 'blanche', 'blancs', 'neige', 'snow', 'pur', 'pure', 'clean', 'propre', 'ange', 'angel', 'lumiere', 'light', 'bright', 'clair', 'claire', 'minimal', 'minimaliste', 'nuage', 'cloud']],
  ['gray', ['gray', 'grey', 'gris', 'grise', 'argent', 'silver', 'monochrome', 'mono', 'bw', 'b&w', 'greyscale', 'grayscale', 'smoke', 'fumee', 'ash', 'metallic']]
];

const STYLE_KEYWORDS = {
  real: ['irl', 'real', 'reel', 'reelle', 'vrai', 'vraie', 'photo', 'photography', 'photographie', 'realistic', 'photorealistic', 'realiste', 'humain', 'human', 'selfie', 'portrait', 'model', 'modele', 'celebrity', 'celeb', 'football', 'f1', 'women', 'men', 'femme', 'homme'],
  anime: ['anime', 'manga', 'weeb', 'otaku', '2d', 'waifu', 'husbando', 'chibi', 'shonen', 'seinen', 'genshin', 'naruto', 'jjk', 'chainsaw', 'evangelion', 'vtuber', 'cartoon', 'dessin', 'illustration'],
  art: ['art', '3d', 'abstract', 'abstrait', 'landscape', 'paysage', 'scenery', 'pixel', 'pixel_art', 'game', 'gaming', 'jeu', 'animal', 'animaux', 'car', 'voiture', 'architecture']
};

const ANIMATED_YES = ['animated', 'animee', 'animees', 'gif', 'gifs', 'mouvant', 'moving', 'loop', 'boucle', 'motion', 'dynamic', 'dynamique'];
const ANIMATED_NO = ['static', 'statique', 'fixe', 'still', 'non_animated', 'png'];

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
  [['casque', 'headphones', 'music', 'musique', 'lofi'], ['headphones', 'music']],
  [['yeux', 'eyes'], ['looking_at_viewer']]
];

function stripAccents(text) {
  return String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normalizeHex(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const short = /^#?([0-9a-f]{3})$/i.exec(trimmed);
  if (short) return `#${short[1].split('').map(c => c + c).join('').toUpperCase()}`;
  const full = /^#?([0-9a-f]{6})$/i.exec(trimmed);
  if (full) return `#${full[1].toUpperCase()}`;
  return '';
}

function deriveNitroColors(colors, moodTags) {
  const tags = new Set(moodTags || []);
  const isDark = colors.includes('black') || tags.has('dark') || tags.has('night') || tags.has('vampire') || tags.has('goth');
  const isPastel = tags.has('pastel') || tags.has('cute') || tags.has('cherry_blossoms');
  const first = colors[0] || '';
  const second = colors[1] || '';

  if (first && second && COLOR_NITRO_DEFAULTS[first] && COLOR_NITRO_DEFAULTS[second]) {
    const p1 = isDark && first === 'black' ? '#121117' : COLOR_NITRO_DEFAULTS[first][0];
    const p2 = COLOR_NITRO_DEFAULTS[second][1];
    return [p1, p2];
  }
  if (first && COLOR_NITRO_DEFAULTS[first]) {
    const [p1, p2] = COLOR_NITRO_DEFAULTS[first];
    if (isPastel && first === 'pink') return ['#2E1A2B', '#F29CC6'];
    if (isDark && first === 'red') return ['#1A0B0E', '#D92638'];
    return [p1, p2];
  }
  if (isPastel) return ['#2B1B2E', '#E89AC7'];
  if (isDark) return ['#121117', '#8C1D24'];
  return ['#1A0F14', '#D92638'];
}

export function parsePromptFallback(prompt, styleHint = 'any') {
  const cleaned = stripAccents(String(prompt || '').slice(0, MAX_PROMPT_LENGTH)).toLowerCase();
  const rawTokens = cleaned.replace(/[^a-z0-9#&_/\-\s]+/g, ' ').split(/\s+/).filter(Boolean);
  const tokenSet = new Set(rawTokens.map(t => t.replace(/^[/@#]+/, '')));

  // Handle explicit slash commands or multi-word phrases
  const colors = [];
  for (const [bucket, words] of COLOR_KEYWORDS) {
    if (words.some(w => tokenSet.has(w) || (w.length >= 4 && cleaned.includes(w)))) {
      if (!colors.includes(bucket)) colors.push(bucket);
    }
    if (colors.length >= 3) break;
  }

  let style = STYLE_SET.has(styleHint) ? styleHint : 'any';
  if (STYLE_KEYWORDS.real.some(w => tokenSet.has(w))) style = 'real';
  else if (STYLE_KEYWORDS.anime.some(w => tokenSet.has(w))) style = 'anime';
  else if (STYLE_KEYWORDS.art.some(w => tokenSet.has(w)) && style === 'any') style = 'art';

  let animated = 'any';
  if (ANIMATED_YES.some(w => tokenSet.has(w))) animated = 'yes';
  else if (ANIMATED_NO.some(w => tokenSet.has(w))) animated = 'no';

  const moodTags = [];
  const pushTag = tag => {
    const norm = String(tag || '').trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_-]/g, '').slice(0, 32);
    if (!norm || BANNED_RE.test(norm) || moodTags.includes(norm)) return;
    moodTags.push(norm);
  };

  for (const [triggers, mapped] of MOOD_SYNONYMS) {
    if (triggers.some(w => tokenSet.has(w) || (w.length >= 5 && cleaned.includes(w)))) {
      for (const tag of mapped) pushTag(tag);
    }
  }

  // Keep useful English alphanumeric prompt words not already mapped as stop words
  const stopWords = new Set([
    'a', 'an', 'the', 'and', 'or', 'of', 'for', 'with', 'in', 'on', 'to', 'my', 'me', 'profile', 'discord', 'pfp', 'banner', 'theme', 'vibe', 'style',
    'un', 'une', 'des', 'le', 'la', 'les', 'de', 'du', 'et', 'ou', 'avec', 'pour', 'sur', 'mon', 'ma', 'mes', 'profil', 'banniere', 'fond', 'tres', 'plus', 'qui', 'est', 'dans'
  ]);
  for (const tok of tokenSet) {
    if (moodTags.length >= 8) break;
    if (tok.length < 3 || tok.startsWith('#') || stopWords.has(tok) || COLOR_SET.has(tok)) continue;
    if (STYLE_KEYWORDS.anime.includes(tok) || STYLE_KEYWORDS.real.includes(tok) || ANIMATED_YES.includes(tok) || ANIMATED_NO.includes(tok)) continue;
    pushTag(tok);
  }

  // Respect explicit hex codes written in prompt
  const hexes = [...String(prompt || '').matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)]
    .map(m => normalizeHex(m[0]))
    .filter(Boolean);
  const derived = deriveNitroColors(colors, moodTags);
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

export function sanitizeComposeSpec(raw, fallback) {
  const fb = fallback || {
    style: 'any',
    colors: [],
    moodTags: [],
    animated: 'any',
    nitroColors: ['#1A0F14', '#D92638']
  };
  const obj = raw && typeof raw === 'object' ? raw : {};

  const rawStyle = typeof obj.style === 'string' ? obj.style.trim().toLowerCase() : '';
  const style = STYLE_SET.has(rawStyle) ? rawStyle : fb.style;

  const colors = [];
  if (Array.isArray(obj.colors)) {
    for (const c of obj.colors) {
      if (typeof c !== 'string') continue;
      const bucket = c.trim().toLowerCase();
      if (COLOR_SET.has(bucket) && !colors.includes(bucket)) colors.push(bucket);
      if (colors.length >= 3) break;
    }
  }
  if (!colors.length && fb.colors.length) colors.push(...fb.colors.slice(0, 3));

  const moodTags = [];
  if (Array.isArray(obj.moodTags)) {
    for (const t of obj.moodTags) {
      if (typeof t !== 'string') continue;
      const tag = stripAccents(t).trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_-]/g, '').slice(0, 32);
      if (!tag || BANNED_RE.test(tag) || moodTags.includes(tag)) continue;
      moodTags.push(tag);
      if (moodTags.length >= 8) break;
    }
  }
  if (!moodTags.length && fb.moodTags.length) moodTags.push(...fb.moodTags.slice(0, 8));

  const rawAnim = typeof obj.animated === 'string' ? obj.animated.trim().toLowerCase() : '';
  const animated = ANIMATED_SET.has(rawAnim) ? rawAnim : fb.animated;

  let nitroColors = [];
  if (Array.isArray(obj.nitroColors)) {
    for (const hex of obj.nitroColors) {
      const norm = normalizeHex(hex);
      if (norm) nitroColors.push(norm);
      if (nitroColors.length >= 2) break;
    }
  }
  if (nitroColors.length < 2) {
    const derived = deriveNitroColors(colors, moodTags);
    nitroColors = nitroColors.length === 1
      ? [nitroColors[0], derived[1] === nitroColors[0] ? derived[0] : derived[1]]
      : (fb.nitroColors?.length === 2 ? fb.nitroColors : derived);
  }

  return {style, colors, moodTags, animated, nitroColors};
}

function extractJsonObject(result) {
  if (!result) return null;
  const payload = result.response !== undefined ? result.response : result;
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) return payload;
  if (typeof payload !== 'string') return null;
  const trimmed = payload.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function runWithTimeout(promise, ms) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), ms);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function readBoundedJson(request) {
  const lenHeader = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(lenHeader) && lenHeader > MAX_BODY_BYTES) return null;
  const reader = request.body?.getReader?.();
  if (!reader) {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) return null;
    return JSON.parse(text);
  }
  const chunks = [];
  let total = 0;
  while (true) {
    const {done, value} = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      try { await reader.cancel(); } catch {}
      return null;
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(merged));
}

const SYSTEM_PROMPT = [
  'You translate French or English Discord profile prompts into strict JSON for an avatar and banner matcher.',
  'Return ONLY a JSON object with exact keys: style, colors, moodTags, animated, nitroColors.',
  'style: one of "anime", "real", "art", "any". Use "real" for IRL/photo/realistic prompts, "anime" for anime/manga/2D prompts, "art" for 3D/landscape/animals/gaming/abstract, otherwise "any".',
  'colors: 0 to 3 strings ONLY from ["black","blue","brown","cyan","gray","green","orange","pink","purple","red","white","yellow"].',
  'moodTags: 1 to 6 short lowercase English snake_case visual tags (e.g. "vampire", "dark", "blood", "1girl", "1boy", "cat", "cyberpunk", "monochrome", "pastel", "flower").',
  'animated: "yes" if user wants GIF/animated, "no" if user wants static/still, otherwise "any".',
  'nitroColors: exactly 2 harmonious uppercase #RRGGBB hex strings [primaryDarkOrBase, accentHighlight] for a Discord Nitro profile gradient.'
].join(' ');

const JSON_SCHEMA = {
  type: 'object',
  properties: {
    style: {type: 'string', enum: ['anime', 'real', 'art', 'any']},
    colors: {type: 'array', items: {type: 'string', enum: VALID_COLORS}},
    moodTags: {type: 'array', items: {type: 'string'}},
    animated: {type: 'string', enum: ['any', 'yes', 'no']},
    nitroColors: {type: 'array', items: {type: 'string'}}
  },
  required: ['style', 'colors', 'moodTags', 'animated', 'nitroColors']
};

export async function onRequestPost(context) {
  let body;
  try {
    body = await readBoundedJson(context.request);
  } catch {
    return new Response(JSON.stringify({error: 'Invalid request payload.'}), {status: 400, headers: RESPONSE_HEADERS});
  }
  if (!body || typeof body !== 'object') {
    return new Response(JSON.stringify({error: 'Invalid request payload.'}), {status: 400, headers: RESPONSE_HEADERS});
  }

  const rawPrompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, MAX_PROMPT_LENGTH) : '';
  const styleHint = typeof body.style === 'string' ? body.style.trim().toLowerCase() : 'any';
  if (!rawPrompt) {
    return new Response(JSON.stringify({error: 'Prompt is required.'}), {status: 400, headers: RESPONSE_HEADERS});
  }

  const fallback = parsePromptFallback(rawPrompt, styleHint);
  const ai = context.env?.AI;

  if (ai && typeof ai.run === 'function') {
    const messages = [
      {role: 'system', content: SYSTEM_PROMPT},
      {role: 'user', content: rawPrompt}
    ];
    try {
      const result = await runWithTimeout(
        ai.run('@cf/meta/llama-3.1-8b-instruct-fast', {
          messages,
          max_tokens: 180,
          temperature: 0.2,
          response_format: {type: 'json_schema', json_schema: JSON_SCHEMA}
        }),
        AI_TIMEOUT_MS
      );
      const parsed = extractJsonObject(result);
      if (parsed) {
        const sanitized = sanitizeComposeSpec(parsed, fallback);
        return new Response(JSON.stringify(sanitized), {status: 200, headers: RESPONSE_HEADERS});
      }
    } catch {
      try {
        const secondary = await runWithTimeout(
          ai.run('@cf/meta/llama-3.2-3b-instruct', {
            messages,
            max_tokens: 180,
            temperature: 0.2
          }),
          AI_TIMEOUT_MS
        );
        const parsed = extractJsonObject(secondary);
        if (parsed) {
          const sanitized = sanitizeComposeSpec(parsed, fallback);
          return new Response(JSON.stringify(sanitized), {status: 200, headers: RESPONSE_HEADERS});
        }
      } catch {
        // Fall through to deterministic bilingual fallback without leaking internals
      }
    }
  }

  return new Response(JSON.stringify(fallback), {status: 200, headers: RESPONSE_HEADERS});
}

export function onRequestOptions() {
  return new Response(null, {status: 204, headers: {'Cache-Control': 'no-store'}});
}

export function onRequestGet() {
  return new Response(JSON.stringify({error: 'Method not allowed.'}), {status: 405, headers: RESPONSE_HEADERS});
}
