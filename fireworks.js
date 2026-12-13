import * as THREE from 'three';

/* 拾光圣诞 · 副本（朱迪版）专属特效层
   ├─ 天空：彩色烟花 + 会聚成"圣诞礼盒 / 铃铛 / 棒棒糖 / 朱迪剪影"的粒子形变烟花
   └─ 地面：树根处一层暖光晕 + 缓慢升起的细小光尘
   全部挂在 three 场景内部，复用与粒子树同一套加法混合发光材质，所以质感、色调跟树上星芒一致。
   地址参数：?fw 快速预览、?shape=gift|bell|lolli|judy 指定形状、?nofw 关烟花、?nogr 关地面。 */

const QS = location.search || '';
const DEMO = /(\?|&)fw/.test(QS);
const OFF = /nofw/.test(QS);
const NOGROUND = /nogr/.test(QS);
const FORCE = (QS.match(/shape=(gift|bell|lolli|judy)/) || [])[1] || null;
/* 调试用：?pos=0.50,0.50 固定爆发点的屏幕位置（不写就不生效） */
const POS = (QS.match(/pos=(-?[\d.]+),(-?[\d.]+)/) || [])[1]
  ? [parseFloat(RegExp.$1), parseFloat(RegExp.$2)] : null;
const REDUCE = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

const state = { ready: false, bursts: 0, active: 0, ground: 0 };
function publish() {
  try { document.documentElement.setAttribute('data-fireworks', JSON.stringify(state)); } catch (e) {}
}

/* ---------------- 抓场景 / 相机 ---------------- */
if (!window.__scene) {
  const OD = THREE.Object3D.prototype;
  const add0 = OD.add;
  OD.add = function () {
    if (this && this.isScene) window.__scene = this;
    return add0.apply(this, arguments);
  };
}

let camera = null;
const seenCams = new Set();

