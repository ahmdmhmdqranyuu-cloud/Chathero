import * as THREE from 'three';
import {
  createAdBoardTexture,
  createBallTexture,
  createContactShadowTexture,
  createJerseyTexture,
  createNetTexture,
  createPitchTexture,
} from './textures';
import { ActorRole, HairStyle, StadiumMood } from './types';

export const PITCH_HALF_W = 22;
export const PITCH_HALF_L = 34;
export const GOAL_Z = -34;
export const GOAL_HALF_W = 3.66;
export const GOAL_HEIGHT = 2.55;
export const GOAL_DEPTH = 2.1;
export const BALL_RADIUS = 0.24;

export interface PlayerRig {
  id: string;
  role: ActorRole;
  group: THREE.Group;
  body: THREE.Group;
  torso: THREE.Mesh;
  leftHip: THREE.Group;
  rightHip: THREE.Group;
  leftShoulder: THREE.Group;
  rightShoulder: THREE.Group;
  headGroup: THREE.Group;
  ringMesh: THREE.Mesh;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] };
}

export interface StadiumBundle {
  group: THREE.Group;
  netBackGeo: THREE.BufferGeometry;
  netBackRest: Float32Array;
  crowdMesh: THREE.InstancedMesh;
  crowdBaseTransforms: { x: number; y: number; z: number; rotY: number; scale: number; phase: number }[];
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] };
}

export type PlayerPose = 'idle' | 'run' | 'kick' | 'celebrate' | 'diveLeft' | 'diveRight' | 'tackle';

const _dummy = new THREE.Object3D();

