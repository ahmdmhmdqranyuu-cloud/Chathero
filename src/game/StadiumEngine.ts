import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import { CLUB_KITS, LEVELS } from './levels';
import {
  BALL_RADIUS,
  createFootballMesh,
  createPlayerRig,
  createStadium,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  GOAL_Z,
  PITCH_HALF_L,
  PITCH_HALF_W,
  PlayerPose,
  PlayerRig,
  StadiumBundle,
  updatePlayerPose,
} from './models';
import { createContactShadowTexture } from './textures';
import {
  BallTrajectory,
  computeTrajectoryFromStroke,
  sampleTrajectory,
  sampleTrajectoryTangent,
  ScreenStrokePoint,
} from './trajectory';
import {
  FailReason,
  HeroProfile,
  HudSnapshot,
  LevelDef,
  PlayOutcome,
} from './types';

type EngineMode =
  | 'TITLE_PAN'
  | 'AIMING'
  | 'BALL_FLIGHT'
  | 'CELEBRATION'
  | 'FAIL_FREEZE'
  | 'REPLAY';

interface ActorRuntime {
  id: string;
  role: 'hero' | 'teammate' | 'defender' | 'keeper';
  rig: PlayerRig;
  homeX: number;
  homeZ: number;
  patrolOffsetX: number;
  patrolOffsetZ: number;
  patrolSpeed: number;
  patrolPhase: number;
  pose: PlayerPose;
  poseTimer: number;
  runTarget: THREE.Vector3 | null;
}

interface ActionSnapshot {
  ballPos: THREE.Vector3;
  carrierId: string;
  passesUsed: number;
  heroTouchedBeforeLastPass: boolean;
  lastPasserId: string | null;
  actorPositions: Record<string, { x: number; z: number; rotY: number }>;
  lastArrivalWasAerial: boolean;
}

interface RecordedMove {
  trajectory: BallTrajectory;
  kickerId: string;
  actorStartPositions: Record<string, { x: number; z: number }>;
  outcomeIsGoal: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onOutcome: (outcome: PlayOutcome) => void;
  onReplayEnd: () => void;
  onContextLost?: () => void;
}

// Pre-allocated math temporaries (Zero GC in render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3(0, 1, -20);
const _dummy = new THREE.Object3D();
const _axis = new THREE.Vector3();

