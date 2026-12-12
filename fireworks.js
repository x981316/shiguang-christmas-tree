import * as THREE from 'three';

/* 烟花特效（彩色 · 与粒子树同一渲染层）
   - 直接加进 three 场景，用加法混合的发光粒子，颜色和圣诞树的暖金/薄荷/粉色调统一
   - 按相机投影把爆发点钉在画面天空区域（上 2/3），相机自转时烟花位置稳定
   - 单次爆发 100~150 颗粒子，粒子有重力、阻力、闪烁，中心带一次短促闪光
   - 默认每 4.5~8 秒一发，偶尔连发两发；地址加 ?fw 可加速预览，加 ?nofw 关闭 */

const DEMO = /(\?|&)fw/.test(location.search);
const OFF = /nofw/.test(location.search);
const REDUCE = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = { ready: false, bursts: 0, active: 0 };
function publish() {
  try { document.documentElement.setAttribute('data-fireworks', JSON.stringify(state)); } catch (e) {}
}

/* ---- 抓场景 ---- */
if (!window.__scene) {
  const OD = THREE.Object3D.prototype;
  const add0 = OD.add;
  OD.add = function () {
    if (this && this.isScene) window.__scene = this;
    return add0.apply(this, arguments);
  };
}

/* ---- 抓相机 ---- */
let camera = null;
const seenCams = new Set();

function pickCamera() {
  let best = null;
  let bestScore = -1;
  seenCams.forEach(function (c) {
    if (!c || !c.isPerspectiveCamera) return;
    if (!(c.fov > 1) || c.fov > 120) return;
    c.updateMatrixWorld();
    const p = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
    const L = p.length();
    if (L < 0.6) return;
    const score = L + (c.aspect > 0.3 && c.aspect < 4 ? 10 : 0);
    if (score > bestScore) { bestScore = score; best = c; }
  });
  if (best) camera = best;
  return camera;
}

let renderHeight = 0;                            /* 画布像素高度，用于把世界尺寸换算成点大小 */
if (THREE.WebGLRenderer && THREE.WebGLRenderer.prototype) {
  const r0 = THREE.WebGLRenderer.prototype.render;
  THREE.WebGLRenderer.prototype.render = function (sceneArg, camArg) {
    if (camArg && camArg.isCamera && camArg.isPerspectiveCamera) {
      seenCams.add(camArg);
      if (!camera) camera = camArg;
    }
    if (this && this.domElement && this.domElement.height) renderHeight = this.domElement.height;
    return r0.apply(this, arguments);
  };
}
{
  const um0 = THREE.Object3D.prototype.updateMatrixWorld;
  THREE.Object3D.prototype.updateMatrixWorld = function (force) {
    if (this && this.isPerspectiveCamera) seenCams.add(this);
    return um0.apply(this, arguments);
  };
}

