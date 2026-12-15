/*
  Hero 3D model: the Sojourner rover, the UR5e arm and the keyboard from
  the Webots world, frozen with the arm pressing a key (assets/model/,
  made by tools/build_model.py). Visitors drag to look from any angle.

  Colours come from the site palette, not from the simulation: every
  surface is a matte tone between the page's dark and light ink, and the
  arm's joint caps and the key legends use the accent colour. The tones
  switch with the Light/Dark button.

  The scene file is Webots' X3D dialect (.w3d). Webots is Z-up, three.js
  is Y-up, so the whole scene sits in one group rotated -90° about X.
*/
import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { RoomEnvironment } from "three/addons/RoomEnvironment.js";
import { toCreasedNormals } from "three/addons/BufferGeometryUtils.js";

const PALETTE = {
  dark: { low: 0x2c2e29, high: 0xe2e1d8, accent: 0xd4fa50 },
  light: { low: 0x2a2c27, high: 0xd3d1c7, accent: 0x9ab81c },
};

const host = document.querySelector("[data-rover3d]");
if (host) start(host).catch((err) => {
  console.error("[rover3d]", err);
  host.classList.add("is-failed");
  const status = host.querySelector(".rover3d-status");
  if (status) status.textContent = "3D view unavailable in this browser";
});

async function start(host) {
  const base = host.dataset.rover3d.replace(/\/?$/, "/");

  // The canvas never takes part in layout: the host's aspect ratio sets
  // the size, even if the stylesheet is stale or missing.
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;";
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;

  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.01;
  Object.assign(key.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.1, far: 6 });
  const fill = new THREE.DirectionalLight(0xffffff, 0.6);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.9);
  scene.add(key, key.target, fill, hemi);

  // ---------------------------------------------------------------- load
  const w3d = await fetch(base + "scene.w3d").then(ok).then((r) => r.text());
  const doc = new DOMParser().parseFromString(w3d, "application/xml");
  const loader = new W3DLoader(base);
  const world = await loader.build(doc.querySelector("Scene"));
  world.rotation.x = -Math.PI / 2;
  scene.add(world);
  world.updateMatrixWorld(true);

  // Frame the rover, arm and keyboard; the tall camera mast may run off
  // the top.
  const box = new THREE.Box3();
  const part = new THREE.Box3();
  world.traverse((o) => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    part.setFromObject(o);
    if (part.max.y - part.min.y > 0.8 || part.min.y > 0.9) return;
    box.union(part);
  });
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(size.x, size.z) * 1.2, 64),
    new THREE.ShadowMaterial({ opacity: 0.3 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(center.x, box.min.y + 0.001, center.z);
  ground.receiveShadow = true;
  scene.add(ground);
  key.target.position.copy(center);
  key.position.copy(center).add(new THREE.Vector3(1.2, 2.8, -0.6));
  fill.position.copy(center).add(new THREE.Vector3(-2, 1, 1.5));

  // ---------------------------------------------------------------- view
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  const target = center.clone().setY(center.y - size.y * 0.06);
  const dir = new THREE.Vector3(1.0, 0.45, -0.5).normalize();   // keys in view
  const radius = Math.max(size.x, size.y, size.z);
  camera.position.copy(target).addScaledVector(dir, radius * 3.1);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(target);
  controls.enablePan = false;
  controls.enableZoom = false;          // the wheel keeps scrolling the page
  controls.minPolarAngle = 0.3;
  controls.maxPolarAngle = 1.5;
  controls.update();
  // On touch screens a vertical swipe still scrolls the page; a
  // sideways drag turns the model.
  canvas.style.touchAction = "pan-y";

  const render = () => renderer.render(scene, camera);
  controls.addEventListener("change", render);

  const recolor = () => {
    const mode = document.documentElement.dataset.mode === "light" ? "light" : "dark";
    loader.applyPalette(PALETTE[mode]);
    hemi.groundColor.set(mode === "light" ? 0x8a887f : 0x0d0e0c);
    ground.material.opacity = mode === "light" ? 0.22 : 0.45;
    render();
  };
  new MutationObserver(recolor).observe(document.documentElement, {
    attributes: true, attributeFilter: ["data-mode"],
  });

  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  };
  host.prepend(canvas);
  new ResizeObserver(resize).observe(host);
  resize();
  recolor();
  host.classList.add("is-ready");
}

