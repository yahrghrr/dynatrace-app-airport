import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { useApp } from "../state";
import { hotspots, type Health, type Hotspot } from "../sim";
import { useTenantProblems } from "../data";
import { C, HEALTH, HEALTH_LABEL, Badge, Dot, HealthBadge, LiveTag, Page, Panel, SimTag, ago } from "../components/ui";
import { AskAi } from "../components/widgets";
import { DtLink, dt } from "../links";

type Domain = Hotspot["domain"] | "All";
const DOMAINS: Domain[] = ["All", "IT", "OT", "Network", "Security", "Infra"];
const DOMAIN_COLOR: Record<string, string> = { IT: C.cyan, OT: C.orange, Network: C.blue, Security: C.magenta, Infra: C.violet, All: C.text };

const VIEWS: Record<string, { pos: [number, number, number]; target: [number, number, number] }> = {
  Overview: { pos: [150, 125, 175], target: [0, 0, 15] },
  "Main Terminal": { pos: [70, 70, 150], target: [0, 5, 60] },
  Satellite: { pos: [-90, 80, -140], target: [0, 5, -45] },
  "Top-down": { pos: [0, 420, 1], target: [0, 0, 0] },
};

// map extents for the heatmap texture
const EXT = { x0: -220, x1: 220, z0: -170, z1: 150 };

type Scene3D = {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  scene: THREE.Scene;
  heatCanvas: HTMLCanvasElement;
  heatTex: THREE.CanvasTexture;
  spots: Map<string, { group: THREE.Group; core: THREE.Mesh; ring: THREE.Mesh; beam: THREE.Mesh; pos: THREE.Vector3 }>;
  fly?: { fromPos: THREE.Vector3; toPos: THREE.Vector3; fromT: THREE.Vector3; toT: THREE.Vector3; t: number };
};

const hcol = (h: Health) => new THREE.Color(HEALTH[h]);

