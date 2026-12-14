"use client";

import * as THREE from "three";

/* ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ
 * Cinematic 3D Event Backgrounds ΓÇö Three.js WebGL
 *
 * Three ultra-realistic scroll-reactive scenes that replace the 2D canvas BG:
 *   ΓÇó FESTIVAL (Music / Sports / Comedy)  ΓÇö volumetric laser beams, instanced crowd, stage haze
 *   ΓÇó CONFERENCE (Conference / Other)      ΓÇö holographic data nodes, orbital rings, grid floor
 *   ΓÇó BEACH (Nightlife / Food & Culture)   ΓÇö 3D ocean waves, setting sun, palm trees, lanterns
 *
 * All respond to scroll position (0ΓåÆ1) with camera dollies, atmosphere shifts, and depth.
 * ΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇΓöÇ */

export interface Cinematic3DAPI {
  on(e: { cat: string }): void;
  off(): void;
  isOpen(): boolean;
  lite(): boolean;
  isLite(): boolean;
  destroy(): void;
}

const NOOP: Cinematic3DAPI = {
  on() {},
  off() {},
  isOpen: () => false,
  lite: () => false,
  isLite: () => false,
  destroy() {},
};

const SCN_MAP: Record<string, string> = {
  Music: "fest",
  Sports: "fest",
  Comedy: "fest",
  Conference: "conf",
  Other: "conf",
  Nightlife: "beach",
  "Food and culture": "beach",
};

