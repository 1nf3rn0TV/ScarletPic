// Vanilla-JS + WebGL2 port of RefineFrame: silky ink/cloud/starlight diagonal reveal shader
// with mipmap textureLod refinement, frosted stage chip, CORS-safe R2 texture upload, and CSS fallback.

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

uniform sampler2D photo;
uniform int hasPhoto;
uniform vec2 resolution;
uniform vec2 crop;
uniform float time;
uniform float progress;
uniform vec3 tint;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Rotated 3-octave FBM cloud
float cloud(vec2 p) {
  const mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  float val = 0.0;
  float amp = 0.54;
  for (int i = 0; i < 3; i++) {
    val += amp * noise(p);
    p = rot * p * 2.04 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return val;
}

vec4 sampleImage(vec2 uv, float level) {
  vec2 cuv = clamp((uv - 0.5) * crop + 0.5, vec2(0.002), vec2(0.998));
  return textureLod(photo, cuv, level);
}

void main() {
  vec2 uv = vUv;
  float p = clamp(progress, 0.0, 1.0);
  float aspect = resolution.x / max(resolution.y, 1.0);

  // Diagonal sweep wave with organic FBM drift
  vec2 drift = vec2(time * 0.18, -time * 0.12);
  float swirl = cloud(uv * vec2(aspect * 2.4, 2.4) + drift);
  float diag = (uv.x * 0.68 + (1.0 - uv.y) * 0.32);
  float wave = p * 1.48 - 0.24;
  float veil = smoothstep(wave - 0.34, wave + 0.14, diag + (swirl - 0.5) * 0.28);
  veil = clamp(veil * (1.0 - smoothstep(0.92, 1.0, p)), 0.0, 1.0);

  // Mipmap progressive refinement (blurry -> crisp)
  float mipLevel = mix(0.0, 4.6, clamp(veil * 0.88 + (1.0 - p) * 0.38, 0.0, 1.0));
  vec3 baseCol = vec3(0.075, 0.068, 0.085);
  if (hasPhoto == 1) {
    vec3 imgCol = sampleImage(uv, mipLevel).rgb;
    float luma = dot(imgCol, vec3(0.299, 0.587, 0.114));
    baseCol = mix(imgCol, vec3(luma), veil * 0.28);
  }

  // Ink + palette-tinted atmospheric fog swirl
  float fog = cloud(uv * vec2(aspect * 3.1, 3.1) - drift * 1.35 + vec2(swirl * 0.8));
  vec3 ink = mix(vec3(0.045, 0.036, 0.055), tint * 0.42, 0.36 + 0.44 * fog);
  vec3 tintGlow = mix(ink, tint * 0.92 + vec3(0.14, 0.05, 0.07), smoothstep(0.32, 0.85, fog));
  vec3 col = mix(baseCol, tintGlow, veil * 0.82);

  // Luminous leading edge along the diagonal sweep front
  float edgeBand = exp(-pow((diag + (swirl - 0.5) * 0.22 - wave) * 7.5, 2.0)) * (1.0 - smoothstep(0.9, 1.0, p)) * smoothstep(0.01, 0.12, p);
  col += (tint * 0.85 + vec3(0.35, 0.22, 0.24)) * edgeBand * 0.52;

  // Blinking starlight field embedded in the veil
  vec2 grid = floor(uv * vec2(aspect * 22.0, 22.0));
  vec2 cellUv = fract(uv * vec2(aspect * 22.0, 22.0)) - 0.5;
  float field = hash(grid + 13.7);
  float blink = 0.5 + 0.5 * sin(time * (2.6 + field * 4.2) + field * 6.2831853);
  float star = smoothstep(0.24, 0.0, length(cellUv)) * step(0.86, field) * pow(blink, 2.2);
  col += mix(vec3(1.0, 0.92, 0.94), tint + vec3(0.35), 0.45) * star * (veil * 0.85 + edgeBand * 0.95) * 0.9;

  // Subtle film grain
  float grain = (hash(gl_FragCoord.xy + fract(time) * 89.0) - 0.5) * 0.03;
  col = clamp(col + grain * (0.25 + veil * 0.75), 0.0, 1.0);

  // Fade canvas smoothly out once complete so crisp DOM img / animated GIF takes over seamlessly
  float alpha = 1.0 - smoothstep(0.95, 1.0, p);
  if (hasPhoto == 0) alpha = max(alpha, 0.94);

  fragColor = vec4(col, alpha);
}`;

const STAGE_META = Object.freeze({
  queued: {target: 0.0, label: 'Queued…'},
  generating: {target: 0.47, label: 'Matching colors…'},
  refining: {target: 0.75, label: 'Refining combo…'},
  complete: {target: 1.0, label: 'Ready'},
  error: {target: 0.0, label: 'Retry'}
});

function hexToRgb01(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return [0.949, 0.196, 0.227];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function createRefineFrame(container, img, {
  showChip = true,
  chipPrefix = '',
  onRetry = null
} = {}) {
  const reducedMotion = Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

  container.classList.add('rf-frame');
  container.dataset.stage = 'queued';
  img.classList.add('rf-img');

  const canvas = document.createElement('canvas');
  canvas.className = 'rf-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  container.append(canvas);

  let chip = null;
  let chipDot = null;
  let chipText = null;
  let retryBtn = null;

  if (showChip) {
    chip = document.createElement('div');
    chip.className = 'rf-chip';
    chip.hidden = true;
    chip.innerHTML = `<span class="rf-chip-dot" aria-hidden="true"></span><span class="rf-chip-text"></span><button type="button" class="rf-retry-btn" hidden>Retry</button>`;
    chipDot = chip.querySelector('.rf-chip-dot');
    chipText = chip.querySelector('.rf-chip-text');
    retryBtn = chip.querySelector('.rf-retry-btn');
    retryBtn.addEventListener('click', event => {
      event.stopPropagation();
      onRetry?.();
    });
    container.append(chip);
  }

  let gl = null;
  let program = null;
  let texture = null;
  let buffer = null;
  let uniforms = null;
  let hasPhoto = false;
  let imgNaturalW = 1;
  let imgNaturalH = 1;
  let tint = [0.949, 0.196, 0.227];

  let stage = 'queued';
  let progress = 0;
  let targetProgress = 0;
  let visible = true;
  let destroyed = false;
  let rafId = 0;
  let lastTs = 0;
  let elapsed = 0;
  let hideChipTimer = null;
  let sequenceTimers = [];
  let loadToken = 0;
  let currentSrc = '';

  function initWebGL() {
    if (reducedMotion) {
      canvas.dataset.glActive = 'reduced-motion';
      return;
    }
    try {
      gl = canvas.getContext('webgl2', {
        alpha: true,
        antialias: false,
        premultipliedAlpha: false,
        powerPreference: 'low-power'
      });
      if (!gl) {
        canvas.dataset.glActive = 'fallback';
        return;
      }
      const compile = (type, src) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          throw new Error(gl.getShaderInfoLog(shader) || 'RefineFrame shader error');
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
        throw new Error(gl.getProgramInfoLog(program) || 'RefineFrame link error');
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.useProgram(program);

      buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(program, 'aPos');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([18, 16, 22, 255]));
      gl.generateMipmap(gl.TEXTURE_2D);

      uniforms = {
        photo: gl.getUniformLocation(program, 'photo'),
        hasPhoto: gl.getUniformLocation(program, 'hasPhoto'),
        resolution: gl.getUniformLocation(program, 'resolution'),
        crop: gl.getUniformLocation(program, 'crop'),
        time: gl.getUniformLocation(program, 'time'),
        progress: gl.getUniformLocation(program, 'progress'),
        tint: gl.getUniformLocation(program, 'tint')
      };
      canvas.dataset.glActive = 'true';
    } catch {
      gl = null;
      canvas.dataset.glActive = 'fallback';
    }
  }

  initWebGL();

  function clearSequenceTimers() {
    for (const id of sequenceTimers) clearTimeout(id);
    sequenceTimers = [];
  }

  function resize() {
    if (!gl || destroyed) return;
    const rect = container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.round((rect.width || 300) * dpr));
    const h = Math.max(2, Math.round((rect.height || 140) * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }

  function computeCoverCrop() {
    const cw = Math.max(1, canvas.width);
    const ch = Math.max(1, canvas.height);
    const canvasRatio = cw / ch;
    const imgRatio = Math.max(1, imgNaturalW) / Math.max(1, imgNaturalH);
    if (imgRatio > canvasRatio) {
      return [canvasRatio / imgRatio, 1.0];
    }
    return [1.0, imgRatio / canvasRatio];
  }

  function uploadTexture(imageEl) {
    if (!gl || !texture || destroyed) return false;
    try {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imageEl);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
      imgNaturalW = imageEl.naturalWidth || imageEl.width || 1;
      imgNaturalH = imageEl.naturalHeight || imageEl.height || 1;
      hasPhoto = true;
      container.classList.remove('rf-css-fallback');
      return true;
    } catch {
      // Cross-origin taint or GPU texture limit: gracefully degrade to CSS blur/sat/scale reveal
      hasPhoto = false;
      container.classList.add('rf-css-fallback');
      return false;
    }
  }

  function renderFrame(ts) {
    rafId = 0;
    if (destroyed || !gl || !visible || document.hidden || reducedMotion) return;
    if (container.classList.contains('rf-css-fallback')) return;

    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    elapsed += dt;

    const speed = stage === 'complete' ? 5.6 : 4.2;
    progress += (targetProgress - progress) * Math.min(1, dt * speed);
    if (Math.abs(targetProgress - progress) < 0.003) progress = targetProgress;

    resize();
    const [cx, cy] = computeCoverCrop();

    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(uniforms.photo, 0);
    gl.uniform1i(uniforms.hasPhoto, hasPhoto ? 1 : 0);
    gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
    gl.uniform2f(uniforms.crop, cx, cy);
    gl.uniform1f(uniforms.time, elapsed);
    gl.uniform1f(uniforms.progress, progress);
    gl.uniform3f(uniforms.tint, tint[0], tint[1], tint[2]);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    const done = stage === 'complete' && progress >= 0.996 && hasPhoto;
    canvas.classList.toggle('is-hidden', done);
    if (!done) {
      rafId = requestAnimationFrame(renderFrame);
    } else {
      lastTs = 0;
    }
  }

  function ensureRunning() {
    if (destroyed || !gl || !visible || document.hidden || reducedMotion) return;
    if (container.classList.contains('rf-css-fallback')) return;
    if (stage === 'complete' && progress >= 0.996 && hasPhoto) {
      canvas.classList.add('is-hidden');
      return;
    }
    canvas.classList.remove('is-hidden');
    if (!rafId) {
      lastTs = 0;
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function setStage(nextStage, customLabel = '') {
    const meta = STAGE_META[nextStage] || STAGE_META.queued;
    stage = nextStage;
    targetProgress = meta.target;
    container.dataset.stage = stage;

    if (reducedMotion || !gl || container.classList.contains('rf-css-fallback')) {
      progress = targetProgress;
      canvas.classList.add('is-hidden');
    }

    if (chip) {
      clearTimeout(hideChipTimer);
      const label = customLabel || (chipPrefix ? `${chipPrefix} · ${meta.label}` : meta.label);
      chipText.textContent = label;
      chip.dataset.stage = stage;
      retryBtn.hidden = stage !== 'error';
      chipDot.hidden = stage === 'error';
      chip.hidden = false;
      chip.classList.remove('is-leaving');

      if (stage === 'complete') {
        hideChipTimer = setTimeout(() => {
          chip.classList.add('is-leaving');
          hideChipTimer = setTimeout(() => {
            if (stage === 'complete') chip.hidden = true;
          }, 260);
        }, 1200);
      }
    }

    ensureRunning();
  }

  function setTint(hex) {
    tint = hexToRgb01(hex);
    container.style.setProperty('--rf-tint', hex || '#f2323a');
    ensureRunning();
  }

  function loadImage(src, {alt = '', tintHex = '', animateReveal = true, immediate = false} = {}) {
    loadToken++;
    const token = loadToken;
    currentSrc = src || '';
    clearSequenceTimers();

    if (tintHex) setTint(tintHex);
    img.onload = img.onerror = null;
    img.alt = alt;

    if (!src) {
      hasPhoto = false;
      setStage('error', 'Missing media');
      return;
    }

    if (immediate || reducedMotion) {
      img.crossOrigin = 'anonymous';
      img.onload = async () => {
        try { await img.decode(); } catch {}
        if (token !== loadToken) return;
        uploadTexture(img);
        img.classList.add('loaded');
        progress = 1.0;
        targetProgress = 1.0;
        setStage('complete');
        if (chip) chip.hidden = true;
      };
      img.onerror = () => {
        if (token !== loadToken) return;
        if (img.crossOrigin) {
          img.removeAttribute('crossorigin');
          container.classList.add('rf-css-fallback');
          img.src = src;
          return;
        }
        setStage('error');
      };
      img.src = src;
      return;
    }

    // Begin silky diagonal sweep reveal
    if (animateReveal) {
      progress = Math.min(progress, 0.16);
      setStage('generating');
    }

    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      try { await img.decode(); } catch {}
      if (token !== loadToken) return;
      uploadTexture(img);
      img.classList.add('loaded');

      if (!animateReveal) {
        progress = 1.0;
        setStage('complete');
        return;
      }

      setStage('refining');
      const t1 = setTimeout(() => {
        if (token !== loadToken) return;
        setStage('complete');
      }, 280);
      sequenceTimers.push(t1);
    };
    img.onerror = () => {
      if (token !== loadToken) return;
      if (img.crossOrigin) {
        // Fallback retry without CORS if a local dev host rejects anonymous CORS
        img.removeAttribute('crossorigin');
        container.classList.add('rf-css-fallback');
        img.src = src;
        return;
      }
      setStage('error');
    };
    img.src = src;
  }

  function startMatchingPulse(label = 'Matching palette…') {
    clearSequenceTimers();
    progress = 0.08;
    setStage('generating', label);
  }

  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
        visible = Boolean(entries[0]?.isIntersecting);
        if (visible) ensureRunning();
        else if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      }, {threshold: 0.01})
    : null;
  io?.observe(container);

  const ro = typeof ResizeObserver === 'function'
    ? new ResizeObserver(() => { resize(); ensureRunning(); })
    : null;
  ro?.observe(container);

  const onVis = () => {
    if (document.hidden && rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    else if (!document.hidden && visible) ensureRunning();
  };
  document.addEventListener('visibilitychange', onVis);

  return {
    setStage,
    setTint,
    loadImage,
    startMatchingPulse,
    getStage: () => stage,
    getSrc: () => currentSrc,
    destroy() {
      destroyed = true;
      clearSequenceTimers();
      clearTimeout(hideChipTimer);
      if (rafId) cancelAnimationFrame(rafId);
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      if (gl) {
        if (texture) gl.deleteTexture(texture);
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
      }
      canvas.remove();
      chip?.remove();
    }
  };
}