function pickCamera() {
  let best = null, bestScore = -1;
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

let renderHeight = 0;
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

/* ---------------- 贴图 ---------------- */
/* 柔光（做地面光晕与爆发中心的辉光） */
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0.0, 'rgba(255,255,255,0.95)');
  g.addColorStop(0.22, 'rgba(255,246,222,0.55)');
  g.addColorStop(0.5, 'rgba(255,228,180,0.18)');
  g.addColorStop(1.0, 'rgba(255,214,150,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
const GLOW = glowTexture();

/* 星火：清楚的亮核 + 四道极细芒 + 一圈很薄的辉光 */
function sparkTexture() {
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  const mid = S / 2;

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

/* ---------------- 材质 ---------------- */
const uniforms = { uMap: { value: SPARK }, uPx: { value: 600 } };
const VERT = `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  uniform float uPx;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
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
    vec3 lin = clamp(vColor, 0.0, 1.0);
    vec3 srgb = pow(lin, vec3(0.4545));
    gl_FragColor = vec4(srgb * tex.rgb, tex.a * vAlpha);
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

/* 配色：暖金为底，玫瑰粉 / 薄荷 / 月光蓝 / 桃橙点彩，全部跟树上灯串同色系 */
const PALETTES = [
  [0xffd24a, 0xffb066, 0xfff4e0],
  [0xffd24a, 0xff9f6a, 0xfff0cf],
  [0xff8fae, 0xffd24a, 0xfff4e0],
  [0x9af7d8, 0xffd24a, 0xeafff2],
  [0xa8e0ff, 0xffd24a, 0xfff4e0],
  [0xff6ec7, 0xffd24a, 0xffe1ec],
];
const HOT = 0xfff4e0;

/* 形状烟花各自的主题色：一件东西一个色，读起来才像"礼盒""铃铛""棒棒糖""朱迪" */
const SHAPE_COLORS = {
  gift:     [0xffd24a, 0xff6f7a, 0xfff4e0],
  bell:     [0xffd24a, 0xffe0a0, 0xfffaf0],
  lolli:    [0xff8fae, 0xff6ec7, 0xfff6ec],
  judy:     [0xb7d8ff, 0xffd76a, 0xffffff],
};

const layer = new THREE.Group();
layer.name = 'fireworks-layer';
const bursts = [];
const _c = new THREE.Color();

function rand(a, b) { return a + Math.random() * (b - a); }
function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

const _camPos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const shapeSpots = [];
function now() { return performance.now(); }

function camSpace() {
  camera.updateMatrixWorld();
  camera.getWorldPosition(_camPos);
  const dist = _camPos.length() + 8.2;
  const pm = camera.projectionMatrix.elements;
  const halfH = pm[5] ? Math.abs(dist / pm[5]) : dist * 0.5;
  _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  return { dist, halfH };
}

function skySpot(isShape) {
  let u, y;
  if (POS) {
    u = POS[0]; y = POS[1];
  } else if (isShape) {
    /* 造型烟花要大一圈，统一放在树的右侧天空，避开右侧按钮和左侧标题；
       连发时互相躲开，别两个形状叠在一起糊成一团 */
    let best = null, bestD = -1;
    for (let t = 0; t < 12; t++) {
      let cu, cy;
      if (Math.random() < 0.76) {
        cu = rand(0.58, 0.67);
        cy = rand(0.30, 0.47);
      } else {
        cu = rand(0.52, 0.62);
        cy = rand(0.09, 0.24);
      }
      let d = 9;
      for (let i = 0; i < shapeSpots.length; i++) {
        const s = shapeSpots[i];
        if (now - s.t > 4200) continue;
        d = Math.min(d, Math.hypot(cu - s.u, (cy - s.y) * 1.35));
      }
      if (d > bestD) { bestD = d; best = [cu, cy]; }
      if (d > 0.42) { best = [cu, cy]; break; }
    }
    u = best[0]; y = best[1];
    shapeSpots.push({ u: u, y: y, t: now });
    while (shapeSpots.length > 6) shapeSpots.shift();
  } else if (Math.random() < 0.65) {
    u = rand(0.06, 0.74);
    y = rand(0.55, 0.82);
  } else {
    u = rand(0.46, 0.74);
    y = rand(0.04, 0.44);
  }
  _dir.set(u, y, 0.5).unproject(camera).sub(_camPos).normalize();
  return _camPos.clone().addScaledVector(_dir, camSpace().dist);
}

/* ---------------- 形状采样 ---------------- */
/* 每个形状返回一串归一化二维轮廓点（x 向右、y 向上，范围约 ±1） */
const SHAPES = {
  /* 圣诞礼盒：盒身 + 盒盖 + 竖缎带 + 蝴蝶结 */
  gift: function () {
    const pts = [];
    const line = function (x1, y1, x2, y2, n) {
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]);
      }
    };
    const box = function (x1, y1, x2, y2, n) {
      line(x1, y1, x2, y1, n); line(x2, y1, x2, y2, n);
      line(x2, y2, x1, y2, n); line(x1, y2, x1, y1, n);
    };
    const circle = function (cx, cy, rx, ry, n) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
      }
    };
    box(-0.62, -0.72, 0.62, 0.10, 16);      /* 盒身 */
    box(-0.70, 0.10, 0.70, 0.30, 16);       /* 盒盖 */
    line(0, -0.72, 0, 0.30, 26);           /* 竖缎带 */
    line(-0.70, -0.30, 0.70, -0.30, 22);   /* 横缎带 */
    circle(-0.24, 0.46, 0.20, 0.14, 20);   /* 蝴蝶结左 */
    circle(0.24, 0.46, 0.20, 0.14, 20);    /* 蝴蝶结右 */
    circle(0, 0.40, 0.07, 0.07, 10);
    return pts;
  },
  /* 圣诞铃铛：圆顶 + 外撇铃身 + 底缘 + 铃舌 + 顶环 */
  bell: function () {
    const pts = [];
    /* 圆顶：从左肩拱到右肩 */
    for (let i = 0; i <= 26; i++) {
      const a = Math.PI + (i / 26) * Math.PI;
      pts.push([Math.cos(a) * 0.30, 0.42 - Math.sin(a) * 0.24]);
    }
    /* 两侧铃身：从肩部外撇到铃口 */
    for (let i = 0; i <= 22; i++) {
      const t = i / 22;
      const x = 0.30 + 0.26 * Math.pow(t, 1.6);
      const y = 0.42 - 0.78 * t;
      pts.push([x, y]);
      pts.push([-x, y]);
    }
    /* 铃口：椭圆弧，向下鼓 */
    for (let i = 0; i <= 26; i++) {
      const a = Math.PI + (i / 26) * Math.PI;
      pts.push([Math.cos(a) * 0.56, -0.36 + Math.sin(a) * 0.09]);
    }
    /* 铃舌 */
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      pts.push([Math.cos(a) * 0.085, -0.50 + Math.sin(a) * 0.085]);
    }
    /* 顶部挂环 */
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      pts.push([Math.cos(a) * 0.075, 0.70 + Math.sin(a) * 0.075]);
    }
    return pts;
  },
  /* 圣诞棒棒糖：糖球螺旋 + 糖棍 */
  lolli: function () {
    const pts = [];
    for (let i = 0; i <= 110; i++) {
      const t = i / 110;
      const r = 0.14 + 0.44 * t;
      const a = t * Math.PI * 3.4;
      pts.push([Math.cos(a) * r, 0.26 + Math.sin(a) * r]);
    }
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      pts.push([0.022, 0.26 - 0.13 - t * 0.82]);
      pts.push([-0.022, 0.26 - 0.13 - t * 0.82]);
    }
    return pts;
  },
  /* 朱迪剪影：两只长耳朵 + 圆脑袋 */
  judy: function () {
    const pts = [];
    const ellipse = function (cx, cy, rx, ry, rot, n) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
        pts.push([
          cx + x * Math.cos(rot) - y * Math.sin(rot),
          cy + x * Math.sin(rot) + y * Math.cos(rot),
        ]);
      }
    };
    ellipse(0, -0.42, 0.36, 0.33, 0, 34);           /* 头 */
    ellipse(-0.20, 0.16, 0.095, 0.46, -0.17, 26);   /* 左耳 */
    ellipse(0.20, 0.16, 0.095, 0.46, 0.17, 26);     /* 右耳 */
    return pts;
  },
};

/* 从轮廓点里均匀取 n 个，并带一点抖动，避免看起来是"描边线" */
function sampleShape(kind, n) {
  const pts = SHAPES[kind]();
  const out = new Float32Array(n * 2);
  const L = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[(i * L / n + (Math.random() * 2 | 0)) % L | 0];
    out[i * 2] = p[0] + rand(-0.019, 0.019);
    out[i * 2 + 1] = p[1] + rand(-0.019, 0.019);
  }
  return out;
}

/* ---------------- 圆形烟花（常规爆发） ---------------- */
function spawnRadial() {
  const cs = camSpace();
  const origin = skySpot(false);
  const palette = pick(PALETTES);
  const count = REDUCE ? 110 : (Math.random() < 0.3 ? 240 : 280);
  const maxR = cs.halfH * rand(0.38, 0.56);
  const life = rand(2.8, 3.6);

  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const siz = new Float32Array(count);
  const alp = new Float32Array(count);
  const parts = [];

  for (let i = 0; i < count; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(rand(-1, 1));
    const sp = maxR * rand(0.52, 0.92);
    const vx = Math.sin(ph) * Math.cos(th) * sp;
    const vy = Math.cos(ph) * sp;
    const vz = Math.sin(ph) * Math.sin(th) * sp * 0.34;

    const base = _c.set(Math.random() < 0.16 ? HOT : (Math.random() < 0.66 ? palette[0] : pick(palette)));
    const bright = rand(0.72, 1.10);
    col[i * 3 + 0] = Math.min(1.2, base.r * bright);
    col[i * 3 + 1] = Math.min(1.2, base.g * bright);
    col[i * 3 + 2] = Math.min(1.2, base.b * bright);

    pos[i * 3 + 0] = origin.x;
    pos[i * 3 + 1] = origin.y;
    pos[i * 3 + 2] = origin.z;

    siz[i] = cs.halfH * rand(0.013, 0.030);
    if (Math.random() < 0.14) {
      siz[i] *= 1.9;
      col[i * 3 + 0] *= 0.75; col[i * 3 + 1] *= 0.75; col[i * 3 + 2] *= 0.75;
    }
    alp[i] = 0;

    parts.push({
      vx: vx, vy: vy, vz: vz,
      delay: rand(0, 0.62),
      flick: rand(0.55, 1.0),
      flickSpeed: rand(5, 15),
      life: life * rand(0.72, 1.05),
      shape: 0,
    });
  }

  commitBurst({
    pos, col, siz, alp, parts, origin,
    life, halfH: cs.halfH,
    grav: maxR * rand(0.26, 0.46),
    drag: rand(1.45, 2.05),
    flashColor: palette[0],
    flashScale: 0.070,
  });
}

/* ---------------- 形状烟花（礼盒 / 铃铛 / 棒棒糖 / 朱迪） ---------------- */
function spawnShape(kind) {
  const cs = camSpace();
  const origin = skySpot(true);
  const palette = SHAPE_COLORS[kind] || PALETTES[0];
  const count = REDUCE ? 200 : 420;
  const S = cs.halfH * rand(0.200, 0.255);      /* 形状整体尺度 */
  const pts = sampleShape(kind, count);

  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const siz = new Float32Array(count);
  const alp = new Float32Array(count);
  const parts = [];

  for (let i = 0; i < count; i++) {
    const dx = pts[i * 2] * S;
    const dy = pts[i * 2 + 1] * S;

    const base = _c.set(Math.random() < 0.12 ? HOT : pick(palette));
    const bright = rand(0.7, 1.0);
    col[i * 3 + 0] = Math.min(1.2, base.r * bright);
    col[i * 3 + 1] = Math.min(1.2, base.g * bright);
    col[i * 3 + 2] = Math.min(1.2, base.b * bright);

    pos[i * 3 + 0] = origin.x;
    pos[i * 3 + 1] = origin.y;
    pos[i * 3 + 2] = origin.z;

    siz[i] = cs.halfH * rand(0.011, 0.022);
    alp[i] = 0;

    const tForm = rand(0.55, 0.95);
    const d = Math.hypot(dx, dy) || 1;
    const disp = S * rand(0.10, 0.26);
    parts.push({
      shape: 1,
      dx: dx, dy: dy,
      tForm: tForm,
      hold: rand(0.7, 1.35),
      vx: (dx / d) * disp,
      vy: (dy / d) * disp + S * 0.05,
      delay: rand(0, 0.35),
      flick: rand(0.75, 1.0),
      flickSpeed: rand(4, 11),
      life: tForm + 1.5 + rand(0.5, 1.0),
    });
  }

  commitBurst({
    pos, col, siz, alp, parts, origin,
    life: 3.6, halfH: cs.halfH,
    grav: 0, drag: 0,
    flashColor: palette[0],
    flashScale: 0.05,
    shapeKind: kind,
  });
}

/* ---------------- 提交一个爆发 ---------------- */
function commitBurst(o) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(o.pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(o.col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(o.siz, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(o.alp, 1));

  const pts = new THREE.Points(geo, MAT);
  pts.frustumCulled = false;
  layer.add(pts);

  const flash = new THREE.Sprite(new THREE.SpriteMaterial({
    map: GLOW, color: new THREE.Color(o.flashColor),
    transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));
  flash.position.copy(o.origin);
  flash.scale.setScalar(o.halfH * o.flashScale);
  layer.add(flash);

  bursts.push({
    geo, pts, flash, parts: o.parts, origin: o.origin,
    age: 0, life: o.life, halfH: o.halfH,
    grav: o.grav, drag: o.drag,
    isShape: !!o.shapeKind,
    right: _right.clone(),
    up: _up.clone(),
  });

  state.bursts += 1;
  state.active = bursts.length;
  publish();
}

function spawnBurst(kind) {
  if (OFF || !layer.parent || !camera) return;
  if (bursts.length >= (REDUCE ? 1 : 3)) return;
  const k = kind || FORCE;
  if (k && SHAPES[k]) { spawnShape(k); return; }
  /* 三成左右放"形状烟花"，其余仍是常规爆发，两者混着才不腻 */
  if (!REDUCE && Math.random() < 0.34) {
    spawnShape(pick(['gift', 'bell', 'lolli', 'judy']));
  } else {
    spawnRadial();
  }
}

/* ---------------- 地面装饰：暖光晕 + 上升光尘 ---------------- */
const ground = new THREE.Group();
ground.name = 'ground-glow';
let groundInfo = null;
let groundMotes = null;
let groundBaseY = 0;
const ringLights = [];

/* 从场景里找出树的主体点云，量出它的底面与半径 */
function measureTree() {
  const scene = window.__scene;
  if (!scene) return null;
  let best = null, bestCount = 0;
  scene.traverse(function (o) {
    if (!o.isPoints || o === layer) return;
    const g = o.geometry;
    if (!g || !g.attributes || !g.attributes.position) return;
    const n = g.attributes.position.count;
    if (n > bestCount && n > 3000) { bestCount = n; best = o; }
  });
  if (!best) return null;
  const arr = best.geometry.attributes.position.array;
  const stride = Math.max(1, Math.floor(arr.length / 3 / 4000)) * 3;
  let minY = Infinity, maxR = 0;
  for (let i = 0; i < arr.length; i += stride) {
    const x = arr[i], y = arr[i + 1], z = arr[i + 2];
    if (!isFinite(x) || !isFinite(y) || !isFinite(z)) continue;
    if (y < minY) minY = y;
    const r = Math.hypot(x, z);
    if (r > maxR) maxR = r;
  }
  if (!isFinite(minY) || maxR <= 0) return null;
  return { baseY: minY, radius: maxR };
}

function buildGround(info) {
  if (NOGROUND || groundInfo) return;
  groundInfo = info;
  groundBaseY = info.baseY;
  const R = info.radius;

  /* 树根周围几盏贴着地面的暖光，像摆在雪地上的小灯，不做整屏泛光 */
  const ring = REDUCE ? 7 : 13;
  const ringTint = [0xffd9a0, 0xffc08a, 0xffe7c2, 0xffb79c];
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * Math.PI * 2 + rand(-0.16, 0.16);
    const r = R * rand(1.02, 1.30);
    const mat = new THREE.SpriteMaterial({
      map: GLOW, color: new THREE.Color(pick(ringTint)),
      transparent: true, opacity: 0.18,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(Math.cos(a) * r, info.baseY + rand(0.10, 0.55), Math.sin(a) * r);
    const sc = R * rand(0.34, 0.58);
    sp.scale.set(sc, sc * 0.78, 1);
    ground.add(sp);
    ringLights.push({
      sp: sp,
      base: rand(0.18, 0.30),
      tw: rand(0.35, 0.85),
      phase: Math.random() * Math.PI * 2,
      sc: sc,
    });
  }

  /* 上升光尘：贴着地面慢慢浮起来的细碎暖光 */
  const n = REDUCE ? 90 : 200;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const siz = new Float32Array(n);
  const alp = new Float32Array(n);
  const motes = [];
  const tint = [0xffd9a0, 0xffe9c4, 0xffb9a0, 0xd8f0d2, 0xffc9d2];

  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = R * rand(0.94, 1.42);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = info.baseY + rand(0.02, 1.5);
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;

    const base = _c.set(pick(tint));
    const b = rand(0.42, 0.82);
    col[i * 3] = base.r * b; col[i * 3 + 1] = base.g * b; col[i * 3 + 2] = base.b * b;
    siz[i] = rand(0.070, 0.160);
    alp[i] = 0;

    motes.push({
      x: x, z: z,
      speed: rand(0.10, 0.30),
      phase: Math.random() * Math.PI * 2,
      sway: rand(0.03, 0.10),
      baseY: info.baseY,
      top: info.baseY + rand(1.1, 2.2),
      tw: rand(0.6, 1.3),
      seed: Math.random() * 10,
    });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(siz, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alp, 1));

  groundMotes = { pts: new THREE.Points(geo, MAT), motes: motes, age: 0 };
  groundMotes.pts.frustumCulled = false;
  ground.add(groundMotes.pts);

  if (!ground.parent) {
    window.__scene.add(ground);
    state.ground = 1;
    publish();
  }
}

function tickGround(dt, t) {
  if (!groundMotes) return;
  const g = groundMotes;
  const p = g.pts.geometry.attributes.position;
  const a = g.pts.geometry.attributes.aAlpha;
  const arr = p.array;
  const alphaArr = a.array;

  for (let i = 0; i < g.motes.length; i++) {
    const m = g.motes[i];
    const i3 = i * 3;
    arr[i3 + 1] += m.speed * dt;
    const yy = arr[i3 + 1];
    if (yy > m.top) {
      arr[i3 + 1] = m.baseY + rand(0, 0.15);
    }
    arr[i3 + 0] = m.x + Math.sin(t * 0.5 + m.phase) * m.sway;
    arr[i3 + 2] = m.z + Math.cos(t * 0.42 + m.phase) * m.sway;

    const span = Math.max(0.001, m.top - m.baseY);
    const f = (arr[i3 + 1] - m.baseY) / span;
    /* 刚冒出来和快散尽时都很淡，中间微微呼吸一下 */
    const env = Math.sin(Math.PI * Math.min(1, Math.max(0, f)));
    const tw = 0.75 + 0.25 * Math.sin(t * m.tw + m.seed);
    alphaArr[i] = 0.78 * env * tw;
  }
  p.needsUpdate = true;
  a.needsUpdate = true;

  /* 地面小灯轻轻呼吸 */
  for (let i = 0; i < ringLights.length; i++) {
    const L = ringLights[i];
    const k = 0.55 + 0.45 * Math.sin(t * L.tw + L.phase);
    L.sp.material.opacity = L.base * (0.45 + k * 0.55);
    L.sp.scale.set(L.sc * (0.92 + 0.12 * k), L.sc * 0.78 * (0.92 + 0.12 * k), 1);
  }
}

/* ---------------- 主循环 ---------------- */
let last = performance.now();
let frame = 0;
let elapsed = 0;

function tick(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  elapsed += dt;
  frame++;

  if (frame % 10 === 0) pickCamera();

  if (camera && (frame % 4 === 0)) {
    const pm = camera.projectionMatrix.elements;
    const h = renderHeight || window.innerHeight || 800;
    uniforms.uPx.value = 0.5 * (pm[5] || 1.7) * h;
  }

  tickGround(dt, elapsed);

  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i];
    b.age += dt;

    const p = b.geo.attributes.position;
    const a = b.geo.attributes.aAlpha;
    const arr = p.array;
    const alphaArr = a.array;

    const fadeAll = Math.max(0, Math.min(1, (b.life - b.age) / (b.life * 0.55)));

    if (b.isShape) {
      for (let k = 0; k < b.parts.length; k++) {
        const q = b.parts[k];
        const i3 = k * 3;
        const tau = b.age - q.delay;
        if (tau <= 0) { alphaArr[k] = 0; continue; }

        let ox, oy, alpha;
        if (tau < q.tForm) {
          /* 阶段一：从中心飞向轮廓点，越接近越慢 */
          const e = easeOutCubic(tau / q.tForm);
          ox = q.dx * e;
          oy = q.dy * e;
          alpha = 0.15 + 0.85 * Math.min(1, tau / (q.tForm * 0.55));
        } else if (tau < q.tForm + q.hold) {
          /* 阶段二：停在轮廓上，轻轻呼吸 */
          const th = tau - q.tForm;
          const br = 1 + Math.sin(th * 2.2 + k) * 0.008;
          ox = q.dx * br;
          oy = q.dy * br;
          alpha = 1.0;
        } else {
          /* 阶段三：慢慢散开、往下飘一点，最后化掉 */
          const tt = tau - q.tForm - q.hold;
          const damp = (1 - Math.exp(-1.2 * tt)) / 1.2;
          ox = q.dx + q.vx * damp;
          oy = q.dy + q.vy * damp - tt * tt * b.halfH * 0.012;
          alpha = Math.max(0, 1 - tt / (q.life - q.tForm - q.hold));
        }

        const tw = 0.78 + 0.22 * Math.sin(b.age * q.flickSpeed + k);
        arr[i3 + 0] = b.origin.x + b.right.x * ox + b.up.x * oy;
        arr[i3 + 1] = b.origin.y + b.right.y * ox + b.up.y * oy;
        arr[i3 + 2] = b.origin.z + b.right.z * ox + b.up.z * oy;
        alphaArr[k] = Math.min(1, alpha * q.flick * tw * fadeAll * 1.30);
      }
    } else {
      for (let k = 0; k < b.parts.length; k++) {
        const q = b.parts[k];
        const i3 = k * 3;
        if (b.age < q.delay) { alphaArr[k] = 0; continue; }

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
    }

    p.needsUpdate = true;
    a.needsUpdate = true;

    const ft = Math.min(1, b.age / 0.62);
    b.flash.material.opacity = (1 - ft) * (1 - ft) * (b.isShape ? 0.3 : 0.42);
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

/* ---------------- 排期 ---------------- */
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

    const info = measureTree();
    if (info) buildGround(info);

    setTimeout(spawnBurst, 2600);
    schedule();
  }
  return true;
}

const waitScene = setInterval(function () {
  if (attach()) {
    clearInterval(waitScene);
    pickCamera();
    /* 树是分帧长出来的，量到的包围盒可能偏小，过一会儿再补测一次地面 */
    setTimeout(function () {
      if (!groundInfo) {
        const info = measureTree();
        if (info) buildGround(info);
      }
    }, 4000);
  }
}, 80);

/* 页面切走就暂停计时，回来再续，避免后台白跑 */
let hiddenAt = 0;
document.addEventListener('visibilitychange', function () {
  if (document.hidden) {
    hiddenAt = performance.now();
  } else {
    if (hiddenAt) { last = performance.now(); hiddenAt = 0; }
  }
});

window.__fireworks = {
  spawn: function (kind) { spawnBurst(kind); },
  state: function () { return Object.assign({}, state, { ground: !!groundInfo }); },
  shape: function (kind) { spawnShape(kind || 'gift'); },
};