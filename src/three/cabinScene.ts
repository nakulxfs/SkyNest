/**
 * ============================================================================
 * SKYNEST 3D AIRCRAFT CABIN, WINGS & SKY ENGINE (Three.js + GSAP)
 * ============================================================================
 * Modular 3D scene controller responsible for:
 * 1. WebGL availability & software-renderer detection
 * 2. Procedural CanvasTextures (carpet, aisle, wall panels, wing livery, clouds, lights)
 * 3. Gradient sky dome shader, sun + matching directional light, drifting clouds, night stars
 * 4. Full aircraft interior (floor, see-through windows, overhead bins, fadeable upper roof)
 * 5. Swept tapered wings, upturned winglets, spinning turbofan engines, nav/strobe lights
 * 6. Exterior fuselage shell, cockpit nose, tail empennage (fades cleanly in/out)
 * 7. Multi-part instanced 3D seats (6 visual InstancedMesh layers + hit proxy)
 * 8. GSAP intro fly-through, class/exterior/cabin/seat views, Day/Sunset/Night transitions
 * 9. Reduced-motion support, phone cloud optimization & clean resource disposal
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import gsap from 'gsap';
import {
  CABIN_CONFIG,
  CameraPresetId,
  SeatData,
  SkyModeId,
} from '../config/cabinConfig';

export interface HoverSeatPayload {
  seat: SeatData;
  x: number;
  y: number;
}

export interface CabinSceneCallbacks {
  onReady: () => void;
  onWebGLUnavailable: (reason: string) => void;
  onSeatHover: (payload: HoverSeatPayload | null) => void;
  onSeatClick: (seat: SeatData) => void;
  onIntroStateChange: (isPlaying: boolean) => void;
  onActivePresetChange: (preset: CameraPresetId | null) => void;
  onSeatViewChange: (seat: SeatData | null) => void;
}

interface CloudInstanceData {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  rotZ: number;
  speed: number;
}

// ============================================================================
// PRE-ALLOCATED SCRATCH OBJECTS (ZERO GC IN RENDER LOOP)
// ============================================================================
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _hoverColor = new THREE.Color(CABIN_CONFIG.colors.hoverTint);
const _selectedColor = new THREE.Color(CABIN_CONFIG.colors.selected.threeHex);
const _availableColor = new THREE.Color(CABIN_CONFIG.colors.available.threeHex);
const _extraColor = new THREE.Color(CABIN_CONFIG.colors.extraLegroom.threeHex);
const _bookedColor = new THREE.Color(CABIN_CONFIG.colors.booked.threeHex);
const _headrestDarken = new THREE.Color(0x0b1220);
const _ndc = new THREE.Vector2();
const _sunDirVec = new THREE.Vector3();

// ============================================================================
// WEBGL CAPABILITY & SOFTWARE RENDERER DETECTION
// ============================================================================
export function probeWebGL(): { available: boolean; isSoftwareGl: boolean } {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return { available: false, isSoftwareGl: true };
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return { available: true, isSoftwareGl };
  } catch {
    return { available: false, isSoftwareGl: true };
  }
}

// ============================================================================
// PROCEDURAL CANVAS TEXTURES (ZERO EXTERNAL IMAGE FILES / ZERO 404s)
// ============================================================================
function createCarpetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0e1726';
  ctx.fillRect(0, 0, 512, 512);

  for (let y = 0; y < 512; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? 'rgba(56, 189, 248, 0.035)' : 'rgba(255, 255, 255, 0.015)';
    ctx.fillRect(0, y, 512, 2);
  }
  for (let x = 0; x < 512; x += 12) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.fillRect(x, 0, 2, 512);
  }
  for (let i = 0; i < 3200; i++) {
    const px = (i * 97) % 512;
    const py = (i * 53) % 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(148, 163, 184, 0.05)' : 'rgba(2, 6, 23, 0.14)';
    ctx.fillRect(px, py, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 18);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createAisleRunnerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#111c30';
  ctx.fillRect(0, 0, 256, 512);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
  ctx.lineWidth = 3;
  for (let y = -64; y < 576; y += 64) {
    ctx.beginPath();
    ctx.moveTo(28, y + 36);
    ctx.lineTo(128, y + 6);
    ctx.lineTo(228, y + 36);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.fillRect(8, 0, 4, 512);
  ctx.fillRect(244, 0, 4, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 20);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createFuselageWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#131d31');
  grad.addColorStop(0.45, '#1d2b44');
  grad.addColorStop(0.75, '#172338');
  grad.addColorStop(1, '#0e1726');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  ctx.strokeStyle = 'rgba(2, 6, 23, 0.42)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(56, 189, 248, 0.1)';
  ctx.fillRect(0, 224, 512, 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createWingSurfaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Clean aviation composite silver-white skin
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, '#cfd8e3');
  grad.addColorStop(0.35, '#dce3ec');
  grad.addColorStop(1, '#c2cddb');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Wingbox structural panel lines & control-surface seams
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.24)';
  ctx.lineWidth = 2;
  for (let x = 64; x < 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }
  for (let y = 72; y < 512; y += 84) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // No-step warning outline & subtle wing inspection markings
  ctx.strokeStyle = 'rgba(185, 28, 28, 0.38)';
  ctx.lineWidth = 3;
  ctx.strokeRect(44, 240, 220, 120);

  // Subtle metallic leading-edge slat highlight band
  ctx.fillStyle = 'rgba(241, 245, 249, 0.55)';
  ctx.fillRect(0, 0, 512, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createTailFinTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Deep aviation navy tail fin with SkyNest sky-blue swept accent stripe
  const bg = ctx.createLinearGradient(0, 0, 512, 512);
  bg.addColorStop(0, '#0a192f');
  bg.addColorStop(1, '#132a4f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Swept sky-blue ribbon
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(0, 420);
  ctx.lineTo(512, 120);
  ctx.lineTo(512, 200);
  ctx.lineTo(0, 490);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#7dd3fc';
  ctx.beginPath();
  ctx.moveTo(0, 365);
  ctx.lineTo(512, 75);
  ctx.lineTo(512, 102);
  ctx.lineTo(0, 398);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createCloudPuffTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 160);

  // Multi-lobe billowy volumetric cumulus puff
  const puffs = [
    { x: 128, y: 86, r: 62, a: 0.72 },
    { x: 84, y: 92, r: 50, a: 0.62 },
    { x: 174, y: 92, r: 48, a: 0.6 },
    { x: 108, y: 66, r: 46, a: 0.66 },
    { x: 152, y: 68, r: 44, a: 0.64 },
    { x: 52, y: 104, r: 34, a: 0.44 },
    { x: 204, y: 104, r: 34, a: 0.42 },
  ];

  for (const p of puffs) {
    const grad = ctx.createRadialGradient(p.x, p.y - p.r * 0.15, p.r * 0.08, p.x, p.y, p.r);
    grad.addColorStop(0, `rgba(255, 255, 255, ${p.a})`);
    grad.addColorStop(0.55, `rgba(235, 244, 255, ${p.a * 0.55})`);
    grad.addColorStop(1, 'rgba(220, 235, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRadialGlowTexture(innerHex: string, midHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.28, midHex);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignTexture(
  label: string,
  subtitle: string,
  accentHex: string,
  bgHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 54px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 256, subtitle ? 78 : 98);

  if (subtitle) {
    ctx.fillStyle = accentHex;
    ctx.font = '600 26px "JetBrains Mono", monospace';
    ctx.fillText(subtitle, 256, 134);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

// ============================================================================
// PROCEDURAL AIRFOIL WING & WINGLET GEOMETRY BUILDERS
// ============================================================================
/**
 * Lofted cambered swept & tapered airliner wing geometry for side = -1 (left) or +1 (right)
 */