export function createStadium(
  mood: StadiumMood,
  maxAniso: number,
  shadowTexture: THREE.CanvasTexture
): StadiumBundle {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  // Extended surrounding turf apron (prevents floating box look)
  const apronGeo = new THREE.PlaneGeometry(240, 240);
  apronGeo.rotateX(-Math.PI / 2);
  const apronMat = new THREE.MeshStandardMaterial({
    color: mood === 'day' ? 0x165b28 : 0x0e3d1b,
    roughness: 0.95,
    metalness: 0.0,
  });
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.position.y = -0.02;
  apron.receiveShadow = true;
  group.add(apron);
  geometries.push(apronGeo);
  materials.push(apronMat);

  // Main Pitch (48 x 74 includes out-of-bounds turf margins around 44 x 68 markings)
  const pitchTex = createPitchTexture(maxAniso);
  textures.push(pitchTex);
  const pitchGeo = new THREE.PlaneGeometry(50, 77);
  pitchGeo.rotateX(-Math.PI / 2);
  const pitchMat = new THREE.MeshStandardMaterial({
    map: pitchTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  const pitch = new THREE.Mesh(pitchGeo, pitchMat);
  pitch.position.y = 0;
  pitch.receiveShadow = true;
  group.add(pitch);
  geometries.push(pitchGeo);
  materials.push(pitchMat);

  // Goalposts & Crossbars (Attacking at Z = -34, Defending at Z = +34)
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.25,
    metalness: 0.45,
  });
  const stanchionMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.35,
    metalness: 0.6,
  });
  materials.push(postMat, stanchionMat);

  const netTex = createNetTexture(maxAniso);
  textures.push(netTex);
  const netMat = new THREE.MeshStandardMaterial({
    map: netTex,
    transparent: true,
    alphaTest: 0.08,
    side: THREE.DoubleSide,
    roughness: 0.8,
    metalness: 0.0,
  });
  materials.push(netMat);

  let netBackGeo!: THREE.BufferGeometry;
  let netBackRest!: Float32Array;

  const buildGoal = (zPos: number, dir: 1 | -1, isAttacking: boolean) => {
    const goalGroup = new THREE.Group();
    const postR = 0.11;
    const postGeo = new THREE.CylinderGeometry(postR, postR, GOAL_HEIGHT, 16);
    const barGeo = new THREE.CylinderGeometry(postR, postR, GOAL_HALF_W * 2 + postR * 2, 16);
    barGeo.rotateZ(Math.PI / 2);
    const cornerGeo = new THREE.SphereGeometry(postR, 12, 12);
    geometries.push(postGeo, barGeo, cornerGeo);

    const leftPost = new THREE.Mesh(postGeo, postMat);
    leftPost.position.set(-GOAL_HALF_W, GOAL_HEIGHT / 2, zPos);
    leftPost.castShadow = true;

    const rightPost = new THREE.Mesh(postGeo, postMat);
    rightPost.position.set(GOAL_HALF_W, GOAL_HEIGHT / 2, zPos);
    rightPost.castShadow = true;

    const crossbar = new THREE.Mesh(barGeo, postMat);
    crossbar.position.set(0, GOAL_HEIGHT, zPos);
    crossbar.castShadow = true;

    const cL = new THREE.Mesh(cornerGeo, postMat);
    cL.position.set(-GOAL_HALF_W, GOAL_HEIGHT, zPos);
    const cR = new THREE.Mesh(cornerGeo, postMat);
    cR.position.set(GOAL_HALF_W, GOAL_HEIGHT, zPos);

    goalGroup.add(leftPost, rightPost, crossbar, cL, cR);

    // Back stanchions
    const backZ = zPos + dir * GOAL_DEPTH;
    const baseBarGeo = new THREE.CylinderGeometry(0.055, 0.055, GOAL_HALF_W * 2, 10);
    baseBarGeo.rotateZ(Math.PI / 2);
    const sideBaseGeo = new THREE.CylinderGeometry(0.055, 0.055, GOAL_DEPTH, 10);
    sideBaseGeo.rotateX(Math.PI / 2);
    const backVertGeo = new THREE.CylinderGeometry(0.055, 0.055, GOAL_HEIGHT * 0.92, 10);
    geometries.push(baseBarGeo, sideBaseGeo, backVertGeo);

    const backBase = new THREE.Mesh(baseBarGeo, stanchionMat);
    backBase.position.set(0, 0.05, backZ);
    const backTop = new THREE.Mesh(baseBarGeo, stanchionMat);
    backTop.position.set(0, GOAL_HEIGHT * 0.92, backZ);

    [-GOAL_HALF_W, GOAL_HALF_W].forEach((sx) => {
      const sb = new THREE.Mesh(sideBaseGeo, stanchionMat);
      sb.position.set(sx, 0.05, zPos + dir * (GOAL_DEPTH / 2));
      const st = new THREE.Mesh(sideBaseGeo, stanchionMat);
      st.position.set(sx, GOAL_HEIGHT * 0.96, zPos + dir * (GOAL_DEPTH / 2));
      const bv = new THREE.Mesh(backVertGeo, stanchionMat);
      bv.position.set(sx, (GOAL_HEIGHT * 0.92) / 2, backZ);
      goalGroup.add(sb, st, bv);
    });
    goalGroup.add(backBase, backTop);

    // Subdivided Back Net (interactive ripple for attacking goal)
    const bGeo = new THREE.PlaneGeometry(GOAL_HALF_W * 2, GOAL_HEIGHT * 0.94, 18, 8);
    const backNet = new THREE.Mesh(bGeo, netMat);
    backNet.position.set(0, (GOAL_HEIGHT * 0.94) / 2, backZ);
    goalGroup.add(backNet);
    geometries.push(bGeo);

    if (isAttacking) {
      netBackGeo = bGeo;
      netBackRest = new Float32Array(bGeo.attributes.position.array);
    }

    // Top & Side Nets
    const topGeo = new THREE.PlaneGeometry(GOAL_HALF_W * 2, GOAL_DEPTH, 10, 4);
    topGeo.rotateX(Math.PI / 2);
    const topNet = new THREE.Mesh(topGeo, netMat);
    topNet.position.set(0, GOAL_HEIGHT * 0.96, zPos + dir * (GOAL_DEPTH / 2));

    const sideNetGeo = new THREE.PlaneGeometry(GOAL_DEPTH, GOAL_HEIGHT * 0.94, 4, 6);
    sideNetGeo.rotateY(Math.PI / 2);
    const leftSideNet = new THREE.Mesh(sideNetGeo, netMat);
    leftSideNet.position.set(-GOAL_HALF_W, (GOAL_HEIGHT * 0.94) / 2, zPos + dir * (GOAL_DEPTH / 2));
    const rightSideNet = new THREE.Mesh(sideNetGeo, netMat);
    rightSideNet.position.set(GOAL_HALF_W, (GOAL_HEIGHT * 0.94) / 2, zPos + dir * (GOAL_DEPTH / 2));

    geometries.push(topGeo, sideNetGeo);
    goalGroup.add(topNet, leftSideNet, rightSideNet);

    group.add(goalGroup);
  };

  buildGoal(GOAL_Z, -1, true);
  buildGoal(-GOAL_Z, 1, false);

  // Perimeter LED Advertising Boards
  const adSpecs = [
    { text: 'اسكور هيرو · SCORE! HERO', bg: '#0f172a', fg: '#facc15' },
    { text: 'كأس الأبطال · CHAMPIONS', bg: '#1e3a8a', fg: '#ffffff' },
    { text: 'المدرج الذهبي · GOLDEN ARENA', bg: '#064e3b', fg: '#a7f3d0' },
    { text: 'بطولة النخبة · ELITE LEAGUE', bg: '#7f1d1d', fg: '#fef08a' },
  ];
  const boardGeo = new THREE.BoxGeometry(10.5, 1.05, 0.22);
  geometries.push(boardGeo);
  const adMats = adSpecs.map((spec) => {
    const tex = createAdBoardTexture(spec.text, spec.bg, spec.fg, maxAniso);
    textures.push(tex);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.4,
      metalness: 0.1,
      emissive: new THREE.Color(spec.bg),
      emissiveIntensity: mood === 'night' ? 0.35 : 0.12,
    });
    materials.push(mat);
    return mat;
  });

  // North (behind goal) & Side ad boards
  for (let i = -2; i <= 2; i++) {
    const board = new THREE.Mesh(boardGeo, adMats[Math.abs(i) % adMats.length]);
    board.position.set(i * 10.8, 0.525, -39.2);
    board.castShadow = true;
    group.add(board);
  }
  for (let i = -3; i <= 3; i++) {
    const matL = adMats[Math.abs(i + 1) % adMats.length];
    const matR = adMats[Math.abs(i + 2) % adMats.length];
    const boardL = new THREE.Mesh(boardGeo, matL);
    boardL.rotation.y = Math.PI / 2;
    boardL.position.set(-26.2, 0.525, i * 10.8);
    const boardR = new THREE.Mesh(boardGeo, matR);
    boardR.rotation.y = -Math.PI / 2;
    boardR.position.set(26.2, 0.525, i * 10.8);
    group.add(boardL, boardR);
  }

  // Stadium Tiered Stands (North, East, West, South)
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.85,
    metalness: 0.05,
  });
  const tierSeatMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.72,
    metalness: 0.08,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.45,
    metalness: 0.55,
  });
  materials.push(concreteMat, tierSeatMat, roofMat);

  const buildStand = (w: number, d: number, x: number, z: number, rotY: number) => {
    const stand = new THREE.Group();
    for (let t = 0; t < 4; t++) {
      const stepGeo = new THREE.BoxGeometry(w, 2.2, d * 0.28);
      geometries.push(stepGeo);
      const step = new THREE.Mesh(stepGeo, t % 2 === 0 ? concreteMat : tierSeatMat);
      step.position.set(0, 1.1 + t * 2.1, -t * (d * 0.23));
      step.receiveShadow = true;
      stand.add(step);
    }
    // Cantilevered stadium roof overhang
    const roofGeo = new THREE.BoxGeometry(w + 2, 0.6, d * 0.72);
    geometries.push(roofGeo);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.set(0, 12.2, -d * 0.42);
    roof.rotation.x = 0.12;
    stand.add(roof);

    stand.position.set(x, 0, z);
    stand.rotation.y = rotY;
    group.add(stand);
  };

  buildStand(68, 16, 0, -44, 0);
  buildStand(68, 16, 0, 44, Math.PI);
  buildStand(82, 15, -31, 0, Math.PI / 2);
  buildStand(82, 15, 31, 0, -Math.PI / 2);

  // Instanced Crowd Spectators (~1,050 colorful fans in the stands)
  const crowdBaseTransforms: StadiumBundle['crowdBaseTransforms'] = [];
  const fanGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.85, 7);
  geometries.push(fanGeo);
  const fanMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.8,
    metalness: 0.05,
  });
  materials.push(fanMat);

  // North stand fans (most visible behind attacking goal)
  for (let row = 0; row < 4; row++) {
    const y = 2.6 + row * 2.1;
    const z = -43.5 - row * 3.65;
    for (let x = -28; x <= 28; x += 0.95) {
      if (Math.random() < 0.86) {
        crowdBaseTransforms.push({
          x: x + (Math.random() - 0.5) * 0.25,
          y,
          z: z + (Math.random() - 0.5) * 0.25,
          rotY: 0,
          scale: 0.88 + Math.random() * 0.25,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
  }
  // West & East stand fans
  for (let row = 0; row < 4; row++) {
    const y = 2.6 + row * 2.1;
    const offset = 30.8 + row * 3.45;
    for (let z = -34; z <= 24; z += 1.15) {
      if (Math.random() < 0.82) {
        crowdBaseTransforms.push({
          x: -offset,
          y,
          z,
          rotY: Math.PI / 2,
          scale: 0.88 + Math.random() * 0.25,
          phase: Math.random() * Math.PI * 2,
        });
      }
      if (Math.random() < 0.82) {
        crowdBaseTransforms.push({
          x: offset,
          y,
          z,
          rotY: -Math.PI / 2,
          scale: 0.88 + Math.random() * 0.25,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
  }

  const crowdMesh = new THREE.InstancedMesh(fanGeo, fanMat, crowdBaseTransforms.length);
  const palette = [
    new THREE.Color('#ef4444'),
    new THREE.Color('#f8fafc'),
    new THREE.Color('#3b82f6'),
    new THREE.Color('#facc15'),
    new THREE.Color('#10b981'),
    new THREE.Color('#1e293b'),
  ];
  crowdBaseTransforms.forEach((t, idx) => {
    _dummy.position.set(t.x, t.y, t.z);
    _dummy.rotation.set(0, t.rotY, 0);
    _dummy.scale.setScalar(t.scale);
    _dummy.updateMatrix();
    crowdMesh.setMatrixAt(idx, _dummy.matrix);
    crowdMesh.setColorAt(idx, palette[idx % palette.length]);
  });
  crowdMesh.instanceMatrix.needsUpdate = true;
  if (crowdMesh.instanceColor) crowdMesh.instanceColor.needsUpdate = true;
  crowdMesh.computeBoundingSphere();
  group.add(crowdMesh);

  // 4 Towering Stadium Floodlight Pylons
  const pylonMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.7 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfffbeb,
    emissiveIntensity: mood === 'day' ? 0.6 : 2.2,
    roughness: 0.2,
  });
  materials.push(pylonMat, lampMat);

  const pylonGeo = new THREE.CylinderGeometry(0.45, 0.75, 24, 10);
  const headGeo = new THREE.BoxGeometry(4.8, 2.2, 0.8);
  const bulbGeo = new THREE.BoxGeometry(4.2, 1.7, 0.2);
  geometries.push(pylonGeo, headGeo, bulbGeo);

  const corners: [number, number][] = [
    [-33, -43],
    [33, -43],
    [-33, 43],
    [33, 43],
  ];
  corners.forEach(([px, pz]) => {
    const tower = new THREE.Group();
    const pole = new THREE.Mesh(pylonGeo, pylonMat);
    pole.position.y = 12;
    const head = new THREE.Mesh(headGeo, pylonMat);
    head.position.y = 24;
    head.lookAt(0, 0, 0);
    const bulb = new THREE.Mesh(bulbGeo, lampMat);
    bulb.position.set(0, 0, 0.42);
    head.add(bulb);
    tower.add(pole, head);
    tower.position.set(px, 0, pz);
    tower.lookAt(0, 0, 0);
    group.add(tower);
  });

  // Unused shadowTexture reference guard
  void shadowTexture;

  return {
    group,
    netBackGeo,
    netBackRest,
    crowdMesh,
    crowdBaseTransforms,
    disposables: { geometries, materials, textures },
  };
}

export function createFootballMesh(maxAniso: number): {
  group: THREE.Group;
  ballMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  disposables: { geometries: THREE.BufferGeometry[]; materials: THREE.Material[]; textures: THREE.Texture[] };
} {
  const group = new THREE.Group();
  const ballTex = createBallTexture(maxAniso);
  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 28, 28);
  const ballMat = new THREE.MeshPhysicalMaterial({
    map: ballTex,
    roughness: 0.35,
    metalness: 0.05,
    clearcoat: 0.45,
    clearcoatRoughness: 0.25,
  });
  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.castShadow = true;
  ballMesh.position.y = BALL_RADIUS;

  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(0.95, 0.95);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.6,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.025;

  group.add(ballMesh, shadowMesh);
  return {
    group,
    ballMesh,
    shadowMesh,
    disposables: {
      geometries: [ballGeo, shadowGeo],
      materials: [ballMat, shadowMat],
      textures: [ballTex, shadowTex],
    },
  };
}

export function createPlayerRig(options: {
  id: string;
  role: ActorRole;
  primaryColor: string;
  secondaryColor: string;
  shortsColor: string;
  socksColor: string;
  skinColor: string;
  hairColor: string;
  hairStyle: HairStyle;
  squadNumber: number;
  maxAniso: number;
  shadowTexture: THREE.CanvasTexture;
}): PlayerRig {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const group = new THREE.Group();

  // Contact shadow disc grounded at y = 0.015
  const shadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: options.shadowTexture,
    transparent: true,
    depthWrite: false,
    opacity: 0.55,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.position.y = 0.018;
  group.add(shadow);
  geometries.push(shadowGeo);
  materials.push(shadowMat);

  // Tactical ground indicator ring (gold for Hero, cyan for teammates, hidden for defenders)
  const ringGeo = new THREE.RingGeometry(0.46, 0.6, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringColor =
    options.role === 'hero'
      ? 0xfacc15
      : options.role === 'teammate'
        ? 0x38bdf8
        : 0xef4444;
  const ringMat = new THREE.MeshBasicMaterial({
    color: ringColor,
    transparent: true,
    opacity: options.role === 'hero' ? 0.85 : options.role === 'teammate' ? 0.45 : 0.0,
    depthWrite: false,
  });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.position.y = 0.028;
  group.add(ringMesh);
  geometries.push(ringGeo);
  materials.push(ringMat);

  const body = new THREE.Group();
  body.position.y = 0.88; // hip pivot height
  group.add(body);

  // Shared materials with >= 0.25 roughness contrast
  const jerseyTex = createJerseyTexture(
    options.primaryColor,
    options.secondaryColor,
    options.squadNumber,
    options.maxAniso
  );
  textures.push(jerseyTex);
  const jerseyMat = new THREE.MeshStandardMaterial({
    map: jerseyTex,
    roughness: 0.84,
    metalness: 0.04,
  });
  const shortsMat = new THREE.MeshStandardMaterial({
    color: options.shortsColor,
    roughness: 0.85,
    metalness: 0.02,
  });
  const socksMat = new THREE.MeshStandardMaterial({
    color: options.socksColor,
    roughness: 0.8,
    metalness: 0.04,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: options.role === 'hero' ? 0xf59e0b : 0x0f172a,
    roughness: 0.26,
    metalness: 0.35,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: options.skinColor,
    roughness: 0.6,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: options.hairColor,
    roughness: 0.85,
    metalness: 0.05,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.45,
    metalness: 0.05,
  });
  materials.push(jerseyMat, shortsMat, socksMat, bootMat, skinMat, hairMat, gloveMat);

  // Pelvis / Shorts
  const pelvisGeo = new THREE.CylinderGeometry(0.21, 0.22, 0.24, 12);
  const pelvis = new THREE.Mesh(pelvisGeo, shortsMat);
  pelvis.position.y = 0.02;
  pelvis.castShadow = true;
  body.add(pelvis);
  geometries.push(pelvisGeo);

  // Torso (Athletic V-taper)
  const torsoGeo = new THREE.CylinderGeometry(0.26, 0.20, 0.54, 14);
  const torso = new THREE.Mesh(torsoGeo, jerseyMat);
  torso.position.y = 0.38;
  torso.rotation.y = Math.PI; // squad number faces camera (+Z) when facing -Z
  torso.castShadow = true;
  body.add(torso);
  geometries.push(torsoGeo);

  // Articulated Legs
  const thighGeo = new THREE.CylinderGeometry(0.095, 0.08, 0.38, 10);
  const shinGeo = new THREE.CylinderGeometry(0.072, 0.06, 0.38, 10);
  const bootGeo = new THREE.BoxGeometry(0.14, 0.10, 0.28);
  geometries.push(thighGeo, shinGeo, bootGeo);

  const buildLeg = (xOffset: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(xOffset, -0.06, 0);

    const thigh = new THREE.Mesh(thighGeo, shortsMat);
    thigh.position.y = -0.18;
    thigh.castShadow = true;

    const shin = new THREE.Mesh(shinGeo, socksMat);
    shin.position.y = -0.55;
    shin.castShadow = true;

    const boot = new THREE.Mesh(bootGeo, bootMat);
    boot.position.set(0, -0.77, -0.05);
    boot.castShadow = true;

    hip.add(thigh, shin, boot);
    return hip;
  };

  const leftHip = buildLeg(-0.12);
  const rightHip = buildLeg(0.12);
  body.add(leftHip, rightHip);

  // Articulated Arms
  const upperArmGeo = new THREE.CylinderGeometry(0.068, 0.056, 0.34, 10);
  const forearmGeo = new THREE.CylinderGeometry(0.055, 0.045, 0.26, 10);
  const handGeo = new THREE.SphereGeometry(options.role === 'keeper' ? 0.085 : 0.055, 10, 10);
  geometries.push(upperArmGeo, forearmGeo, handGeo);

  const buildArm = (xOffset: number): THREE.Group => {
    const shoulder = new THREE.Group();
    shoulder.position.set(xOffset, 0.59, 0);

    const sleeve = new THREE.Mesh(upperArmGeo, jerseyMat);
    sleeve.scale.set(1.12, 0.55, 1.12);
    sleeve.position.y = -0.08;
    sleeve.castShadow = true;

    const arm = new THREE.Mesh(forearmGeo, skinMat);
    arm.position.y = -0.30;
    arm.castShadow = true;

    const hand = new THREE.Mesh(handGeo, options.role === 'keeper' ? gloveMat : skinMat);
    hand.position.y = -0.45;
    hand.castShadow = true;

    shoulder.add(sleeve, arm, hand);
    return shoulder;
  };

  const leftShoulder = buildArm(-0.31);
  const rightShoulder = buildArm(0.31);
  body.add(leftShoulder, rightShoulder);

  // Head & Hair
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0);

  const neckGeo = new THREE.CylinderGeometry(0.07, 0.08, 0.12, 10);
  const headGeo = new THREE.SphereGeometry(0.165, 16, 16);
  geometries.push(neckGeo, headGeo);

  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.y = 0.02;
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = 0.16;
  head.castShadow = true;
  headGroup.add(neck, head);

  if (options.hairStyle === 'mohawk') {
    const hairGeo = new THREE.BoxGeometry(0.09, 0.12, 0.24);
    geometries.push(hairGeo);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.set(0, 0.31, 0);
    headGroup.add(hair);
  } else if (options.hairStyle === 'afro') {
    const hairGeo = new THREE.SphereGeometry(0.20, 14, 14);
    geometries.push(hairGeo);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.set(0, 0.21, 0.02);
    headGroup.add(hair);
  } else {
    const hairGeo = new THREE.SphereGeometry(0.172, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
    geometries.push(hairGeo);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.set(0, 0.17, 0.01);
    headGroup.add(hair);

    if (options.hairStyle === 'headband') {
      const bandGeo = new THREE.CylinderGeometry(0.174, 0.174, 0.04, 14, 1, true);
      geometries.push(bandGeo);
      const bandMat = new THREE.MeshStandardMaterial({ color: options.secondaryColor, roughness: 0.7 });
      materials.push(bandMat);
      const band = new THREE.Mesh(bandGeo, bandMat);
      band.position.y = 0.21;
      headGroup.add(band);
    }
  }

  body.add(headGroup);

  return {
    id: options.id,
    role: options.role,
    group,
    body,
    torso,
    leftHip,
    rightHip,
    leftShoulder,
    rightShoulder,
    headGroup,
    ringMesh,
    disposables: { geometries, materials, textures },
  };
}

export function updatePlayerPose(rig: PlayerRig, pose: PlayerPose, time: number, dt: number) {
  const damp = (curr: number, target: number, lambda = 12) => THREE.MathUtils.damp(curr, target, lambda, dt);

  let targetBodyY = 0.88;
  let targetBodyRotX = 0;
  let targetBodyRotZ = 0;
  let targetLHipX = 0;
  let targetRHipX = 0;
  let targetLShoulderX = 0;
  let targetLShoulderZ = 0.12;
  let targetRShoulderX = 0;
  let targetRShoulderZ = -0.12;

  if (pose === 'idle') {
    const breath = Math.sin(time * 2.5 + rig.group.position.x) * 0.02;
    targetBodyY = 0.88 + breath;
    targetLHipX = 0.08;
    targetRHipX = -0.08;
    targetLShoulderZ = 0.18;
    targetRShoulderZ = -0.18;
  } else if (pose === 'run') {
    const stride = Math.sin(time * 12);
    targetBodyY = 0.88 + Math.abs(Math.cos(time * 12)) * 0.07;
    targetBodyRotX = -0.14;
    targetLHipX = stride * 0.75;
    targetRHipX = -stride * 0.75;
    targetLShoulderX = -stride * 0.65;
    targetRShoulderX = stride * 0.65;
  } else if (pose === 'kick') {
    targetBodyRotX = 0.14;
    targetBodyRotZ = 0.12;
    targetLHipX = 0.25;
    targetRHipX = -0.95; // kicking leg swung forward
    targetLShoulderZ = 0.55;
    targetRShoulderZ = -0.35;
    targetRShoulderX = 0.45;
  } else if (pose === 'celebrate') {
    const jump = Math.abs(Math.sin(time * 7)) * 0.42;
    targetBodyY = 0.88 + jump;
    targetLShoulderZ = 2.55;
    targetRShoulderZ = -2.55;
    targetLHipX = Math.sin(time * 7) * 0.35;
    targetRHipX = -Math.sin(time * 7) * 0.35;
  } else if (pose === 'diveLeft') {
    targetBodyY = 0.72;
    targetBodyRotZ = 1.25;
    targetLShoulderZ = 2.4;
    targetRShoulderZ = -2.2;
    targetLHipX = -0.25;
    targetRHipX = 0.25;
  } else if (pose === 'diveRight') {
    targetBodyY = 0.72;
    targetBodyRotZ = -1.25;
    targetLShoulderZ = 2.2;
    targetRShoulderZ = -2.4;
    targetLHipX = 0.25;
    targetRHipX = -0.25;
  } else if (pose === 'tackle') {
    targetBodyY = 0.58;
    targetBodyRotX = 0.55;
    targetRHipX = -1.0;
    targetLHipX = 0.4;
    targetLShoulderZ = 0.65;
    targetRShoulderZ = -0.65;
  }

  rig.body.position.y = damp(rig.body.position.y, targetBodyY);
  rig.body.rotation.x = damp(rig.body.rotation.x, targetBodyRotX);
  rig.body.rotation.z = damp(rig.body.rotation.z, targetBodyRotZ);
  rig.leftHip.rotation.x = damp(rig.leftHip.rotation.x, targetLHipX);
  rig.rightHip.rotation.x = damp(rig.rightHip.rotation.x, targetRHipX);
  rig.leftShoulder.rotation.x = damp(rig.leftShoulder.rotation.x, targetLShoulderX);
  rig.leftShoulder.rotation.z = damp(rig.leftShoulder.rotation.z, targetLShoulderZ);
  rig.rightShoulder.rotation.x = damp(rig.rightShoulder.rotation.x, targetRShoulderX);
  rig.rightShoulder.rotation.z = damp(rig.rightShoulder.rotation.z, targetRShoulderZ);
}