// ---------------------------------------------------------------------------
// scene construction
// ---------------------------------------------------------------------------
function buildAirport(scene: THREE.Scene) {
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.55 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, metalness: 0.6, roughness: 0.2, transparent: true, opacity: 0.55, emissive: 0x0b1a4a, emissiveIntensity: 0.6 });
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.4, roughness: 0.55, transparent: true, opacity: 0.78, emissive: 0x0a1430, emissiveIntensity: 0.8 });

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material = bodyMat, rotY = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    scene.add(m);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), edgeMat);
    e.position.copy(m.position);
    e.rotation.copy(m.rotation);
    scene.add(e);
    return m;
  };

  // ground + grid
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 700), new THREE.MeshStandardMaterial({ color: 0x050a1a, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  scene.add(ground);
  const grid = new THREE.GridHelper(900, 90, 0x1e3a8a, 0x0f1d45);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.35;
  scene.add(grid);

  // apron
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(260, 190), new THREE.MeshStandardMaterial({ color: 0x0c1630, roughness: 0.9 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.02, -5);
  scene.add(apron);

  // runways (14L/32R west, 14R/32L east)
  const lightsGeo = new THREE.BufferGeometry();
  const lp: number[] = [];
  [-165, 165].forEach((x, ri) => {
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(14, 420), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.8 }));
    rw.rotation.x = -Math.PI / 2;
    rw.position.set(x, 0.05, -10);
    scene.add(rw);
    for (let z = -215; z <= 195; z += 18) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 8), new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
      dash.rotation.x = -Math.PI / 2;
      dash.position.set(x, 0.08, z);
      scene.add(dash);
    }
    for (let z = -218; z <= 198; z += 10) {
      lp.push(x - 7.5, 0.4, z, x + 7.5, 0.4, z);
    }
    // taxiway to apron
    const tw = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x) - 120, 5), new THREE.MeshStandardMaterial({ color: 0x0f1b3d }));
    tw.rotation.x = -Math.PI / 2;
    tw.position.set(x / 2 + (ri ? 60 : -60) / 2, 0.04, 20);
    scene.add(tw);
  });
  lightsGeo.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
  scene.add(new THREE.Points(lightsGeo, new THREE.PointsMaterial({ color: 0x67e8f9, size: 1.6, sizeAttenuation: true })));

  // Main Terminal Building with canopy roof (hyperbolic-paraboloid "umbrellas")
  box(96, 8, 34, 0, 4, 62);
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.5, roughness: 0.35, emissive: 0x1e3a8a, emissiveIntensity: 0.25, side: THREE.DoubleSide });
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 2; j++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(9.5, 5, 4, 1, true), roofMat);
      cone.rotation.y = Math.PI / 4;
      cone.rotation.x = Math.PI;
      cone.position.set(-40 + i * 16, 11, 54 + j * 16);
      scene.add(cone);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 3, 8), roofMat);
      col.position.set(-40 + i * 16, 8.5, 54 + j * 16);
      scene.add(col);
    }
  }
  // connector + Contact Pier (gates A/B west, G/H east)
  box(18, 6, 14, 0, 3, 40);
  box(210, 6, 12, 0, 3, 30);
  // Satellite building: X-shaped with central glass dome
  box(150, 7, 13, 0, 3.5, -45, bodyMat, Math.PI / 5);
  box(150, 7, 13, 0, 3.5, -45, bodyMat, -Math.PI / 5);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(16, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glassMat);
  dome.position.set(0, 7, -45);
  scene.add(dome);
  // landside: car park, data centre, KLIA mosque-ish dome landmark
  box(60, 10, 22, -60, 5, 100);
  box(14, 9, 12, -60, 4.5, 72);
  box(18, 5, 10, -28, 2.5, 82);

  // Aerotrain track (underground in reality; drawn as a glowing link)
  const track = new THREE.Mesh(new THREE.BoxGeometry(2, 0.5, 72), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.6 }));
  track.position.set(0, 0.3, -6);
  scene.add(track);
  const train = new THREE.Mesh(new THREE.BoxGeometry(3, 2.2, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x67e8f9, emissiveIntensity: 1.4 }));
  train.position.set(0, 1.4, 0);
  scene.add(train);

  // Air traffic control tower (torch-shaped)
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.3, emissive: 0x1e293b });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.2, 34, 16), towerMat);
  shaft.position.set(60, 17, 0);
  scene.add(shaft);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 3.5, 6, 16), new THREE.MeshStandardMaterial({ color: 0x0ea5e9, emissive: 0x0ea5e9, emissiveIntensity: 0.6, metalness: 0.7, roughness: 0.2 }));
  cab.position.set(60, 37, 0);
  scene.add(cab);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 12), new THREE.MeshBasicMaterial({ color: 0xff3355 }));
  beacon.position.set(60, 42, 0);
  scene.add(beacon);

  // aircraft
  const planeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, metalness: 0.3, roughness: 0.4, emissive: 0x334155, emissiveIntensity: 0.4 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, emissive: 0x1d4ed8, emissiveIntensity: 0.5 });
  const makePlane = (scale = 1) => {
    const g = new THREE.Group();
    const fus = new THREE.Mesh(new THREE.CapsuleGeometry(1.3, 14, 4, 10), planeMat);
    fus.rotation.x = Math.PI / 2;
    g.add(fus);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(20, 0.3, 3.4), planeMat);
    wing.position.set(0, -0.3, 0.5);
    g.add(wing);
    const stab = new THREE.Mesh(new THREE.BoxGeometry(7, 0.25, 1.8), planeMat);
    stab.position.set(0, 0.2, 7.2);
    g.add(stab);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 2.4), tailMat);
    fin.position.set(0, 1.9, 7.2);
    g.add(fin);
    g.scale.setScalar(scale);
    scene.add(g);
    return g;
  };
  // parked at contact pier
  for (let i = -4; i <= 4; i++) {
    if (i === 0) continue;
    const p = makePlane(0.85);
    p.position.set(i * 22, 1.6, 15);
    p.rotation.y = 0;
  }
  // parked at satellite arms
  [Math.PI / 5, -Math.PI / 5].forEach((a) => {
    [-55, -32, 32, 55].forEach((d) => {
      const p = makePlane(0.85);
      const ax = Math.cos(a) * d;
      const az = -45 - Math.sin(a) * d;
      const nx = Math.sin(a) * (d > 0 ? 1 : -1);
      const nz = Math.cos(a) * (d > 0 ? 1 : -1);
      p.position.set(ax + nx * 16, 1.6, az + nz * 16);
      p.rotation.y = Math.atan2(nx, nz) + Math.PI;
    });
  });
  const departing = makePlane(1);
  const arriving = makePlane(1);

  return { train, beacon, departing, arriving };
}

