import * as THREE from 'three';

/* 流星特效（统一方向版 · 屏幕锚定）
   - 所有流星一律从画面左外侧出发，划过上方天边到右侧，方向一致、彼此平行
   - 路径在相机空间里计算（每帧按当前相机换算），所以相机自转时流星仍然稳定地"从左往右"
   - 细针状尾迹 + 小亮点头，穿过整幅画面约 2.4~3 秒；间隔 6~12 秒一颗
   - 地址后加 ?meteordemo 可缩短间隔方便预览 */

const DEMO = /meteordemo/.test(location.search);
const OFF = /nometeor/.test(location.search);

const state = { ready: false, spawned: 0, active: 0, note: '' };
function publish() {
  try {
    state.cam = !!camera;
    document.documentElement.setAttribute('data-meteor', JSON.stringify(state));
  } catch (e) {}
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

/* ---- 抓相机：页面里有若干占位相机（fov 为负、位置在原点），需要挑出真正在出画的那台 ---- */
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

if (THREE.WebGLRenderer && THREE.WebGLRenderer.prototype) {
  const r0 = THREE.WebGLRenderer.prototype.render;
  THREE.WebGLRenderer.prototype.render = function (sceneArg, camArg) {
    if (camArg && camArg.isCamera && camArg.isPerspectiveCamera) {
      seenCams.add(camArg);
      if (!camera) camera = camArg;
    }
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

const SEG = 20;
const layer = new THREE.Group();
layer.name = 'meteor-layer';

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.16, 'rgba(255,250,235,0.92)');
  g.addColorStop(0.34, 'rgba(255,236,200,0.30)');
  g.addColorStop(0.62, 'rgba(255,220,170,0.06)');
  g.addColorStop(1.0, 'rgba(255,200,140,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const GLOW = glowTexture();

const meteors = [];
let scene = null;
let last = performance.now();
let frame = 0;

function rand(a, b) { return a + Math.random() * (b - a); }

function attach() {
  if (!scene || layer.parent) return;
  scene.add(layer);
  state.ready = true;
  publish();
  if (/mtest/.test(location.search)) buildTest();
  requestAnimationFrame(tick);
  scheduleSpawn();
}

/* 调试：在屏幕四角各放一个彩色实心球，确认投影换算是否正确 */
function buildTest() {
  const pts = [[-0.8, 0.8, 0xff0000], [0.8, 0.8, 0x00ff00], [-0.8, -0.8, 0x0080ff], [0.8, -0.8, 0xff00ff], [0, 0, 0xffffff]];
  const run = function () {
    pickCamera();
    if (!camera) { requestAnimationFrame(run); return; }
    camera.updateMatrixWorld();
    camera.getWorldPosition(_camPos);
    const pm = camera.projectionMatrix.elements;
    const dist = _camPos.length() + 5;
    const halfH = Math.abs(dist / pm[5]);
    state.camInfo = {
      type: camera.type, fov: camera.fov, aspect: camera.aspect,
      pos: [_camPos.x.toFixed(2), _camPos.y.toFixed(2), _camPos.z.toFixed(2)],
      pm: [pm[0].toFixed(3), pm[5].toFixed(3), pm[8].toFixed(3)],
      len: _camPos.length().toFixed(2),
    };
    publish();
    const geo = new THREE.SphereGeometry(0.35, 12, 12);
    pts.forEach(function (it) {
      const dir = new THREE.Vector3().set(it[0], it[1], 0.5).unproject(camera).sub(_camPos).normalize();
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: it[2] }));
      m.position.copy(_camPos).addScaledVector(dir, dist);
      m.scale.setScalar(halfH * 0.12 / 0.35);
      layer.add(m);
    });
  };
  requestAnimationFrame(run);
}

const _camPos = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

const _tmp = new THREE.Vector3();
const _dirA = new THREE.Vector3();
const _dirB = new THREE.Vector3();

/* 直接按投影矩阵反算：屏幕坐标 (u,y) 对应的世界射线方向，兼容各种 fov / viewOffset */
function rayAt(u, y, out) {
  out.set(u, y, 0.5).unproject(camera).sub(_camPos).normalize();
  return out;
}

function camSpace() {
  camera.updateMatrixWorld();
  camera.getWorldPosition(_camPos);
  _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
  _fwd.setFromMatrixColumn(camera.matrixWorld, 2).normalize().negate();
  const dist = _camPos.length() + 6;                   /* 放在树后方，像远处天边 */
  const pm = camera.projectionMatrix.elements;
  const halfH = pm[5] ? Math.abs(dist / pm[5]) : dist * Math.tan((camera.fov * Math.PI / 180) / 2);
  const halfW = pm[0] ? Math.abs(dist / pm[0]) : halfH * (camera.aspect || 1.5);
  return { dist, halfH, halfW };
}