export function createCinematic3D(
  bgw: HTMLElement,
  canvas: HTMLCanvasElement,
  glEl: HTMLElement | null,
  dvEl: HTMLElement | null
): Cinematic3DAPI {
  if (!canvas || !bgw) return NOOP;

  let R: THREE.WebGLRenderer | null = null;
  try {
    R = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    R.toneMapping = THREE.ACESFilmicToneMapping;
    R.toneMappingExposure = dvEl ? 0.85 : 1.05;
  } catch {
    return NOOP;
  }

  const ac = new AbortController();
  const isDark = () =>
    typeof document !== "undefined" &&
    document.documentElement.getAttribute("data-theme") === "dark";
  let darkTheme = isDark();

  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 600);
  let open = false;
  let running = false;
  let liteMode = false;
  let scn = "conf";
  let T = 0;
  let sp = 0;
  let frameId = 0;
  const rm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let maxScroll = Math.max(
    1,
    document.documentElement.scrollHeight - window.innerHeight
  );
  const updateMaxScroll = () => {
    maxScroll = Math.max(
      1,
      document.documentElement.scrollHeight - window.innerHeight
    );
  };
  const resizeObs =
    typeof ResizeObserver !== "undefined"
      ? new ResizeObserver(updateMaxScroll)
      : null;
  resizeObs?.observe(document.body);

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (R) {
      R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      R.setSize(w, h, false);
    }
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    updateMaxScroll();
  }
  window.addEventListener("resize", resize, { signal: ac.signal });
  resize();

  if (dvEl) {
    dvEl.addEventListener(
      "scroll",
      function (this: HTMLElement) {
        sp = this.scrollTop / Math.max(1, this.scrollHeight - this.clientHeight);
      },
      { passive: true, signal: ac.signal }
    );
  } else {
    const onWinScroll = () => {
      sp = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    };
    window.addEventListener("scroll", onWinScroll, {
      passive: true,
      signal: ac.signal,
    });
    onWinScroll();
  }

  const rn = (n: number) => Math.random() * n;

  /* ΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉ
   * SCENE 1 ΓÇö FESTIVAL  (Music / Sports / Comedy)
   * Volumetric light beams, instanced crowd, stage haze, pulsing ring
   * ΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉ */
  const festScene = new THREE.Scene();
  festScene.fog = new THREE.FogExp2(0x060706, 0.013);
  festScene.background = new THREE.Color(0x060706);
  const festLight = new THREE.AmbientLight(0xffffff, 0.9);
  festScene.add(festLight);

  // Stage platform
  const stageMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d0c,
    metalness: 0.75,
    roughness: 0.35,
  });
  const stage = new THREE.Mesh(new THREE.BoxGeometry(44, 0.8, 14), stageMat);
  stage.position.set(0, -5, -28);
  festScene.add(stage);

  // Stage edge glow (Maasai Red)
  const edgeGlow = new THREE.Mesh(
    new THREE.BoxGeometry(45, 0.15, 14.2),
    new THREE.MeshBasicMaterial({ color: 0xc8102e, transparent: true, opacity: 0.82 })
  );
  edgeGlow.position.set(0, -4.55, -28);
  festScene.add(edgeGlow);

  // Pulsing stage ring (Harambee Green)
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x006b3f,
    transparent: true,
    opacity: 0.85,
    blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const stageRing = new THREE.Mesh(new THREE.TorusGeometry(9, 0.08, 8, 64), ringMat);
  stageRing.position.set(0, -4.1, -28);
  stageRing.rotation.x = -Math.PI / 2;
  festScene.add(stageRing);

  // Volumetric light beam cones (Kenyan Flag)
  const KE_BEAM_COLORS_DARK = [0xc8102e, 0xf8f6f0, 0x006b3f];
  const KE_BEAM_COLORS_LIGHT = [0xc8102e, 0x0b0d0c, 0x006b3f];
  const BEAM_N = 14;
  const beams: THREE.Mesh[] = [];
  for (let i = 0; i < BEAM_N; i++) {
    const pal = darkTheme ? KE_BEAM_COLORS_DARK : KE_BEAM_COLORS_LIGHT;
    const mat = new THREE.MeshBasicMaterial({
      color: pal[i % pal.length],
      transparent: true,
      opacity: darkTheme ? 0.06 : 0.11,
      blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(14, 75, 6, 1, true), mat);
    beam.position.set(-18 + (i / (BEAM_N - 1)) * 36, -4, -28);
    beam.rotation.z = Math.PI; // point up
    festScene.add(beam);
    beams.push(beam);
  }

  // Atmospheric haze particles
  const HAZE_N = 1800;
  const hazeGeo = new THREE.BufferGeometry();
  const hazePos = new Float32Array(HAZE_N * 3);
  for (let i = 0; i < HAZE_N; i++) {
    hazePos[i * 3] = (rn(1) - 0.5) * 90;
    hazePos[i * 3 + 1] = rn(65) - 5;
    hazePos[i * 3 + 2] = -rn(55) - 5;
  }
  hazeGeo.setAttribute("position", new THREE.BufferAttribute(hazePos, 3));
  const hazeMat = new THREE.PointsMaterial({
    color: darkTheme ? 0xffcc88 : 0x006b3f,
    size: darkTheme ? 0.7 : 0.55,
    transparent: true,
    opacity: darkTheme ? 0.2 : 0.36,
    blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  festScene.add(new THREE.Points(hazeGeo, hazeMat));

  // Instanced crowd silhouettes
  const CROWD_N = 130;
  const crowdGeo = new THREE.CapsuleGeometry(0.35, 1.2, 2, 6);
  const crowdMat = new THREE.MeshStandardMaterial({ color: 0x0b0d0c, roughness: 0.9 });
  const crowdInst = new THREE.InstancedMesh(crowdGeo, crowdMat, CROWD_N);
  const crowdDummy = new THREE.Object3D();
  const crowdMeta: { x: number; h: number; ph: number; row: number }[] = [];
  for (let i = 0; i < CROWD_N; i++) {
    const cx = (rn(1) - 0.5) * 48;
    const row = i % 5;
    const h = 1.0 + rn(0.6);
    crowdDummy.position.set(cx, -4.5 + h * 0.5, -15 + row * 1.2);
    crowdDummy.scale.set(1, h, 1);
    crowdDummy.updateMatrix();
    crowdInst.setMatrixAt(i, crowdDummy.matrix);
    crowdMeta.push({ x: cx, h, ph: rn(Math.PI * 2), row });
  }
  crowdInst.instanceMatrix.needsUpdate = true;
  festScene.add(crowdInst);

  function updateFest(t: number, scroll: number) {
    cam.position.set(Math.sin(t * 0.05) * 2.5, 2 + scroll * 24, 20 + scroll * 28);
    cam.lookAt(0, -2 + scroll * 6, -28);

    const beamPal = darkTheme ? KE_BEAM_COLORS_DARK : KE_BEAM_COLORS_LIGHT;
    for (let i = 0; i < BEAM_N; i++) {
      const b = beams[i];
      b.rotation.x = Math.sin(t * 0.7 + i * 0.9) * 0.45;
      b.rotation.z = Math.PI + Math.sin(t * 0.4 + i * 1.3) * 0.15;
      const m = b.material as THREE.MeshBasicMaterial;
      m.color.setHex(beamPal[i % beamPal.length]);
      m.opacity = (darkTheme ? 0.045 : 0.095) + scroll * 0.05 + Math.sin(t * 2 + i) * 0.015;
    }

    const hp = hazeGeo.attributes.position.array as Float32Array;
    for (let i = 1; i < HAZE_N * 3; i += 3) {
      hp[i] += 0.016;
      if (hp[i] > 62) hp[i] = -5;
    }
    hazeGeo.attributes.position.needsUpdate = true;
    hazeMat.opacity = (darkTheme ? 0.13 : 0.34) + scroll * 0.18;

    for (let i = 0; i < CROWD_N; i++) {
      const c = crowdMeta[i];
      crowdDummy.position.set(
        c.x,
        -4.5 + c.h * 0.5 + Math.sin(t * 3 + c.ph) * 0.18,
        -15 + c.row * 1.2
      );
      crowdDummy.scale.set(1, c.h, 1);
      crowdDummy.updateMatrix();
      crowdInst.setMatrixAt(i, crowdDummy.matrix);
    }
    crowdInst.instanceMatrix.needsUpdate = true;

    const pulse = 0.88 + Math.sin(t * 4) * 0.15;
    stageRing.scale.set(pulse, pulse, 1);
    ringMat.opacity = 0.5 + Math.sin(t * 4) * 0.3;
    (edgeGlow.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(t * 3) * 0.25;
    (festScene.fog as THREE.FogExp2).density = (darkTheme ? 0.011 : 0.0075) + scroll * 0.006;
  }

  /* ΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉ
   * SCENE 2 ΓÇö CONFERENCE  (Conference / Other)
   * Holographic data nodes, dynamic connection lines, orbital rings, grid
   * ΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉ */
  const confScene = new THREE.Scene();
  confScene.fog = new THREE.FogExp2(0x050806, 0.007);
  confScene.background = new THREE.Color(0x050806);
  confScene.add(new THREE.AmbientLight(0x0c1a10, 0.45));

  const spotlight = new THREE.SpotLight(0x16a34a, 3, 100, Math.PI / 4, 0.5, 1);
  spotlight.position.set(0, 30, 0);
  confScene.add(spotlight);

  // Floating data nodes (Harambee Green, Shield White, Maasai Red)
  const NODE_N = 48;
  const KE_NODE_COLORS_DARK = [0x16a34a, 0xf8f6f0, 0xc8102e];
  const KE_NODE_COLORS_LIGHT = [0x006b3f, 0x0b0d0c, 0xc8102e];
  interface DNode {
    mesh: THREE.Mesh;
    halo: THREE.Mesh;
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    phase: number;
  }
  const nodes: DNode[] = [];
  for (let i = 0; i < NODE_N; i++) {
    const r = 0.22 + rn(0.5);
    const nodeHex = (darkTheme ? KE_NODE_COLORS_DARK : KE_NODE_COLORS_LIGHT)[i % 3];
    const mesh = new THREE.Mesh(
      new THREE.IcosahedronGeometry(r, 1),
      new THREE.MeshBasicMaterial({
        color: nodeHex,
        transparent: true,
        opacity: 0.88,
        blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
      })
    );
    const pos = new THREE.Vector3((rn(1) - 0.5) * 42, (rn(1) - 0.5) * 26, (rn(1) - 0.5) * 42);
    mesh.position.copy(pos);
    confScene.add(mesh);

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(r * 2.8, 8, 8),
      new THREE.MeshBasicMaterial({
        color: nodeHex,
        transparent: true,
        opacity: darkTheme ? 0.07 : 0.14,
        blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
        side: THREE.BackSide,
      })
    );
    mesh.add(halo);

    nodes.push({
      mesh,
      halo,
      pos,
      vel: new THREE.Vector3((rn(1) - 0.5) * 0.012, (rn(1) - 0.5) * 0.009, (rn(1) - 0.5) * 0.012),
      phase: rn(Math.PI * 2),
    });
  }

  // Connection line segments
  const MAX_CONN = 220;
  const linePos = new Float32Array(MAX_CONN * 6);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute("position", new THREE.BufferAttribute(linePos, 3));
  const lineMat = new THREE.LineBasicMaterial({
    color: darkTheme ? 0x16a34a : 0x006b3f,
    transparent: true,
    opacity: darkTheme ? 0.16 : 0.28,
    blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  confScene.add(new THREE.LineSegments(lineGeo, lineMat));

  // Grid floor
  const darkGrid = new THREE.GridHelper(80, 60, 0x14331d, 0x0a1a0f);
  darkGrid.position.y = -15;
  confScene.add(darkGrid);
  const lightGrid = new THREE.GridHelper(80, 60, 0x006b3f, 0xd8dfdb);
  lightGrid.position.y = -15;
  confScene.add(lightGrid);

  const floorMat = new THREE.MeshStandardMaterial({
    color: darkTheme ? 0x050806 : 0xf4f6f5,
    metalness: 0.4,
    roughness: 0.35,
    transparent: true,
    opacity: 0.72,
  });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -15.05;
  confScene.add(floor);

  // Orbital rings
  const orbital1Mat = new THREE.MeshBasicMaterial({
    color: darkTheme ? 0x16a34a : 0x006b3f,
    transparent: true,
    opacity: darkTheme ? 0.42 : 0.62,
    blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const orbital1 = new THREE.Mesh(new THREE.TorusGeometry(18, 0.07, 8, 128), orbital1Mat);
  orbital1.rotation.x = Math.PI / 3;
  confScene.add(orbital1);

  const orbital2Mat = new THREE.MeshBasicMaterial({
    color: 0xc8102e,
    transparent: true,
    opacity: darkTheme ? 0.28 : 0.52,
    blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const orbital2 = new THREE.Mesh(new THREE.TorusGeometry(22, 0.05, 8, 128), orbital2Mat);
  orbital2.rotation.set(Math.PI / 5, Math.PI / 4, 0);
  confScene.add(orbital2);

  // Ambient particles
  const CPART_N = 900;
  const cPartGeo = new THREE.BufferGeometry();
  const cPartPos = new Float32Array(CPART_N * 3);
  for (let i = 0; i < CPART_N; i++) {
    cPartPos[i * 3] = (rn(1) - 0.5) * 80;
    cPartPos[i * 3 + 1] = (rn(1) - 0.5) * 60;
    cPartPos[i * 3 + 2] = (rn(1) - 0.5) * 80;
  }
  cPartGeo.setAttribute("position", new THREE.BufferAttribute(cPartPos, 3));
  const cPartMat = new THREE.PointsMaterial({
    color: darkTheme ? 0x16a34a : 0x0b0d0c,
    size: darkTheme ? 0.15 : 0.24,
    transparent: true,
    opacity: darkTheme ? 0.4 : 0.48,
    blending: darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  confScene.add(new THREE.Points(cPartGeo, cPartMat));

  function updateConf(t: number, scroll: number) {
    const angle = t * 0.1 + scroll * Math.PI * 0.5;
    const radius = 28 + scroll * 14;
    cam.position.set(Math.sin(angle) * radius, 5 + scroll * 10, Math.cos(angle) * radius);
    cam.lookAt(0, -2, 0);

    // Animate & bounce nodes
    const spread = 1 + scroll * 0.6;
    nodes.forEach((n) => {
      n.pos.add(n.vel);
      ["x", "y", "z"].forEach((ax) => {
        const lim = ax === "y" ? 16 : 26;
        if (Math.abs((n.pos as unknown as Record<string, number>)[ax]) > lim)
          (n.vel as unknown as Record<string, number>)[ax] *= -1;
      });
      n.mesh.position.set(n.pos.x * spread, n.pos.y * spread, n.pos.z * spread);
      const s = 1 + Math.sin(t * 2 + n.phase) * 0.15;
      n.mesh.scale.setScalar(s);
      n.mesh.rotation.y = t * 0.5 + n.phase;
    });

    // Connection lines
    let idx = 0;
    const thresh = 13 - scroll * 4;
    for (let i = 0; i < NODE_N && idx < MAX_CONN; i++) {
      for (let j = i + 1; j < NODE_N && idx < MAX_CONN; j++) {
        const d = nodes[i].mesh.position.distanceTo(nodes[j].mesh.position);
        if (d < thresh) {
          const a = nodes[i].mesh.position;
          const b = nodes[j].mesh.position;
          linePos.set([a.x, a.y, a.z, b.x, b.y, b.z], idx * 6);
          idx++;
        }
      }
    }
    for (let i = idx; i < MAX_CONN; i++) linePos.fill(0, i * 6, i * 6 + 6);
    lineGeo.attributes.position.needsUpdate = true;
    lineGeo.setDrawRange(0, idx * 2);
    lineMat.opacity = (darkTheme ? 0.15 : 0.28) - scroll * 0.06;

    orbital1.rotation.z = t * 0.15;
    orbital2.rotation.z = -t * 0.1;
    spotlight.position.x = Math.sin(t * 0.3) * 15;
    spotlight.position.z = Math.cos(t * 0.3) * 15;
  }

  /* ΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉ
   * SCENE 3 ΓÇö BEACH  (Nightlife / Food & Culture)
   * 3D ocean, sun/moon transit, palm trees, floating lanterns, stars
   * ΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉ */
  const beachScene = new THREE.Scene();
  beachScene.fog = new THREE.FogExp2(0x1a0a20, 0.005);

  const sunLight = new THREE.DirectionalLight(0xff8844, 1.5);
  sunLight.position.set(0, 5, -50);
  beachScene.add(sunLight);
  beachScene.add(new THREE.AmbientLight(0x1a1025, 0.3));

  // Moon
  const moonMat = new THREE.MeshBasicMaterial({ color: 0xdde8ff });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(2.5, 24, 24), moonMat);
  moon.position.set(15, -10, -70);
  beachScene.add(moon);
  const moonHalo = new THREE.Mesh(
    new THREE.SphereGeometry(6, 12, 12),
    new THREE.MeshBasicMaterial({
      color: 0x8899cc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    })
  );
  moon.add(moonHalo);

  // Sun
  const sunMat = new THREE.MeshBasicMaterial({ color: 0xff6622 });
  const sun = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 32), sunMat);
  sun.position.set(0, 8, -80);
  beachScene.add(sun);
  const sunHalo1 = new THREE.Mesh(
    new THREE.SphereGeometry(13, 16, 16),
    new THREE.MeshBasicMaterial({
      color: 0xff6622,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    })
  );
  sun.add(sunHalo1);
  const sunHalo2 = new THREE.Mesh(
    new THREE.SphereGeometry(24, 12, 12),
    new THREE.MeshBasicMaterial({
      color: 0xff4400,
      transparent: true,
      opacity: 0.05,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    })
  );
  sun.add(sunHalo2);

  // 3D Ocean with wave animation
  const SEG = 80;
  const oceanGeo = new THREE.PlaneGeometry(220, 140, SEG, SEG);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0a2838,
    metalness: 0.85,
    roughness: 0.12,
    transparent: true,
    opacity: 0.92,
  });
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(0, -3, -30);
  beachScene.add(ocean);
  const baseOceanPos = new Float32Array(oceanGeo.attributes.position.array);

  // Stars (upper hemisphere)
  const STAR_N = 550;
  const starGeo = new THREE.BufferGeometry();
  const starArr = new Float32Array(STAR_N * 3);
  for (let i = 0; i < STAR_N; i++) {
    const th = rn(Math.PI * 0.45);
    const ph = rn(Math.PI * 2);
    const r = 85 + rn(35);
    starArr[i * 3] = r * Math.sin(th) * Math.cos(ph);
    starArr[i * 3 + 1] = Math.abs(r * Math.cos(th)) + 8;
    starArr[i * 3 + 2] = r * Math.sin(th) * Math.sin(ph) - 40;
  }
  starGeo.setAttribute("position", new THREE.BufferAttribute(starArr, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.45,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });
  beachScene.add(new THREE.Points(starGeo, starMat));

  // Palm trees
  function makePalm(px: number, pz: number, lean: number) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.35, 13, 8),
      new THREE.MeshStandardMaterial({ color: 0x2a1a08, roughness: 0.9 })
    );
    trunk.position.y = 3.5;
    trunk.rotation.z = lean;
    g.add(trunk);
    for (let f = 0; f < 8; f++) {
      const a = (f / 8) * Math.PI * 2;
      const frond = new THREE.Mesh(
        new THREE.PlaneGeometry(0.9, 5.5, 1, 4),
        new THREE.MeshStandardMaterial({
          color: 0x0a2510,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.88,
        })
      );
      frond.position.set(Math.cos(a) * 1.6, 10, Math.sin(a) * 1.6);
      frond.rotation.set(-0.55, a, 0.35);
      g.add(frond);
    }
    g.position.set(px, -3, pz);
    return g;
  }
  const palms = [makePalm(-28, -10, 0.08), makePalm(30, -7, -0.06), makePalm(-20, -16, 0.12)];
  palms.forEach((p) => beachScene.add(p));

  // Floating lanterns
  const LANT_N = 20;
  interface Lantern {
    mesh: THREE.Mesh;
    light: THREE.PointLight;
    baseY: number;
    phase: number;
    speed: number;
  }
  const lanterns: Lantern[] = [];
  for (let i = 0; i < LANT_N; i++) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 8, 8),
      new THREE.MeshBasicMaterial({
        color: 0xffaa44,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
      })
    );
    const lx = (rn(1) - 0.5) * 55;
    const ly = 2 + rn(22);
    const lz = -12 - rn(45);
    mesh.position.set(lx, ly, lz);
    beachScene.add(mesh);

    // Warm halo
    mesh.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(1.4, 6, 6),
        new THREE.MeshBasicMaterial({
          color: 0xff8833,
          transparent: true,
          opacity: 0.05,
          blending: THREE.AdditiveBlending,
          side: THREE.BackSide,
        })
      )
    );

    const light = new THREE.PointLight(0xffaa44, 0.25, 8);
    mesh.add(light);
    lanterns.push({ mesh, light, baseY: ly, phase: rn(Math.PI * 2), speed: 0.005 + rn(0.01) });
  }

  const sunsetBgDark = new THREE.Color(0x1a0520);
  const nightBgDark = new THREE.Color(0x020210);
  const daySkyLight = new THREE.Color(0xf4f8fa);
  const sunsetSkyLight = new THREE.Color(0xfcece2);
  const tmpCol = new THREE.Color();

  function applySceneTheme() {
    darkTheme = isDark();

    // Festival theme
    const festBgHex = darkTheme ? 0x060706 : 0xf6f8f7;
    festScene.background = new THREE.Color(festBgHex);
    (festScene.fog as THREE.FogExp2).color.setHex(festBgHex);
    festLight.intensity = darkTheme ? 0.35 : 0.95;
    ringMat.blending = darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending;
    hazeMat.color.setHex(darkTheme ? 0xffcc88 : 0x006b3f);
    hazeMat.size = darkTheme ? 0.7 : 0.55;
    hazeMat.blending = darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending;
    beams.forEach((b) => {
      const m = b.material as THREE.MeshBasicMaterial;
      m.blending = darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending;
    });

    // Conference theme
    const confBgHex = darkTheme ? 0x050806 : 0xf7f9f8;
    confScene.background = new THREE.Color(confBgHex);
    (confScene.fog as THREE.FogExp2).color.setHex(confBgHex);
    darkGrid.visible = darkTheme;
    lightGrid.visible = !darkTheme;
    floorMat.color.setHex(darkTheme ? 0x050806 : 0xf2f5f3);
    const nodePal = darkTheme ? KE_NODE_COLORS_DARK : KE_NODE_COLORS_LIGHT;
    nodes.forEach((n, idx) => {
      const nm = n.mesh.material as THREE.MeshBasicMaterial;
      const hm = n.halo.material as THREE.MeshBasicMaterial;
      nm.color.setHex(nodePal[idx % nodePal.length]);
      nm.blending = darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending;
      hm.color.setHex(nodePal[idx % nodePal.length]);
      hm.opacity = darkTheme ? 0.07 : 0.14;
      hm.blending = darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending;
    });
    lineMat.color.setHex(darkTheme ? 0x16a34a : 0x006b3f);
    lineMat.blending = darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending;
    orbital1Mat.color.setHex(darkTheme ? 0x16a34a : 0x006b3f);
    orbital1Mat.opacity = darkTheme ? 0.42 : 0.62;
    orbital1Mat.blending = darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending;
    orbital2Mat.opacity = darkTheme ? 0.28 : 0.52;
    orbital2Mat.blending = darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending;
    cPartMat.color.setHex(darkTheme ? 0x16a34a : 0x0b0d0c);
    cPartMat.size = darkTheme ? 0.15 : 0.24;
    cPartMat.opacity = darkTheme ? 0.4 : 0.48;
    cPartMat.blending = darkTheme ? THREE.AdditiveBlending : THREE.NormalBlending;
  }

  applySceneTheme();
  let themeObserver: MutationObserver | null = null;
  if (typeof MutationObserver !== "undefined" && typeof document !== "undefined") {
    themeObserver = new MutationObserver(() => applySceneTheme());
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  }

  function updateBeach(t: number, scroll: number) {
    cam.position.set(Math.sin(t * 0.03) * 6, 4.5 + scroll * 12, 28 - scroll * 12);
    cam.lookAt(0, 2 - scroll * 4, -45);

    // Sun descends with scroll, moon rises
    sun.position.y = 8 - scroll * 14;
    tmpCol.lerpColors(new THREE.Color(0xff6622), new THREE.Color(0x880022), scroll);
    sunMat.color.copy(tmpCol);
    (sunHalo1.material as THREE.MeshBasicMaterial).color.copy(tmpCol);
    (sunHalo1.material as THREE.MeshBasicMaterial).blending = darkTheme
      ? THREE.AdditiveBlending
      : THREE.NormalBlending;
    (sunHalo1.material as THREE.MeshBasicMaterial).opacity =
      (darkTheme ? 0.14 : 0.22) * (1 - scroll * 0.65);
    (sunHalo2.material as THREE.MeshBasicMaterial).opacity =
      (darkTheme ? 0.05 : 0.12) * (1 - scroll * 0.6);
    sunLight.intensity = 1.5 * (1 - scroll * 0.6);
    sunLight.color.copy(tmpCol);

    // Moon rises
    moon.position.y = -10 + scroll * 28;
    (moonHalo.material as THREE.MeshBasicMaterial).opacity = Math.max(0, scroll - 0.4) * 0.15;

    // Sky color (light vs dark reactive)
    if (darkTheme) {
      tmpCol.lerpColors(sunsetBgDark, nightBgDark, scroll);
    } else {
      tmpCol.lerpColors(daySkyLight, sunsetSkyLight, scroll);
    }
    beachScene.background = tmpCol.clone();
    (beachScene.fog as THREE.FogExp2).color.copy(tmpCol);
    (beachScene.fog as THREE.FogExp2).density = (darkTheme ? 0.004 : 0.0025) + scroll * 0.003;

    // Stars
    starMat.opacity = darkTheme ? Math.max(0, scroll * 1.6 - 0.35) : 0;

    // Ocean waves (compound sine displacement)
    const oPos = oceanGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < oPos.length; i += 3) {
      const bx = baseOceanPos[i];
      const bz = baseOceanPos[i + 2];
      oPos[i + 1] =
        baseOceanPos[i + 1] +
        Math.sin(bx * 0.14 + t * 1.3) * 0.45 +
        Math.sin(bz * 0.18 + t * 0.9) * 0.35 +
        Math.sin((bx + bz) * 0.09 + t * 0.55) * 0.65;
    }
    oceanGeo.attributes.position.needsUpdate = true;
    oceanGeo.computeVertexNormals();
    if (darkTheme) {
      oceanMat.color.lerpColors(new THREE.Color(0x0a3040), new THREE.Color(0x040818), scroll);
    } else {
      oceanMat.color.lerpColors(new THREE.Color(0x0f6b7a), new THREE.Color(0x0a4d5c), scroll);
    }

    // Palm sway
    palms.forEach((p, i) => {
      p.rotation.z = Math.sin(t * 0.5 + i) * 0.035;
      p.rotation.x = Math.sin(t * 0.3 + i * 2) * 0.025;
    });

    // Lanterns float upward
    lanterns.forEach((l) => {
      l.mesh.position.y = l.baseY + Math.sin(t + l.phase) * 0.6;
      l.mesh.position.x += Math.sin(t * 0.5 + l.phase) * 0.003;
      l.baseY += l.speed;
      if (l.baseY > 32) {
        l.baseY = -2;
        l.mesh.position.y = -2;
      }
      const glow = 0.25 + scroll * 0.55 + Math.sin(t * 3 + l.phase) * 0.08;
      l.light.intensity = glow;
      (l.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 + scroll * 0.35;
    });
  }

  /* ΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉ Scene dispatch & render loop ΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉΓòÉ */
  const scenes: Record<string, { scene: THREE.Scene; update: (t: number, s: number) => void }> = {
    fest: { scene: festScene, update: updateFest },
    conf: { scene: confScene, update: updateConf },
    beach: { scene: beachScene, update: updateBeach },
  };

  function loop() {
    if (!open || document.hidden) {
      running = false;
      return;
    }
    T += 0.016;
    if (!(liteMode || rm) || T < 0.2) {
      const entry = scenes[scn];
      if (entry && R) {
        entry.update(T, sp);
        R.render(entry.scene, cam);
      }
    }
    frameId = requestAnimationFrame(loop);
  }

  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden && open && !running && !ac.signal.aborted) {
        running = true;
        loop();
      }
    },
    { signal: ac.signal }
  );

  return {
    on(e: { cat: string }) {
      scn = SCN_MAP[e.cat] || "conf";
      T = 0;
      sp = 0;
      open = true;
      bgw.hidden = false;
      if (glEl) glEl.style.display = "none";
      if (!running) {
        running = true;
        loop();
      }
    },
    off() {
      open = false;
      running = false;
      cancelAnimationFrame(frameId);
      bgw.hidden = true;
      if (glEl) glEl.style.display = "";
    },
    isOpen() {
      return open;
    },
    lite() {
      liteMode = !liteMode;
      T = 0;
      return liteMode;
    },
    isLite() {
      return liteMode;
    },
    destroy() {
      open = false;
      running = false;
      cancelAnimationFrame(frameId);
      themeObserver?.disconnect();
      resizeObs?.disconnect();
      ac.abort();
      bgw.hidden = true;
      if (glEl) glEl.style.display = "";
      R?.dispose();
    },
  };
}