function makeSpot(scene: THREE.Scene, h: Hotspot) {
  const group = new THREE.Group();
  const pos = new THREE.Vector3(...h.pos);
  group.position.copy(pos);
  const color = hcol(h.health);
  const core = new THREE.Mesh(new THREE.SphereGeometry(2.4, 24, 24), new THREE.MeshBasicMaterial({ color }));
  core.userData.id = h.id;
  group.add(core);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(4.2, 24, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, depthWrite: false }));
  halo.userData.id = h.id;
  group.add(halo);
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.5, 4.3, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = -pos.y + 0.3;
  group.add(ring);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.35, pos.y + 40, 8, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  beam.position.y = (40 - pos.y) / 2 + 0;
  group.add(beam);
  scene.add(group);
  return { group, core, ring, beam, pos };
}

function paintHeat(canvas: HTMLCanvasElement, spots: Hotspot[], filter: Domain) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = "lighter";
  for (const s of spots) {
    if (filter !== "All" && s.domain !== filter) continue;
    const x = ((s.pos[0] - EXT.x0) / (EXT.x1 - EXT.x0)) * canvas.width;
    const y = ((s.pos[2] - EXT.z0) / (EXT.z1 - EXT.z0)) * canvas.height;
    const k = s.health === "crit" ? 1 : s.health === "warn" ? 0.75 : 0.45;
    const r = (s.health === "crit" ? 95 : s.health === "warn" ? 70 : 45) * (canvas.width / 1024);
    const col = s.health === "crit" ? "251,113,133" : s.health === "warn" ? "251,191,36" : "52,211,153";
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${col},${0.85 * k})`);
    g.addColorStop(0.4, `rgba(${col},${0.35 * k})`);
    g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ---------------------------------------------------------------------------
// component
// ---------------------------------------------------------------------------
export const AirportMap = () => {
  const { now, scenarios } = useApp();
  const { pick, problems, isLoading } = useTenantProblems();
  const spots = useMemo(() => hotspots(now, scenarios), [now, scenarios]);
  const mountRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const s3 = useRef<Scene3D | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(true);
  const [heat, setHeat] = useState(true);
  const [labels, setLabels] = useState(true);
  const [domain, setDomain] = useState<Domain>("All");
  const [webglError, setWebglError] = useState<string | null>(null);
  const spotsRef = useRef(spots);
  spotsRef.current = spots;
  const optsRef = useRef({ domain, labels });
  optsRef.current = { domain, labels };

  // init three.js once
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch (e) {
      setWebglError(e instanceof Error ? e.message : "WebGL not available");
      return;
    }
    const w = mount.clientWidth;
    const h = mount.clientHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.setClearColor(0x050816);
    mount.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050816, 0.0016);
    const camera = new THREE.PerspectiveCamera(42, w / h, 1, 3000);
    camera.position.set(...VIEWS.Overview.pos);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...VIEWS.Overview.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.45;
    controls.maxPolarAngle = Math.PI / 2.08;
    controls.minDistance = 40;
    controls.maxDistance = 700;

    scene.add(new THREE.AmbientLight(0x8090c0, 0.7));
    scene.add(new THREE.HemisphereLight(0x67e8f9, 0x1e1b4b, 0.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(120, 200, 80);
    scene.add(sun);

    const moving = buildAirport(scene);

    // heatmap plane
    const heatCanvas = document.createElement("canvas");
    heatCanvas.width = 1024;
    heatCanvas.height = Math.round((1024 * (EXT.z1 - EXT.z0)) / (EXT.x1 - EXT.x0));
    const heatTex = new THREE.CanvasTexture(heatCanvas);
    const heatPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(EXT.x1 - EXT.x0, EXT.z1 - EXT.z0),
      new THREE.MeshBasicMaterial({ map: heatTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    heatPlane.rotation.x = -Math.PI / 2;
    heatPlane.position.set((EXT.x0 + EXT.x1) / 2, 0.25, (EXT.z0 + EXT.z1) / 2);
    heatPlane.name = "heat";
    scene.add(heatPlane);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.85, 0.55, 0.18));
    composer.addPass(new OutputPass());

    const spotMap = new Map<string, ReturnType<typeof makeSpot>>();
    spotsRef.current.forEach((sp) => spotMap.set(sp.id, makeSpot(scene, sp)));
    s3.current = { renderer, composer, camera, controls, scene, heatCanvas, heatTex, spots: spotMap };

    // picking
    const ray = new THREE.Raycaster();
    let down = { x: 0, y: 0 };
    const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const targets = [...spotMap.values()].filter((x) => x.group.visible).flatMap((x) => x.group.children.filter((c) => c.userData.id));
      const hit = ray.intersectObjects(targets, false)[0];
      if (hit) setSelected(String(hit.object.userData.id));
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    const ro = new ResizeObserver(() => {
      const W = mount.clientWidth;
      const H = mount.clientHeight;
      renderer.setSize(W, H);
      composer.setSize(W, H);
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
    });
    ro.observe(mount);

    const t0 = performance.now();
    let raf = 0;
    const v = new THREE.Vector3();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const t = (performance.now() - t0) / 1000;
      const st = s3.current;
      if (!st) return;
      // camera fly-to
      if (st.fly) {
        st.fly.t = Math.min(1, st.fly.t + 0.025);
        const k = 1 - Math.pow(1 - st.fly.t, 3);
        camera.position.lerpVectors(st.fly.fromPos, st.fly.toPos, k);
        controls.target.lerpVectors(st.fly.fromT, st.fly.toT, k);
        if (st.fly.t >= 1) st.fly = undefined;
      }
      controls.update();
      // moving things
      moving.train.position.z = -6 + Math.sin(t * 0.4) * 30;
      (moving.beacon.material).color.setHex(Math.sin(t * 4) > 0 ? 0xff3355 : 0x330a10);
      const dep = (t * 0.06) % 1;
      moving.departing.position.set(-165, 1.6 + Math.max(0, dep - 0.45) * 160, 190 - dep * 420);
      // nose faces -z: a positive X rotation pitches it up. Rotate just before lift-off, then hold the climb angle.
      const climb = Math.atan2(160, 420);
      moving.departing.rotation.set(climb * Math.max(0, Math.min(1, (dep - 0.42) / 0.06)), 0, 0);
      const arr = ((t * 0.05) + 0.5) % 1;
      moving.arriving.position.set(165, 1.6 + Math.max(0, 0.55 - arr) * 140, -210 + arr * 420);
      moving.arriving.rotation.set(0.12 * Math.max(0, Math.min(1, (0.55 - arr) * 3)), Math.PI, 0);
      // hotspot animation
      st.spots.forEach((sp, id) => {
        const hs = spotsRef.current.find((x) => x.id === id);
        const fast = hs?.health === "crit" ? 2.2 : hs?.health === "warn" ? 1.3 : 0.7;
        const p = (t * fast) % 1;
        sp.ring.scale.setScalar(1 + p * 3.2);
        (sp.ring.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - p);
        sp.core.scale.setScalar(1 + 0.18 * Math.sin(t * 3 * fast));
      });
      composer.render();
      // HTML labels
      const W = renderer.domElement.clientWidth;
      const H = renderer.domElement.clientHeight;
      st.spots.forEach((sp, id) => {
        const el = labelRefs.current.get(id);
        if (!el) return;
        v.copy(sp.pos).setY(sp.pos.y + 6).project(camera);
        const visible = sp.group.visible && optsRef.current.labels && v.z < 1;
        el.style.display = visible ? "block" : "none";
        if (visible) el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px)`;
      });
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      heatTex.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
      s3.current = null;
    };
  }, []);

  // update colours, visibility and heatmap when health/filter changes
  useEffect(() => {
    const st = s3.current;
    if (!st) return;
    spots.forEach((sp) => {
      const o = st.spots.get(sp.id);
      if (!o) return;
      const c = hcol(sp.health);
      o.group.children.forEach((ch) => ((ch as THREE.Mesh).material as THREE.MeshBasicMaterial).color.copy(c));
      o.group.visible = domain === "All" || sp.domain === domain;
      o.beam.visible = sp.health !== "ok" || sp.id === selected;
    });
    paintHeat(st.heatCanvas, spots, domain);
    st.heatTex.needsUpdate = true;
    const hp = st.scene.getObjectByName("heat");
    if (hp) hp.visible = heat;
  }, [spots, domain, heat, selected]);

  useEffect(() => {
    if (s3.current) s3.current.controls.autoRotate = autoRotate && !selected;
  }, [autoRotate, selected]);

  const flyTo = (pos: [number, number, number], target: [number, number, number]) => {
    const st = s3.current;
    if (!st) return;
    st.fly = { fromPos: st.camera.position.clone(), toPos: new THREE.Vector3(...pos), fromT: st.controls.target.clone(), toT: new THREE.Vector3(...target), t: 0 };
  };

  // fly to the selected hotspot
  useEffect(() => {
    if (!selected) return;
    const sp = spotsRef.current.find((x) => x.id === selected);
    if (!sp) return;
    const [x, y, z] = sp.pos;
    flyTo([x + 70, y + 65, z + 90], [x, y, z]);
  }, [selected]);

  const sel = spots.find((s) => s.id === selected);
  const real = sel ? pick(sel.id) : undefined;
  const ranked = [...spots].sort((a, b) => ({ crit: 0, warn: 1, ok: 2 })[a.health] - ({ crit: 0, warn: 1, ok: 2 })[b.health]);

  return (
    <Page
      kicker="KLIA Terminal 1 · digital twin"
      title="3D Airport Health Map"
      subtitle="Drag to rotate, scroll to zoom, right-drag to pan. Heatmap and beacons show where the airport hurts; click a hotspot to see its Davis problem and jump into Dynatrace."
      actions={
        <>
          <SimTag />
          <LiveTag />
          <AskAi />
        </>
      }
    >
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 380px", gap: 16 }}>
        <div className="klia-panel glow" style={{ padding: 0, overflow: "hidden", position: "relative", height: "calc(100vh - 230px)", minHeight: 560 }}>
          <div ref={mountRef} style={{ position: "absolute", inset: 0 }} />
          {webglError && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: C.red }}>WebGL unavailable: {webglError}</div>}
          {/* labels */}
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden" }}>
            {spots.map((s) => (
              <div
                key={s.id}
                ref={(el) => {
                  if (el) labelRefs.current.set(s.id, el);
                  else labelRefs.current.delete(s.id);
                }}
                onClick={() => setSelected(s.id)}
                title={`${s.name} · ${s.metric}`}
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  pointerEvents: "auto",
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  padding: s.health !== "ok" || s.id === selected ? "3px 8px" : "1px 5px",
                  borderRadius: 8,
                  fontSize: s.health !== "ok" || s.id === selected ? 11 : 9,
                  fontWeight: 700,
                  color: "#fff",
                  background: s.id === selected ? `${HEALTH[s.health]}cc` : "rgba(2,6,23,.78)",
                  border: `1px solid ${HEALTH[s.health]}`,
                  boxShadow: `0 0 12px ${HEALTH[s.health]}88`,
                  display: "none",
                }}
              >
                <span style={{ color: s.id === selected ? "#0b1020" : HEALTH[s.health] }}>●</span>
                {(s.health !== "ok" || s.id === selected) && <> {s.name}</>}
                {s.health !== "ok" && <div style={{ fontSize: 10, fontWeight: 600, color: "#cbd5e1" }}>{s.metric}</div>}
              </div>
            ))}
          </div>
          {/* toolbar */}
          <div style={{ position: "absolute", top: 12, left: 12, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {Object.entries(VIEWS).map(([k, vw]) => (
                <button
                  key={k}
                  type="button"
                  className="klia-btn"
                  onClick={() => {
                    setSelected(null);
                    flyTo(vw.pos, vw.target);
                  }}
                >
                  {k}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" className={`klia-btn${autoRotate ? " on" : ""}`} onClick={() => setAutoRotate(!autoRotate)}>
                ⟳ Auto-rotate
              </button>
              <button type="button" className={`klia-btn${heat ? " on" : ""}`} onClick={() => setHeat(!heat)}>
                ◉ Heatmap
              </button>
              <button type="button" className={`klia-btn${labels ? " on" : ""}`} onClick={() => setLabels(!labels)}>
                ▭ Labels
              </button>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {DOMAINS.map((d) => (
                <button key={d} type="button" className={`klia-btn${domain === d ? " on" : ""}`} style={{ color: DOMAIN_COLOR[d] }} onClick={() => setDomain(d)}>
                  {d}
                </button>
              ))}
            </div>
          </div>
          <div style={{ position: "absolute", bottom: 12, left: 12, display: "flex", gap: 12, fontSize: 11, padding: "6px 10px", borderRadius: 10, background: "rgba(2,6,23,.7)", border: `1px solid ${C.border}` }}>
            {(["ok", "warn", "crit"] as Health[]).map((h) => (
              <span key={h} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Dot health={h} size={8} pulse={false} />
                {HEALTH_LABEL[h]} ({spots.filter((s) => s.health === h).length})
              </span>
            ))}
          </div>
          <div style={{ position: "absolute", bottom: 12, right: 12, fontSize: 10.5, color: C.dim, textAlign: "right", lineHeight: 1.5 }}>
            MTB · Contact Pier (A/B/G/H) · Aerotrain · Satellite (C)
            <br />
            Runways 14L/32R · 14R/32L · ATC tower
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12, maxHeight: "calc(100vh - 230px)", minHeight: 560, overflow: "auto" }} className="klia-scroll">
          {sel ? (
            <Panel
              title={sel.name}
              subtitle={`${sel.area} · ${sel.domain}`}
              right={
                <button type="button" className="klia-btn" onClick={() => setSelected(null)}>
                  ✕
                </button>
              }
              glow
            >
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
                <HealthBadge health={sel.health} />
                <Badge color={DOMAIN_COLOR[sel.domain]}>{sel.domain}</Badge>
              </div>
              <div className="klia-num" style={{ fontSize: 15, fontWeight: 800, marginBottom: 12 }}>
                {sel.metric}
              </div>
              <div style={{ borderRadius: 14, border: `1px solid ${HEALTH[sel.health === "ok" ? "warn" : sel.health]}66`, background: "rgba(2,6,23,.55)", padding: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 10.5, fontWeight: 800, letterSpacing: ".1em", color: C.violet }}>
                  DAVIS PROBLEM {sel.health === "ok" ? "· RECENT (RESOLVED)" : "· OPEN"}
                </div>
                <div style={{ fontWeight: 800, fontSize: 14, marginTop: 4 }}>{sel.problem.title}</div>
                <div style={{ fontSize: 11, color: C.sub, marginTop: 10, fontWeight: 700 }}>ROOT CAUSE</div>
                <div style={{ fontSize: 12.5, marginTop: 2 }}>{sel.problem.rootCause}</div>
                <div style={{ fontSize: 11, color: C.sub, marginTop: 10, fontWeight: 700 }}>BUSINESS IMPACT</div>
                <div style={{ fontSize: 12.5, marginTop: 2 }}>{sel.problem.impact}</div>
                <div style={{ fontSize: 11, color: C.sub, marginTop: 10, fontWeight: 700 }}>AFFECTED ENTITIES</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                  {sel.problem.entities.map((e) => (
                    <Badge key={e} color={C.blue}>
                      {e}
                    </Badge>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: C.sub, marginTop: 10, fontWeight: 700 }}>EVENTS</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                  {sel.problem.events.map((e) => (
                    <Badge key={e} color={C.amber}>
                      {e}
                    </Badge>
                  ))}
                </div>
              </div>
              <div style={{ marginTop: 12, padding: 12, borderRadius: 14, background: `${C.cyan}10`, border: `1px solid ${C.cyan}44` }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: ".1em", color: C.cyan }}>LINKED DYNATRACE PROBLEM</span>
                  <LiveTag />
                </div>
                {isLoading ? (
                  <div style={{ fontSize: 12, color: C.sub, marginTop: 6 }}>Loading…</div>
                ) : real ? (
                  <>
                    <div style={{ fontWeight: 800, fontSize: 13, marginTop: 6 }}>
                      {real.displayId} · {real.name}
                    </div>
                    <div style={{ fontSize: 11.5, color: C.sub, marginTop: 2 }}>
                      {real.status} · {real.category.replace(/_/g, " ").toLowerCase()} · {ago(real.start)}
                    </div>
                    <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                      <button type="button" className="klia-btn on" onClick={() => dt.problem(real.eventId)}>
                        Open {real.displayId} in Dynatrace ↗
                      </button>
                      <DtLink onClick={dt.openProblems}>All problems</DtLink>
                    </div>
                  </>
                ) : (
                  <div style={{ fontSize: 12, color: C.sub, marginTop: 6 }}>
                    No Davis problems in the last 7 days. <DtLink onClick={dt.openProblems}>Problems app</DtLink>
                  </div>
                )}
              </div>
            </Panel>
          ) : (
            <Panel title="Hotspots" subtitle={`${spots.length} monitored zones · click one or select in 3D`} right={<Badge color={C.cyan}>{problems.length} tenant problems</Badge>}>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {ranked
                  .filter((s) => domain === "All" || s.domain === domain)
                  .map((s) => (
                    <div key={s.id} className="klia-row klia-click" onClick={() => setSelected(s.id)}>
                      <Dot health={s.health} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>{s.name}</div>
                        <div style={{ fontSize: 11, color: C.sub, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.metric}</div>
                      </div>
                      <Badge color={DOMAIN_COLOR[s.domain]}>{s.domain}</Badge>
                    </div>
                  ))}
              </div>
            </Panel>
          )}
        </div>
      </div>
    </Page>
  );
};