function buildSweptWingGeometry(side: -1 | 1): THREE.BufferGeometry {
  const spanStations = 10;
  const profilePoints = 18; // Closed airfoil contour

  // Airfoil cross-section profile in normalized chord [0..1] (0 = leading edge, 1 = trailing edge)
  const airfoil: Array<[number, number]> = [];
  for (let i = 0; i <= profilePoints; i++) {
    const t = i / profilePoints;
    const angle = t * Math.PI * 2;
    // Cosine-clustered chord coordinate u in [0..1]
    const u = 0.5 * (1 - Math.cos(angle));
    // NACA-inspired supercritical airliner cambered thickness distribution
    const halfThick =
      0.56 *
      (0.2969 * Math.sqrt(Math.max(u, 0.0001)) -
        0.126 * u -
        0.3516 * u * u +
        0.2843 * u * u * u -
        0.1015 * u * u * u * u);
    const camber = 0.045 * Math.sin(u * Math.PI);
    const yNorm = angle < Math.PI ? camber + halfThick : camber - halfThick * 0.72;
    airfoil.push([u, yNorm]);
  }

  const rootX = 2.15;
  const tipX = 15.6;
  const rootLeadingZ = 1.25;
  const rootChord = 6.1;
  const tipLeadingZ = 7.85;
  const tipChord = 1.65;
  const rootY = 0.22;
  const tipY = 1.34; // ~4.7 deg realistic upward dihedral

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= spanStations; s++) {
    const f = s / spanStations;
    // Slight Yehudi kink near inboard trailing edge (classic Airbus/Boeing planform)
    const chord =
      f < 0.35
        ? THREE.MathUtils.lerp(rootChord, 3.9, f / 0.35)
        : THREE.MathUtils.lerp(3.9, tipChord, (f - 0.35) / 0.65);
    const leadingZ = THREE.MathUtils.lerp(rootLeadingZ, tipLeadingZ, f);
    const xAbs = THREE.MathUtils.lerp(rootX, tipX, f);
    const yBase = THREE.MathUtils.lerp(rootY, tipY, f);
    const thicknessScale = THREE.MathUtils.lerp(0.86, 0.26, f);

    for (let p = 0; p < airfoil.length; p++) {
      const [u, yNorm] = airfoil[p];
      const wx = side * xAbs;
      const wy = yBase + yNorm * chord * thicknessScale;
      const wz = leadingZ + u * chord;
      positions.push(wx, wy, wz);
      uvs.push(f, u);
    }
  }

  const ringStride = airfoil.length;
  for (let s = 0; s < spanStations; s++) {
    for (let p = 0; p < ringStride - 1; p++) {
      const a = s * ringStride + p;
      const b = (s + 1) * ringStride + p;
      const c = (s + 1) * ringStride + (p + 1);
      const d = s * ringStride + (p + 1);
      if (side === 1) {
        indices.push(a, b, d, b, c, d);
      } else {
        indices.push(a, d, b, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Blended upturned SkyNest sharklet/winglet rising gracefully from the wingtip
 */
function buildWingletGeometry(side: -1 | 1): THREE.BufferGeometry {
  const stations = 8;
  const profilePoints = 12;

  const airfoil: Array<[number, number]> = [];
  for (let i = 0; i <= profilePoints; i++) {
    const angle = (i / profilePoints) * Math.PI * 2;
    const u = 0.5 * (1 - Math.cos(angle));
    const thick = 0.14 * Math.sin(u * Math.PI);
    airfoil.push([u, angle < Math.PI ? thick : -thick]);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s <= stations; s++) {
    const f = s / stations;
    // Smooth blended curve from horizontal tip upward + slightly outward
    const curveAngle = f * Math.PI * 0.44;
    const xAbs = 15.55 + Math.sin(curveAngle) * 0.88 + f * 0.28;
    const yPos = 1.32 + (1 - Math.cos(curveAngle)) * 0.55 + f * 1.48;
    const leadingZ = 7.85 + f * 1.32;
    const chord = THREE.MathUtils.lerp(1.62, 0.58, f);

    for (let p = 0; p < airfoil.length; p++) {
      const [u, thick] = airfoil[p];
      const nx = Math.cos(curveAngle);
      const ny = Math.sin(curveAngle);
      const wx = side * (xAbs + thick * chord * ny);
      const wy = yPos + thick * chord * nx;
      const wz = leadingZ + u * chord;
      positions.push(wx, wy, wz);
      uvs.push(f, u);
    }
  }

  const ringStride = airfoil.length;
  for (let s = 0; s < stations; s++) {
    for (let p = 0; p < ringStride - 1; p++) {
      const a = s * ringStride + p;
      const b = (s + 1) * ringStride + p;
      const c = (s + 1) * ringStride + (p + 1);
      const d = s * ringStride + (p + 1);
      if (side === 1) {
        indices.push(a, b, d, b, c, d);
      } else {
        indices.push(a, d, b, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// PROCEDURAL SEAT SUB-PART GEOMETRIES (COMPOSITE 6-PART AIRCRAFT SEAT)
// ============================================================================
function createBeveledRectShape(w: number, h: number, r: number): THREE.Shape {
  const shape = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

function buildSeatGeometries() {
  const cushionShape = createBeveledRectShape(0.42, 0.44, 0.06);
  const cushionGeo = new THREE.ExtrudeGeometry(cushionShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  cushionGeo.rotateX(Math.PI / 2);
  cushionGeo.translate(0, 0.45, -0.02);

  const backShape = createBeveledRectShape(0.41, 0.64, 0.07);
  const backGeo = new THREE.ExtrudeGeometry(backShape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  backGeo.rotateX(-0.15);
  backGeo.translate(0, 0.78, 0.16);

  const headShape = createBeveledRectShape(0.32, 0.17, 0.05);
  const headGeo = new THREE.ExtrudeGeometry(headShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  headGeo.rotateX(-0.15);
  headGeo.translate(0, 1.01, 0.145);

  const leftLeg = new THREE.BoxGeometry(0.036, 0.36, 0.34);
  leftLeg.translate(-0.16, 0.18, 0.02);
  const rightLeg = new THREE.BoxGeometry(0.036, 0.36, 0.34);
  rightLeg.translate(0.16, 0.18, 0.02);
  const crossBar = new THREE.BoxGeometry(0.36, 0.04, 0.06);
  crossBar.translate(0, 0.34, 0.02);
  const frameGeo = mergeSimpleGeometries([leftLeg, rightLeg, crossBar]);
  leftLeg.dispose();
  rightLeg.dispose();
  crossBar.dispose();

  const armL = new THREE.BoxGeometry(0.042, 0.048, 0.38);
  armL.translate(-0.235, 0.61, 0.01);
  const armR = new THREE.BoxGeometry(0.042, 0.048, 0.38);
  armR.translate(0.235, 0.61, 0.01);
  const postL = new THREE.BoxGeometry(0.03, 0.22, 0.05);
  postL.translate(-0.235, 0.49, 0.14);
  const postR = new THREE.BoxGeometry(0.03, 0.22, 0.05);
  postR.translate(0.235, 0.49, 0.14);
  const armGeo = mergeSimpleGeometries([armL, armR, postL, postR]);
  armL.dispose();
  armR.dispose();
  postL.dispose();
  postR.dispose();

  const ifeGeo = new THREE.BoxGeometry(0.28, 0.18, 0.014);
  ifeGeo.rotateX(-0.15);
  ifeGeo.translate(0, 0.91, 0.275);

  const haloGeo = new THREE.RingGeometry(0.22, 0.31, 24);
  haloGeo.rotateX(-Math.PI / 2);
  haloGeo.translate(0, 0.018, 0.02);

  const hitProxyGeo = new THREE.BoxGeometry(0.5, 1.16, 0.56);
  hitProxyGeo.translate(0, 0.58, 0.02);

  return {
    cushionGeo,
    backGeo,
    headGeo,
    frameGeo,
    armGeo,
    ifeGeo,
    haloGeo,
    hitProxyGeo,
  };
}

function mergeSimpleGeometries(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geometries.map((g) => (g.index ? g.toNonIndexed() : g.clone()));
  let totalVertices = 0;
  for (const g of nonIndexed) {
    totalVertices += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVertices * 3);
  const normals = new Float32Array(totalVertices * 3);
  let offset = 0;

  for (const g of nonIndexed) {
    const posAttr = g.attributes.position;
    const normAttr = g.attributes.normal;
    positions.set(posAttr.array as Float32Array, offset * 3);
    normals.set(normAttr.array as Float32Array, offset * 3);
    offset += posAttr.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return merged;
}

// ============================================================================
// MAIN 3D CABIN, WINGS & SKY ENGINE CLASS
// ============================================================================
export class SkyNestCabinEngine {
  private container: HTMLElement;
  private seats: SeatData[];
  private callbacks: CabinSceneCallbacks;

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private raycaster = new THREE.Raycaster();

  private isSoftwareGl = false;
  private isCompactMobile = false;
  private reducedMotion = false;
  private disposed = false;

  // Frame loop / software-GL pacing state
  private frameId = 0;
  private clock = new THREE.Clock();
  private lastRaycastTime = 0;

  // Sky, Sun, Clouds & Stars
  private skyMode: SkyModeId = 'day';
  private skyUniforms!: {
    uZenithColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uSunDirection: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunGlowStrength: { value: number };
  };
  private skyFog!: THREE.FogExp2;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private cabinPointLights: THREE.PointLight[] = [];
  private sunDiscSprite!: THREE.Sprite;
  private sunDiscMat!: THREE.SpriteMaterial;
  private starMat!: THREE.PointsMaterial;
  private cloudInst!: THREE.InstancedMesh;
  private cloudMat!: THREE.MeshBasicMaterial;
  private cloudData: CloudInstanceData[] = [];
  private skyTweenProxy = {
    sunDirX: 0.58,
    sunDirY: 0.42,
    sunDirZ: -0.7,
  };

  // Aircraft exterior cutaway, roof fading, engine rotors & wingtip strobes
  private exteriorUpperGroup!: THREE.Group;
  private exteriorFadeMaterials: THREE.MeshStandardMaterial[] = [];
  private cabinUpperFadeMaterials: THREE.MeshStandardMaterial[] = [];
  private cabinUpperMeshes: THREE.Object3D[] = [];
  private exteriorCutawayState = {
    exteriorOpacity: 0, // 0 in cabin view, 1 in exterior view
    cabinRoofOpacity: 1, // Fades gently in high overview, 1 inside seat view
  };
  private engineFanGroups: THREE.Group[] = [];
  private strobeSprites: THREE.Sprite[] = [];
  private strobeBulbMats: THREE.MeshStandardMaterial[] = [];

  // Instanced seat layers
  private cushionInst!: THREE.InstancedMesh;
  private backInst!: THREE.InstancedMesh;
  private headInst!: THREE.InstancedMesh;
  private frameInst!: THREE.InstancedMesh;
  private armInst!: THREE.InstancedMesh;
  private ifeInst!: THREE.InstancedMesh;
  private haloInst!: THREE.InstancedMesh;
  private hitProxyInst!: THREE.InstancedMesh;

  // Dynamic per-seat animation state (GSAP-driven)
  private seatAnimStates: { lift: number; glow: number }[] = [];
  private selectedSeatIds = new Set<string>();
  private hoveredSeatIndex: number | null = null;

  // Camera & intro choreography state
  private activeCameraTimeline: gsap.core.Timeline | null = null;
  private isIntroPlaying = false;
  private isExteriorView = false;
  private seatViewTarget: SeatData | null = null;

  // Pointer drag vs click discrimination
  private pointerDownPos = { x: 0, y: 0 };
  private isPointerDown = false;

  // Disposable resource registry
  private disposables: Array<{ dispose: () => void }> = [];
  private resizeObserver: ResizeObserver | null = null;

  // Bound event listeners
  private boundOnPointerMove: (e: PointerEvent) => void;
  private boundOnPointerDown: (e: PointerEvent) => void;
  private boundOnPointerUp: (e: PointerEvent) => void;
  private boundOnPointerLeave: () => void;
  private boundOnContextLost: (e: Event) => void;
  private boundOnControlsStart: () => void;

  constructor(
    container: HTMLElement,
    seats: SeatData[],
    reducedMotion: boolean,
    initialSkyMode: SkyModeId,
    callbacks: CabinSceneCallbacks
  ) {
    this.container = container;
    this.seats = seats;
    this.reducedMotion = reducedMotion;
    this.skyMode = initialSkyMode;
    this.callbacks = callbacks;
    this.isCompactMobile = typeof window !== 'undefined' && window.innerWidth < 768;

    this.seatAnimStates = seats.map(() => ({ lift: 0, glow: 0 }));

    this.boundOnPointerMove = this.handlePointerMove.bind(this);
    this.boundOnPointerDown = this.handlePointerDown.bind(this);
    this.boundOnPointerUp = this.handlePointerUp.bind(this);
    this.boundOnPointerLeave = this.handlePointerLeave.bind(this);
    this.boundOnContextLost = this.handleContextLost.bind(this);
    this.boundOnControlsStart = this.handleControlsStart.bind(this);

    const probe = probeWebGL();
    if (!probe.available) {
      this.callbacks.onWebGLUnavailable('WebGL is unavailable on this browser or device.');
      return;
    }
    this.isSoftwareGl = probe.isSoftwareGl;

    try {
      this.initScene();
      this.buildSkyAndAtmosphere();
      this.buildLighting();
      this.buildAircraftInterior();
      this.buildExteriorShellAndTail();
      this.buildWingsAndEngines();
      this.buildInstancedSeats();
      this.applySkyMode(this.skyMode, true);
      this.updateCutawayVisibility(0, 0.55, true);
      this.bindEvents();

      if (!this.isSoftwareGl) {
        this.renderer.compile(this.scene, this.camera);
      }

      this.renderer.render(this.scene, this.camera);
      this.callbacks.onReady();

      if (this.reducedMotion) {
        this.applyCameraPresetInstant('overview');
      } else {
        this.playIntroFlythrough();
      }

      this.startLoop();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to initialize 3D WebGL context.';
      this.callbacks.onWebGLUnavailable(msg);
    }
  }

  // --------------------------------------------------------------------------
  // 1. RENDERER, SCENE, CAMERA, STUDIO ENVIRONMENT & ORBIT CONTROLS
  // --------------------------------------------------------------------------
  private initScene() {
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 320);
    const theme = CABIN_CONFIG.skyThemes[this.skyMode];

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(theme.fogHex);
    this.skyFog = new THREE.FogExp2(theme.fogHex, theme.fogDensity);
    this.scene.fog = this.skyFog;

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.12, 420);
    const startPos = this.reducedMotion
      ? CABIN_CONFIG.cameraPresets.overview.position
      : CABIN_CONFIG.introFlythrough.startPosition;
    this.camera.position.set(startPos[0], startPos[1], startPos[2]);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = theme.exposure;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('aria-label', 'Interactive 3D SkyNest aircraft cabin');
    this.container.appendChild(this.renderer.domElement);

    // Procedural Studio Environment Map for crisp metallic/glass reflections
    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();
    this.disposables.push(envTarget);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.9;
    this.controls.panSpeed = 0.75;
    this.controls.screenSpacePanning = false;
    this.applyBrowseControlLimits();

    const startTarget = this.reducedMotion
      ? CABIN_CONFIG.cameraPresets.overview.target
      : CABIN_CONFIG.introFlythrough.startTarget;
    this.controls.target.set(startTarget[0], startTarget[1], startTarget[2]);
    this.controls.update();
  }

  private applyBrowseControlLimits() {
    this.controls.enablePan = true;
    this.controls.enableZoom = true;
    this.controls.minDistance = 2.4;
    this.controls.maxDistance = 44.0;
    this.controls.minPolarAngle = 0.03;
    this.controls.maxPolarAngle = Math.PI * 0.485;
  }

  private applyExteriorControlLimits() {
    this.controls.enablePan = true;
    this.controls.enableZoom = true;
    this.controls.minDistance = 9.0;
    this.controls.maxDistance = 58.0;
    this.controls.minPolarAngle = 0.16;
    this.controls.maxPolarAngle = Math.PI * 0.62;
  }

  private applySeatViewControlLimits() {
    this.controls.enablePan = false;
    this.controls.enableZoom = true;
    this.controls.minDistance = 0.24;
    this.controls.maxDistance = 0.62;
    this.controls.minPolarAngle = 0.72;
    this.controls.maxPolarAngle = 2.15;
  }

  // --------------------------------------------------------------------------
  // 2. GRADIENT SKY DOME, SUN DISC, PROCEDURAL DRIFTING CLOUDS & NIGHT STARS
  // --------------------------------------------------------------------------
  private buildSkyAndAtmosphere() {
    const theme = CABIN_CONFIG.skyThemes[this.skyMode];
    _sunDirVec.set(theme.sunDirection[0], theme.sunDirection[1], theme.sunDirection[2]).normalize();

    this.skyUniforms = {
      uZenithColor: { value: new THREE.Color(theme.zenithHex) },
      uMidColor: { value: new THREE.Color(theme.midSkyHex) },
      uHorizonColor: { value: new THREE.Color(theme.horizonHex) },
      uGroundColor: { value: new THREE.Color(theme.groundHex) },
      uSunDirection: { value: _sunDirVec.clone() },
      uSunColor: { value: new THREE.Color(theme.sunColorHex) },
      uSunGlowStrength: { value: theme.sunGlowStrength },
    };

    // Gradient sky dome (deeper blue overhead, lighter at the horizon, with sun scattering glow)
    const skyGeo = new THREE.SphereGeometry(210, 32, 24);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenithColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundColor;
        uniform vec3 uSunDirection;
        uniform vec3 uSunColor;
        uniform float uSunGlowStrength;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = dir.y;
          vec3 sky;
          if (h >= 0.0) {
            float midMix = smoothstep(0.0, 0.28, h);
            float topMix = smoothstep(0.22, 0.85, h);
            sky = mix(uHorizonColor, uMidColor, midMix);
            sky = mix(sky, uZenithColor, topMix);
          } else {
            sky = mix(uHorizonColor, uGroundColor, smoothstep(0.0, -0.35, h));
          }

          // Atmospheric sun scattering halo
          float sunDot = max(dot(dir, normalize(uSunDirection)), 0.0);
          float halo = pow(sunDot, 10.0) * uSunGlowStrength * 0.65;
          float core = pow(sunDot, 160.0) * uSunGlowStrength * 1.1;
          sky += uSunColor * (halo + core);

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    skyDome.renderOrder = -10;
    this.scene.add(skyDome);
    this.disposables.push(skyGeo, skyMat);

    // Visible sun glow sprite positioned along sunDirection
    const sunTex = createRadialGlowTexture('rgba(255,255,248,1)', 'rgba(255,220,160,0.45)');
    this.sunDiscMat = new THREE.SpriteMaterial({
      map: sunTex,
      color: new THREE.Color(theme.sunColorHex),
      transparent: true,
      opacity: theme.sunDiscOpacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.sunDiscSprite = new THREE.Sprite(this.sunDiscMat);
    this.sunDiscSprite.scale.set(28, 28, 1);
    this.sunDiscSprite.position.copy(this.skyUniforms.uSunDirection.value).multiplyScalar(170);
    this.scene.add(this.sunDiscSprite);
    this.disposables.push(sunTex, this.sunDiscMat);

    // Night starfield dome (fades smoothly in for Night mode)
    const starCount = this.isCompactMobile ? 360 : 680;
    const starPositions = new Float32Array(starCount * 3);
    const starColors = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      // Deterministic pseudo-random distribution across upper sky hemisphere
      const u = ((i * 73.137) % 1000) / 1000;
      const v = ((i * 191.73) % 1000) / 1000;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(0.05 + v * 0.94); // Upper hemisphere above horizon
      const r = 188;
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = i % 4 === 0 ? 0.85 : 1.0;
      starColors[i * 3] = tint;
      starColors[i * 3 + 1] = 0.92 + (i % 3) * 0.04;
      starColors[i * 3 + 2] = 1.0;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 1.35,
      vertexColors: true,
      transparent: true,
      opacity: theme.starOpacity,
      depthWrite: false,
      fog: false,
    });
    const stars = new THREE.Points(starGeo, this.starMat);
    this.scene.add(stars);
    this.disposables.push(starGeo, this.starMat);

    // Procedural volumetric-feel drifting clouds (reused InstancedMesh, reduced count on phones)
    const cloudTex = createCloudPuffTexture();
    const cloudGeo = new THREE.PlaneGeometry(1, 0.62);
    this.cloudMat = new THREE.MeshBasicMaterial({
      map: cloudTex,
      color: new THREE.Color(theme.cloudTintHex),
      transparent: true,
      opacity: theme.cloudOpacity,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const clusterCount = this.isCompactMobile ? 22 : 48;
    const puffsPerCluster = 2; // Crossed double-puff for 3D depth from side & top angles
    const totalCloudPuffs = clusterCount * puffsPerCluster;
    this.cloudInst = new THREE.InstancedMesh(cloudGeo, this.cloudMat, totalCloudPuffs);
    this.cloudInst.frustumCulled = false;

    this.cloudData = [];
    for (let i = 0; i < clusterCount; i++) {
      const seedA = ((i * 37.91 + 11.3) % 100) / 100;
      const seedB = ((i * 61.47 + 29.7) % 100) / 100;
      const seedC = ((i * 83.19 + 7.1) % 100) / 100;

      // Multi-depth altitude layers: deck below wings, mid-horizon banks, and high wispy puffs
      let cy: number;
      let cx: number;
      if (i % 3 === 0) {
        // Cloud deck cruising below the aircraft wings
        cy = -12 - seedB * 18;
        cx = (seedA - 0.5) * 190;
      } else if (i % 3 === 1) {
        // Horizon clouds outside port & starboard windows (kept clear of wingtips |x| > 24)
        const sideSign = i % 2 === 0 ? 1 : -1;
        cx = sideSign * (24 + seedA * 95);
        cy = -4 + seedB * 16;
      } else {
        // High distant cruising clouds
        cy = 18 + seedB * 22;
        cx = (seedA - 0.5) * 200;
      }

      const cz = -135 + seedC * 270;
      const baseScale = 16 + seedA * 24;
      const speed = 4.5 + (1 - Math.min(Math.abs(cx) / 110, 0.7)) * 7.5;

      // Front-facing puff + tilted companion puff for soft depth from any orbit angle
      this.cloudData.push({
        x: cx,
        y: cy,
        z: cz,
        scaleX: baseScale,
        scaleY: baseScale * (0.72 + seedB * 0.25),
        rotZ: (seedC - 0.5) * 0.14,
        speed,
      });
      this.cloudData.push({
        x: cx + (seedB - 0.5) * 5.5,
        y: cy + 1.1,
        z: cz + 3.2,
        scaleX: baseScale * 0.82,
        scaleY: baseScale * 0.65,
        rotZ: (seedA - 0.5) * 0.18,
        speed,
      });
    }

    this.updateCloudMatrices(0);
    this.scene.add(this.cloudInst);
    this.disposables.push(cloudTex, cloudGeo, this.cloudMat);
  }

  private updateCloudMatrices(delta: number) {
    if (!this.cloudInst) return;
    const driftActive = !this.reducedMotion && delta > 0;
    const camPos = this.camera.position;

    for (let i = 0; i < this.cloudData.length; i++) {
      const c = this.cloudData[i];
      if (driftActive) {
        // Drift from front (-Z) toward tail (+Z) to convey forward flight
        c.z += c.speed * delta;
        if (c.z > 138) {
          c.z -= 276;
        }
      }

      // Gently billboard horizontally toward camera so clouds stay soft from both cabin & exterior views
      const yaw = Math.atan2(camPos.x - c.x, camPos.z - c.z);
      _pos.set(c.x, c.y, c.z);
      _euler.set(0, yaw, c.rotZ);
      _quat.setFromEuler(_euler);
      _scale.set(c.scaleX, c.scaleY, 1);
      _mat4.compose(_pos, _quat, _scale);
      this.cloudInst.setMatrixAt(i, _mat4);
    }
    this.cloudInst.instanceMatrix.needsUpdate = true;
  }

  // --------------------------------------------------------------------------
  // 3. THREE-POINT STUDIO, SUN & CABIN MOOD LIGHTING
  // --------------------------------------------------------------------------
  private buildLighting() {
    const theme = CABIN_CONFIG.skyThemes[this.skyMode];

    this.hemiLight = new THREE.HemisphereLight(
      theme.hemiSkyHex,
      theme.hemiGroundHex,
      theme.hemiIntensity
    );
    this.hemiLight.position.set(0, 24, 0);
    this.scene.add(this.hemiLight);

    // Sun-matched directional key light with tight shadow frustum
    this.sunLight = new THREE.DirectionalLight(theme.sunColorHex, theme.sunLightIntensity);
    this.sunLight.position.set(
      theme.sunDirection[0] * 26,
      theme.sunDirection[1] * 26,
      theme.sunDirection[2] * 26
    );
    this.sunLight.castShadow = !this.isSoftwareGl;
    if (!this.isSoftwareGl) {
      this.sunLight.shadow.mapSize.width = 2048;
      this.sunLight.shadow.mapSize.height = 2048;
      this.sunLight.shadow.camera.near = 1;
      this.sunLight.shadow.camera.far = 65;
      this.sunLight.shadow.camera.left = -20;
      this.sunLight.shadow.camera.right = 20;
      this.sunLight.shadow.camera.top = 20;
      this.sunLight.shadow.camera.bottom = -20;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.sunLight);

    // Cool subtle aviation rim fill
    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.55);
    rimLight.position.set(-12, 8, 16);
    this.scene.add(rimLight);

    // Interior warm-white cabin aisle lighting for clear seat & eye-level visibility across all sky modes
    const cabinLightPositions: [number, number, number][] = [
      [0, 2.35, -10.5],
      [0, 2.35, -3.0],
      [0, 2.35, 5.5],
      [0, 2.35, 12.5],
    ];
    this.cabinPointLights = [];
    for (const [lx, ly, lz] of cabinLightPositions) {
      const pt = new THREE.PointLight(0xe0f2fe, theme.cabinPointIntensity, 12.0, 1.8);
      pt.position.set(lx, ly, lz);
      this.scene.add(pt);
      this.cabinPointLights.push(pt);
    }
  }

  // --------------------------------------------------------------------------
  // 4. AIRCRAFT INTERIOR WITH REAL SEE-THROUGH CABIN WINDOWS & FADEABLE ROOF
  // --------------------------------------------------------------------------
  private buildAircraftInterior() {
    const cabinGroup = new THREE.Group();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const { innerRadius, frontBulkheadZ, rearBulkheadZ } = CABIN_CONFIG.fuselage;
    const cabinLength = rearBulkheadZ - frontBulkheadZ;
    const cabinCenterZ = (frontBulkheadZ + rearBulkheadZ) / 2;

    const carpetTex = createCarpetTexture(maxAniso);
    const aisleTex = createAisleRunnerTexture(maxAniso);
    const wallTex = createFuselageWallTexture(maxAniso);
    this.disposables.push(carpetTex, aisleTex, wallTex);

    // -- Floor & woven aviation carpet --
    const floorGeo = new THREE.PlaneGeometry(4.48, cabinLength);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      map: carpetTex,
      roughness: 0.9,
      metalness: 0.04,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.position.set(0, 0, cabinCenterZ);
    floorMesh.receiveShadow = !this.isSoftwareGl;
    cabinGroup.add(floorMesh);
    this.disposables.push(floorGeo, floorMat);

    // -- Central aisle runner carpet --
    const aisleGeo = new THREE.PlaneGeometry(0.72, cabinLength - 0.6);
    aisleGeo.rotateX(-Math.PI / 2);
    const aisleMat = new THREE.MeshStandardMaterial({
      map: aisleTex,
      roughness: 0.86,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const aisleMesh = new THREE.Mesh(aisleGeo, aisleMat);
    aisleMesh.position.set(0, 0.008, cabinCenterZ);
    aisleMesh.receiveShadow = !this.isSoftwareGl;
    cabinGroup.add(aisleMesh);
    this.disposables.push(aisleGeo, aisleMat);

    // -- Illuminated sky-blue LED aisle guide strips --
    const ledStripGeo = new THREE.BoxGeometry(0.022, 0.012, cabinLength - 1.0);
    const ledStripMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.35,
      roughness: 0.25,
    });
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(ledStripGeo, ledStripMat);
      strip.position.set(side * 0.37, 0.009, cabinCenterZ);
      cabinGroup.add(strip);
    }
    this.disposables.push(ledStripGeo, ledStripMat);

    // -- Brushed aluminum floor seat tracks --
    const trackGeo = new THREE.BoxGeometry(0.032, 0.01, cabinLength - 1.4);
    const trackMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.85,
      roughness: 0.28,
    });
    for (const tx of [-1.74, -1.2, -0.66, 0.66, 1.2, 1.74]) {
      const track = new THREE.Mesh(trackGeo, trackMat);
      track.position.set(tx, 0.005, cabinCenterZ);
      cabinGroup.add(track);
    }
    this.disposables.push(trackGeo, trackMat);

    // -- Curved interior fuselage bands leaving an open real window band (y = 0.94..1.54) --
    // Mapping: y_world = 1.08 - innerRadius * cos(theta)
    const thetaFloor = Math.acos(1.08 / innerRadius); // ~1.120 rad (y = 0.0)
    const thetaWinBot = Math.acos(0.14 / innerRadius); // ~1.514 rad (y = 0.94)
    const thetaWinTop = Math.acos(-0.46 / innerRadius); // ~1.757 rad (y = 1.54)
    const lowerArcLen = thetaWinBot - thetaFloor;

    const lowerWallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.62,
      metalness: 0.16,
      side: THREE.BackSide,
    });

    // Right lower wall band (below windows)
    const rightLowerGeo = new THREE.CylinderGeometry(
      innerRadius,
      innerRadius,
      cabinLength,
      12,
      1,
      true,
      thetaFloor,
      lowerArcLen
    );
    rightLowerGeo.rotateX(Math.PI / 2);
    const rightLowerMesh = new THREE.Mesh(rightLowerGeo, lowerWallMat);
    rightLowerMesh.position.set(0, 1.08, cabinCenterZ);
    cabinGroup.add(rightLowerMesh);

    // Left lower wall band (below windows)
    const leftLowerGeo = new THREE.CylinderGeometry(
      innerRadius,
      innerRadius,
      cabinLength,
      12,
      1,
      true,
      Math.PI * 2 - thetaWinBot,
      lowerArcLen
    );
    leftLowerGeo.rotateX(Math.PI / 2);
    const leftLowerMesh = new THREE.Mesh(leftLowerGeo, lowerWallMat);
    leftLowerMesh.position.set(0, 1.08, cabinCenterZ);
    cabinGroup.add(leftLowerMesh);
    this.disposables.push(rightLowerGeo, leftLowerGeo, lowerWallMat);

    // Upper curved wall & vaulted ceiling arch (fades gently in high cabin overview)
    const upperRoofGeo = new THREE.CylinderGeometry(
      innerRadius,
      innerRadius,
      cabinLength,
      28,
      1,
      true,
      thetaWinTop,
      Math.PI * 2 - thetaWinTop * 2
    );
    upperRoofGeo.rotateX(Math.PI / 2);
    const upperRoofMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.62,
      metalness: 0.16,
      side: THREE.BackSide,
      transparent: true,
      opacity: 1,
    });
    const upperRoofMesh = new THREE.Mesh(upperRoofGeo, upperRoofMat);
    upperRoofMesh.position.set(0, 1.08, cabinCenterZ);
    cabinGroup.add(upperRoofMesh);
    this.cabinUpperFadeMaterials.push(upperRoofMat);
    this.cabinUpperMeshes.push(upperRoofMesh);
    this.disposables.push(upperRoofGeo, upperRoofMat);

    // -- Lower dado rail along left & right base --
    const dadoGeo = new THREE.BoxGeometry(0.14, 0.34, cabinLength);
    const dadoMat = new THREE.MeshStandardMaterial({
      color: 0x162033,
      roughness: 0.55,
      metalness: 0.2,
    });
    for (const side of [-1, 1]) {
      const dado = new THREE.Mesh(dadoGeo, dadoMat);
      dado.position.set(side * 2.18, 0.17, cabinCenterZ);
      cabinGroup.add(dado);
    }
    this.disposables.push(dadoGeo, dadoMat);

    // -- Real See-Through Oval Cabin Windows + Structural Wall Mullions Between Windows --
    const windowRowsPerSide = 26;
    const totalWindows = windowRowsPerSide * 2;
    const winSpacing = (cabinLength - 2.6) / (windowRowsPerSide - 1);

    // Vertical wall piers between consecutive windows (so only the oval glass is open to the sky/wings)
    const mullionWidth = Math.max(winSpacing - 0.32, 0.24);
    const mullionGeo = new THREE.BoxGeometry(0.1, 0.64, mullionWidth);
    const mullionMat = new THREE.MeshStandardMaterial({
      color: 0x1b2940,
      roughness: 0.55,
      metalness: 0.2,
    });
    const mullionsPerSide = windowRowsPerSide + 1;
    const mullionInst = new THREE.InstancedMesh(mullionGeo, mullionMat, mullionsPerSide * 2);
    let mIdx = 0;
    for (let i = 0; i < mullionsPerSide; i++) {
      const mz = frontBulkheadZ + 1.3 - winSpacing * 0.5 + i * winSpacing;
      for (const side of [-1, 1]) {
        _pos.set(side * 2.46, 1.24, mz);
        _quat.identity();
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        mullionInst.setMatrixAt(mIdx++, _mat4);
      }
    }
    mullionInst.instanceMatrix.needsUpdate = true;
    mullionInst.computeBoundingSphere();
    cabinGroup.add(mullionInst);
    this.disposables.push(mullionGeo, mullionMat);

    // Molded oval window bezels & crystal-clear subtly tinted see-through glass panes
    const winBezelGeo = new THREE.TorusGeometry(0.19, 0.036, 10, 22);
    winBezelGeo.scale(0.84, 1.28, 1);
    const winBezelMat = new THREE.MeshStandardMaterial({
      color: 0x334563,
      roughness: 0.38,
      metalness: 0.32,
    });
    const winGlassGeo = new THREE.CircleGeometry(0.185, 20);
    winGlassGeo.scale(0.84, 1.28, 1);
    const winGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.14,
      roughness: 0.06,
      metalness: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const bezelInst = new THREE.InstancedMesh(winBezelGeo, winBezelMat, totalWindows);
    const glassInst = new THREE.InstancedMesh(winGlassGeo, winGlassMat, totalWindows);
    glassInst.renderOrder = 4;

    let winIdx = 0;
    for (let i = 0; i < windowRowsPerSide; i++) {
      const wz = frontBulkheadZ + 1.3 + i * winSpacing;
      for (const side of [-1, 1]) {
        const wx = side * 2.44;
        const wy = 1.24;
        _pos.set(wx, wy, wz);
        _quat.setFromEuler(new THREE.Euler(0, side === -1 ? Math.PI / 2 : -Math.PI / 2, 0));
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        bezelInst.setMatrixAt(winIdx, _mat4);

        _pos.set(wx + side * 0.02, wy, wz);
        _mat4.compose(_pos, _quat, _scale);
        glassInst.setMatrixAt(winIdx, _mat4);
        winIdx++;
      }
    }
    bezelInst.instanceMatrix.needsUpdate = true;
    glassInst.instanceMatrix.needsUpdate = true;
    bezelInst.computeBoundingSphere();
    glassInst.computeBoundingSphere();
    cabinGroup.add(bezelInst, glassInst);
    this.disposables.push(winBezelGeo, winBezelMat, winGlassGeo, winGlassMat);

    // -- Sculpted Overhead Stowage Bins (fade smoothly when viewing cabin from above) --
    const binProfile = new THREE.Shape();
    binProfile.moveTo(0, 0);
    binProfile.lineTo(0.82, 0.08);
    binProfile.quadraticCurveTo(0.95, 0.12, 0.94, 0.34);
    binProfile.quadraticCurveTo(0.92, 0.56, 0.65, 0.62);
    binProfile.lineTo(0, 0.52);
    binProfile.closePath();

    const binGeo = new THREE.ExtrudeGeometry(binProfile, {
      depth: cabinLength - 1.8,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    const binMat = new THREE.MeshStandardMaterial({
      color: 0x1e2c44,
      roughness: 0.44,
      metalness: 0.24,
      transparent: true,
      opacity: 1,
    });
    this.cabinUpperFadeMaterials.push(binMat);

    const leftBin = new THREE.Mesh(binGeo, binMat);
    leftBin.position.set(-2.08, 2.02, frontBulkheadZ + 0.9);
    cabinGroup.add(leftBin);

    const rightBin = new THREE.Mesh(binGeo, binMat);
    rightBin.scale.x = -1;
    rightBin.position.set(2.08, 2.02, frontBulkheadZ + 0.9);
    cabinGroup.add(rightBin);
    this.cabinUpperMeshes.push(leftBin, rightBin);
    this.disposables.push(binGeo, binMat);

    // Overhead bin aluminum latches
    const latchGeo = new THREE.BoxGeometry(0.03, 0.035, 0.26);
    const latchMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.88,
      roughness: 0.24,
      transparent: true,
      opacity: 1,
    });
    this.cabinUpperFadeMaterials.push(latchMat);
    const latchesPerSide = 14;
    const latchInst = new THREE.InstancedMesh(latchGeo, latchMat, latchesPerSide * 2);
    let latchIdx = 0;
    for (let i = 0; i < latchesPerSide; i++) {
      const lz = frontBulkheadZ + 1.6 + i * ((cabinLength - 3.2) / (latchesPerSide - 1));
      for (const side of [-1, 1]) {
        _pos.set(side * 1.13, 2.18, lz);
        _quat.identity();
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        latchInst.setMatrixAt(latchIdx++, _mat4);
      }
    }
    latchInst.instanceMatrix.needsUpdate = true;
    latchInst.computeBoundingSphere();
    cabinGroup.add(latchInst);
    this.cabinUpperMeshes.push(latchInst);
    this.disposables.push(latchGeo, latchMat);

    // Overhead mood LED cove strips
    const coveGeo = new THREE.BoxGeometry(0.035, 0.02, cabinLength - 2.0);
    const coveMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.6,
      roughness: 0.2,
      transparent: true,
      opacity: 1,
    });
    this.cabinUpperFadeMaterials.push(coveMat);
    for (const side of [-1, 1]) {
      const cove = new THREE.Mesh(coveGeo, coveMat);
      cove.position.set(side * 1.15, 2.04, cabinCenterZ);
      cabinGroup.add(cove);
      this.cabinUpperMeshes.push(cove);
    }
    this.disposables.push(coveGeo, coveMat);

    // -- Cabin Class Bulkheads & Front/Rear End Walls --
    const dividerMat = new THREE.MeshStandardMaterial({
      color: 0x162238,
      roughness: 0.52,
      metalness: 0.22,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      metalness: 0.72,
      roughness: 0.28,
    });

    const addClassDivider = (zPos: number, height: number) => {
      const panelGeo = new THREE.BoxGeometry(1.72, height, 0.08);
      const trimGeo = new THREE.BoxGeometry(0.04, height, 0.095);
      for (const side of [-1, 1]) {
        const panel = new THREE.Mesh(panelGeo, dividerMat);
        panel.position.set(side * 1.32, height / 2, zPos);
        cabinGroup.add(panel);

        const trim = new THREE.Mesh(trimGeo, trimMat);
        trim.position.set(side * 0.46, height / 2, zPos);
        cabinGroup.add(trim);
      }
      this.disposables.push(panelGeo, trimGeo);
    };

    addClassDivider(CABIN_CONFIG.fuselage.firstToBusinessDividerZ, 1.82);
    addClassDivider(CABIN_CONFIG.fuselage.businessToEconomyDividerZ, 1.72);

    const ribStartAngle = -Math.asin(1.08 / innerRadius);
    const archShape = new THREE.Shape();
    archShape.absarc(0, 1.08, innerRadius, ribStartAngle, Math.PI - ribStartAngle, false);
    archShape.closePath();
    const endWallGeo = new THREE.ShapeGeometry(archShape, 36);

    const frontWallMat = new THREE.MeshStandardMaterial({
      color: 0x111a2d,
      roughness: 0.65,
      metalness: 0.15,
      side: THREE.FrontSide,
    });
    const rearWallMat = new THREE.MeshStandardMaterial({
      color: 0x111a2d,
      roughness: 0.65,
      metalness: 0.15,
      side: THREE.BackSide,
    });

    const frontWall = new THREE.Mesh(endWallGeo, frontWallMat);
    frontWall.position.set(0, 0, frontBulkheadZ);
    cabinGroup.add(frontWall);

    const rearWall = new THREE.Mesh(endWallGeo, rearWallMat);
    rearWall.position.set(0, 0, rearBulkheadZ);
    cabinGroup.add(rearWall);
    this.disposables.push(endWallGeo, frontWallMat, rearWallMat, dividerMat, trimMat);

    // Front bulkhead SkyNest plaque
    const brandPlaqueTex = createSignTexture(
      'SKYNEST',
      'A350-900 · SN-408',
      '#38bdf8',
      '#0d1626',
      maxAniso
    );
    const plaqueGeo = new THREE.PlaneGeometry(1.18, 0.44);
    const plaqueMat = new THREE.MeshStandardMaterial({
      map: brandPlaqueTex,
      roughness: 0.35,
      metalness: 0.2,
    });
    const frontPlaque = new THREE.Mesh(plaqueGeo, plaqueMat);
    frontPlaque.position.set(0, 1.62, frontBulkheadZ + 0.04);
    cabinGroup.add(frontPlaque);
    this.disposables.push(brandPlaqueTex, plaqueGeo, plaqueMat);

    // Illuminated EXIT signs at over-wing exit row 14
    const exitRowSeat = this.seats.find((s) => s.isExitRow);
    if (exitRowSeat) {
      const exitTex = createSignTexture('EXIT', 'ROW 14', '#10b981', '#052e22', maxAniso);
      const exitGeo = new THREE.PlaneGeometry(0.46, 0.18);
      const exitMat = new THREE.MeshStandardMaterial({
        map: exitTex,
        emissiveMap: exitTex,
        emissive: new THREE.Color(0x34d399),
        emissiveIntensity: 0.75,
        roughness: 0.25,
      });
      for (const side of [-1, 1]) {
        const sign = new THREE.Mesh(exitGeo, exitMat);
        sign.position.set(side * 2.15, 1.92, exitRowSeat.worldPosition[2] - 0.35);
        sign.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        cabinGroup.add(sign);
      }
      this.disposables.push(exitTex, exitGeo, exitMat);
    }

    // First Class private suite side consoles
    const consoleGeo = new THREE.BoxGeometry(0.42, 0.66, 1.12);
    const consoleMat = new THREE.MeshStandardMaterial({
      color: 0x1a263b,
      roughness: 0.38,
      metalness: 0.34,
    });
    const firstSeats = this.seats.filter((s) => s.cabinClass === 'first');
    for (const s of firstSeats) {
      const side = s.worldPosition[0] < 0 ? -1 : 1;
      const consoleMesh = new THREE.Mesh(consoleGeo, consoleMat);
      consoleMesh.position.set(s.worldPosition[0] + side * 0.62, 0.33, s.worldPosition[2] - 0.12);
      cabinGroup.add(consoleMesh);
    }
    this.disposables.push(consoleGeo, consoleMat);

    this.scene.add(cabinGroup);
  }

  // --------------------------------------------------------------------------
  // 5. PERMANENT AIRCRAFT NOSE & TAIL + FADEABLE CENTRAL CABIN EXTERIOR ROOF
  // --------------------------------------------------------------------------
  private buildExteriorShellAndTail() {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const { innerRadius, outerRadius, frontBulkheadZ, rearBulkheadZ } = CABIN_CONFIG.fuselage;
    const cabinLength = rearBulkheadZ - frontBulkheadZ;
    const cabinCenterZ = (frontBulkheadZ + rearBulkheadZ) / 2;

    // Permanent structural materials for lower belly, nose & tail assemblies
    const permanentAirframeGroup = new THREE.Group();

    const hullWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xe6edf5,
      roughness: 0.3,
      metalness: 0.22,
    });
    const bellyNavyMat = new THREE.MeshStandardMaterial({
      color: 0x0f2544,
      roughness: 0.4,
      metalness: 0.24,
    });
    const liveryBlueMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.28,
      metalness: 0.35,
    });
    const cockpitGlassMat = new THREE.MeshStandardMaterial({
      color: 0x07101f,
      roughness: 0.08,
      metalness: 0.82,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.42,
      metalness: 0.45,
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.26,
      metalness: 0.86,
    });
    const tailFinTex = createTailFinTexture(maxAniso);
    const tailFinMat = new THREE.MeshStandardMaterial({
      map: tailFinTex,
      roughness: 0.34,
      metalness: 0.22,
    });

    // -- Lower fuselage belly & wingbox center fairing --
    const thetaFloor = Math.acos(1.08 / outerRadius);
    const bellyGeo = new THREE.CylinderGeometry(
      outerRadius,
      outerRadius,
      cabinLength,
      32,
      1,
      true,
      -thetaFloor,
      thetaFloor * 2
    );
    bellyGeo.rotateX(Math.PI / 2);
    const bellyMesh = new THREE.Mesh(bellyGeo, bellyNavyMat);
    bellyMesh.position.set(0, 1.08, cabinCenterZ);
    permanentAirframeGroup.add(bellyMesh);

    const wingboxGeo = new THREE.CapsuleGeometry(1.45, 7.6, 8, 16);
    wingboxGeo.rotateX(Math.PI / 2);
    wingboxGeo.scale(1.65, 0.52, 1);
    const wingboxMesh = new THREE.Mesh(wingboxGeo, bellyNavyMat);
    wingboxMesh.position.set(0, -0.58, 4.4);
    permanentAirframeGroup.add(wingboxMesh);

    // Cutaway structural collar rings capping the 12cm fuselage wall thickness at front & rear bulkheads
    const collarGeo = new THREE.RingGeometry(innerRadius - 0.01, outerRadius + 0.005, 40);
    const frontCollar = new THREE.Mesh(collarGeo, titaniumMat);
    frontCollar.position.set(0, 1.08, frontBulkheadZ + 0.01);
    permanentAirframeGroup.add(frontCollar);

    const rearCollar = new THREE.Mesh(collarGeo, titaniumMat);
    rearCollar.position.set(0, 1.08, rearBulkheadZ - 0.01);
    rearCollar.rotation.y = Math.PI;
    permanentAirframeGroup.add(rearCollar);

    // ========================================================================
    // PERMANENT SCULPTED AIRCRAFT NOSE (DROOPED RADOME + COCKPIT WINDSHIELD)
    // ========================================================================
    const buildLoftedFuselageEnd = (
      length: number,
      directionZ: -1 | 1,
      profileFn: (t: number) => { rx: number; ry: number; yCenter: number }
    ): THREE.BufferGeometry => {
      const rings = 18;
      const radialSegs = 36;
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];

      for (let i = 0; i <= rings; i++) {
        const t = i / rings;
        const zLocal = directionZ * t * length;
        const { rx, ry, yCenter } = profileFn(t);

        for (let j = 0; j <= radialSegs; j++) {
          const u = j / radialSegs;
          const angle = u * Math.PI * 2;
          const x = Math.cos(angle) * rx;
          const y = yCenter + Math.sin(angle) * ry;
          positions.push(x, y, zLocal);
          uvs.push(u, t);
        }
      }

      const stride = radialSegs + 1;
      for (let i = 0; i < rings; i++) {
        for (let j = 0; j < radialSegs; j++) {
          const a = i * stride + j;
          const b = (i + 1) * stride + j;
          const c = (i + 1) * stride + (j + 1);
          const d = i * stride + (j + 1);
          if (directionZ === 1) {
            indices.push(a, d, b, b, d, c);
          } else {
            indices.push(a, b, d, b, c, d);
          }
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    // Drooped aerodynamic airliner nose cone (z = -13.2 forward to -20.6)
    const noseLength = 7.4;
    const noseGeo = buildLoftedFuselageEnd(noseLength, -1, (t) => {
      const radiusFactor = Math.pow(Math.max(1 - t, 0), 0.54);
      const rx = outerRadius * radiusFactor;
      const ry = outerRadius * radiusFactor * (1 - 0.05 * Math.sin(t * Math.PI));
      const yCenter = THREE.MathUtils.lerp(1.08, 0.52, Math.pow(t, 1.35));
      return { rx, ry, yCenter };
    });
    const noseMesh = new THREE.Mesh(noseGeo, hullWhiteMat);
    noseMesh.position.set(0, 0, frontBulkheadZ);
    noseMesh.castShadow = !this.isSoftwareGl;
    noseMesh.receiveShadow = !this.isSoftwareGl;
    permanentAirframeGroup.add(noseMesh);

    // Subtle dark radome seam ring near the weather-radar nose tip
    const radomeT = 0.74;
    const radomeR = outerRadius * Math.pow(1 - radomeT, 0.54);
    const radomeY = THREE.MathUtils.lerp(1.08, 0.52, Math.pow(radomeT, 1.35));
    const radomeSeamGeo = new THREE.TorusGeometry(radomeR + 0.008, 0.018, 8, 32);
    const radomeSeam = new THREE.Mesh(radomeSeamGeo, darkTrimMat);
    radomeSeam.position.set(0, radomeY, frontBulkheadZ - radomeT * noseLength);
    permanentAirframeGroup.add(radomeSeam);

    // A350-style curved wrap-around cockpit windshield visor flush with sloped nose brow
    const visorGeo = new THREE.CylinderGeometry(
      outerRadius * 0.87,
      outerRadius * 0.77,
      1.22,
      24,
      1,
      true,
      Math.PI * 0.66,
      Math.PI * 0.68
    );
    visorGeo.rotateX(Math.PI / 2);
    const visorMesh = new THREE.Mesh(visorGeo, cockpitGlassMat);
    visorMesh.position.set(0, 0.96, frontBulkheadZ - 2.42);
    permanentAirframeGroup.add(visorMesh);

    // Cockpit window center mullion
    const mullionPostGeo = new THREE.BoxGeometry(0.06, 0.72, 0.14);
    const centerMullion = new THREE.Mesh(mullionPostGeo, titaniumMat);
    centerMullion.position.set(0, 2.98, frontBulkheadZ - 2.55);
    centerMullion.rotation.x = 0.36;
    permanentAirframeGroup.add(centerMullion);

    // Forward L1 / R1 passenger door outline frames & sky-blue nose livery ribbons
    const noseDoorGeo = new THREE.BoxGeometry(0.05, 1.75, 0.92);
    const noseRibbonGeo = new THREE.BoxGeometry(0.06, 0.16, 4.1);
    for (const side of [-1, 1]) {
      const doorFrame = new THREE.Mesh(noseDoorGeo, darkTrimMat);
      doorFrame.position.set(side * (outerRadius - 0.08), 1.05, frontBulkheadZ - 0.9);
      doorFrame.rotation.y = side * -0.14;
      permanentAirframeGroup.add(doorFrame);

      const ribbon = new THREE.Mesh(noseRibbonGeo, liveryBlueMat);
      ribbon.position.set(side * (outerRadius * 0.85), 0.76, frontBulkheadZ - 2.15);
      ribbon.rotation.y = side * -0.25;
      ribbon.rotation.z = side * 0.04;
      permanentAirframeGroup.add(ribbon);
    }

    // ========================================================================
    // PERMANENT SCULPTED AIRCRAFT TAIL & EMPENNAGE (UPSWEPT CONE + FIN + STABS)
    // ========================================================================
    const tailLength = 10.2;
    const tailConeGeo = buildLoftedFuselageEnd(tailLength, 1, (t) => {
      const rx = THREE.MathUtils.lerp(outerRadius, 0.34, Math.pow(t, 1.08));
      const ry = THREE.MathUtils.lerp(outerRadius, 0.38, Math.pow(t, 1.06));
      // Realistic airliner upswept lower tail belly
      const yCenter = THREE.MathUtils.lerp(1.08, 2.02, Math.pow(t, 1.18));
      return { rx, ry, yCenter };
    });
    const tailConeMesh = new THREE.Mesh(tailConeGeo, hullWhiteMat);
    tailConeMesh.position.set(0, 0, rearBulkheadZ);
    tailConeMesh.castShadow = !this.isSoftwareGl;
    tailConeMesh.receiveShadow = !this.isSoftwareGl;
    permanentAirframeGroup.add(tailConeMesh);

    // Titanium APU exhaust nozzle & steady white tail navigation light at the aft tip
    const apuGeo = new THREE.CylinderGeometry(0.24, 0.36, 0.95, 20);
    apuGeo.rotateX(Math.PI / 2);
    const apuMesh = new THREE.Mesh(apuGeo, titaniumMat);
    apuMesh.position.set(0, 2.04, rearBulkheadZ + tailLength + 0.3);
    permanentAirframeGroup.add(apuMesh);

    const tailLightGeo = new THREE.SphereGeometry(0.08, 12, 12);
    const tailLightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe0f2fe,
      emissiveIntensity: 2.8,
      roughness: 0.1,
    });
    const tailLight = new THREE.Mesh(tailLightGeo, tailLightMat);
    tailLight.position.set(0, 2.06, rearBulkheadZ + tailLength + 0.8);
    permanentAirframeGroup.add(tailLight);

    // Tall swept vertical tail stabilizer fin with SkyNest deep-navy & sky-blue livery
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(6.4, 0);
    finShape.lineTo(9.1, 6.5);
    finShape.lineTo(6.3, 6.75);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.3,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    finGeo.translate(0, 0, -0.15);
    finGeo.rotateY(-Math.PI / 2);
    const finMesh = new THREE.Mesh(finGeo, tailFinMat);
    finMesh.position.set(0, 2.35, rearBulkheadZ + 1.5);
    finMesh.castShadow = !this.isSoftwareGl;
    permanentAirframeGroup.add(finMesh);

    // Brushed metallic dorsal fillet & leading-edge trim along vertical fin
    const finLeadingGeo = new THREE.CylinderGeometry(0.08, 0.14, 7.6, 12);
    const finLeading = new THREE.Mesh(finLeadingGeo, titaniumMat);
    finLeading.position.set(0, 5.45, rearBulkheadZ + 4.75);
    finLeading.rotation.x = 0.72;
    permanentAirframeGroup.add(finLeading);

    // Swept tapered horizontal tail stabilizers (left & right with realistic upward dihedral)
    const hStabShape = new THREE.Shape();
    hStabShape.moveTo(0, 0);
    hStabShape.lineTo(6.5, 2.75);
    hStabShape.lineTo(6.5, 4.05);
    hStabShape.lineTo(0, 3.35);
    hStabShape.closePath();
    const hStabGeo = new THREE.ExtrudeGeometry(hStabShape, {
      depth: 0.16,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    hStabGeo.rotateX(Math.PI / 2);

    const rightStab = new THREE.Mesh(hStabGeo, hullWhiteMat);
    rightStab.position.set(0.55, 2.02, rearBulkheadZ + 5.1);
    rightStab.rotation.z = 0.1;
    rightStab.castShadow = !this.isSoftwareGl;
    permanentAirframeGroup.add(rightStab);

    const leftStab = new THREE.Mesh(hStabGeo, hullWhiteMat);
    leftStab.scale.x = -1;
    leftStab.position.set(-0.55, 2.02, rearBulkheadZ + 5.1);
    leftStab.rotation.z = -0.1;
    leftStab.castShadow = !this.isSoftwareGl;
    permanentAirframeGroup.add(leftStab);

    this.scene.add(permanentAirframeGroup);

    // ========================================================================
    // FADEABLE CENTRAL CABIN EXTERIOR ROOF (HIDDEN IN CABIN VIEW, SOLID IN EXTERIOR)
    // ========================================================================
    this.exteriorUpperGroup = new THREE.Group();

    const extSkinMat = new THREE.MeshStandardMaterial({
      color: 0xe6edf5,
      roughness: 0.3,
      metalness: 0.22,
      transparent: true,
      opacity: 0,
    });
    const extStripeMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.28,
      metalness: 0.35,
      transparent: true,
      opacity: 0,
    });
    this.exteriorFadeMaterials.push(extSkinMat, extStripeMat);

    const thetaWinBot = Math.acos(0.14 / outerRadius);
    const thetaWinTop = Math.acos(-0.46 / outerRadius);

    // Exterior upper crown arch over the passenger cabin
    const extUpperGeo = new THREE.CylinderGeometry(
      outerRadius,
      outerRadius,
      cabinLength,
      36,
      1,
      true,
      thetaWinTop,
      Math.PI * 2 - thetaWinTop * 2
    );
    extUpperGeo.rotateX(Math.PI / 2);
    const extUpperMesh = new THREE.Mesh(extUpperGeo, extSkinMat);
    extUpperMesh.position.set(0, 1.08, cabinCenterZ);
    this.exteriorUpperGroup.add(extUpperMesh);

    // Exterior side lower fairing bands just below the cabin windows
    const extLowerLen = thetaWinBot - thetaFloor;
    const extRightLowerGeo = new THREE.CylinderGeometry(
      outerRadius,
      outerRadius,
      cabinLength,
      12,
      1,
      true,
      thetaFloor,
      extLowerLen
    );
    extRightLowerGeo.rotateX(Math.PI / 2);
    const extRightLower = new THREE.Mesh(extRightLowerGeo, extSkinMat);
    extRightLower.position.set(0, 1.08, cabinCenterZ);
    this.exteriorUpperGroup.add(extRightLower);

    const extLeftLowerGeo = new THREE.CylinderGeometry(
      outerRadius,
      outerRadius,
      cabinLength,
      12,
      1,
      true,
      Math.PI * 2 - thetaWinBot,
      extLowerLen
    );
    extLeftLowerGeo.rotateX(Math.PI / 2);
    const extLeftLower = new THREE.Mesh(extLeftLowerGeo, extSkinMat);
    extLeftLower.position.set(0, 1.08, cabinCenterZ);
    this.exteriorUpperGroup.add(extLeftLower);

    // Sky-blue livery cheatline along both outer cabin sides
    const cheatlineGeo = new THREE.BoxGeometry(0.06, 0.14, cabinLength);
    for (const side of [-1, 1]) {
      const stripe = new THREE.Mesh(cheatlineGeo, extStripeMat);
      stripe.position.set(side * (outerRadius - 0.02), 0.78, cabinCenterZ);
      this.exteriorUpperGroup.add(stripe);
    }

    this.scene.add(this.exteriorUpperGroup);
    this.disposables.push(
      bellyGeo,
      wingboxGeo,
      collarGeo,
      noseGeo,
      radomeSeamGeo,
      visorGeo,
      mullionPostGeo,
      noseDoorGeo,
      noseRibbonGeo,
      tailConeGeo,
      apuGeo,
      tailLightGeo,
      finGeo,
      finLeadingGeo,
      hStabGeo,
      extUpperGeo,
      extRightLowerGeo,
      extLeftLowerGeo,
      cheatlineGeo,
      tailFinTex,
      hullWhiteMat,
      bellyNavyMat,
      liveryBlueMat,
      cockpitGlassMat,
      darkTrimMat,
      titaniumMat,
      tailFinMat,
      tailLightMat,
      extSkinMat,
      extStripeMat
    );
  }

  // --------------------------------------------------------------------------
  // 6. SWEPT WINGS, UPTURNED WINGLETS, SPINNING TURBOFAN ENGINES & NAV LIGHTS
  // --------------------------------------------------------------------------
  private buildWingsAndEngines() {
    const wingsGroup = new THREE.Group();
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    const wingTex = createWingSurfaceTexture(maxAniso);
    const wingMat = new THREE.MeshStandardMaterial({
      map: wingTex,
      roughness: 0.34,
      metalness: 0.24,
    });
    const wingletMat = new THREE.MeshStandardMaterial({
      color: 0x0f274a,
      roughness: 0.32,
      metalness: 0.3,
    });
    const wingletAccentMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.35,
    });
    const fairingMat = new THREE.MeshStandardMaterial({
      color: 0xbec9d6,
      roughness: 0.38,
      metalness: 0.32,
    });

    // Engine shared materials & geometries (reused cleanly across both left & right engines!)
    const cowlingMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.3,
      metalness: 0.26,
      side: THREE.DoubleSide,
    });
    const cowlingStripeMat = new THREE.MeshStandardMaterial({
      color: 0x0c2444,
      roughness: 0.32,
      metalness: 0.3,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.92,
      roughness: 0.16,
    });
    const exhaustMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.84,
      roughness: 0.32,
    });
    const ductMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.75,
      metalness: 0.25,
      side: THREE.DoubleSide,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      metalness: 0.72,
      roughness: 0.28,
    });

    // Shared LatheGeometry for turbofan outer nacelle cowling
    const nacellePts = [
      new THREE.Vector2(0.84, -1.65),
      new THREE.Vector2(0.95, -1.52),
      new THREE.Vector2(1.01, -0.85),
      new THREE.Vector2(0.98, 0.35),
      new THREE.Vector2(0.82, 1.35),
      new THREE.Vector2(0.68, 1.65),
    ];
    const nacelleGeo = new THREE.LatheGeometry(nacellePts, 28);
    nacelleGeo.rotateX(Math.PI / 2);

    const intakeRingGeo = new THREE.TorusGeometry(0.89, 0.085, 12, 28);
    const innerDuctGeo = new THREE.CylinderGeometry(0.84, 0.7, 2.9, 24, 1, true);
    innerDuctGeo.rotateX(Math.PI / 2);

    const exhaustConeGeo = new THREE.ConeGeometry(0.46, 1.55, 22);
    exhaustConeGeo.rotateX(Math.PI / 2);

    const pylonGeo = new THREE.BoxGeometry(0.32, 1.05, 2.55);
    const spinnerGeo = new THREE.ConeGeometry(0.24, 0.62, 18);
    spinnerGeo.rotateX(-Math.PI / 2);

    const bladeGeo = new THREE.BoxGeometry(0.14, 0.66, 0.025);
    const flapTrackGeo = new THREE.CapsuleGeometry(0.11, 1.1, 6, 10);
    flapTrackGeo.rotateX(Math.PI / 2);

    // Navigation & strobe glow textures
    const redGlowTex = createRadialGlowTexture('rgba(255,215,215,1)', 'rgba(239,68,68,0.65)');
    const greenGlowTex = createRadialGlowTexture('rgba(215,255,228,1)', 'rgba(34,197,94,0.65)');
    const whiteGlowTex = createRadialGlowTexture('rgba(255,255,255,1)', 'rgba(186,230,253,0.75)');
    const navBulbGeo = new THREE.SphereGeometry(0.085, 12, 12);

    this.engineFanGroups = [];
    this.strobeSprites = [];
    this.strobeBulbMats = [];

    for (const side of [-1, 1] as const) {
      // 1. Lofted swept & tapered airfoil wing
      const wingGeo = buildSweptWingGeometry(side);
      const wingMesh = new THREE.Mesh(wingGeo, wingMat);
      wingMesh.castShadow = !this.isSoftwareGl;
      wingMesh.receiveShadow = !this.isSoftwareGl;
      wingsGroup.add(wingMesh);
      this.disposables.push(wingGeo);

      // 2. Blended upturned winglet with SkyNest accent stripe
      const wingletGeo = buildWingletGeometry(side);
      const wingletMesh = new THREE.Mesh(wingletGeo, wingletMat);
      wingsGroup.add(wingletMesh);
      this.disposables.push(wingletGeo);

      const wingletBadgeGeo = new THREE.BoxGeometry(0.05, 0.72, 0.52);
      const wingletBadge = new THREE.Mesh(wingletBadgeGeo, wingletAccentMat);
      wingletBadge.position.set(side * 16.08, 2.25, 8.95);
      wingletBadge.rotation.z = side * -0.35;
      wingsGroup.add(wingletBadge);
      this.disposables.push(wingletBadgeGeo);

      // 3. Three aerodynamic under-wing flap-track fairings per wing
      const fairingCoords: [number, number, number][] = [
        [side * 5.2, 0.14, 5.95],
        [side * 8.6, 0.45, 7.05],
        [side * 11.8, 0.78, 8.1],
      ];
      for (const [fx, fy, fz] of fairingCoords) {
        const pod = new THREE.Mesh(flapTrackGeo, fairingMat);
        pod.position.set(fx, fy, fz);
        wingsGroup.add(pod);
      }

      // 4. Composite Under-Wing Turbofan Engine Assembly
      const engineGroup = new THREE.Group();
      engineGroup.position.set(side * 5.75, -0.32, 2.15);

      const pylon = new THREE.Mesh(pylonGeo, fairingMat);
      pylon.position.set(0, 0.85, 0.85);
      pylon.rotation.x = 0.24;
      engineGroup.add(pylon);

      const cowling = new THREE.Mesh(nacelleGeo, cowlingMat);
      cowling.castShadow = !this.isSoftwareGl;
      engineGroup.add(cowling);

      const nacelleBandGeo = new THREE.CylinderGeometry(1.015, 1.015, 0.36, 28, 1, true);
      nacelleBandGeo.rotateX(Math.PI / 2);
      const nacelleBand = new THREE.Mesh(nacelleBandGeo, cowlingStripeMat);
      nacelleBand.position.set(0, 0, -0.78);
      engineGroup.add(nacelleBand);
      this.disposables.push(nacelleBandGeo);

      const intakeRing = new THREE.Mesh(intakeRingGeo, chromeMat);
      intakeRing.position.set(0, 0, -1.62);
      engineGroup.add(intakeRing);

      const innerDuct = new THREE.Mesh(innerDuctGeo, ductMat);
      innerDuct.position.set(0, 0, -0.1);
      engineGroup.add(innerDuct);

      const exhaustCone = new THREE.Mesh(exhaustConeGeo, exhaustMat);
      exhaustCone.position.set(0, 0, 1.95);
      engineGroup.add(exhaustCone);

      // Slowly spinning 18-blade turbofan rotor inside the intake
      const fanRotor = new THREE.Group();
      fanRotor.position.set(0, 0, -1.18);

      const spinner = new THREE.Mesh(spinnerGeo, chromeMat);
      spinner.position.set(0, 0, -0.22);
      fanRotor.add(spinner);

      const bladeCount = 18;
      for (let b = 0; b < bladeCount; b++) {
        const angle = (b / bladeCount) * Math.PI * 2;
        const bladeHolder = new THREE.Group();
        bladeHolder.rotation.z = angle;

        const blade = new THREE.Mesh(bladeGeo, bladeMat);
        blade.position.set(0, 0.45, 0);
        blade.rotation.y = 0.48; // Realistic aerodynamic blade twist
        bladeHolder.add(blade);
        fanRotor.add(bladeHolder);
      }

      engineGroup.add(fanRotor);
      this.engineFanGroups.push(fanRotor);
      wingsGroup.add(engineGroup);

      // 5. Wingtip Navigation Light (Left = Red, Right = Green) + Blinking White Strobe
      const isLeft = side === -1;
      const navHex = isLeft ? 0xef4444 : 0x22c55e;
      const navBulbMat = new THREE.MeshStandardMaterial({
        color: navHex,
        emissive: navHex,
        emissiveIntensity: 3.2,
        roughness: 0.1,
      });
      const navBulb = new THREE.Mesh(navBulbGeo, navBulbMat);
      navBulb.position.set(side * 15.85, 1.44, 8.05);
      wingsGroup.add(navBulb);

      const navSpriteMat = new THREE.SpriteMaterial({
        map: isLeft ? redGlowTex : greenGlowTex,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const navSprite = new THREE.Sprite(navSpriteMat);
      navSprite.scale.set(1.55, 1.55, 1);
      navSprite.position.set(side * 15.9, 1.45, 8.05);
      wingsGroup.add(navSprite);

      // White aviation strobe bulb + additive flash halo right aft of the nav light
      const strobeBulbMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveIntensity: 0.4,
        roughness: 0.1,
      });
      const strobeBulb = new THREE.Mesh(navBulbGeo, strobeBulbMat);
      strobeBulb.position.set(side * 15.95, 1.5, 8.65);
      wingsGroup.add(strobeBulb);
      this.strobeBulbMats.push(strobeBulbMat);

      const strobeSpriteMat = new THREE.SpriteMaterial({
        map: whiteGlowTex,
        transparent: true,
        opacity: 0.15,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const strobeSprite = new THREE.Sprite(strobeSpriteMat);
      strobeSprite.scale.set(2.4, 2.4, 1);
      strobeSprite.position.set(side * 16.0, 1.52, 8.65);
      wingsGroup.add(strobeSprite);
      this.strobeSprites.push(strobeSprite);

      this.disposables.push(navBulbMat, navSpriteMat, strobeBulbMat, strobeSpriteMat);
    }

    this.scene.add(wingsGroup);
    this.disposables.push(
      wingTex,
      wingMat,
      wingletMat,
      wingletAccentMat,
      fairingMat,
      cowlingMat,
      cowlingStripeMat,
      chromeMat,
      exhaustMat,
      ductMat,
      bladeMat,
      nacelleGeo,
      intakeRingGeo,
      innerDuctGeo,
      exhaustConeGeo,
      pylonGeo,
      spinnerGeo,
      bladeGeo,
      flapTrackGeo,
      redGlowTex,
      greenGlowTex,
      whiteGlowTex,
      navBulbGeo
    );
  }

  // --------------------------------------------------------------------------
  // 7. MULTI-PART INSTANCED 3D SEATS (136 SEATS, 6 VISUAL INSTANCED LAYERS)
  // --------------------------------------------------------------------------
  private buildInstancedSeats() {
    const count = this.seats.length;
    const geos = buildSeatGeometries();

    const upholsteryMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.05,
    });
    const headrestMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.06,
    });
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.85,
      roughness: 0.26,
    });
    const armMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.26,
      roughness: 0.44,
    });
    const ifeMat = new THREE.MeshStandardMaterial({
      color: 0x090f1d,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.42,
      roughness: 0.15,
      metalness: 0.35,
    });
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const hitProxyMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    });

    this.cushionInst = new THREE.InstancedMesh(geos.cushionGeo, upholsteryMat, count);
    this.backInst = new THREE.InstancedMesh(geos.backGeo, upholsteryMat, count);
    this.headInst = new THREE.InstancedMesh(geos.headGeo, headrestMat, count);
    this.frameInst = new THREE.InstancedMesh(geos.frameGeo, frameMat, count);
    this.armInst = new THREE.InstancedMesh(geos.armGeo, armMat, count);
    this.ifeInst = new THREE.InstancedMesh(geos.ifeGeo, ifeMat, count);
    this.haloInst = new THREE.InstancedMesh(geos.haloGeo, haloMat, count);
    this.hitProxyInst = new THREE.InstancedMesh(geos.hitProxyGeo, hitProxyMat, count);

    const allInst = [
      this.cushionInst,
      this.backInst,
      this.headInst,
      this.frameInst,
      this.armInst,
      this.ifeInst,
      this.haloInst,
      this.hitProxyInst,
    ];

    for (const inst of allInst) {
      inst.frustumCulled = false;
    }

    if (!this.isSoftwareGl) {
      this.cushionInst.castShadow = true;
      this.cushionInst.receiveShadow = true;
      this.backInst.castShadow = true;
      this.backInst.receiveShadow = true;
    }

    for (let i = 0; i < count; i++) {
      this.updateSeatInstanceTransform(i, 0, 0);
      this.updateSeatInstanceColor(i);
    }
    this.markSeatMatricesDirty();
    this.markSeatColorsDirty();

    this.scene.add(
      this.cushionInst,
      this.backInst,
      this.headInst,
      this.frameInst,
      this.armInst,
      this.ifeInst,
      this.haloInst,
      this.hitProxyInst
    );

    this.disposables.push(
      geos.cushionGeo,
      geos.backGeo,
      geos.headGeo,
      geos.frameGeo,
      geos.armGeo,
      geos.ifeGeo,
      geos.haloGeo,
      geos.hitProxyGeo,
      upholsteryMat,
      headrestMat,
      frameMat,
      armMat,
      ifeMat,
      haloMat,
      hitProxyMat
    );
  }

  private updateSeatInstanceTransform(index: number, liftY: number, glowFactor: number) {
    const seat = this.seats[index];
    const [wx, wy, wz] = seat.worldPosition;
    const { x: sx, y: sy, z: sz } = seat.seatScale;

    _pos.set(wx, wy + liftY, wz);
    _quat.identity();
    _scale.set(sx, sy, sz);
    _mat4.compose(_pos, _quat, _scale);

    this.cushionInst.setMatrixAt(index, _mat4);
    this.backInst.setMatrixAt(index, _mat4);
    this.headInst.setMatrixAt(index, _mat4);
    this.frameInst.setMatrixAt(index, _mat4);
    this.armInst.setMatrixAt(index, _mat4);
    this.ifeInst.setMatrixAt(index, _mat4);

    _pos.set(wx, wy, wz);
    _mat4.compose(_pos, _quat, _scale);
    this.hitProxyInst.setMatrixAt(index, _mat4);

    const haloScale = glowFactor > 0.01 ? (0.85 + glowFactor * 0.25) * sx : 0.0001;
    _pos.set(wx, wy + 0.015, wz);
    _scale.set(haloScale, 1, haloScale);
    _mat4.compose(_pos, _quat, _scale);
    this.haloInst.setMatrixAt(index, _mat4);
  }

  private updateSeatInstanceColor(index: number, pulseBoost = 0) {
    const seat = this.seats[index];
    const isSelected = this.selectedSeatIds.has(seat.id);
    const isHovered = this.hoveredSeatIndex === index;

    if (seat.isBooked) {
      _color.copy(_bookedColor);
    } else if (isSelected) {
      _color.copy(_selectedColor);
      if (pulseBoost > 0) {
        _color.lerp(_hoverColor, pulseBoost * 0.45);
      }
    } else if (seat.isExtraLegroom) {
      _color.copy(_extraColor);
    } else {
      _color.copy(_availableColor);
    }

    if (isHovered && !seat.isBooked) {
      _color.lerp(_hoverColor, 0.48);
    }

    this.cushionInst.setColorAt(index, _color);
    this.backInst.setColorAt(index, _color);

    _color.lerp(_headrestDarken, 0.22);
    this.headInst.setColorAt(index, _color);
  }

  private markSeatMatricesDirty() {
    this.cushionInst.instanceMatrix.needsUpdate = true;
    this.backInst.instanceMatrix.needsUpdate = true;
    this.headInst.instanceMatrix.needsUpdate = true;
    this.frameInst.instanceMatrix.needsUpdate = true;
    this.armInst.instanceMatrix.needsUpdate = true;
    this.ifeInst.instanceMatrix.needsUpdate = true;
    this.haloInst.instanceMatrix.needsUpdate = true;
    this.hitProxyInst.instanceMatrix.needsUpdate = true;
  }

  private markSeatColorsDirty() {
    if (this.cushionInst.instanceColor) this.cushionInst.instanceColor.needsUpdate = true;
    if (this.backInst.instanceColor) this.backInst.instanceColor.needsUpdate = true;
    if (this.headInst.instanceColor) this.headInst.instanceColor.needsUpdate = true;
  }

  // --------------------------------------------------------------------------
  // 8. SKY MODE TRANSITIONS (DAY / SUNSET / NIGHT) & ROOF CUTAWAY FADING
  // --------------------------------------------------------------------------
  public setSkyMode(mode: SkyModeId) {
    if (this.disposed || this.skyMode === mode) return;
    this.skyMode = mode;
    this.applySkyMode(mode, this.reducedMotion);
  }

  private applySkyMode(mode: SkyModeId, instant: boolean) {
    const theme = CABIN_CONFIG.skyThemes[mode];
    const dur = instant ? 0 : 1.15;
    const ease = 'power2.inOut';

    const zenithTarget = new THREE.Color(theme.zenithHex);
    const midTarget = new THREE.Color(theme.midSkyHex);
    const horizonTarget = new THREE.Color(theme.horizonHex);
    const groundTarget = new THREE.Color(theme.groundHex);
    const fogTarget = new THREE.Color(theme.fogHex);
    const sunColTarget = new THREE.Color(theme.sunColorHex);
    const hemiSkyTarget = new THREE.Color(theme.hemiSkyHex);
    const hemiGroundTarget = new THREE.Color(theme.hemiGroundHex);
    const cloudTintTarget = new THREE.Color(theme.cloudTintHex);

    const syncSunDirection = () => {
      _sunDirVec
        .set(this.skyTweenProxy.sunDirX, this.skyTweenProxy.sunDirY, this.skyTweenProxy.sunDirZ)
        .normalize();
      this.skyUniforms.uSunDirection.value.copy(_sunDirVec);
      this.sunLight.position.copy(_sunDirVec).multiplyScalar(26);
      this.sunDiscSprite.position.copy(_sunDirVec).multiplyScalar(170);
    };

    if (instant) {
      this.skyUniforms.uZenithColor.value.copy(zenithTarget);
      this.skyUniforms.uMidColor.value.copy(midTarget);
      this.skyUniforms.uHorizonColor.value.copy(horizonTarget);
      this.skyUniforms.uGroundColor.value.copy(groundTarget);
      this.skyUniforms.uSunColor.value.copy(sunColTarget);
      this.skyUniforms.uSunGlowStrength.value = theme.sunGlowStrength;

      this.skyFog.color.copy(fogTarget);
      this.skyFog.density = theme.fogDensity;
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(fogTarget);
      }

      this.skyTweenProxy.sunDirX = theme.sunDirection[0];
      this.skyTweenProxy.sunDirY = theme.sunDirection[1];
      this.skyTweenProxy.sunDirZ = theme.sunDirection[2];
      syncSunDirection();

      this.sunLight.color.copy(sunColTarget);
      this.sunLight.intensity = theme.sunLightIntensity;
      this.sunDiscMat.color.copy(sunColTarget);
      this.sunDiscMat.opacity = theme.sunDiscOpacity;

      this.hemiLight.color.copy(hemiSkyTarget);
      this.hemiLight.groundColor.copy(hemiGroundTarget);
      this.hemiLight.intensity = theme.hemiIntensity;

      this.cloudMat.color.copy(cloudTintTarget);
      this.cloudMat.opacity = theme.cloudOpacity;
      this.starMat.opacity = theme.starOpacity;
      this.renderer.toneMappingExposure = theme.exposure;
      for (const pt of this.cabinPointLights) {
        pt.intensity = theme.cabinPointIntensity;
      }
      return;
    }

    const tweenColor = (col: THREE.Color, target: THREE.Color) => {
      gsap.killTweensOf(col);
      gsap.to(col, { r: target.r, g: target.g, b: target.b, duration: dur, ease });
    };

    tweenColor(this.skyUniforms.uZenithColor.value, zenithTarget);
    tweenColor(this.skyUniforms.uMidColor.value, midTarget);
    tweenColor(this.skyUniforms.uHorizonColor.value, horizonTarget);
    tweenColor(this.skyUniforms.uGroundColor.value, groundTarget);
    tweenColor(this.skyUniforms.uSunColor.value, sunColTarget);
    tweenColor(this.skyFog.color, fogTarget);
    if (this.scene.background instanceof THREE.Color) {
      tweenColor(this.scene.background, fogTarget);
    }
    tweenColor(this.sunLight.color, sunColTarget);
    tweenColor(this.sunDiscMat.color, sunColTarget);
    tweenColor(this.hemiLight.color, hemiSkyTarget);
    tweenColor(this.hemiLight.groundColor, hemiGroundTarget);
    tweenColor(this.cloudMat.color, cloudTintTarget);

    gsap.to(this.skyUniforms.uSunGlowStrength, {
      value: theme.sunGlowStrength,
      duration: dur,
      ease,
    });
    gsap.to(this.skyFog, { density: theme.fogDensity, duration: dur, ease });
    gsap.to(this.sunLight, { intensity: theme.sunLightIntensity, duration: dur, ease });
    gsap.to(this.sunDiscMat, { opacity: theme.sunDiscOpacity, duration: dur, ease });
    gsap.to(this.hemiLight, { intensity: theme.hemiIntensity, duration: dur, ease });
    gsap.to(this.cloudMat, { opacity: theme.cloudOpacity, duration: dur, ease });
    gsap.to(this.starMat, { opacity: theme.starOpacity, duration: dur, ease });
    gsap.to(this.renderer, { toneMappingExposure: theme.exposure, duration: dur, ease });

    for (const pt of this.cabinPointLights) {
      gsap.to(pt, { intensity: theme.cabinPointIntensity, duration: dur, ease });
    }

    gsap.killTweensOf(this.skyTweenProxy);
    gsap.to(this.skyTweenProxy, {
      sunDirX: theme.sunDirection[0],
      sunDirY: theme.sunDirection[1],
      sunDirZ: theme.sunDirection[2],
      duration: dur,
      ease,
      onUpdate: syncSunDirection,
    });
  }

  /**
   * Smoothly fades the exterior fuselage roof & upper interior bins so seats remain
   * unobstructed and clickable in Cabin view, while showing the complete airliner in Exterior view.
   */
  private updateCutawayVisibility(
    targetExteriorOpacity: number,
    targetCabinRoofOpacity: number,
    instant = false
  ) {
    gsap.killTweensOf(this.exteriorCutawayState);

    const applyOpacity = () => {
      const extOp = this.exteriorCutawayState.exteriorOpacity;
      this.exteriorUpperGroup.visible = extOp > 0.015;
      for (const m of this.exteriorFadeMaterials) {
        m.opacity = extOp;
        m.depthWrite = extOp > 0.85;
      }

      const roofOp = this.exteriorCutawayState.cabinRoofOpacity;
      const showCabinUpper = roofOp > 0.02;
      for (const obj of this.cabinUpperMeshes) {
        obj.visible = showCabinUpper;
      }
      for (const m of this.cabinUpperFadeMaterials) {
        m.opacity = roofOp;
        m.depthWrite = roofOp > 0.85;
      }
    };

    if (instant || this.reducedMotion) {
      this.exteriorCutawayState.exteriorOpacity = targetExteriorOpacity;
      this.exteriorCutawayState.cabinRoofOpacity = targetCabinRoofOpacity;
      applyOpacity();
      return;
    }

    gsap.to(this.exteriorCutawayState, {
      exteriorOpacity: targetExteriorOpacity,
      cabinRoofOpacity: targetCabinRoofOpacity,
      duration: 0.72,
      ease: 'power2.inOut',
      onUpdate: applyOpacity,
    });
  }

  // --------------------------------------------------------------------------
  // 9. GSAP CAMERA CHOREOGRAPHY (INTRO, CABIN CLASSES, EXTERIOR & SEAT VIEW)
  // --------------------------------------------------------------------------
  private killActiveCameraAnimation() {
    if (this.activeCameraTimeline) {
      this.activeCameraTimeline.kill();
      this.activeCameraTimeline = null;
    }
    if (this.isIntroPlaying) {
      this.isIntroPlaying = false;
      this.callbacks.onIntroStateChange(false);
    }
  }

  public playIntroFlythrough() {
    if (this.disposed || this.reducedMotion) {
      this.applyCameraPresetInstant('overview');
      return;
    }

    this.killActiveCameraAnimation();
    this.isExteriorView = false;
    this.seatViewTarget = null;
    this.callbacks.onSeatViewChange(null);
    this.applyBrowseControlLimits();
    this.updateCutawayVisibility(0, 1, true);

    const { startPosition, startTarget, midPosition, midTarget, durationSeconds } =
      CABIN_CONFIG.introFlythrough;
    const endPreset = CABIN_CONFIG.cameraPresets.overview;

    this.camera.position.set(startPosition[0], startPosition[1], startPosition[2]);
    this.controls.target.set(startTarget[0], startTarget[1], startTarget[2]);
    this.controls.update();

    this.isIntroPlaying = true;
    this.callbacks.onIntroStateChange(true);
    this.callbacks.onActivePresetChange(null);

    const tl = gsap.timeline({
      onComplete: () => {
        this.isIntroPlaying = false;
        this.activeCameraTimeline = null;
        this.callbacks.onIntroStateChange(false);
        this.callbacks.onActivePresetChange('overview');
      },
    });

    tl.to(this.camera.position, {
      x: midPosition[0],
      y: midPosition[1],
      z: midPosition[2],
      duration: durationSeconds * 0.52,
      ease: 'power2.inOut',
    })
      .to(
        this.controls.target,
        {
          x: midTarget[0],
          y: midTarget[1],
          z: midTarget[2],
          duration: durationSeconds * 0.52,
          ease: 'power2.inOut',
        },
        0
      )
      .call(
        () => {
          this.updateCutawayVisibility(0, 0.35);
        },
        undefined,
        durationSeconds * 0.5
      )
      .to(this.camera.position, {
        x: endPreset.position[0],
        y: endPreset.position[1],
        z: endPreset.position[2],
        duration: durationSeconds * 0.48,
        ease: 'power3.out',
      })
      .to(
        this.controls.target,
        {
          x: endPreset.target[0],
          y: endPreset.target[1],
          z: endPreset.target[2],
          duration: durationSeconds * 0.48,
          ease: 'power3.out',
        },
        durationSeconds * 0.52
      );

    this.activeCameraTimeline = tl;
  }

  public skipIntro() {
    if (!this.isIntroPlaying) return;
    this.killActiveCameraAnimation();
    this.focusCameraPreset('overview', true);
  }

  private applyCameraPresetInstant(presetId: CameraPresetId) {
    const preset = CABIN_CONFIG.cameraPresets[presetId];
    this.isExteriorView = presetId === 'exterior';

    if (this.isExteriorView) {
      this.applyExteriorControlLimits();
      this.updateCutawayVisibility(1, 0.85, true);
    } else {
      this.applyBrowseControlLimits();
      const targetRoofOp = presetId === 'top' ? 0 : presetId === 'overview' ? 0.32 : 0.45;
      this.updateCutawayVisibility(0, targetRoofOp, true);
    }

    this.camera.position.set(preset.position[0], preset.position[1], preset.position[2]);
    this.controls.target.set(preset.target[0], preset.target[1], preset.target[2]);
    this.controls.update();
    this.callbacks.onActivePresetChange(presetId);
  }

  public focusCameraPreset(presetId: CameraPresetId, forceInstant = false) {
    if (this.disposed) return;
    this.killActiveCameraAnimation();

    if (this.seatViewTarget) {
      this.seatViewTarget = null;
      this.callbacks.onSeatViewChange(null);
    }

    this.isExteriorView = presetId === 'exterior';
    if (this.isExteriorView) {
      this.applyExteriorControlLimits();
      this.updateCutawayVisibility(1, 0.85, this.reducedMotion || forceInstant);
      this.callbacks.onSeatHover(null);
    } else {
      this.applyBrowseControlLimits();
      const targetRoofOp = presetId === 'top' ? 0 : presetId === 'overview' ? 0.32 : 0.45;
      this.updateCutawayVisibility(0, targetRoofOp, this.reducedMotion || forceInstant);
    }

    const preset = CABIN_CONFIG.cameraPresets[presetId];

    if (this.reducedMotion || forceInstant) {
      this.applyCameraPresetInstant(presetId);
      return;
    }

    this.callbacks.onActivePresetChange(presetId);
    const tl = gsap.timeline({
      onComplete: () => {
        this.activeCameraTimeline = null;
      },
    });
    tl.to(this.camera.position, {
      x: preset.position[0],
      y: preset.position[1],
      z: preset.position[2],
      duration: this.isExteriorView ? 1.35 : 1.15,
      ease: 'power3.inOut',
    }).to(
      this.controls.target,
      {
        x: preset.target[0],
        y: preset.target[1],
        z: preset.target[2],
        duration: this.isExteriorView ? 1.35 : 1.15,
        ease: 'power3.inOut',
      },
      0
    );
    this.activeCameraTimeline = tl;
  }

  /**
   * "View from seat": smoothly flies to passenger eye level inside the seat.
   * For window/over-wing seats, angles gaze slightly toward the nearest cabin window so
   * the aircraft wing, engine, and drifting clouds are immediately visible!
   */
  public enterSeatView(seatId: string) {
    if (this.disposed) return;
    const seat = this.seats.find((s) => s.id === seatId);
    if (!seat) return;

    this.killActiveCameraAnimation();
    this.isExteriorView = false;
    this.seatViewTarget = seat;
    this.callbacks.onSeatViewChange(seat);
    this.callbacks.onActivePresetChange(null);

    // Keep full interior cabin roof & overhead bins solid while sitting inside
    this.updateCutawayVisibility(0, 1, this.reducedMotion);

    const [sx, , sz] = seat.worldPosition;
    const sideSign = sx < 0 ? -1 : 1;
    const eyePos: [number, number, number] = [sx, 1.18, sz + 0.04];

    // If it's a window or over-wing seat, glance slightly outward toward the window & wing
    const lookXOffset = seat.positionType === 'Window' ? sideSign * 0.28 : sideSign * 0.08;
    const lookTarget: [number, number, number] = [sx + lookXOffset, 1.1, sz - 0.28];

    this.applySeatViewControlLimits();

    if (this.reducedMotion) {
      this.camera.position.set(eyePos[0], eyePos[1], eyePos[2]);
      this.controls.target.set(lookTarget[0], lookTarget[1], lookTarget[2]);
      this.controls.update();
      return;
    }

    const tl = gsap.timeline({
      onComplete: () => {
        this.activeCameraTimeline = null;
      },
    });
    tl.to(this.camera.position, {
      x: eyePos[0],
      y: eyePos[1],
      z: eyePos[2],
      duration: 1.2,
      ease: 'power3.inOut',
    }).to(
      this.controls.target,
      {
        x: lookTarget[0],
        y: lookTarget[1],
        z: lookTarget[2],
        duration: 1.2,
        ease: 'power3.inOut',
      },
      0
    );
    this.activeCameraTimeline = tl;
  }

  public exitSeatView() {
    if (!this.seatViewTarget) return;
    const cabinClass = this.seatViewTarget.cabinClass;
    this.seatViewTarget = null;
    this.callbacks.onSeatViewChange(null);
    this.focusCameraPreset(cabinClass);
  }

  // --------------------------------------------------------------------------
  // 10. SYNCHRONIZE SELECTED SEATS & REDUCED MOTION PREFERENCES
  // --------------------------------------------------------------------------
  public setSelectedSeats(seatIds: string[]) {
    if (this.disposed) return;
    const nextSet = new Set(seatIds);

    for (let i = 0; i < this.seats.length; i++) {
      const seat = this.seats[i];
      const wasSelected = this.selectedSeatIds.has(seat.id);
      const isSelected = nextSet.has(seat.id);

      if (wasSelected !== isSelected) {
        const animState = this.seatAnimStates[i];
        gsap.killTweensOf(animState);

        if (this.reducedMotion) {
          animState.lift = isSelected ? 0.09 : 0;
          animState.glow = isSelected ? 1 : 0;
          this.updateSeatInstanceTransform(i, animState.lift, animState.glow);
        } else {
          gsap.to(animState, {
            lift: isSelected ? 0.095 : 0,
            glow: isSelected ? 1 : 0,
            duration: 0.42,
            ease: isSelected ? 'back.out(1.7)' : 'power2.out',
            onUpdate: () => {
              if (!this.disposed) {
                this.updateSeatInstanceTransform(i, animState.lift, animState.glow);
                this.markSeatMatricesDirty();
              }
            },
          });
        }
      }
    }

    this.selectedSeatIds = nextSet;
    for (let i = 0; i < this.seats.length; i++) {
      this.updateSeatInstanceColor(i);
    }
    this.markSeatMatricesDirty();
    this.markSeatColorsDirty();
  }

  public setReducedMotion(reduced: boolean) {
    this.reducedMotion = reduced;
    if (reduced && this.isIntroPlaying) {
      this.skipIntro();
    }
    if (reduced) {
      // Hold strobes at calm dim non-blinking state
      for (const s of this.strobeSprites) {
        (s.material as THREE.SpriteMaterial).opacity = 0.16;
      }
      for (const m of this.strobeBulbMats) {
        m.emissiveIntensity = 0.4;
      }
    }
  }

  // --------------------------------------------------------------------------
  // 11. POINTER RAYCASTING & INTERACTION
  // --------------------------------------------------------------------------
  private bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.boundOnPointerMove);
    dom.addEventListener('pointerdown', this.boundOnPointerDown);
    dom.addEventListener('pointerup', this.boundOnPointerUp);
    dom.addEventListener('pointerleave', this.boundOnPointerLeave);
    dom.addEventListener('webglcontextlost', this.boundOnContextLost);
    this.controls.addEventListener('start', this.boundOnControlsStart);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  private handleControlsStart() {
    if (this.activeCameraTimeline) {
      this.killActiveCameraAnimation();
    }
  }

  private handleContextLost(event: Event) {
    event.preventDefault();
    this.callbacks.onWebGLUnavailable('3D graphics context was interrupted. Switched to the 2D seat map.');
  }

  private raycastSeat(clientX: number, clientY: number): number | null {
    // Do not intercept seat clicks when inspecting the closed exterior aircraft hull
    if (this.isExteriorView) return null;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(_ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.hitProxyInst, false);
    if (hits.length > 0 && hits[0].instanceId !== undefined) {
      return hits[0].instanceId;
    }
    return null;
  }

  private handlePointerMove(e: PointerEvent) {
    if (this.disposed) return;

    const now = performance.now();
    if (now - this.lastRaycastTime < 32) return;
    this.lastRaycastTime = now;

    const hitIndex = this.raycastSeat(e.clientX, e.clientY);
    const prevHover = this.hoveredSeatIndex;

    if (hitIndex !== prevHover) {
      this.hoveredSeatIndex = hitIndex;
      if (prevHover !== null) {
        this.updateSeatInstanceColor(prevHover);
      }
      if (hitIndex !== null) {
        this.updateSeatInstanceColor(hitIndex);
      }
      this.markSeatColorsDirty();
    }

    if (hitIndex !== null) {
      const seat = this.seats[hitIndex];
      this.renderer.domElement.style.cursor = seat.isBooked ? 'not-allowed' : 'pointer';
      const rect = this.container.getBoundingClientRect();
      this.callbacks.onSeatHover({
        seat,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    } else {
      this.renderer.domElement.style.cursor = this.isPointerDown ? 'grabbing' : 'grab';
      if (prevHover !== null) {
        this.callbacks.onSeatHover(null);
      }
    }
  }

  private handlePointerDown(e: PointerEvent) {
    this.isPointerDown = true;
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
  }

  private handlePointerUp(e: PointerEvent) {
    if (!this.isPointerDown) return;
    this.isPointerDown = false;

    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 6) {
      return;
    }

    const hitIndex = this.raycastSeat(e.clientX, e.clientY);
    if (hitIndex !== null) {
      const seat = this.seats[hitIndex];
      this.callbacks.onSeatClick(seat);
    }
  }

  private handlePointerLeave() {
    this.isPointerDown = false;
    if (this.hoveredSeatIndex !== null) {
      const prev = this.hoveredSeatIndex;
      this.hoveredSeatIndex = null;
      this.updateSeatInstanceColor(prev);
      this.markSeatColorsDirty();
      this.callbacks.onSeatHover(null);
    }
  }

  private handleResize() {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  // --------------------------------------------------------------------------
  // 12. RENDER LOOP (CLOUDS, ENGINE FANS, STROBES, SEAT GLOW & SOFTWARE GL PACING)
  // --------------------------------------------------------------------------
  private afterDraw(cb: () => void) {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;

      const delta = Math.min(this.clock.getDelta(), 0.1);
      const elapsed = this.clock.elapsedTime;

      // Clamp OrbitControls target inside cabin bounds when browsing cabin freely
      if (!this.seatViewTarget && !this.isExteriorView && !this.activeCameraTimeline) {
        this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -2.2, 2.2);
        this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y, 0.25, 2.0);
        this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -12.8, 14.2);
      }

      this.controls.update();

      // 1. Update drifting volumetric clouds (freezes when reducedMotion is active)
      this.updateCloudMatrices(delta);

      // 2. Slowly spinning turbofan engine blades + double-flash wingtip white strobes
      if (!this.reducedMotion) {
        for (const fan of this.engineFanGroups) {
          fan.rotation.z -= delta * 2.4;
        }

        // Authentic aviation double-flash white strobe (1.6s cycle)
        const cycle = elapsed % 1.6;
        const flashOn =
          (cycle >= 0.0 && cycle < 0.08) || (cycle >= 0.18 && cycle < 0.26);
        const strobeOpacity = flashOn ? 0.98 : 0.06;
        const strobeEmissive = flashOn ? 5.5 : 0.25;
        for (const sprite of this.strobeSprites) {
          (sprite.material as THREE.SpriteMaterial).opacity = strobeOpacity;
        }
        for (const mat of this.strobeBulbMats) {
          mat.emissiveIntensity = strobeEmissive;
        }
      }

      // 3. Gentle breathing lift & sky-blue glow pulse for selected seats
      if (!this.reducedMotion && this.selectedSeatIds.size > 0) {
        const wave = 0.5 + 0.5 * Math.sin(elapsed * 2.6);
        let updatedAny = false;
        for (let i = 0; i < this.seats.length; i++) {
          if (this.selectedSeatIds.has(this.seats[i].id)) {
            const anim = this.seatAnimStates[i];
            const gentleLift = anim.lift + wave * 0.022;
            const gentleGlow = anim.glow * (0.88 + wave * 0.2);
            this.updateSeatInstanceTransform(i, gentleLift, gentleGlow);
            this.updateSeatInstanceColor(i, wave);
            updatedAny = true;
          }
        }
        if (updatedAny) {
          this.markSeatMatricesDirty();
          this.markSeatColorsDirty();
        }
      }

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  // --------------------------------------------------------------------------
  // 13. CLEANUP & RESOURCE DISPOSAL
  // --------------------------------------------------------------------------
  public dispose() {
    if (this.disposed) return;
    this.disposed = true;

    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.killActiveCameraAnimation();
    gsap.killTweensOf(this.skyTweenProxy);
    gsap.killTweensOf(this.exteriorCutawayState);
    for (const st of this.seatAnimStates) {
      gsap.killTweensOf(st);
    }

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    if (this.renderer?.domElement) {
      const dom = this.renderer.domElement;
      dom.removeEventListener('pointermove', this.boundOnPointerMove);
      dom.removeEventListener('pointerdown', this.boundOnPointerDown);
      dom.removeEventListener('pointerup', this.boundOnPointerUp);
      dom.removeEventListener('pointerleave', this.boundOnPointerLeave);
      dom.removeEventListener('webglcontextlost', this.boundOnContextLost);
      if (dom.parentNode === this.container) {
        this.container.removeChild(dom);
      }
    }

    if (this.controls) {
      this.controls.removeEventListener('start', this.boundOnControlsStart);
      this.controls.dispose();
    }

    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables = [];

    if (this.renderer) {
      this.renderer.dispose();
    }
  }
}
