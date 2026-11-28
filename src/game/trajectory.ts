import * as THREE from 'three';
import { GOAL_HALF_W, GOAL_HEIGHT, GOAL_Z, PITCH_HALF_L, PITCH_HALF_W } from './models';

export interface BallTrajectory {
  p0: THREE.Vector3;
  p1: THREE.Vector3; // control point (curve + height)
  p2: THREE.Vector3; // target point
  duration: number;
  curveAmount: number; // lateral bend magnitude in meters
  arcHeight: number;
  targetType: 'pass' | 'through' | 'goal';
  targetActorId?: string;
  isShot: boolean;
  isHighCross: boolean;
}

const _tmpV = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();

/**
 * Evaluates quadratic Bezier curve at parameter t in [0, 1].
 */
export function sampleTrajectory(traj: BallTrajectory, t: number, out: THREE.Vector3): THREE.Vector3 {
  const u = 1 - t;
  out.set(
    u * u * traj.p0.x + 2 * u * t * traj.p1.x + t * t * traj.p2.x,
    u * u * traj.p0.y + 2 * u * t * traj.p1.y + t * t * traj.p2.y,
    u * u * traj.p0.z + 2 * u * t * traj.p1.z + t * t * traj.p2.z
  );
  if (out.y < 0.24) out.y = 0.24;
  return out;
}

export function sampleTrajectoryTangent(traj: BallTrajectory, t: number, out: THREE.Vector3): THREE.Vector3 {
  const u = 1 - t;
  out.set(
    2 * u * (traj.p1.x - traj.p0.x) + 2 * t * (traj.p2.x - traj.p1.x),
    2 * u * (traj.p1.y - traj.p0.y) + 2 * t * (traj.p2.y - traj.p1.y),
    2 * u * (traj.p1.z - traj.p0.z) + 2 * t * (traj.p2.z - traj.p1.z)
  );
  return out;
}

export interface ScreenStrokePoint {
  x: number; // normalized [0..1] viewport or pixel coords
  y: number;
}

export interface TeammateCandidate {
  id: string;
  position: THREE.Vector3;
  isHero: boolean;
}

/**
 * Converts a player's 2D flick/curve stroke into an authentic Score! Hero 3D trajectory.
 * - Raycasts the stroke end point to the pitch or goal plane.
 * - Measures signed lateral deviation of mid-stroke points to apply Magnus curve!
 * - Snaps gently to teammates for passes, or lets the player lead a teammate into space,
 *   or aim at any corner of the 3D goal mouth!
 */
