// Faithful buildless vanilla-JS + WebGL2 port of PromptBar themed in ScarletPic's dark crimson glass palette.

const EFFORT_LEVELS = Object.freeze([
  {key: 'wild', label: 'Wild', desc: 'Wide surprise exploration across creative contrasts.'},
  {key: 'loose', label: 'Loose', desc: 'Playful variety with gentle color cohesion.'},
  {key: 'balanced', label: 'Balanced', desc: 'Harmonious blend of palette, mood, and discovery.'},
  {key: 'tight', label: 'Tight', desc: 'Close CIELAB hue harmony and matching visual tags.'},
  {key: 'max', label: 'Max', desc: 'Strictest color + AI tag precision with full fluted bloom.'}
]);

const STYLE_OPTIONS = Object.freeze([
  {key: 'any', label: 'Any Style', dot: '#f2323a'},
  {key: 'anime', label: 'Anime', dot: '#e54855'},
  {key: 'real', label: 'Real / IRL', dot: '#e8e9ef'},
  {key: 'art', label: 'Art / Misc', dot: '#a48bd1'},
  {key: 'animated', label: 'Animated GIF', dot: '#67b5ba'}
]);

export const QUICK_PRESETS = Object.freeze([
  {id: 'anime', label: '@Anime', desc: '2D anime & manga aesthetic', insert: 'anime ', style: 'anime', color: '#e54855'},
  {id: 'real', label: '@Real / IRL', desc: 'Clean photographic IRL look', insert: 'clean irl ', style: 'real', color: '#eeedf1'},
  {id: 'dark-red', label: '@Dark Red', desc: 'Sombre crimson & vampire vibe', insert: 'dark crimson vampire red ', style: null, color: '#f2323a'},
  {id: 'monochrome', label: '@Monochrome', desc: 'Minimal black, white & silver', insert: 'clean monochrome black white ', style: null, color: '#92919c'},
  {id: 'pastel-pink', label: '@Pastel Pink', desc: 'Soft sakura pink & kawaii', insert: 'cute pastel pink sakura ', style: null, color: '#d38fad'},
  {id: 'neon-cyber', label: '@Neon Cyber', desc: 'Electric cyan & violet night', insert: 'neon cyberpunk cyan purple ', style: null, color: '#67b5ba'},
  {id: 'animated', label: '@Animated GIF', desc: 'Moving GIF PFP & Banner', insert: 'animated gif ', style: 'animated', color: '#a48bd1'},
  {id: 'couple-cozy', label: '@Couple / Cozy', desc: 'Warm cozy aesthetic duo mood', insert: 'warm cozy aesthetic ', style: null, color: '#ed8e4a'}
]);

export const SLASH_COMMANDS = Object.freeze([
  {cmd: '/anime', label: '/anime', desc: 'Compose an anime-styled profile', prompt: 'anime aesthetic', style: 'anime', instant: false},
  {cmd: '/irl', label: '/irl', desc: 'Compose a clean Real / IRL profile', prompt: 'clean irl portrait', style: 'real', instant: false},
  {cmd: '/dark', label: '/dark', desc: 'Sombre dark gothic crimson vibe', prompt: 'sombre dark gothic red black', style: null, instant: true},
  {cmd: '/pastel', label: '/pastel', desc: 'Soft pastel pink dreamy theme', prompt: 'cute pastel pink soft', style: null, instant: true},
  {cmd: '/animated', label: '/animated', desc: 'Prioritize animated GIF assets', prompt: 'animated gif dynamic', style: 'animated', instant: true},
  {cmd: '/neon', label: '/neon', desc: 'Neon cyan & purple cyberpunk glow', prompt: 'neon cyberpunk cyan purple night', style: null, instant: true},
  {cmd: '/monochrome', label: '/monochrome', desc: 'Minimal black & white monochrome', prompt: 'clean monochrome black white minimal', style: null, instant: true},
  {cmd: '/random', label: '/random', desc: 'Wildcard surprise roll immediately', prompt: '', style: null, instant: true, action: 'random'}
]);

