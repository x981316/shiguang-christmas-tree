import * as THREE from 'three';

/* 把 Q 版朱迪做成圣诞树上的「挂饰」（金色描边吊牌 + 挂帽 + 吊绳），
   和礼盒 / 彩球 / 铃铛 / 蝴蝶结一起挂在树身上，随整棵树一起旋转、随挂饰一起隐藏。 */

const state = { ready: false, meshes: 0, tries: 0, note: '' };
function publish() {
  try { document.documentElement.setAttribute('data-judy', JSON.stringify(state)); } catch (e) {}
}

/* 抓取场景 */
const OD = THREE.Object3D.prototype;
const add0 = OD.add;
OD.add = function () {
  if (this.isScene) window.__scene = this;
  return add0.apply(this, arguments);
};

const GOLD = new THREE.MeshStandardMaterial({
  color: 0xd9b978, metalness: 0.92, roughness: 0.26, emissive: 0x2b1e07,
});
const GOLD_DARK = new THREE.MeshStandardMaterial({
  color: 0xa9843f, metalness: 0.9, roughness: 0.34, emissive: 0x1d1404,
});

const RED = new THREE.MeshStandardMaterial({ color: 0xb3142c, metalness: 0.35, roughness: 0.42, emissive: 0x2a0306 });

function domeGeometry(radius) {
  const geo = new THREE.CircleGeometry(radius, 72);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const d = Math.sqrt(x * x + y * y) / radius;
    p.setZ(i, (1 - d * d) * radius * 0.30);
  }
  p.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function medallion(tex, radius) {
  const g = new THREE.Group();
  g.name = 'judy-ornament';

  const faceMat = new THREE.MeshStandardMaterial({
    map: tex, color: 0xd6d2cb, metalness: 0.06, roughness: 0.55, side: THREE.DoubleSide,
  });

  /* 金币厚度（侧壁），从侧面看也是实体挂饰而不是薄片 */
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.058, 72, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xc9a45e, metalness: 0.92, roughness: 0.3 })
  );
  body.rotation.x = Math.PI / 2;

  const front = new THREE.Mesh(domeGeometry(radius), faceMat);
  front.position.z = 0.029;

  const back = new THREE.Mesh(domeGeometry(radius), faceMat);
  back.rotation.y = Math.PI;
  back.position.z = -0.029;

  const bezelF = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.003, 0.013, 14, 72), GOLD);
  bezelF.position.z = 0.029;
  const bezelB = bezelF.clone();
  bezelB.position.z = -0.029;

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.05, 18), GOLD);
  cap.position.y = radius + 0.026;

  /* 红色小蝴蝶结 */
  const bowL = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), RED);
  bowL.scale.set(1.15, 0.62, 0.5);
  bowL.position.set(-0.037, radius + 0.07, 0.012);
  bowL.rotation.z = 0.55;
  const bowR = bowL.clone();
  bowR.position.x = 0.037;
  bowR.rotation.z = -0.55;
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.019, 12, 10), RED);
  knot.position.set(0, radius + 0.068, 0.016);

  const loop = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.007, 10, 22), GOLD_DARK);
  loop.position.y = radius + 0.108;

  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.09, 8), GOLD_DARK);
  string.position.y = radius + 0.155;

  g.add(body, front, back, bezelF, bezelB, cap, bowL, bowR, knot, loop, string);
  return g;
}

function treeRadius(y) {
  return Math.max(0.3, (1.5 - 0.42 * y) * 1.16);
}

const WANT = [
  { src: './judy/judy-face.jpg', y: 1.32, theta: 0.16, radius: 0.2, scale: 1.95 },
  { src: './judy/judy-orn-gift.jpg', y: 0.30, theta: -1.22, radius: 0.2, scale: 2.0 },
  { src: './judy/judy-orn-star.jpg', y: -0.72, theta: 2.15, radius: 0.2, scale: 2.05 },
  { src: './judy/judy-orn-body.jpg', y: -1.78, theta: -2.5, radius: 0.2, scale: 2.15 },
];

const placed = [];
let host = null;
let treeGroup = null;

async function build(target) {
  const loader = new THREE.TextureLoader();
  loader.setCrossOrigin('anonymous');
  for (const item of WANT) {
    let tex = null;
    try {
      tex = await loader.loadAsync(item.src);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
    } catch (e) {
      state.note = 'tex-fail:' + item.src;
      continue;
    }
    const m = medallion(tex, item.radius);
    const r = treeRadius(item.y);
    m.position.set(Math.sin(item.theta) * r, item.y, Math.cos(item.theta) * r);
    m.rotation.y = item.theta;
    m.scale.setScalar(item.scale);
    m.userData.judy = true;
    if (location.hash === '#judytest') {
      m.position.set(-2.3, 1.3, 0.4);
      m.rotation.y = 0;
      m.scale.setScalar(2.4);
    }
    host.add(m);
    placed.push(m);
    state.meshes++;
  }
  state.info = placed.map((m) => ({
    p: [m.position.x, m.position.y, m.position.z].map((v) => Math.round(v * 100) / 100),
  }));
  state.ready = true;
  publish();
}

/* 每帧跟随挂饰组所在父级的变换，保证和整棵树一起转 */
let frame = 0;
function follow() {
  if (host && treeGroup) {
    treeGroup.updateWorldMatrix(true, false);
    host.matrixAutoUpdate = false;
    host.matrix.copy(treeGroup.matrixWorld);
    host.matrixWorldNeedsUpdate = true;
    host.visible = treeGroup.visible && (!decRef || decRef.visible);
    frame++;
    if (frame % 45 === 0 && placed[0]) {
      const v = new THREE.Vector3();
      placed[0].getWorldPosition(v);
      state.p = [v.x, v.y, v.z].map((n) => Math.round(n * 1000) / 1000);
      publish();
    }
  }
  requestAnimationFrame(follow);
}

let started = false;
let decRef = null;
function ensure() {
  const scene = window.__scene;
  state.tries++;
  if (!scene) { publish(); return; }
  let dec = null;
  scene.traverse((o) => {
    if (dec || !o.isGroup || o === scene) return;
    if (o.children.length >= 8) {
      const allPlain = o.children.every((c) => c.isMesh && c.material && c.material.vertexColors);
      if (allPlain) dec = o;
    }
  });
  if (!dec || !dec.parent) { publish(); return; }
  decRef = dec;
  if (!host) {
    host = new THREE.Group();
    host.name = 'judy-host';
    scene.add(host);
    treeGroup = dec.parent;
    requestAnimationFrame(follow);
  }
  if (started) return;
  started = true;
  build(treeGroup);
}

setInterval(() => { try { ensure(); } catch (e) { state.note = 'err:' + e.message; publish(); } }, 1200);
document.addEventListener('visibilitychange', () => { try { ensure(); } catch (e) {} });