export class StadiumEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;

  private shadowTexture: THREE.CanvasTexture;
  private stadium: StadiumBundle | null = null;
  private ballBundle: ReturnType<typeof createFootballMesh>;
  private actors: Map<string, ActorRuntime> = new Map();

  // Trajectory preview visuals (curved glowing dots + target ring)
  private previewDots: THREE.InstancedMesh;
  private previewTargetRing: THREE.Mesh;
  private previewTargetReticle: THREE.Mesh;
  private ballTrailMesh: THREE.InstancedMesh;
  private ballTrailPoints: THREE.Vector3[] = [];

  // Confetti / goal celebration particle pool
  private confettiMesh: THREE.InstancedMesh;
  private confettiState: {
    pos: THREE.Vector3;
    vel: THREE.Vector3;
    active: boolean;
  }[] = [];

  // Lights
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;

  // Game & level state
  private heroProfile: HeroProfile;
  private level: LevelDef = LEVELS[0];
  private mode: EngineMode = 'TITLE_PAN';
  private elapsed = 0;
  private paused = false;
  private hitstopTimer = 0;
  private shakeIntensity = 0;
  private crowdExcitement = 0;
  private netImpact: { x: number; y: number; strength: number } = { x: 0, y: 1.2, strength: 0 };

  // Play state
  private ballPos = new THREE.Vector3(0, BALL_RADIUS, -15);
  private carrierId = 'hero';
  private lastPasserId: string | null = null;
  private heroTouchedBeforeLastPass = false;
  private passesUsed = 0;
  private lastArrivalWasAerial = false;
  private snapshots: ActionSnapshot[] = [];
  private recordedMoves: RecordedMove[] = [];

  // Active flight state
  private activeTraj: BallTrajectory | null = null;
  private flightElapsed = 0;
  private keeperReactionTimer = 0;
  private keeperDiveTargetX = 0;
  private keeperDiving = false;
  private postBounceVel: THREE.Vector3 | null = null;
  private postBounceTimer = 0;

  // Replay state
  private replayIndex = 0;
  private replayElapsed = 0;

  // Pointer aiming state
  private isPointerDown = false;
  private activePointerId: number | null = null;
  private strokePoints: ScreenStrokePoint[] = [];
  private previewTraj: BallTrajectory | null = null;

  constructor(
    container: HTMLElement,
    initialHero: HeroProfile,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.heroProfile = { ...initialHero };
    this.callbacks = callbacks;

    // 1. Software-WebGL Guard
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // 2. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 3. Scene & Camera
    this.scene = new THREE.Scene();
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(46, w / h, 0.2, 260);
    this.camera.position.set(0, 8, -4);
    this.renderer.setSize(w, h);

    // 4. Studio Environment Map (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // 5. 3-Point Stadium Lighting
    this.setupLighting();

    // 6. Shared procedural assets
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.shadowTexture = createContactShadowTexture();
    this.ballBundle = createFootballMesh(maxAniso);
    this.scene.add(this.ballBundle.group);

    // 7. Trajectory Preview Dots (InstancedMesh) + Target Ring + Goal Reticle
    const dotGeo = new THREE.SphereGeometry(0.11, 10, 10);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.9,
    });
    this.previewDots = new THREE.InstancedMesh(dotGeo, dotMat, 22);
    this.previewDots.visible = false;
    this.previewDots.frustumCulled = false;
    this.scene.add(this.previewDots);

    const targetRingGeo = new THREE.RingGeometry(0.45, 0.72, 28);
    targetRingGeo.rotateX(-Math.PI / 2);
    const targetRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.previewTargetRing = new THREE.Mesh(targetRingGeo, targetRingMat);
    this.previewTargetRing.visible = false;
    this.scene.add(this.previewTargetRing);

    const reticleGeo = new THREE.RingGeometry(0.28, 0.42, 24);
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    this.previewTargetReticle = new THREE.Mesh(reticleGeo, reticleMat);
    this.previewTargetReticle.visible = false;
    this.scene.add(this.previewTargetReticle);

    // Ball Flight Trail
    const trailGeo = new THREE.SphereGeometry(0.14, 8, 8);
    const trailMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.45,
    });
    this.ballTrailMesh = new THREE.InstancedMesh(trailGeo, trailMat, 18);
    this.ballTrailMesh.visible = false;
    this.ballTrailMesh.frustumCulled = false;
    this.scene.add(this.ballTrailMesh);

    // Celebration Confetti Pool
    const confGeo = new THREE.BoxGeometry(0.14, 0.14, 0.04);
    const confMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.confettiMesh = new THREE.InstancedMesh(confGeo, confMat, 90);
    this.confettiMesh.visible = false;
    this.confettiMesh.frustumCulled = false;
    const confPalette = [
      new THREE.Color('#facc15'),
      new THREE.Color('#ef4444'),
      new THREE.Color('#38bdf8'),
      new THREE.Color('#10b981'),
      new THREE.Color('#ffffff'),
    ];
    for (let i = 0; i < 90; i++) {
      this.confettiState.push({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        active: false,
      });
      this.confettiMesh.setColorAt(i, confPalette[i % confPalette.length]);
    }
    if (this.confettiMesh.instanceColor) {
      this.confettiMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.confettiMesh);

    // 8. Build initial title showcase stadium & actors
    this.loadLevelInternal(LEVELS[0], true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 9. Events & Render Loop
    this.bindEvents();
    this.clock.start();
    this.tick();
  }

  private setupLighting() {
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x14532d, 0.72);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfffbeb, 1.55);
    this.keyLight.position.set(18, 34, 16);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    const d = 38;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 110;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xbae6fd, 0.65);
    this.rimLight.position.set(-22, 18, -38);
    this.scene.add(this.rimLight);
  }

  private applyStadiumMood(mood: LevelDef['stadiumMood']) {
    if (mood === 'day') {
      const sky = new THREE.Color(0x7dd3fc);
      this.scene.background = sky;
      this.scene.fog = new THREE.FogExp2(0x7dd3fc, 0.0065);
      this.hemiLight.color.setHex(0xbae6fd);
      this.hemiLight.groundColor.setHex(0x166534);
      this.hemiLight.intensity = 0.8;
      this.keyLight.color.setHex(0xfffbeb);
      this.keyLight.intensity = 1.65;
      this.rimLight.intensity = 0.55;
    } else if (mood === 'dusk') {
      const sky = new THREE.Color(0x1e293b);
      this.scene.background = sky;
      this.scene.fog = new THREE.FogExp2(0x1e293b, 0.0078);
      this.hemiLight.color.setHex(0xfdba74);
      this.hemiLight.groundColor.setHex(0x14532d);
      this.hemiLight.intensity = 0.72;
      this.keyLight.color.setHex(0xfed7aa);
      this.keyLight.intensity = 1.6;
      this.rimLight.color.setHex(0x60a5fa);
      this.rimLight.intensity = 0.85;
    } else {
      const sky = new THREE.Color(0x090d16);
      this.scene.background = sky;
      this.scene.fog = new THREE.FogExp2(0x090d16, 0.0085);
      this.hemiLight.color.setHex(0x60a5fa);
      this.hemiLight.groundColor.setHex(0x0f3b1d);
      this.hemiLight.intensity = 0.65;
      this.keyLight.color.setHex(0xf8fafc);
      this.keyLight.intensity = 1.85;
      this.rimLight.color.setHex(0x38bdf8);
      this.rimLight.intensity = 0.95;
    }
  }

  public setHeroProfile(profile: HeroProfile) {
    this.heroProfile = { ...profile };
    // Rebuild actors cleanly with updated kit/look
    this.loadLevelInternal(this.level, this.mode === 'TITLE_PAN');
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (paused && this.isPointerDown) {
      this.isPointerDown = false;
      this.activePointerId = null;
      this.clearAimPreview();
    }
  }

  public enterTitleMode() {
    this.loadLevelInternal(LEVELS[0], true);
  }

  public startLevel(levelId: number) {
    const found = LEVELS.find((l) => l.id === levelId) || LEVELS[0];
    this.loadLevelInternal(found, false);
    soundEngine.playWhistle(false);
  }

  public restartCurrentLevel() {
    this.loadLevelInternal(this.level, false);
    soundEngine.playWhistle(false);
  }

  public rewindStep(): boolean {
    if (this.snapshots.length === 0) return false;
    const snap = this.snapshots.pop()!;
    this.ballPos.copy(snap.ballPos);
    this.ballBundle.group.position.set(snap.ballPos.x, 0, snap.ballPos.z);
    this.ballBundle.ballMesh.position.y = BALL_RADIUS;
    this.carrierId = snap.carrierId;
    this.passesUsed = snap.passesUsed;
    this.heroTouchedBeforeLastPass = snap.heroTouchedBeforeLastPass;
    this.lastPasserId = snap.lastPasserId;
    this.lastArrivalWasAerial = snap.lastArrivalWasAerial;

    this.actors.forEach((actor, id) => {
      const saved = snap.actorPositions[id];
      if (saved) {
        actor.rig.group.position.set(saved.x, 0, saved.z);
        actor.rig.group.rotation.y = saved.rotY;
      }
      actor.runTarget = null;
      actor.pose = 'idle';
    });

    if (this.recordedMoves.length > 0) {
      this.recordedMoves.pop();
    }

    this.activeTraj = null;
    this.postBounceVel = null;
    this.previewTraj = null;
    this.previewDots.visible = false;
    this.previewTargetRing.visible = false;
    this.previewTargetReticle.visible = false;
    this.ballTrailMesh.visible = false;
    this.confettiMesh.visible = false;
    this.crowdExcitement = 0;
    this.mode = 'AIMING';

    soundEngine.playRewind();
    this.emitHud();
    return true;
  }

  public startReplay() {
    if (this.recordedMoves.length === 0) return;
    this.replayIndex = 0;
    this.replayElapsed = 0;
    this.confettiMesh.visible = false;
    this.setupReplayStep(0);
    this.mode = 'REPLAY';
  }

  private setupReplayStep(idx: number) {
    const move = this.recordedMoves[idx];
    if (!move) return;
    this.activeTraj = move.trajectory;
    this.flightElapsed = 0;
    this.ballTrailPoints = [];
    this.actors.forEach((actor, id) => {
      const pos = move.actorStartPositions[id];
      if (pos) {
        actor.rig.group.position.set(pos.x, 0, pos.z);
      }
      actor.pose = id === move.kickerId ? 'kick' : 'idle';
      actor.poseTimer = id === move.kickerId ? 0.35 : 0;
    });
    this.keeperDiving = false;
    this.keeperReactionTimer = 0.08;
    if (move.trajectory.isShot) {
      this.keeperDiveTargetX = THREE.MathUtils.clamp(move.trajectory.p2.x, -GOAL_HALF_W, GOAL_HALF_W);
    }
  }

  private loadLevelInternal(level: LevelDef, titlePan: boolean) {
    this.level = level;
    this.applyStadiumMood(level.stadiumMood);

    // Dispose previous stadium
    if (this.stadium) {
      this.scene.remove(this.stadium.group);
      this.stadium.disposables.geometries.forEach((g) => g.dispose());
      this.stadium.disposables.materials.forEach((m) => m.dispose());
      this.stadium.disposables.textures.forEach((t) => t.dispose());
      this.stadium = null;
    }

    // Dispose previous actors
    this.actors.forEach((a) => {
      this.scene.remove(a.rig.group);
      a.rig.disposables.geometries.forEach((g) => g.dispose());
      a.rig.disposables.materials.forEach((m) => m.dispose());
      a.rig.disposables.textures.forEach((t) => t.dispose());
    });
    this.actors.clear();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.stadium = createStadium(level.stadiumMood, maxAniso, this.shadowTexture);
    this.scene.add(this.stadium.group);

    // Build Actors
    const kit = CLUB_KITS.find((k) => k.id === this.heroProfile.kitId) || CLUB_KITS[0];

    for (const spawn of level.actors) {
      const isHero = spawn.role === 'hero';
      const isFriendly = spawn.role === 'hero' || spawn.role === 'teammate';
      const isKeeper = spawn.role === 'keeper';

      const rig = createPlayerRig({
        id: spawn.id,
        role: spawn.role,
        primaryColor: isKeeper
          ? '#84cc16'
          : isFriendly
            ? kit.primary
            : level.opponentPrimary,
        secondaryColor: isKeeper
          ? '#1e293b'
          : isFriendly
            ? kit.secondary
            : level.opponentSecondary,
        shortsColor: isKeeper
          ? '#0f172a'
          : isFriendly
            ? kit.shorts
            : level.opponentSecondary,
        socksColor: isKeeper
          ? '#65a30d'
          : isFriendly
            ? kit.socks
            : level.opponentPrimary,
        skinColor: isHero ? this.heroProfile.skinColor : '#d99b66',
        hairColor: isHero ? this.heroProfile.hairColor : '#1f2937',
        hairStyle: isHero ? this.heroProfile.hairStyle : 'short',
        squadNumber: isHero ? this.heroProfile.number : spawn.number,
        maxAniso,
        shadowTexture: this.shadowTexture,
      });

      rig.group.position.set(spawn.x, 0, spawn.z);
      // Friendly players face goal (-Z), defenders/keeper face oncoming attack (+Z)
      rig.group.rotation.y = isFriendly ? 0 : Math.PI;
      this.scene.add(rig.group);

      this.actors.set(spawn.id, {
        id: spawn.id,
        role: spawn.role,
        rig,
        homeX: spawn.x,
        homeZ: spawn.z,
        patrolOffsetX: spawn.patrolOffsetX ?? 0,
        patrolOffsetZ: spawn.patrolOffsetZ ?? 0,
        patrolSpeed: spawn.patrolSpeed ?? 1.5,
        patrolPhase: spawn.patrolPhase ?? 0,
        pose: 'idle',
        poseTimer: 0,
        runTarget: null,
      });
    }

    // Reset play state
    this.ballPos.set(level.ballStart.x, BALL_RADIUS, level.ballStart.z);
    this.ballBundle.group.position.set(this.ballPos.x, 0, this.ballPos.z);
    this.ballBundle.ballMesh.position.y = BALL_RADIUS;
    this.carrierId = level.startCarrierId;
    this.lastPasserId = null;
    this.heroTouchedBeforeLastPass = level.startCarrierId === 'hero';
    this.passesUsed = 0;
    this.lastArrivalWasAerial = false;
    this.snapshots = [];
    this.recordedMoves = [];
    this.activeTraj = null;
    this.postBounceVel = null;
    this.previewTraj = null;
    this.previewDots.visible = false;
    this.previewTargetRing.visible = false;
    this.previewTargetReticle.visible = false;
    this.ballTrailMesh.visible = false;
    this.confettiMesh.visible = false;
    this.crowdExcitement = 0;
    this.netImpact.strength = 0;
    this.mode = titlePan ? 'TITLE_PAN' : 'AIMING';

    if (!titlePan) {
      // Snap camera behind carrier on level start for immediate clarity
      const carrier = this.actors.get(this.carrierId);
      const cx = carrier ? carrier.rig.group.position.x : this.ballPos.x;
      const cz = carrier ? carrier.rig.group.position.z : this.ballPos.z;
      this.camera.position.set(cx * 0.72, 4.9, cz + 10.5);
      _camCurrentLook.set(cx * 0.35, 1.15, Math.min(cz - 14, GOAL_Z + 4));
      this.camera.lookAt(_camCurrentLook);
    }

    this.emitHud();
  }

  private emitHud() {
    const aimTargetType = this.previewTraj ? this.previewTraj.targetType : 'none';
    let aimTargetName: string | undefined;
    if (this.previewTraj?.targetActorId) {
      aimTargetName =
        this.previewTraj.targetActorId === 'hero'
          ? this.heroProfile.name
          : 'زميل';
    }
    let aimCurveLabel: string | undefined;
    if (this.previewTraj) {
      const absCurve = Math.abs(this.previewTraj.curveAmount);
      if (absCurve > 1.3) {
        aimCurveLabel = this.previewTraj.curveAmount > 0 ? 'التفاف يمين' : 'التفاف يسار';
      }
    }

    this.callbacks.onHudUpdate({
      levelId: this.level.id,
      passesUsed: this.passesUsed,
      canRewind:
        this.snapshots.length > 0 &&
        (this.mode === 'AIMING' || this.mode === 'FAIL_FREEZE'),
      rewindCount: this.snapshots.length,
      isAiming: this.isPointerDown && this.mode === 'AIMING',
      isBallInFlight: this.mode === 'BALL_FLIGHT',
      aimTargetType,
      aimTargetName,
      aimCurveLabel,
      carrierIsHero: this.carrierId === 'hero',
    });
  }

  private bindEvents() {
    const canvas = this.renderer.domElement;

    const getCanvasCoords = (e: PointerEvent): ScreenStrokePoint => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      if (this.paused || this.mode !== 'AIMING') return;
      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      canvas.setPointerCapture?.(e.pointerId);
      this.isPointerDown = true;
      this.strokePoints = [getCanvasCoords(e)];
      this.previewTraj = null;
      this.emitHud();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!this.isPointerDown || e.pointerId !== this.activePointerId) return;
      const pt = getCanvasCoords(e);
      const last = this.strokePoints[this.strokePoints.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 6) {
        this.strokePoints.push(pt);
        if (this.strokePoints.length > 60) {
          // Keep start + downsample
          this.strokePoints.splice(1, 1);
        }
        this.updateAimPreview();
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!this.isPointerDown || e.pointerId !== this.activePointerId) return;
      this.isPointerDown = false;
      this.activePointerId = null;
      canvas.releasePointerCapture?.(e.pointerId);

      if (this.mode === 'AIMING' && this.previewTraj) {
        this.launchKick(this.previewTraj);
      } else {
        this.clearAimPreview();
      }
      this.emitHud();
    };

    const onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost?.();
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('resize', onResize);
    canvas.addEventListener('webglcontextlost', onContextLost);

    this.cleanupListeners = () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
    };
  }

  private cleanupListeners: () => void = () => {};

  private updateAimPreview() {
    const teammates: { id: string; position: THREE.Vector3; isHero: boolean }[] = [];
    this.actors.forEach((a) => {
      if ((a.role === 'hero' || a.role === 'teammate') && a.id !== this.carrierId) {
        teammates.push({
          id: a.id,
          position: a.rig.group.position,
          isHero: a.role === 'hero',
        });
      }
    });

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    const traj = computeTrajectoryFromStroke(
      this.ballPos,
      this.strokePoints,
      w,
      h,
      this.camera,
      teammates
    );

    this.previewTraj = traj;
    if (!traj) {
      this.clearAimPreview();
      return;
    }

    // Update 22 preview dots along Bezier trajectory
    this.previewDots.visible = true;
    const dotColor = traj.isShot
      ? new THREE.Color(0xfacc15)
      : traj.targetType === 'through'
        ? new THREE.Color(0x34d399)
        : new THREE.Color(0x38bdf8);
    (this.previewDots.material as THREE.MeshBasicMaterial).color.copy(dotColor);

    const count = 22;
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / (count + 1);
      sampleTrajectory(traj, t, _v1);
      _dummy.position.copy(_v1);
      const s = THREE.MathUtils.lerp(0.65, 1.15, t);
      _dummy.scale.setScalar(s);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      this.previewDots.setMatrixAt(i, _dummy.matrix);
    }
    this.previewDots.instanceMatrix.needsUpdate = true;

    if (traj.isShot) {
      this.previewTargetRing.visible = false;
      this.previewTargetReticle.visible = true;
      this.previewTargetReticle.position.set(traj.p2.x, traj.p2.y, GOAL_Z + 0.08);
    } else {
      this.previewTargetReticle.visible = false;
      this.previewTargetRing.visible = true;
      this.previewTargetRing.position.set(traj.p2.x, 0.04, traj.p2.z);
      (this.previewTargetRing.material as THREE.MeshBasicMaterial).color.copy(dotColor);
    }

    this.emitHud();
  }

  private clearAimPreview() {
    this.previewTraj = null;
    this.previewDots.visible = false;
    this.previewTargetRing.visible = false;
    this.previewTargetReticle.visible = false;
  }

  private launchKick(traj: BallTrajectory) {
    // Save snapshot for Rewind!
    const actorPositions: ActionSnapshot['actorPositions'] = {};
    const actorStartPositions: Record<string, { x: number; z: number }> = {};
    this.actors.forEach((a, id) => {
      actorPositions[id] = {
        x: a.rig.group.position.x,
        z: a.rig.group.position.z,
        rotY: a.rig.group.rotation.y,
      };
      actorStartPositions[id] = {
        x: a.rig.group.position.x,
        z: a.rig.group.position.z,
      };
    });

    this.snapshots.push({
      ballPos: this.ballPos.clone(),
      carrierId: this.carrierId,
      passesUsed: this.passesUsed,
      heroTouchedBeforeLastPass: this.heroTouchedBeforeLastPass,
      lastPasserId: this.lastPasserId,
      actorPositions,
      lastArrivalWasAerial: this.lastArrivalWasAerial,
    });

    // Record move for Goal Replay
    this.recordedMoves.push({
      trajectory: {
        ...traj,
        p0: traj.p0.clone(),
        p1: traj.p1.clone(),
        p2: traj.p2.clone(),
      },
      kickerId: this.carrierId,
      actorStartPositions,
      outcomeIsGoal: false,
    });

    // Trigger kick pose on kicker
    const kicker = this.actors.get(this.carrierId);
    if (kicker) {
      kicker.pose = 'kick';
      kicker.poseTimer = 0.4;
      kicker.rig.group.rotation.y = Math.atan2(
        -(traj.p2.x - kicker.rig.group.position.x),
        -(traj.p2.z - kicker.rig.group.position.z)
      );
    }

    // Trigger sprint run on target teammate if through-ball
    if (!traj.isShot && traj.targetActorId && traj.targetType === 'through') {
      const receiver = this.actors.get(traj.targetActorId);
      if (receiver) {
        receiver.runTarget = traj.p2.clone();
        receiver.runTarget.y = 0;
      }
    }

    this.lastPasserId = this.carrierId;
    if (this.carrierId === 'hero') {
      this.heroTouchedBeforeLastPass = true;
    }
    this.passesUsed += 1;

    this.activeTraj = traj;
    this.flightElapsed = 0;
    this.postBounceVel = null;
    this.ballTrailPoints = [];
    this.clearAimPreview();

    // Setup Keeper Dive AI
    this.keeperDiving = false;
    const skill = this.level.keeperSkill;
    this.keeperReactionTimer = THREE.MathUtils.lerp(0.28, 0.08, skill);
    if (traj.isShot) {
      // Keeper tries to read the shot; curve & extreme corners reduce accuracy
      const curveDeception = Math.min(1.1, Math.abs(traj.curveAmount) * 0.22);
      const mistake = (1 - skill) * 1.45 * (Math.random() > 0.5 ? 1 : -1);
      this.keeperDiveTargetX = THREE.MathUtils.clamp(
        traj.p2.x + mistake - Math.sign(traj.curveAmount) * curveDeception * (1 - skill * 0.6),
        -GOAL_HALF_W + 0.3,
        GOAL_HALF_W - 0.3
      );
    }

    soundEngine.playKick(traj.isShot ? 1.0 : 0.72);
    this.mode = 'BALL_FLIGHT';
    this.emitHud();
  }

  private tick = () => {
    if (this.disposed) return;

    const rawDt = this.clock.getDelta();
    const dt = this.paused ? 0 : Math.min(rawDt, 0.05);
    this.elapsed += dt;

    // Brief hitstop on heavy post impact
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.renderer.render(this.scene, this.camera);
      this.scheduleNextTick();
      return;
    }

    this.updateScene(dt);
    this.renderer.render(this.scene, this.camera);
    this.scheduleNextTick();
  };

  private scheduleNextTick() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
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

  private updateScene(dt: number) {
    // Update stadium net ripple & crowd excitement
    this.updateStadiumEffects(dt);

    // Update actor patrols, runs, and procedural limb animations
    this.updateActors(dt);

    // Update ball flight / bounce / replay
    if (this.mode === 'BALL_FLIGHT') {
      this.updateBallFlight(dt, false);
    } else if (this.mode === 'REPLAY') {
      this.updateBallFlight(dt * 0.72, true);
    }

    // Update celebration confetti
    this.updateConfetti(dt);

    // Update broadcast camera
    this.updateCamera(dt);
  }

  private updateStadiumEffects(dt: number) {
    if (!this.stadium) return;

    // Net ripple decay
    if (this.netImpact.strength > 0.005) {
      this.netImpact.strength = THREE.MathUtils.damp(this.netImpact.strength, 0, 3.5, dt);
      const posAttr = this.stadium.netBackGeo.attributes.position as THREE.BufferAttribute;
      const rest = this.stadium.netBackRest;
      const wave = Math.sin(this.elapsed * 22);
      for (let i = 0; i < posAttr.count; i++) {
        const rx = rest[i * 3];
        const ry = rest[i * 3 + 1] + (GOAL_HEIGHT * 0.94) / 2;
        const dist = Math.hypot(rx - this.netImpact.x, ry - this.netImpact.y);
        const falloff = Math.exp(-dist * 0.8);
        const zDisp = -this.netImpact.strength * falloff * (0.65 + 0.35 * wave);
        posAttr.setZ(i, rest[i * 3 + 2] + zDisp);
      }
      posAttr.needsUpdate = true;
    }

    // Crowd cheering jump animation
    if (this.crowdExcitement > 0.01) {
      this.crowdExcitement = THREE.MathUtils.damp(this.crowdExcitement, 0, 0.85, dt);
      const fans = this.stadium.crowdBaseTransforms;
      for (let i = 0; i < fans.length; i++) {
        const f = fans[i];
        const jump = Math.abs(Math.sin(this.elapsed * 8.5 + f.phase)) * 0.45 * this.crowdExcitement;
        _dummy.position.set(f.x, f.y + jump, f.z);
        _dummy.rotation.set(0, f.rotY, 0);
        _dummy.scale.setScalar(f.scale);
        _dummy.updateMatrix();
        this.stadium.crowdMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.stadium.crowdMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateActors(dt: number) {
    this.actors.forEach((actor) => {
      if (actor.poseTimer > 0) {
        actor.poseTimer -= dt;
        if (actor.poseTimer <= 0 && (actor.pose === 'kick' || actor.pose === 'tackle')) {
          actor.pose = 'idle';
        }
      }

      // Defender patrol during AIMING & BALL_FLIGHT
      if (
        actor.role === 'defender' &&
        (this.mode === 'AIMING' || this.mode === 'BALL_FLIGHT') &&
        (actor.patrolOffsetX !== 0 || actor.patrolOffsetZ !== 0)
      ) {
        const osc = Math.sin(this.elapsed * actor.patrolSpeed + actor.patrolPhase);
        const targetX = actor.homeX + actor.patrolOffsetX * osc;
        const targetZ = actor.homeZ + actor.patrolOffsetZ * osc;
        const dx = targetX - actor.rig.group.position.x;
        const dz = targetZ - actor.rig.group.position.z;
        actor.rig.group.position.x = targetX;
        actor.rig.group.position.z = targetZ;
        if (Math.hypot(dx, dz) > 0.001 && actor.pose !== 'tackle') {
          actor.pose = 'run';
        }
        // Face toward the ball
        actor.rig.group.rotation.y = Math.atan2(
          -(this.ballPos.x - actor.rig.group.position.x),
          -(this.ballPos.z - actor.rig.group.position.z)
        );
      }

      // Dynamic teammate run onto through-ball
      if (actor.runTarget && (this.mode === 'BALL_FLIGHT' || this.mode === 'REPLAY')) {
        _v1.subVectors(actor.runTarget, actor.rig.group.position);
        _v1.y = 0;
        const dist = _v1.length();
        if (dist > 0.25) {
          _v1.normalize();
          const speed = 7.4;
          actor.rig.group.position.addScaledVector(_v1, Math.min(dist, speed * dt));
          actor.rig.group.rotation.y = Math.atan2(-_v1.x, -_v1.z);
          actor.pose = 'run';
        } else {
          actor.runTarget = null;
          actor.pose = 'idle';
        }
      }

      // Goalkeeper tracking & diving
      if (actor.role === 'keeper') {
        if (this.mode === 'AIMING') {
          // Track ball X softly inside goal
          const trackX = THREE.MathUtils.clamp(this.ballPos.x * 0.28, -2.0, 2.0);
          actor.rig.group.position.x = THREE.MathUtils.damp(actor.rig.group.position.x, trackX, 4, dt);
          actor.rig.group.rotation.y = Math.atan2(
            -(this.ballPos.x - actor.rig.group.position.x),
            -(this.ballPos.z - actor.rig.group.position.z)
          );
          actor.pose = 'idle';
        } else if ((this.mode === 'BALL_FLIGHT' || this.mode === 'REPLAY') && this.activeTraj?.isShot) {
          if (!this.keeperDiving) {
            this.keeperReactionTimer -= dt;
            if (this.keeperReactionTimer <= 0) {
              this.keeperDiving = true;
              const diffX = this.keeperDiveTargetX - actor.rig.group.position.x;
              if (Math.abs(diffX) > 0.45) {
                actor.pose = diffX < 0 ? 'diveLeft' : 'diveRight';
              }
            }
          } else {
            const diveSpeed = 4.6 + this.level.keeperSkill * 3.8;
            const dx = this.keeperDiveTargetX - actor.rig.group.position.x;
            const step = Math.sign(dx) * Math.min(Math.abs(dx), diveSpeed * dt);
            actor.rig.group.position.x += step;
          }
        }
      }

      // Carrier faces goal during aiming
      if (this.mode === 'AIMING' && actor.id === this.carrierId) {
        actor.rig.group.rotation.y = Math.atan2(
          -(0 - actor.rig.group.position.x),
          -(GOAL_Z - actor.rig.group.position.z)
        );
      }

      updatePlayerPose(actor.rig, actor.pose, this.elapsed, dt);
    });
  }

  private updateBallFlight(dt: number, isReplay: boolean) {
    // Handle post/crossbar deflection bounce if active
    if (this.postBounceVel) {
      this.postBounceTimer += dt;
      this.postBounceVel.y -= 16 * dt; // gravity
      this.ballPos.addScaledVector(this.postBounceVel, dt);
      if (this.ballPos.y <= BALL_RADIUS) {
        this.ballPos.y = BALL_RADIUS;
        this.postBounceVel.y = Math.abs(this.postBounceVel.y) * 0.55;
        this.postBounceVel.x *= 0.8;
        this.postBounceVel.z *= 0.8;
      }
      this.syncBallMesh(dt, this.postBounceVel);

      // Check if lucky bounce actually crossed the goal line!
      if (
        this.ballPos.z <= GOAL_Z - 0.15 &&
        Math.abs(this.ballPos.x) < GOAL_HALF_W - 0.12 &&
        this.ballPos.y < GOAL_HEIGHT - 0.1
      ) {
        this.postBounceVel = null;
        this.handleGoalScored(isReplay);
        return;
      }

      if (this.postBounceTimer > 0.85) {
        this.postBounceVel = null;
        this.handleFail('post_out');
      }
      return;
    }

    const traj = this.activeTraj;
    if (!traj) return;

    this.flightElapsed += dt;
    const t = Math.min(1, this.flightElapsed / traj.duration);

    sampleTrajectory(traj, t, this.ballPos);
    sampleTrajectoryTangent(traj, t, _v2);
    this.syncBallMesh(dt, _v2, traj.curveAmount);

    // Trail particles
    this.ballTrailPoints.push(this.ballPos.clone());
    if (this.ballTrailPoints.length > 18) this.ballTrailPoints.shift();
    this.ballTrailMesh.visible = true;
    for (let i = 0; i < 18; i++) {
      const pt = this.ballTrailPoints[i];
      if (!pt) {
        _dummy.scale.setScalar(0);
      } else {
        _dummy.position.copy(pt);
        _dummy.scale.setScalar(((i + 1) / 18) * 0.9);
      }
      _dummy.updateMatrix();
      this.ballTrailMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.ballTrailMesh.instanceMatrix.needsUpdate = true;

    if (!isReplay) {
      // 1. Check Defender Interception
      for (const actor of this.actors.values()) {
        if (actor.role !== 'defender') continue;
        const dx = this.ballPos.x - actor.rig.group.position.x;
        const dz = this.ballPos.z - actor.rig.group.position.z;
        const distXZ = Math.hypot(dx, dz);
        if (distXZ < 0.72 && this.ballPos.y < 1.92 && t > 0.08) {
          actor.pose = 'tackle';
          actor.poseTimer = 0.6;
          soundEngine.playSave();
          this.handleFail('intercepted');
          return;
        }
      }

      // 2. Check Goalkeeper Save (when ball approaches goal line)
      const keeper = Array.from(this.actors.values()).find((a) => a.role === 'keeper');
      if (keeper && this.ballPos.z <= GOAL_Z + 1.35 && this.ballPos.z >= GOAL_Z - 0.15) {
        const kx = keeper.rig.group.position.x;
        const reachX = 0.82 + this.level.keeperSkill * 0.25;
        const reachY = 2.15;
        if (Math.abs(this.ballPos.x - kx) < reachX && this.ballPos.y < reachY) {
          soundEngine.playSave();
          this.shakeIntensity = 0.18;
          this.handleFail('saved');
          return;
        }
      }

      // 3. Check Goalposts & Crossbar
      if (this.ballPos.z <= GOAL_Z + 0.22 && this.ballPos.z >= GOAL_Z - 0.35) {
        const postRadius = 0.28;
        const hitLeftPost =
          Math.abs(this.ballPos.x - -GOAL_HALF_W) < postRadius &&
          this.ballPos.y <= GOAL_HEIGHT + 0.15;
        const hitRightPost =
          Math.abs(this.ballPos.x - GOAL_HALF_W) < postRadius &&
          this.ballPos.y <= GOAL_HEIGHT + 0.15;
        const hitCrossbar =
          Math.abs(this.ballPos.y - GOAL_HEIGHT) < postRadius &&
          Math.abs(this.ballPos.x) <= GOAL_HALF_W + 0.15;

        if (hitLeftPost || hitRightPost || hitCrossbar) {
          soundEngine.playPostClang();
          this.hitstopTimer = 0.045;
          this.shakeIntensity = 0.35;
          this.postBounceTimer = 0;
          this.postBounceVel = new THREE.Vector3(
            hitLeftPost ? 3.5 : hitRightPost ? -3.5 : (Math.random() - 0.5) * 3,
            hitCrossbar ? 3.2 : 2.5,
            6.2
          );
          return;
        }
      }

      // 4. Check Goal Line Crossing!
      if (this.ballPos.z <= GOAL_Z - 0.12) {
        if (
          Math.abs(this.ballPos.x) < GOAL_HALF_W - 0.1 &&
          this.ballPos.y < GOAL_HEIGHT - 0.05
        ) {
          this.handleGoalScored(false);
          return;
        }
      }
    }

    // End of trajectory reached
    if (t >= 1) {
      if (isReplay) {
        this.replayIndex++;
        if (this.replayIndex < this.recordedMoves.length) {
          this.setupReplayStep(this.replayIndex);
        } else {
          this.mode = 'CELEBRATION';
          this.callbacks.onReplayEnd();
        }
        return;
      }

      if (traj.isShot) {
        // Check if inside goal
        if (
          this.ballPos.z <= GOAL_Z &&
          Math.abs(this.ballPos.x) < GOAL_HALF_W - 0.1 &&
          this.ballPos.y < GOAL_HEIGHT - 0.05
        ) {
          this.handleGoalScored(false);
        } else if (this.ballPos.y >= GOAL_HEIGHT) {
          soundEngine.playSave();
          this.handleFail('over');
        } else {
          soundEngine.playSave();
          this.handleFail('wide');
        }
        return;
      }

      // Pass / Through ball arrival at teammate!
      if (traj.targetActorId) {
        const receiver = this.actors.get(traj.targetActorId);
        if (receiver) {
          receiver.rig.group.position.x = THREE.MathUtils.clamp(
            traj.p2.x,
            -PITCH_HALF_W + 1,
            PITCH_HALF_W - 1
          );
          receiver.rig.group.position.z = THREE.MathUtils.clamp(
            traj.p2.z,
            GOAL_Z + 1.5,
            PITCH_HALF_L - 1.5
          );
          receiver.runTarget = null;
          receiver.pose = 'idle';

          this.carrierId = receiver.id;
          if (receiver.id === 'hero') {
            this.heroTouchedBeforeLastPass = true;
          }
          this.lastArrivalWasAerial = traj.isHighCross;

          this.ballPos.set(
            receiver.rig.group.position.x,
            BALL_RADIUS,
            receiver.rig.group.position.z
          );
          this.ballBundle.group.position.set(this.ballPos.x, 0, this.ballPos.z);
          this.ballBundle.ballMesh.position.y = BALL_RADIUS;
          this.ballTrailMesh.visible = false;
          this.mode = 'AIMING';
          this.emitHud();
          return;
        }
      }

      // Ball landed in empty space with no receiver
      soundEngine.playWhistle(false);
      this.handleFail('out_of_bounds');
    }
  }

  private syncBallMesh(dt: number, vel: THREE.Vector3, curveAmount = 0) {
    this.ballBundle.group.position.set(this.ballPos.x, 0, this.ballPos.z);
    this.ballBundle.ballMesh.position.y = this.ballPos.y;
    const shadowScale = THREE.MathUtils.clamp(1.0 - (this.ballPos.y - BALL_RADIUS) * 0.14, 0.35, 1.0);
    this.ballBundle.shadowMesh.scale.setScalar(shadowScale);
    (this.ballBundle.shadowMesh.material as THREE.MeshBasicMaterial).opacity = 0.6 * shadowScale;

    // Spin ball realistically along velocity & Magnus curve
    const speed = vel.length();
    if (speed > 0.1) {
      _axis.set(vel.z, curveAmount * 2.5, -vel.x).normalize();
      this.ballBundle.ballMesh.rotateOnWorldAxis(_axis, Math.min(18, speed * 0.32) * dt);
    }
  }

  private handleGoalScored(isReplay: boolean) {
    const traj = this.activeTraj;
    this.netImpact = {
      x: this.ballPos.x,
      y: this.ballPos.y,
      strength: 1.35,
    };
    this.crowdExcitement = 1.0;
    this.shakeIntensity = 0.28;
    this.ballTrailMesh.visible = false;

    if (isReplay) {
      soundEngine.playGoal();
      this.spawnConfetti(this.ballPos.x, 2.2, GOAL_Z);
      this.replayIndex = this.recordedMoves.length;
      this.mode = 'CELEBRATION';
      this.callbacks.onReplayEnd();
      return;
    }

    soundEngine.playGoal();
    soundEngine.playWhistle(true);

    // Celebrations!
    this.actors.forEach((actor) => {
      if (actor.role === 'hero' || actor.role === 'teammate') {
        actor.pose = 'celebrate';
      }
    });
    this.spawnConfetti(this.ballPos.x, 2.2, GOAL_Z);
    this.mode = 'CELEBRATION';

    // Evaluate all level objectives
    const isTopCorner =
      Math.abs(this.ballPos.x) >= GOAL_HALF_W * 0.56 &&
      this.ballPos.y >= GOAL_HEIGHT * 0.58;
    const isCurved = traj ? Math.abs(traj.curveAmount) >= 1.35 : false;
    const heroScored = this.carrierId === 'hero';
    const heroAssisted =
      !heroScored && (this.lastPasserId === 'hero' || this.heroTouchedBeforeLastPass);
    const isHeaderOrVolley = this.lastArrivalWasAerial;

    const completedObjectiveIds: string[] = [];
    for (const obj of this.level.objectives) {
      if (obj.type === 'score') completedObjectiveIds.push(obj.id);
      else if (obj.type === 'top_corner' && isTopCorner) completedObjectiveIds.push(obj.id);
      else if (obj.type === 'curved' && isCurved) completedObjectiveIds.push(obj.id);
      else if (obj.type === 'max_passes' && this.passesUsed <= (obj.maxPasses ?? 2)) {
        completedObjectiveIds.push(obj.id);
      } else if (obj.type === 'hero_score' && heroScored) completedObjectiveIds.push(obj.id);
      else if (obj.type === 'hero_assist' && (heroAssisted || heroScored)) {
        completedObjectiveIds.push(obj.id);
      } else if (obj.type === 'header_volley' && isHeaderOrVolley) {
        completedObjectiveIds.push(obj.id);
      }
    }

    const starsEarned = Math.max(1, Math.min(3, completedObjectiveIds.length));

    this.callbacks.onOutcome({
      isGoal: true,
      starsEarned,
      completedObjectiveIds,
      isTopCorner,
      isCurved,
      isHeaderOrVolley,
      passesUsed: this.passesUsed,
      heroScored,
      heroAssisted,
    });
  }

  private handleFail(reason: FailReason) {
    this.ballTrailMesh.visible = false;
    this.mode = 'FAIL_FREEZE';
    soundEngine.playWhistle(false);

    this.callbacks.onOutcome({
      isGoal: false,
      failReason: reason,
      starsEarned: 0,
      completedObjectiveIds: [],
      isTopCorner: false,
      isCurved: false,
      isHeaderOrVolley: false,
      passesUsed: this.passesUsed,
      heroScored: false,
      heroAssisted: false,
    });
  }

  private spawnConfetti(cx: number, cy: number, cz: number) {
    this.confettiMesh.visible = true;
    for (const c of this.confettiState) {
      c.active = true;
      c.pos.set(
        cx + (Math.random() - 0.5) * 4.5,
        cy + (Math.random() - 0.5) * 1.2,
        cz + (Math.random() - 0.5) * 1.5
      );
      c.vel.set(
        (Math.random() - 0.5) * 9,
        3.5 + Math.random() * 6.5,
        (Math.random() - 0.5) * 8 + 3
      );
    }
  }

  private updateConfetti(dt: number) {
    if (!this.confettiMesh.visible) return;
    let anyActive = false;
    for (let i = 0; i < this.confettiState.length; i++) {
      const c = this.confettiState[i];
      if (!c.active) {
        _dummy.scale.setScalar(0);
      } else {
        anyActive = true;
        c.vel.y -= 9.8 * dt;
        c.pos.addScaledVector(c.vel, dt);
        if (c.pos.y < 0.05) {
          c.pos.y = 0.05;
          c.vel.multiplyScalar(0.3);
        }
        _dummy.position.copy(c.pos);
        _dummy.rotation.set(this.elapsed * 4 + i, this.elapsed * 3, i);
        _dummy.scale.setScalar(1);
      }
      _dummy.updateMatrix();
      this.confettiMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.confettiMesh.instanceMatrix.needsUpdate = true;
    if (!anyActive) this.confettiMesh.visible = false;
  }

  private updateCamera(dt: number) {
    if (this.mode === 'TITLE_PAN') {
      const angle = this.elapsed * 0.16;
      _camTargetPos.set(Math.sin(angle) * 18, 8.2 + Math.sin(angle * 0.7) * 1.4, -4 + Math.cos(angle) * 11);
      _camTargetLook.set(0, 1.4, -22);
    } else if (this.mode === 'AIMING') {
      const carrier = this.actors.get(this.carrierId);
      const cx = carrier ? carrier.rig.group.position.x : this.ballPos.x;
      const cz = carrier ? carrier.rig.group.position.z : this.ballPos.z;
      _camTargetPos.set(cx * 0.72, 4.85, cz + 10.6);
      _camTargetLook.set(cx * 0.32, 1.15, Math.min(cz - 14, GOAL_Z + 4));
    } else if (this.mode === 'BALL_FLIGHT') {
      _camTargetPos.set(
        this.ballPos.x * 0.65,
        THREE.MathUtils.clamp(3.6 + this.ballPos.y * 0.4, 3.6, 8.5),
        this.ballPos.z + 11.2
      );
      _camTargetLook.set(this.ballPos.x * 0.7, Math.max(1.0, this.ballPos.y * 0.6), Math.min(this.ballPos.z - 6, GOAL_Z));
    } else if (this.mode === 'REPLAY') {
      // Dramatic side broadcast replay camera
      _camTargetPos.set(
        this.ballPos.x + 12.5,
        5.2,
        this.ballPos.z + 9.0
      );
      _camTargetLook.set(this.ballPos.x * 0.5, 1.3, Math.min(this.ballPos.z - 4, GOAL_Z));
    } else if (this.mode === 'CELEBRATION') {
      const scorer = this.actors.get(this.carrierId);
      const sx = scorer ? scorer.rig.group.position.x : 0;
      const sz = scorer ? scorer.rig.group.position.z : -20;
      const orbit = this.elapsed * 0.65;
      _camTargetPos.set(sx + Math.sin(orbit) * 6.5, 2.8, sz + Math.cos(orbit) * 6.5);
      _camTargetLook.set(sx, 1.35, sz);
    } else if (this.mode === 'FAIL_FREEZE') {
      _camTargetPos.set(this.ballPos.x * 0.5 + 4.5, 3.4, Math.max(this.ballPos.z + 7.5, GOAL_Z + 8));
      _camTargetLook.set(this.ballPos.x, 1.1, Math.min(this.ballPos.z, GOAL_Z + 1));
    }

    const lambda = this.mode === 'TITLE_PAN' ? 2.5 : 5.5;
    this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camTargetPos.x, lambda, dt);
    this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camTargetPos.y, lambda, dt);
    this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camTargetPos.z, lambda, dt);

    _camCurrentLook.x = THREE.MathUtils.damp(_camCurrentLook.x, _camTargetLook.x, lambda, dt);
    _camCurrentLook.y = THREE.MathUtils.damp(_camCurrentLook.y, _camTargetLook.y, lambda, dt);
    _camCurrentLook.z = THREE.MathUtils.damp(_camCurrentLook.z, _camTargetLook.z, lambda, dt);

    // Apply decaying camera shake
    if (this.shakeIntensity > 0.005) {
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 8, dt);
      _v3.set(
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity,
        0
      );
      this.camera.position.add(_v3);
    }

    this.camera.lookAt(_camCurrentLook);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.cleanupListeners();

    if (this.stadium) {
      this.stadium.disposables.geometries.forEach((g) => g.dispose());
      this.stadium.disposables.materials.forEach((m) => m.dispose());
      this.stadium.disposables.textures.forEach((t) => t.dispose());
    }
    this.actors.forEach((a) => {
      a.rig.disposables.geometries.forEach((g) => g.dispose());
      a.rig.disposables.materials.forEach((m) => m.dispose());
      a.rig.disposables.textures.forEach((t) => t.dispose());
    });
    this.ballBundle.disposables.geometries.forEach((g) => g.dispose());
    this.ballBundle.disposables.materials.forEach((m) => m.dispose());
    this.ballBundle.disposables.textures.forEach((t) => t.dispose());
    this.shadowTexture.dispose();

    this.previewDots.geometry.dispose();
    (this.previewDots.material as THREE.Material).dispose();
    this.previewTargetRing.geometry.dispose();
    (this.previewTargetRing.material as THREE.Material).dispose();
    this.previewTargetReticle.geometry.dispose();
    (this.previewTargetReticle.material as THREE.Material).dispose();
    this.ballTrailMesh.geometry.dispose();
    (this.ballTrailMesh.material as THREE.Material).dispose();
    this.confettiMesh.geometry.dispose();
    (this.confettiMesh.material as THREE.Material).dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