// Normalized 12-vertex clockwise contours for smooth rAF morphing (ARROW_UP <-> SQUARE)
const ARROW_UP = Object.freeze([
  [12.0, 4.2], [15.1, 7.3], [18.2, 10.4], [16.7, 11.9],
  [13.1, 8.3], [13.1, 19.4], [12.0, 19.4], [10.9, 19.4],
  [10.9, 8.3], [7.3, 11.9], [5.8, 10.4], [8.9, 7.3]
]);

const SQUARE = Object.freeze([
  [12.0, 7.2], [15.3, 7.2], [16.8, 8.7], [16.8, 12.0],
  [16.8, 15.3], [15.3, 16.8], [12.0, 16.8], [8.7, 16.8],
  [7.2, 15.3], [7.2, 12.0], [7.2, 8.7], [8.7, 7.2]
]);

const VERTEX_SHADER = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform vec2 resolution;
uniform float time;
uniform float power;
uniform vec3 accent;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void main() {
  vec2 uv = vUv;
  float aspect = resolution.x / max(resolution.y, 1.0);
  float p = clamp(power, 0.0, 1.45);

  // Fluted vertical glass ribs refraction
  float ribs = max(24.0, resolution.x * 0.058);
  float ribPhase = uv.x * ribs;
  float flute = sin(ribPhase * 6.2831853 + sin(time * 0.85 + uv.y * 2.1) * 0.34);
  float fluteEdge = pow(abs(flute), 1.6);

  // Curved optical lens envelope anchored to the composer rim
  vec2 centered = (uv - vec2(0.5, 0.10)) * vec2(aspect * 0.42, 1.18);
  float dist = length(centered);
  float lens = exp(-dist * dist * 2.3) * (0.7 + 0.3 * smoothstep(1.0, 0.0, uv.y));

  // Specular caustic shine sweeping across fluted glass
  float w1 = sin((uv.x + flute * 0.014) * 5.4 - time * 1.2 + uv.y * 1.9);
  float w2 = cos((uv.x - flute * 0.011) * 8.6 + time * 0.82 - uv.y * 2.5);
  float shine = smoothstep(-0.22, 1.0, w1 * 0.58 + w2 * 0.42) * (0.44 + 0.56 * fluteEdge);

  // Crimson atmospheric bloom + luminous lower rim
  float rim = exp(-pow((uv.y - 0.04) * 5.0, 2.0)) * (0.52 + 0.48 * sin(uv.x * 3.14159265));
  float bloom = (lens * (0.58 + 0.52 * shine) + rim * (0.46 + 0.36 * fluteEdge)) * p;

  // Fine film grain dithering to prevent dark banding
  float grain = (hash(gl_FragCoord.xy + fract(time) * 97.0) - 0.5) * 0.032;

  vec3 hotCore = mix(accent, vec3(1.0, 0.56, 0.62), clamp(bloom * 0.34, 0.0, 0.52));
  vec3 color = hotCore * bloom + accent * (shine * lens * 0.28 * p);
  color = max(color + grain * bloom, 0.0);
  float alpha = clamp(bloom * 0.84, 0.0, 0.92);

  fragColor = vec4(color * alpha, alpha);
}`;

const escapeHTML = value => String(value).replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));

function hexToRgb01(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return [0.949, 0.196, 0.227];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function pointsToPath(a, b, t) {
  let d = '';
  for (let i = 0; i < a.length; i++) {
    const x = a[i][0] + (b[i][0] - a[i][0]) * t;
    const y = a[i][1] + (b[i][1] - a[i][1]) * t;
    d += (i === 0 ? 'M' : 'L') + x.toFixed(2) + ' ' + y.toFixed(2);
  }
  return d + 'Z';
}

function createFlutedLight(canvas) {
  let gl = null;
  let program = null;
  let uniforms = null;
  let rafId = 0;
  let visible = true;
  let destroyed = false;
  let basePower = 0;
  let charge = 0;
  let currentPower = 0;
  let accent = [0.949, 0.196, 0.227];
  let lastTs = 0;
  let elapsed = 0;

  try {
    gl = canvas.getContext('webgl2', {
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
      powerPreference: 'low-power'
    });
    if (gl) {
      const compile = (type, src) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          throw new Error(gl.getShaderInfoLog(shader) || 'Shader compile error');
        }
        return shader;
      };
      const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
      const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
      program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program) || 'Program link error');
      }
      gl.useProgram(program);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(program, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      uniforms = {
        resolution: gl.getUniformLocation(program, 'resolution'),
        time: gl.getUniformLocation(program, 'time'),
        power: gl.getUniformLocation(program, 'power'),
        accent: gl.getUniformLocation(program, 'accent')
      };
      canvas.dataset.glActive = 'true';
    }
  } catch {
    gl = null;
    canvas.dataset.glActive = 'fallback';
  }

  function resize() {
    if (!gl || destroyed) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.round((rect.width || 600) * dpr));
    const h = Math.max(2, Math.round((rect.height || 140) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }

  function renderFrame(ts) {
    rafId = 0;
    if (destroyed || !gl || !visible || document.hidden) return;
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;

    // Decay kinetic typing charge pulse smoothly
    charge = Math.max(0, charge - dt * 1.45);
    const targetPower = Math.min(1.4, basePower + charge * (basePower > 0.4 ? 0.55 : 0.34));
    currentPower += (targetPower - currentPower) * Math.min(1, dt * 8.5);
    elapsed += dt * (1.0 + charge * 1.25);

    resize();
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (currentPower > 0.004) {
      gl.useProgram(program);
      gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
      gl.uniform1f(uniforms.time, elapsed);
      gl.uniform1f(uniforms.power, currentPower);
      gl.uniform3f(uniforms.accent, accent[0], accent[1], accent[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    if (currentPower > 0.004 || targetPower > 0.004 || charge > 0.004) {
      rafId = requestAnimationFrame(renderFrame);
    } else {
      lastTs = 0;
    }
  }

  function ensureRunning() {
    if (destroyed || !gl || !visible || document.hidden || rafId) return;
    if (currentPower > 0.004 || basePower > 0.004 || charge > 0.004) {
      lastTs = 0;
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        visible = Boolean(entries[0]?.isIntersecting);
        if (visible) ensureRunning();
        else if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      }, {threshold: 0.01})
    : null;
  io?.observe(canvas);

  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => { resize(); if (currentPower > 0.004) ensureRunning(); })
    : null;
  ro?.observe(canvas);

  const onVis = () => {
    if (document.hidden && rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    else if (!document.hidden && visible) ensureRunning();
  };
  document.addEventListener('visibilitychange', onVis);

  return {
    setBasePower(value) {
      basePower = Math.max(0, Math.min(1.2, Number(value) || 0));
      canvas.dataset.power = basePower.toFixed(2);
      ensureRunning();
    },
    pulse(amount = 0.34) {
      charge = Math.min(1, charge + amount);
      ensureRunning();
    },
    setAccent(hex) {
      accent = hexToRgb01(hex);
      ensureRunning();
    },
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    }
  };
}

export function createPromptBar(host, {
  initialStyle = 'any',
  initialEffort = 'balanced',
  onSubmit,
  onCancel,
  onStyleChange,
  onEffortChange,
  onRandom
} = {}) {
  let style = STYLE_OPTIONS.some(s => s.key === initialStyle) ? initialStyle : 'any';
  let effortIndex = Math.max(0, EFFORT_LEVELS.findIndex(e => e.key === initialEffort));
  if (effortIndex < 0) effortIndex = 2;
  let busy = false;
  let activeMenu = null; // null | 'presets' | 'slash' | 'style' | 'effort'
  let menuIndex = 0;
  let triggerRange = null; // { start, end, char }

  const root = document.createElement('div');
  root.className = 'prompt-bar';
  root.dataset.effort = EFFORT_LEVELS[effortIndex].key;
  root.innerHTML = `
    <div class="prompt-bar__shell">
      <canvas class="prompt-bar__light" aria-hidden="true"></canvas>
      <div class="prompt-bar__surface">
        <div class="prompt-bar__input-wrap">
          <textarea class="prompt-bar__textarea" rows="1" maxlength="300" autocomplete="off" spellcheck="false"
            aria-label="Describe your Discord profile vibe"
            placeholder="Describe your profile... e.g. &quot;sombre vampire anime rouge&quot;, &quot;clean irl monochrome&quot;, or /dark"></textarea>
        </div>
        <div class="prompt-bar__toolbar">
          <div class="prompt-bar__left">
            <button type="button" class="pb-btn pb-plus-btn" aria-label="Quick presets" aria-haspopup="listbox" aria-expanded="false" title="Quick presets (@)">
              <svg class="icon" aria-hidden="true"><use href="assets/icons.svg#plus"/></svg>
            </button>
            <button type="button" class="pb-pill pb-style-btn" aria-haspopup="listbox" aria-expanded="false" title="Filter art style">
              <span class="pb-dot" aria-hidden="true"></span>
              <span class="pb-style-label"></span>
              <svg class="icon pb-chev" aria-hidden="true"><use href="assets/icons.svg#chevron-down"/></svg>
            </button>
            <button type="button" class="pb-pill pb-effort-btn" aria-haspopup="dialog" aria-expanded="false" title="Harmony matching effort">
              <span class="pb-spark-dot" aria-hidden="true"></span>
              <span class="pb-effort-label"></span>
            </button>
          </div>
          <div class="prompt-bar__right">
            <span class="pb-hint" aria-hidden="true"><kbd>/</kbd> commands · <kbd>@</kbd> presets</span>
            <button type="button" class="pb-send-btn" aria-label="Compose profile" title="Compose profile (Enter)">
              <svg class="pb-send-svg" viewBox="0 0 24 24" aria-hidden="true">
                <path class="pb-send-path" d="${pointsToPath(ARROW_UP, SQUARE, 0)}"></path>
              </svg>
            </button>
          </div>
        </div>
      </div>
      <div class="pb-popover pb-list-popover" role="listbox" hidden></div>
      <div class="pb-popover pb-effort-popover" role="dialog" aria-label="Harmony effort" hidden>
        <div class="pb-effort-head">
          <span class="pb-effort-title">Harmony Effort</span>
          <strong class="pb-effort-current"></strong>
        </div>
        <p class="pb-effort-desc"></p>
        <div class="pb-slider-wrap">
          <div class="pb-slider-track" role="slider" tabindex="0" aria-label="Harmony effort" aria-valuemin="0" aria-valuemax="4" aria-valuenow="${effortIndex}" aria-valuetext="${EFFORT_LEVELS[effortIndex].label}">
            <div class="pb-slider-tide"></div>
            <div class="pb-slider-ticks"></div>
            <div class="pb-slider-thumb"></div>
          </div>
          <div class="pb-slider-labels"></div>
        </div>
      </div>
    </div>`;

  host.replaceChildren(root);

  const lightCanvas = root.querySelector('.prompt-bar__light');
  const textarea = root.querySelector('.prompt-bar__textarea');
  const plusBtn = root.querySelector('.pb-plus-btn');
  const styleBtn = root.querySelector('.pb-style-btn');
  const styleDot = root.querySelector('.pb-style-btn .pb-dot');
  const styleLabel = root.querySelector('.pb-style-label');
  const effortBtn = root.querySelector('.pb-effort-btn');
  const effortLabel = root.querySelector('.pb-effort-label');
  const sendBtn = root.querySelector('.pb-send-btn');
  const sendSvg = root.querySelector('.pb-send-svg');
  const sendPath = root.querySelector('.pb-send-path');
  const listPopover = root.querySelector('.pb-list-popover');
  const effortPopover = root.querySelector('.pb-effort-popover');
  const effortCurrent = root.querySelector('.pb-effort-current');
  const effortDesc = root.querySelector('.pb-effort-desc');
  const sliderTrack = root.querySelector('.pb-slider-track');
  const sliderTide = root.querySelector('.pb-slider-tide');
  const sliderTicks = root.querySelector('.pb-slider-ticks');
  const sliderThumb = root.querySelector('.pb-slider-thumb');
  const sliderLabels = root.querySelector('.pb-slider-labels');

  const flutedLight = createFlutedLight(lightCanvas);

  // Build effort ticks & clickable labels
  for (let i = 0; i < EFFORT_LEVELS.length; i++) {
    const tick = document.createElement('span');
    tick.className = 'pb-tick';
    tick.style.left = `${(i / (EFFORT_LEVELS.length - 1)) * 100}%`;
    sliderTicks.append(tick);

    const lbl = document.createElement('button');
    lbl.type = 'button';
    lbl.className = 'pb-tick-label';
    lbl.textContent = EFFORT_LEVELS[i].label;
    lbl.addEventListener('click', () => setEffortByIndex(i, true));
    sliderLabels.append(lbl);
  }

  // Morphing Send Glyph (ARROW_UP <-> SQUARE) with squash & tilt
  let morphProgress = 0;
  let morphTarget = 0;
  let morphRaf = 0;
  let morphStart = 0;
  let morphFrom = 0;

  function stepMorph(ts) {
    if (!morphStart) morphStart = ts;
    const raw = Math.min(1, (ts - morphStart) / 320);
    const eased = 1 - Math.pow(1 - raw, 3);
    morphProgress = morphFrom + (morphTarget - morphFrom) * eased;
    sendPath.setAttribute('d', pointsToPath(ARROW_UP, SQUARE, morphProgress));

    const bell = Math.sin(Math.PI * raw);
    const squashX = 1 + 0.16 * bell;
    const squashY = 1 - 0.14 * bell;
    const dir = morphTarget > morphFrom ? 1 : -1;
    const tilt = dir * 11 * bell;
    sendSvg.style.transform = raw < 1
      ? `scale(${squashX.toFixed(3)}, ${squashY.toFixed(3)}) rotate(${tilt.toFixed(2)}deg)`
      : '';

    if (raw < 1) {
      morphRaf = requestAnimationFrame(stepMorph);
    } else {
      morphRaf = 0;
      morphProgress = morphTarget;
      sendPath.setAttribute('d', pointsToPath(ARROW_UP, SQUARE, morphTarget));
      sendSvg.style.transform = '';
    }
  }

  function setBusy(nextBusy) {
    busy = Boolean(nextBusy);
    root.classList.toggle('is-busy', busy);
    sendBtn.classList.toggle('is-busy', busy);
    sendBtn.setAttribute('aria-label', busy ? 'Stop composing' : 'Compose profile');
    sendBtn.title = busy ? 'Cancel compose' : 'Compose profile (Enter)';
    morphTarget = busy ? 1 : 0;
    morphFrom = morphProgress;
    morphStart = 0;
    if (!morphRaf) morphRaf = requestAnimationFrame(stepMorph);
    updateLightPower();
    if (busy) flutedLight.pulse(0.45);
  }

  function updateLightPower() {
    const isMax = EFFORT_LEVELS[effortIndex].key === 'max';
    const base = isMax ? 0.96 : busy ? 0.56 : 0;
    flutedLight.setBasePower(base);
    root.classList.toggle('is-max', isMax);
    root.dataset.effort = EFFORT_LEVELS[effortIndex].key;
  }

  function syncStyleUI() {
    const opt = STYLE_OPTIONS.find(o => o.key === style) || STYLE_OPTIONS[0];
    styleDot.style.background = opt.dot;
    styleLabel.textContent = opt.label;
    styleBtn.classList.toggle('is-active', style !== 'any');
  }

  function syncEffortUI() {
    const level = EFFORT_LEVELS[effortIndex];
    const pct = (effortIndex / (EFFORT_LEVELS.length - 1)) * 100;
    effortLabel.textContent = level.label;
    effortBtn.classList.toggle('is-max', level.key === 'max');
    effortCurrent.textContent = level.label;
    effortDesc.textContent = level.desc;
    sliderTrack.setAttribute('aria-valuenow', String(effortIndex));
    sliderTrack.setAttribute('aria-valuetext', level.label);
    sliderTrack.style.setProperty('--tide-pct', `${pct}%`);
    sliderTide.style.width = `${pct}%`;
    sliderThumb.style.left = `${pct}%`;
    sliderPopoverTideTint(effortIndex);
    const lbls = [...sliderLabels.children];
    lbls.forEach((btn, idx) => btn.classList.toggle('active', idx === effortIndex));
    updateLightPower();
  }

  function sliderPopoverTideTint(idx) {
    effortPopover.dataset.tier = EFFORT_LEVELS[idx].key;
  }

  function setStyle(nextStyle, notify = false) {
    const valid = STYLE_OPTIONS.some(o => o.key === nextStyle) ? nextStyle : 'any';
    style = valid;
    syncStyleUI();
    if (notify) onStyleChange?.(style);
  }

  function setEffortByIndex(idx, notify = false) {
    const clamped = Math.max(0, Math.min(EFFORT_LEVELS.length - 1, Math.round(idx)));
    const changed = clamped !== effortIndex;
    effortIndex = clamped;
    syncEffortUI();
    if (EFFORT_LEVELS[effortIndex].key === 'max') flutedLight.pulse(0.65);
    if (notify && changed) onEffortChange?.(EFFORT_LEVELS[effortIndex].key);
  }

  function setEffort(key, notify = false) {
    const idx = EFFORT_LEVELS.findIndex(e => e.key === key);
    if (idx >= 0) setEffortByIndex(idx, notify);
  }

  function autoResize() {
    textarea.style.height = 'auto';
    const nextH = Math.min(118, Math.max(26, textarea.scrollHeight));
    textarea.style.height = `${nextH}px`;
  }

  function closeMenus() {
    activeMenu = null;
    triggerRange = null;
    listPopover.hidden = true;
    effortPopover.hidden = true;
    plusBtn.setAttribute('aria-expanded', 'false');
    styleBtn.setAttribute('aria-expanded', 'false');
    effortBtn.setAttribute('aria-expanded', 'false');
  }

  let currentMenuItems = [];

  function renderListMenu(kind, items, ariaLabel) {
    activeMenu = kind;
    currentMenuItems = items;
    menuIndex = 0;
    effortPopover.hidden = true;
    effortBtn.setAttribute('aria-expanded', 'false');
    plusBtn.setAttribute('aria-expanded', String(kind === 'presets'));
    styleBtn.setAttribute('aria-expanded', String(kind === 'style'));

    listPopover.setAttribute('aria-label', ariaLabel);
    listPopover.dataset.kind = kind;
    listPopover.replaceChildren();

    if (!items.length) {
      closeMenus();
      return;
    }

    items.forEach((item, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pb-menu-item' + (idx === 0 ? ' is-selected' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', String(idx === 0));
      btn.innerHTML = `
        ${item.dot ? `<span class="pb-menu-dot" style="background:${escapeHTML(item.dot)}"></span>` : ''}
        <span class="pb-menu-main">
          <strong>${escapeHTML(item.label)}</strong>
          ${item.desc ? `<small>${escapeHTML(item.desc)}</small>` : ''}
        </span>
        ${item.active ? '<span class="pb-menu-check" aria-hidden="true">✓</span>' : ''}`;
      btn.addEventListener('pointerenter', () => highlightMenuIndex(idx));
      btn.addEventListener('mousedown', event => {
        event.preventDefault();
        pickMenuItem(idx);
      });
      listPopover.append(btn);
    });

    listPopover.hidden = false;
  }

  function highlightMenuIndex(idx) {
    if (!currentMenuItems.length) return;
    menuIndex = (idx + currentMenuItems.length) % currentMenuItems.length;
    const children = [...listPopover.children];
    children.forEach((el, i) => {
      el.classList.toggle('is-selected', i === menuIndex);
      el.setAttribute('aria-selected', String(i === menuIndex));
    });
    children[menuIndex]?.scrollIntoView({block: 'nearest'});
  }

  function replaceTriggerText(insertion) {
    const val = textarea.value;
    if (triggerRange) {
      const next = val.slice(0, triggerRange.start) + insertion + val.slice(triggerRange.end);
      textarea.value = next;
      const pos = triggerRange.start + insertion.length;
      textarea.setSelectionRange(pos, pos);
    } else {
      const prefix = val && !/\s$/.test(val) ? `${val} ` : val;
      textarea.value = `${prefix}${insertion}`.slice(0, 300);
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }
    autoResize();
    flutedLight.pulse(0.32);
  }

  function pickMenuItem(idx) {
    const item = currentMenuItems[idx];
    if (!item) return;
    const kind = activeMenu;
    if (kind === 'style') {
      setStyle(item.key, true);
      closeMenus();
      textarea.focus();
      return;
    }
    if (kind === 'presets') {
      if (item.style) setStyle(item.style, true);
      replaceTriggerText(item.insert);
      closeMenus();
      textarea.focus();
      return;
    }
    if (kind === 'slash') {
      closeMenus();
      if (item.action === 'random') {
        textarea.value = '';
        autoResize();
        onRandom?.();
        return;
      }
      if (item.style) setStyle(item.style, true);
      if (item.instant) {
        textarea.value = item.prompt;
        autoResize();
        submitPrompt();
      } else {
        replaceTriggerText(`${item.prompt} `);
        textarea.focus();
      }
    }
  }

  function openPresetsMenu(filter = '') {
    const q = filter.toLowerCase();
    const list = QUICK_PRESETS
      .filter(p => !q || p.label.toLowerCase().includes(q) || p.desc.toLowerCase().includes(q))
      .map(p => ({...p, dot: p.color}));
    renderListMenu('presets', list, 'Quick style presets');
  }

  function openSlashMenu(filter = '') {
    const q = filter.toLowerCase();
    const list = SLASH_COMMANDS
      .filter(c => !q || c.cmd.toLowerCase().includes(q) || c.desc.toLowerCase().includes(q))
      .map(c => ({...c, dot: '#f2323a'}));
    renderListMenu('slash', list, 'Slash commands');
  }

  function openStyleMenu() {
    const list = STYLE_OPTIONS.map(o => ({...o, active: o.key === style}));
    renderListMenu('style', list, 'Style picker');
  }

  function toggleEffortDialog() {
    if (activeMenu === 'effort') {
      closeMenus();
      return;
    }
    closeMenus();
    activeMenu = 'effort';
    effortPopover.hidden = false;
    effortBtn.setAttribute('aria-expanded', 'true');
    sliderTrack.focus();
  }

  function detectInlineTriggers() {
    const pos = textarea.selectionStart ?? textarea.value.length;
    const before = textarea.value.slice(0, pos);
    const match = /(?:^|\s)([/@])([a-z0-9_-]*)$/i.exec(before);
    if (!match) {
      if (activeMenu === 'presets' || activeMenu === 'slash') closeMenus();
      return;
    }
    const ch = match[1];
    const token = match[2] || '';
    const start = pos - token.length - 1;
    triggerRange = {start, end: pos, char: ch};
    if (ch === '/') openSlashMenu(token);
    else openPresetsMenu(token);
  }

  function submitPrompt() {
    if (busy) {
      onCancel?.();
      return;
    }
    const raw = textarea.value.trim();
    if (!raw) {
      onRandom?.();
      return;
    }
    // Execute direct slash command if typed and Enter pressed
    const slashMatch = SLASH_COMMANDS.find(c => c.cmd === raw.toLowerCase());
    if (slashMatch) {
      if (slashMatch.action === 'random') {
        textarea.value = '';
        autoResize();
        onRandom?.();
        return;
      }
      if (slashMatch.style) setStyle(slashMatch.style, true);
      const effectivePrompt = slashMatch.prompt || raw;
      flutedLight.pulse(0.6);
      onSubmit?.({prompt: effectivePrompt, style, effort: EFFORT_LEVELS[effortIndex].key});
      return;
    }
    flutedLight.pulse(0.6);
    onSubmit?.({prompt: raw, style, effort: EFFORT_LEVELS[effortIndex].key});
  }

  // Event bindings
  textarea.addEventListener('input', () => {
    autoResize();
    flutedLight.pulse(0.24);
    detectInlineTriggers();
  });

  textarea.addEventListener('keydown', event => {
    if (activeMenu === 'presets' || activeMenu === 'slash' || activeMenu === 'style') {
      if (event.key === 'ArrowDown') { event.preventDefault(); highlightMenuIndex(menuIndex + 1); return; }
      if (event.key === 'ArrowUp') { event.preventDefault(); highlightMenuIndex(menuIndex - 1); return; }
      if (event.key === 'Enter' || event.key === 'Tab') { event.preventDefault(); pickMenuItem(menuIndex); return; }
      if (event.key === 'Escape') { event.preventDefault(); closeMenus(); return; }
    }
    if (event.key === 'Escape' && activeMenu) {
      event.preventDefault();
      closeMenus();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitPrompt();
    }
  });

  plusBtn.addEventListener('click', () => {
    if (activeMenu === 'presets') closeMenus();
    else { triggerRange = null; openPresetsMenu(''); }
  });

  styleBtn.addEventListener('click', () => {
    if (activeMenu === 'style') closeMenus();
    else openStyleMenu();
  });

  effortBtn.addEventListener('click', toggleEffortDialog);
  sendBtn.addEventListener('click', submitPrompt);

  // Pointer-drag & keyboard accessible Effort slider
  let draggingSlider = false;
  function updateSliderFromPointer(clientX) {
    const rect = sliderTrack.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(rect.width, 1)));
    const idx = Math.round(ratio * (EFFORT_LEVELS.length - 1));
    setEffortByIndex(idx, true);
  }
  sliderTrack.addEventListener('pointerdown', event => {
    draggingSlider = true;
    sliderTrack.setPointerCapture?.(event.pointerId);
    updateSliderFromPointer(event.clientX);
  });
  sliderTrack.addEventListener('pointermove', event => {
    if (draggingSlider) updateSliderFromPointer(event.clientX);
  });
  const endDrag = () => { draggingSlider = false; };
  sliderTrack.addEventListener('pointerup', endDrag);
  sliderTrack.addEventListener('pointercancel', endDrag);
  sliderTrack.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') { event.preventDefault(); setEffortByIndex(effortIndex + 1, true); }
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') { event.preventDefault(); setEffortByIndex(effortIndex - 1, true); }
    else if (event.key === 'Home') { event.preventDefault(); setEffortByIndex(0, true); }
    else if (event.key === 'End') { event.preventDefault(); setEffortByIndex(EFFORT_LEVELS.length - 1, true); }
    else if (event.key === 'Escape') { event.preventDefault(); closeMenus(); effortBtn.focus(); }
  });

  const onOutsidePointer = event => {
    if (activeMenu && !root.contains(event.target)) closeMenus();
  };
  document.addEventListener('pointerdown', onOutsidePointer);

  syncStyleUI();
  syncEffortUI();
  autoResize();

  return {
    el: root,
    getValue: () => textarea.value,
    setValue(text) {
      textarea.value = String(text || '').slice(0, 300);
      autoResize();
    },
    focus: () => textarea.focus(),
    setBusy,
    setStyle,
    getStyle: () => style,
    setEffort,
    getEffort: () => EFFORT_LEVELS[effortIndex].key,
    setAccentColor: hex => flutedLight.setAccent(hex),
    pulse: amount => flutedLight.pulse(amount),
    closeMenus,
    destroy() {
      document.removeEventListener('pointerdown', onOutsidePointer);
      if (morphRaf) cancelAnimationFrame(morphRaf);
      flutedLight.destroy();
    }
  };
}