export function computeTrajectoryFromStroke(
  ballPos: THREE.Vector3,
  strokePoints: ScreenStrokePoint[],
  canvasWidth: number,
  canvasHeight: number,
  camera: THREE.Camera,
  teammates: TeammateCandidate[]
): BallTrajectory | null {
  if (strokePoints.length < 2) return null;

  const startPt = strokePoints[0];
  const endPt = strokePoints[strokePoints.length - 1];

  const dxScreen = endPt.x - startPt.x;
  const dyScreen = endPt.y - startPt.y;
  const strokeLenPx = Math.hypot(dxScreen, dyScreen);

  if (strokeLenPx < 22) return null;

  // Convert end point to NDC [-1..1]
  const endNdc = new THREE.Vector2(
    (endPt.x / canvasWidth) * 2 - 1,
    -(endPt.y / canvasHeight) * 2 + 1
  );

  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(endNdc, camera);

  // Intersect ground plane (y = 0) and goal plane (z = GOAL_Z)
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const goalPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -GOAL_Z);

  const groundHit = new THREE.Vector3();
  const goalHit = new THREE.Vector3();

  const hitGround = raycaster.ray.intersectPlane(groundPlane, groundHit);
  const hitGoal = raycaster.ray.intersectPlane(goalPlane, goalHit);

  // Determine whether the user is aiming at the goal or across the pitch
  let targetPos = new THREE.Vector3();
  let isGoalAim = false;

  // Also factor vertical drag upward into shot elevation when aiming toward the goal
  const upwardDrag = Math.max(0, startPt.y - endPt.y);

  if (hitGoal && goalHit.z <= GOAL_Z + 0.1 && goalHit.x >= -GOAL_HALF_W * 2.2 && goalHit.x <= GOAL_HALF_W * 2.2 && goalHit.y >= 0 && goalHit.y <= GOAL_HEIGHT * 2.1) {
    // User raycasted directly into the goal region
    targetPos.copy(goalHit);
    targetPos.x = THREE.MathUtils.clamp(targetPos.x, -GOAL_HALF_W * 1.45, GOAL_HALF_W * 1.45);
    targetPos.y = THREE.MathUtils.clamp(targetPos.y, 0.35, GOAL_HEIGHT * 1.45);
    targetPos.z = GOAL_Z - 0.6; // carry across the goal line
    isGoalAim = true;
  } else if (hitGround && groundHit.z < GOAL_Z + 1.5) {
    // Ray hit behind or at the goal line -> project onto goal plane with elevation based on drag
    if (hitGoal) {
      targetPos.copy(goalHit);
    } else {
      targetPos.set(groundHit.x, 1.1, GOAL_Z - 0.6);
    }
    targetPos.x = THREE.MathUtils.clamp(targetPos.x, -GOAL_HALF_W * 1.5, GOAL_HALF_W * 1.5);
    const dragElev = THREE.MathUtils.clamp((upwardDrag / canvasHeight) * 4.2, 0.35, GOAL_HEIGHT * 1.3);
    targetPos.y = THREE.MathUtils.clamp(Math.max(targetPos.y, dragElev), 0.35, GOAL_HEIGHT * 1.4);
    targetPos.z = GOAL_Z - 0.6;
    isGoalAim = true;
  } else if (hitGround) {
    targetPos.copy(groundHit);
    targetPos.x = THREE.MathUtils.clamp(targetPos.x, -PITCH_HALF_W + 0.5, PITCH_HALF_W - 0.5);
    targetPos.z = THREE.MathUtils.clamp(targetPos.z, GOAL_Z + 0.5, PITCH_HALF_L - 1);
    targetPos.y = 0.24;
  } else {
    return null;
  }

  // Compute signed lateral deviation (Curve / Magnus spin!) from the 2D drawn stroke
  // Positive perpendicular means stroke bowed RIGHT of the start->end chord
  // Negative means stroke bowed LEFT
  let maxSignedDev = 0;
  const chordLen = strokeLenPx || 1;
  const ux = dxScreen / chordLen;
  const uy = dyScreen / chordLen;

  for (let i = 1; i < strokePoints.length - 1; i++) {
    const px = strokePoints[i].x - startPt.x;
    const py = strokePoints[i].y - startPt.y;
    // Perpendicular signed distance in screen space (right-hand normal: -uy, ux)
    const signedDist = px * -uy + py * ux;
    if (Math.abs(signedDist) > Math.abs(maxSignedDev)) {
      maxSignedDev = signedDist;
    }
  }

  // Convert screen-space bow into 3D lateral curve meters
  // Note: In screen space, bowing to the right corresponds to negative/positive depending on normal:
  // If chord goes straight UP (ux=0, uy=-1), normal (-uy, ux) = (1, 0) -> bowing right gives +signedDist -> +X in world!
  const curveRatio = THREE.MathUtils.clamp(maxSignedDev / (canvasWidth * 0.16), -1.35, 1.35);
  const dist3D = ballPos.distanceTo(targetPos);
  const curveAmount = curveRatio * Math.min(7.5, Math.max(2.6, dist3D * 0.32));

  // Check if aiming near a teammate (pass or through ball)
  let targetType: 'pass' | 'through' | 'goal' = isGoalAim ? 'goal' : 'pass';
  let targetActorId: string | undefined;

  if (!isGoalAim) {
    let bestTeammate: TeammateCandidate | null = null;
    let bestDist = Infinity;
    for (const tm of teammates) {
      const d = Math.hypot(targetPos.x - tm.position.x, targetPos.z - tm.position.z);
      if (d < bestDist) {
        bestDist = d;
        bestTeammate = tm;
      }
    }

    if (bestTeammate && bestDist < 4.4) {
      // Snap cleanly to teammate feet for crisp passing
      targetPos.x = bestTeammate.position.x;
      targetPos.z = bestTeammate.position.z;
      targetActorId = bestTeammate.id;
      targetType = 'pass';
    } else if (bestTeammate && bestDist < 10.5) {
      // Through ball into space for teammate to sprint onto!
      targetActorId = bestTeammate.id;
      targetType = 'through';
    } else if (Math.abs(targetPos.x) <= GOAL_HALF_W * 1.4 && targetPos.z < -29) {
      // Close to goal line -> treat as shot
      targetPos.z = GOAL_Z - 0.6;
      targetPos.y = THREE.MathUtils.clamp((upwardDrag / canvasHeight) * 3.5, 0.35, GOAL_HEIGHT * 1.2);
      targetType = 'goal';
      isGoalAim = true;
    }
  }

  // Compute lateral perpendicular vector on XZ plane from ballPos -> targetPos
  _tmpDir.subVectors(targetPos, ballPos);
  _tmpDir.y = 0;
  if (_tmpDir.lengthSq() < 0.01) {
    _tmpDir.set(0, 0, -1);
  } else {
    _tmpDir.normalize();
  }
  // Right-hand perpendicular on XZ plane: (-dir.z, 0, dir.x) -> for (0,0,-1), perp is (1,0,0) (+X right!)
  const perpX = -_tmpDir.z;
  const perpZ = _tmpDir.x;

  const midX = (ballPos.x + targetPos.x) * 0.5;
  const midZ = (ballPos.z + targetPos.z) * 0.5;

  // Height arc: lofted crosses when curving strongly or long passes; crisp curve for shots
  const isLongPass = !isGoalAim && dist3D > 11;
  const isHighCross = !isGoalAim && (dist3D > 13.5 || (Math.abs(curveAmount) > 1.8 && dist3D > 8));
  const arcHeight = isGoalAim
    ? Math.max(targetPos.y + 0.45, 0.75 + Math.min(1.8, dist3D * 0.06))
    : isHighCross
      ? Math.min(4.8, 1.4 + dist3D * 0.14)
      : Math.min(1.6, 0.35 + dist3D * 0.05);

  const p0 = ballPos.clone();
  p0.y = Math.max(0.24, p0.y);

  // Bezier control point offset by 2x curveAmount at midpoint (since at t=0.5, Bezier is 0.5*p1 + 0.25*p0 + 0.25*p2)
  const p1 = new THREE.Vector3(
    midX + perpX * curveAmount * 2.0,
    arcHeight * 2.0 - 0.5 * (p0.y + targetPos.y),
    midZ + perpZ * curveAmount * 2.0
  );

  // Duration tuned for crisp, dramatic football pace
  const speed = isGoalAim ? 25.5 : isLongPass ? 16.5 : 14.5;
  const duration = THREE.MathUtils.clamp(dist3D / speed, 0.38, 1.45);

  // Unused tmp guard
  void _tmpV;

  return {
    p0,
    p1,
    p2: targetPos,
    duration,
    curveAmount,
    arcHeight,
    targetType,
    targetActorId,
    isShot: isGoalAim,
    isHighCross,
  };
}