function spawn() {
  if (OFF) return;
  if (!scene || !layer.parent || !camera) return;
  if (meteors.length >= 2) return;

  const life = rand(2.4, 3.0);
  const vertCount = (SEG + 1) * 4;
  const pos = new Float32Array(vertCount * 3);
  const col = new Float32Array(vertCount * 3);
  const idx = [];
  for (let i = 0; i < SEG; i++) {
    const base = i * 4, nxt = (i + 1) * 4;
    idx.push(base + 0, base + 1, nxt + 0, base + 1, nxt + 1, nxt + 0);
    idx.push(base + 2, base + 3, nxt + 2, base + 3, nxt + 3, nxt + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const ribbon = new THREE.Mesh(geo, mat);
  ribbon.frustumCulled = false;

  const head = new THREE.Sprite(new THREE.SpriteMaterial({
    map: GLOW, color: 0xfff7e4, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false,
  }));

  layer.add(ribbon);
  layer.add(head);

  meteors.push({
    geo, mat, ribbon, head,
    u: -1.08,                        /* 从左外侧入场（NDC 横向位置） */
    yN: rand(0.88, 1.06),            /* 起点在画面上方天空、左上角一带 */
    slope: rand(0.34, 0.44),         /* 每走 1 个 u 往下掉多少 → 斜着划向右下 */
    lenN: rand(0.34, 0.46),          /* 尾迹长度（相对画面半高） */
    life, age: 0,
    speedU: 2.2 / life,
    warm: rand(0.96, 1.0),
  });
  state.spawned += 1;
  state.active = meteors.length;
  publish();
}

const _viewDir = new THREE.Vector3();
const _side1 = new THREE.Vector3();
const _side2 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _head = new THREE.Vector3();

function tick(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  frame++;

  if (frame % 6 === 0) pickCamera();
  if (camera) camera.getWorldDirection(_viewDir);

  let cs = null;
  if (camera && meteors.length) cs = camSpace();

  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i];
    m.age += dt;
    m.u += m.speedU * dt;

    if (cs) {
      const yN = m.yN - m.slope * (m.u + 1.08);
      rayAt(m.u, yN, _dirA);
      rayAt(m.u + 0.5, yN - m.slope * 0.5, _dirB);
      _head.copy(_camPos).addScaledVector(_dirA, cs.dist);

      _dir.copy(_dirB).sub(_dirA).normalize();
      const len = m.lenN * cs.halfH;
      const wScale = cs.halfH / 4.2;

      const p = m.geo.attributes.position;
      const c = m.geo.attributes.color;

      _side1.crossVectors(_dir, _viewDir);
      if (_side1.lengthSq() < 1e-6) _side1.set(0, 1, 0);
      _side1.normalize();
      _side2.crossVectors(_dir, _side1).normalize();

      for (let k = 0; k <= SEG; k++) {
        const t = k / SEG;
        const cx = _head.x - _dir.x * len * t;
        const cy = _head.y - _dir.y * len * t;
        const cz = _head.z - _dir.z * len * t;

        const w1 = (0.020 * Math.pow(1 - t, 1.4) + 0.0012) * wScale;
        const w2 = (0.011 * Math.pow(1 - t, 1.4) + 0.0008) * wScale;

        const b = k * 4;
        p.setXYZ(b + 0, cx + _side1.x * w1, cy + _side1.y * w1, cz + _side1.z * w1);
        p.setXYZ(b + 1, cx - _side1.x * w1, cy - _side1.y * w1, cz - _side1.z * w1);
        p.setXYZ(b + 2, cx + _side2.x * w2, cy + _side2.y * w2, cz + _side2.z * w2);
        p.setXYZ(b + 3, cx - _side2.x * w2, cy - _side2.y * w2, cz - _side2.z * w2);

        const f = Math.pow(1 - t, 2.0) * 1.26 * m.warm;
        c.setXYZ(b + 0, f, f * 0.93, f * 0.78);
        c.setXYZ(b + 1, f, f * 0.93, f * 0.78);
        c.setXYZ(b + 2, f * 0.85, f * 0.85, f * 0.78);
        c.setXYZ(b + 3, f * 0.85, f * 0.85, f * 0.78);
      }
      p.needsUpdate = true;
      c.needsUpdate = true;

      m.head.position.copy(_head);
      m.head.scale.setScalar(cs.halfH * 0.062);
    }

    const fadeIn = Math.min(1, m.age / 0.28);
    const fadeOut = Math.max(0, Math.min(1, (m.life - m.age) / 0.5));
    const alpha = Math.min(fadeIn, fadeOut);
    m.mat.opacity = alpha;
    m.head.material.opacity = alpha * 0.95;

    if (m.u > 1.12 || m.age >= m.life) {
      layer.remove(m.ribbon);
      layer.remove(m.head);
      m.geo.dispose();
      m.mat.dispose();
      m.head.material.dispose();
      meteors.splice(i, 1);
      state.active = meteors.length;
      publish();
    }
  }

  if (frame % 20 === 0) { state.active = meteors.length; publish(); }
  requestAnimationFrame(tick);
}

function scheduleSpawn() {
  const gap = DEMO ? rand(1600, 2600) : rand(6000, 12000);
  setTimeout(function () {
    spawn();
    if (Math.random() < 0.22) setTimeout(function () { spawn(); }, rand(700, 1400));
    scheduleSpawn();
  }, gap);
}

const waitScene = setInterval(function () {
  scene = window.__scene || null;
  if (scene) {
    clearInterval(waitScene);
    attach();
  }
}, 60);

state.note = DEMO ? 'demo' : 'loading';
publish();