function ok(r) {
  if (!r.ok) throw new Error(r.status + " " + r.url);
  return r;
}

const nums = (s) => s.trim().split(/[\s,]+/).map(Number);

/* ------------------------------------------------------------------ w3d */
class W3DLoader {
  constructor(base) {
    this.base = base;
    this.defs = new Map();         // "n123" -> element, for USE
    this.geometries = new Map();
    this.materials = new Map();
    this.meshFiles = new Map();
    this.tones = [];               // [material, tone 0..1 or "accent"]
    this.pending = [];
  }

  async build(sceneEl) {
    for (const el of sceneEl.querySelectorAll("[id]")) this.defs.set(el.id, el);
    const root = new THREE.Group();
    for (const el of sceneEl.children) {
      const obj = this.node(el);
      if (obj) root.add(obj);
    }
    await Promise.all(this.pending);
    return root;
  }

  applyPalette({ low, high, accent }) {
    const lo = new THREE.Color(low), hi = new THREE.Color(high);
    for (const [m, tone] of this.tones) {
      if (tone === "accent") m.color.set(accent);
      else m.color.copy(lo).lerp(hi, tone);
    }
  }

  // A simulation colour becomes a tone on the site's dark-to-light ramp;
  // strongly coloured accents (UR5e joint caps, key legends) use the
  // site accent instead.
  paletteMaterial(rgb) {
    const [r, g, b] = rgb;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const saturation = max ? (max - min) / max : 0;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const accent = (b > r && saturation > 0.3 && lum > 0.5) || (r > 0.8 && g < 0.2 && b < 0.2);
    const m = new THREE.MeshStandardMaterial({
      roughness: 0.82, metalness: 0, side: THREE.DoubleSide,
    });
    this.tones.push([m, accent ? "accent" : Math.min(1, 0.12 + 0.95 * Math.pow(lum, 0.75))]);
    return m;
  }

  ref(el) {
    const use = el.getAttribute("USE");
    if (!use) return el;
    return this.defs.get(use.startsWith("n") ? use : "n" + use) || el;
  }

  node(el) {
    switch (el.tagName) {
      case "Transform": case "Pose": case "Solid": case "Robot": case "Group": {
        const src = this.ref(el);
        const g = new THREE.Group();
        const t = src.getAttribute("translation");
        const r = src.getAttribute("rotation");
        const s = src.getAttribute("scale");
        if (t) g.position.fromArray(nums(t));
        if (r) {
          const [x, y, z, a] = nums(r);
          g.quaternion.setFromAxisAngle(new THREE.Vector3(x, y, z).normalize(), a);
        }
        if (s) g.scale.fromArray(nums(s));
        for (const c of src.children) {
          const o = this.node(c);
          if (o) g.add(o);
        }
        return g;
      }
      case "Shape": return this.shape(this.ref(el));
      case "CadShape": return this.cad(el);
      default: return null;
    }
  }

  shape(el) {
    let appearance = null, geometryEl = null;
    for (const c of el.children) {
      if (c.tagName.endsWith("Appearance")) appearance = c;
      else geometryEl = c;
    }
    if (!geometryEl) return null;
    const mesh = new THREE.Mesh(undefined, this.material(appearance));
    mesh.castShadow = mesh.receiveShadow = true;
    const geo = this.geometry(geometryEl);
    if (geo instanceof Promise) {
      mesh.visible = false;
      this.pending.push(geo.then((g) => { mesh.geometry = g; mesh.visible = true; }));
    } else if (geo) {
      mesh.geometry = geo;
    } else {
      return null;
    }
    return mesh;
  }