/* ---- 发光贴图 ---- */
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.14, 'rgba(255,252,244,0.95)');
  g.addColorStop(0.32, 'rgba(255,242,214,0.55)');
  g.addColorStop(0.58, 'rgba(255,228,180,0.14)');
  g.addColorStop(1.0, 'rgba(255,214,150,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
const GLOW = glowTexture();

/* 火花贴图：亮核 + 四道细芒，点开像四角星火花，比纯圆点更像烟花，也和树上的星芒呼应 */
function sparkTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const mid = S / 2;

  /* 锐化版：亮核只占很小一圈，外围几乎不留柔光，远看是一颗清清楚楚的小星火 */
  const g = ctx.createRadialGradient(mid, mid, 0, mid, mid, mid);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.10, 'rgba(255,251,238,0.92)');
  g.addColorStop(0.22, 'rgba(255,246,226,0.38)');
  g.addColorStop(0.45, 'rgba(255,240,208,0.11)');
  g.addColorStop(0.75, 'rgba(255,236,200,0.03)');
  g.addColorStop(1.0, 'rgba(255,232,192,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(mid, mid, mid, 0, Math.PI * 2);
  ctx.fill();

  /* 四道芒：两条细长十字 + 两条短斜芒 */
  const rays = [[1, 1], [0.62, 0.34], [0.34, 0.62]];
  rays.forEach(function (r, idx) {
    const len = mid * r[0];
    const wid = mid * r[1] * 0.085;
    ctx.save();
    ctx.translate(mid, mid);
    ctx.rotate(idx * Math.PI / 4);
    const lg = ctx.createLinearGradient(-len, 0, len, 0);
    lg.addColorStop(0.0, 'rgba(255,242,214,0)');
    lg.addColorStop(0.45, 'rgba(255,248,232,0.55)');
    lg.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    lg.addColorStop(0.55, 'rgba(255,248,232,0.55)');
    lg.addColorStop(1.0, 'rgba(255,242,214,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(-len, -wid, len * 2, wid * 2);
    ctx.restore();
  });

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
const SPARK = sparkTexture();

/* ---- 粒子材质（同一份 shader 复用） ---- */
const uniforms = {
  uMap: { value: SPARK },
  uPx: { value: 600 },
};
const VERT = `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  uniform float uPx;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    /* 越暗的火花画得越小：边缘不再是雾状光晕，而是一颗收细的星点 */
    gl_PointSize = clamp(aSize * uPx / max(0.001, -mv.z) * (0.58 + 0.42 * aAlpha), 1.2, 48.0);
    gl_Position = projectionMatrix * mv;
    vColor = aColor;
    vAlpha = aAlpha;
  }
`;
const FRAG = `
  uniform sampler2D uMap;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.001) discard;
    vec4 tex = texture2D(uMap, gl_PointCoord);
    vec3 lin = clamp(vColor, 0.0, 1.0);\n    vec3 srgb = pow(lin, vec3(0.4545));\n    gl_FragColor = vec4(srgb * tex.rgb, tex.a * vAlpha);
  }
`;

const MAT = new THREE.ShaderMaterial({
  uniforms: uniforms,
  vertexShader: VERT,
  fragmentShader: FRAG,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  depthTest: true,
});

/* 配色：往树上灯串靠——暖金为主，玫瑰粉/薄荷/冰蓝点缀，去掉过于跳的浓紫，画面才融洽 */
const PALETTES = [
  [0xffd24a, 0xffb066, 0xfff4e0],
  [0xffd24a, 0xff9f6a, 0xfff0cf],
  [0xff8fae, 0xffd24a, 0xfff4e0],
  [0x9af7d8, 0xffd24a, 0xeafff2],
  [0xa8e0ff, 0xffd24a, 0xfff4e0],
  [0xff6ec7, 0xffd24a, 0xffe1ec],
];
const HOT = 0xfff4e0;                          /* 少量白热核心，压住整团的"糊" */

const layer = new THREE.Group();
layer.name = 'fireworks-layer';

const bursts = [];
const _c = new THREE.Color();

function rand(a, b) { return a + Math.random() * (b - a); }
function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

const _camPos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _viewDir = new THREE.Vector3();

function camSpace() {
  camera.updateMatrixWorld();
  camera.getWorldPosition(_camPos);
  const dist = _camPos.length() + 8.2;          /* 比流星再远一点，落在树后方的天空 */
  const pm = camera.projectionMatrix.elements;
  const halfH = pm[5] ? Math.abs(dist / pm[5]) : dist * 0.5;
  return { dist, halfH };
}

function spawnBurst() {
  if (OFF || !layer.parent || !camera) return;
  if (bursts.length >= (REDUCE ? 1 : 3)) return;

  const cs = camSpace();
  /* 位置偏好：只在天空留白处绽放——树顶上方一大片，加右侧天边；避开左侧标题文字 */
  let u, y;
  const zone = Math.random();
  if (zone < 0.65) {
    u = rand(0.06, 0.74);
    y = rand(0.55, 0.82);
  } else {
    u = rand(0.46, 0.74);
    y = rand(0.04, 0.44);
  }

  _dir.set(u, y, 0.5).unproject(camera).sub(_camPos).normalize();
  const origin = _camPos.clone().addScaledVector(_dir, cs.dist);

  const palette = pick(PALETTES);
  const count = REDUCE ? 110 : (Math.random() < 0.3 ? 240 : 280);
  const maxR = cs.halfH * rand(0.38, 0.56);
  const life = rand(2.8, 3.6);

  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const siz = new Float32Array(count);
  const alp = new Float32Array(count);

  /* 每颗粒子：球面方向但压扁 z，落成屏幕平面上的圆 */
  const parts = [];
  for (let i = 0; i < count; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(rand(-1, 1));
    const sp = maxR * rand(0.52, 0.92);
    const vx = Math.sin(ph) * Math.cos(th) * sp;
    const vy = Math.cos(ph) * sp;
    const vz = Math.sin(ph) * Math.sin(th) * sp * 0.34;

    const base = _c.set(Math.random() < 0.16 ? HOT : (Math.random() < 0.66 ? palette[0] : pick(palette)));
    /* 单颗粒子压低亮度，靠叠加出彩，避免整团糊成白色 */
    const bright = rand(0.72, 1.10);
    col[i * 3 + 0] = Math.min(1.2, base.r * bright);
    col[i * 3 + 1] = Math.min(1.2, base.g * bright);
    col[i * 3 + 2] = Math.min(1.2, base.b * bright);

    pos[i * 3 + 0] = origin.x;
    pos[i * 3 + 1] = origin.y;
    pos[i * 3 + 2] = origin.z;

    siz[i] = cs.halfH * rand(0.013, 0.030);
    /* 一成多的粒子做成更淡更大的雾光，垫在细星点后面，整团才有"光在空气里散开"的层次 */
    if (Math.random() < 0.14) {
      siz[i] *= 1.9;
      col[i * 3 + 0] *= 0.75;
      col[i * 3 + 1] *= 0.75;
      col[i * 3 + 2] *= 0.75;
    }
    alp[i] = 0;

    parts.push({
      vx: vx, vy: vy, vz: vz,
      delay: rand(0, 0.62),
      flick: rand(0.55, 1.0),
      flickSpeed: rand(5, 15),
      life: life * rand(0.72, 1.05),
    });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));

  const pts = new THREE.Points(geo, MAT);
  pts.frustumCulled = false;
  layer.add(pts);

  /* 爆发中心的短促闪光 */
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: GLOW, color: new THREE.Color(pick(palette)),
    transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  flash.position.copy(origin);
  flash.scale.setScalar(cs.halfH * 0.070);
  layer.add(flash);

  bursts.push({
    geo, pts, flash, parts, origin,
    age: 0, life: life, maxR: maxR,
    grav: maxR * rand(0.26, 0.46),
    drag: rand(1.45, 2.05),
    halfH: cs.halfH,
  });

  state.bursts += 1;
  state.active = bursts.length;
  publish();
}

let last = performance.now();
let frame = 0;

function tick(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  frame++;

  if (frame % 10 === 0) pickCamera();

  if (camera && (frame % 4 === 0)) {
    /* 点大小换算：世界尺寸 → 像素，随画布高度与 fov 变化 */
    const pm = camera.projectionMatrix.elements;
    const h = renderHeight || window.innerHeight || 800;
    uniforms.uPx.value = 0.5 * (pm[5] || 1.7) * h;
    camera.getWorldDirection(_viewDir);
  }

  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.age += dt;

    const p = b.geo.attributes.position;
    const a = b.geo.attributes.aAlpha;
    const arr = p.array;
    const alphaArr = a.array;

    const fadeAll = Math.max(0, Math.min(1, (b.life - b.age) / (b.life * 0.55)));

    for (let k = 0; k < b.parts.length; k++) {
      const q = b.parts[k];
      const i3 = k * 3;
      if (b.age < q.delay) { alphaArr[k] = 0; continue; }

      /* 阻力 + 重力 */
      q.vx -= q.vx * b.drag * dt;
      q.vy -= q.vy * b.drag * dt;
      q.vz -= q.vz * b.drag * dt;
      q.vy -= b.grav * dt;

      arr[i3 + 0] += q.vx * dt;
      arr[i3 + 1] += q.vy * dt;
      arr[i3 + 2] += q.vz * dt;

      const local = Math.max(0, 1 - b.age / q.life);
      const twinkle = 0.72 + 0.28 * Math.sin((b.age * q.flickSpeed) + k);
      const rise = Math.min(1, (b.age - q.delay) / 0.18);
      alphaArr[k] = Math.min(1, Math.pow(local, 1.22) * fadeAll * q.flick * twinkle * rise * 1.30);
    }

    p.needsUpdate = true;
    a.needsUpdate = true;

    /* 闪光：0.28 秒内迅速膨胀并消失 */
    const ft = Math.min(1, b.age / 0.62);
    b.flash.material.opacity = (1 - ft) * (1 - ft) * 0.42;
    b.flash.scale.setScalar(b.halfH * (0.070 + ft * 0.26));

    if (b.age >= b.life) {
      layer.remove(b.pts);
      layer.remove(b.flash);
      b.geo.dispose();
      b.flash.material.dispose();
      bursts.splice(i, 1);
      state.active = bursts.length;
      publish();
    }
  }

  requestAnimationFrame(tick);
}

function schedule() {
  const gap = DEMO ? rand(700, 1400) : rand(3200, 6400);
  setTimeout(function () {
    spawnBurst();
    if (!REDUCE && Math.random() < 0.26) setTimeout(spawnBurst, rand(400, 1100));
    schedule();
  }, gap);
}

function attach() {
  if (!layer.parent) {
    const scene = window.__scene;
    if (!scene) return false;
    scene.add(layer);
    state.ready = true;
    publish();
    requestAnimationFrame(tick);
    /* 首发放晚一点，等树点亮、镜头稳定 */
    setTimeout(spawnBurst, 2600);
    schedule();
  }
  return true;
}

const waitScene = setInterval(function () {
  if (attach()) {
    clearInterval(waitScene);
    pickCamera();
  }
}, 80);

/* 页面切走就暂停计时，回来再续，避免后台白跑 */
let hiddenAt = 0;
document.addEventListener('visibilitychange', function () {
  if (document.hidden) {
    hiddenAt = performance.now();
  } else if (hiddenAt && performance.now() - hiddenAt > 4000) {
    last = performance.now();
  }
});

window.__fireworks = { spawn: spawnBurst, state: function () { return state; } };
publish();