  material(el) {
    if (!el) return this.paletteMaterial([0.7, 0.7, 0.7]);
    el = this.ref(el);
    if (!this.materials.has(el.id)) {
      const color = el.tagName === "PBRAppearance"
        ? el.getAttribute("baseColor") || "1 1 1"
        : el.querySelector("Material")?.getAttribute("diffuseColor") || "0.8 0.8 0.8";
      this.materials.set(el.id, this.paletteMaterial(nums(color)));
    }
    return this.materials.get(el.id);
  }

  geometry(el) {
    el = this.ref(el);
    if (this.geometries.has(el.id)) return this.geometries.get(el.id);
    let g = null;
    const n = (a, d) => Number(el.getAttribute(a) ?? d);
    switch (el.tagName) {
      case "Box": g = new THREE.BoxGeometry(...nums(el.getAttribute("size") || "0.1 0.1 0.1")); break;
      case "Sphere": g = new THREE.SphereGeometry(n("radius", 1), 32, 16); break;
      case "Cylinder":
        g = new THREE.CylinderGeometry(n("radius", 1), n("radius", 1), n("height", 2), 32);
        g.rotateX(Math.PI / 2);                      // Webots axis is Z
        break;
      case "Capsule":
        g = new THREE.CapsuleGeometry(n("radius", 1), n("height", 2), 8, 24);
        g.rotateX(Math.PI / 2);
        break;
      case "IndexedFaceSet": g = this.faceSet(el); break;
      case "Mesh": g = this.binary(el.getAttribute("url")).then((parts) => parts[0].geometry); break;
    }
    this.geometries.set(el.id, g);
    return g;
  }

  faceSet(el) {
    const point = nums(this.ref(el.querySelector("Coordinate")).getAttribute("point"));
    const ci = nums(el.getAttribute("coordIndex"));
    const pos = [];
    let face = [];
    const flush = () => {
      for (let k = 1; k + 1 < face.length; k++) {
        for (const j of [face[0], face[k], face[k + 1]]) {
          pos.push(point[3 * j], point[3 * j + 1], point[3 * j + 2]);
        }
      }
      face = [];
    };
    for (const j of ci) {
      if (j < 0) flush(); else face.push(j);
    }
    flush();
    let g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const crease = Number(el.getAttribute("creaseAngle") || 0);
    if (crease > 0) g = toCreasedNormals(g, crease);
    else g.computeVertexNormals();
    return g;
  }

  cad(el) {
    const g = new THREE.Group();
    this.pending.push(this.binary(el.getAttribute("url")).then((parts) => {
      for (const p of parts) {
        const mesh = new THREE.Mesh(p.geometry, this.paletteMaterial(p.color || [0.5, 0.5, 0.5]));
        mesh.castShadow = mesh.receiveShadow = true;
        g.add(mesh);
      }
    }));
    return g;
  }

  // Meshes written by tools/build_model.py: quantized positions,
  // int8 normals, uint16/uint32 indices.
  binary(url) {
    url = url.replace(/^"|"$/g, "");
    if (!this.meshFiles.has(url)) {
      this.meshFiles.set(url, fetch(this.base + url).then(ok).then((r) => r.arrayBuffer()).then((buf) => {
        const headLen = new DataView(buf).getUint32(0, true);
        const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, headLen)));
        const data = 4 + headLen;
        return head.parts.map((p) => {
          const q = new Uint16Array(buf, data + p.pos, p.count * 3);
          const pos = new Float32Array(p.count * 3);
          for (let i = 0; i < pos.length; i++) {
            const a = i % 3;
            pos[i] = p.min[a] + (q[i] / 65535) * (p.max[a] - p.min[a]);
          }
          const nor = new Int8Array(buf, data + p.nor, p.count * 3);
          const idx = p.wide
            ? new Uint32Array(buf, data + p.idx, p.indices)
            : new Uint16Array(buf, data + p.idx, p.indices);
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
          g.setIndex(new THREE.BufferAttribute(idx, 1));
          if (nor.some((v) => v !== 0)) g.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
          else g.computeVertexNormals();
          return { geometry: g, color: p.color };
        });
      }));
    }
    return this.meshFiles.get(url);
  }
}
