import * as CANNON from 'cannon-es';
import {
  BallState,
  GameMode,
  PredictionResult,
  ShotInput,
  TableDimensions,
  TurnResolutionInput,
} from './types';

// Standard 9-foot Championship Pool dimensions (meters, centered at 0,0)
export const POOL_TABLE_DIMS: TableDimensions = {
  width: 1.27, // X in [-0.635, +0.635]
  length: 2.54, // Z in [-1.27, +1.27]
  ballRadius: 0.028575, // 2.25 in diameter
  cornerPocketRadius: 0.062,
  sidePocketRadius: 0.066,
  cushionRestitution: 0.84,
  ballRestitution: 0.96,
  slidingFriction: 0.21,
  rollingFriction: 0.016,
  spinDecay: 0.985,
};

// Snooker table slightly larger scale in same visual footprint for crisp gameplay
export const SNOOKER_TABLE_DIMS: TableDimensions = {
  width: 1.38,
  length: 2.76,
  ballRadius: 0.0262,
  cornerPocketRadius: 0.052,
  sidePocketRadius: 0.056,
  cushionRestitution: 0.85,
  ballRestitution: 0.965,
  slidingFriction: 0.18,
  rollingFriction: 0.013,
  spinDecay: 0.988,
};

export function getTableDims(mode: GameMode): TableDimensions {
  return mode === 'snooker' ? SNOOKER_TABLE_DIMS : POOL_TABLE_DIMS;
}

export interface PocketSpec {
  index: number;
  x: number;
  z: number;
  radius: number;
  isSide: boolean;
}

export function getPockets(dims: TableDimensions): PocketSpec[] {
  const hw = dims.width / 2;
  const hl = dims.length / 2;
  const cornerInset = dims.ballRadius * 0.45;
  const sideInset = dims.ballRadius * 0.65;
  return [
    { index: 0, x: -hw + cornerInset, z: -hl + cornerInset, radius: dims.cornerPocketRadius, isSide: false },
    { index: 1, x: hw - cornerInset, z: -hl + cornerInset, radius: dims.cornerPocketRadius, isSide: false },
    { index: 2, x: -hw - sideInset, z: 0, radius: dims.sidePocketRadius, isSide: true },
    { index: 3, x: hw + sideInset, z: 0, radius: dims.sidePocketRadius, isSide: true },
    { index: 4, x: -hw + cornerInset, z: hl - cornerInset, radius: dims.cornerPocketRadius, isSide: false },
    { index: 5, x: hw - cornerInset, z: hl - cornerInset, radius: dims.cornerPocketRadius, isSide: false },
  ];
}

// Pool ball palette (Classic & Pro TV)
const CLASSIC_COLORS: Record<number, string> = {
  0: '#f7f5ef',
  1: '#f4b400',
  2: '#1554c0',
  3: '#d9281f',
  4: '#5e239d',
  5: '#ef6c00',
  6: '#137333',
  7: '#8b261d',
  8: '#14161a',
  9: '#f4b400',
  10: '#1554c0',
  11: '#d9281f',
  12: '#5e239d',
  13: '#ef6c00',
  14: '#137333',
  15: '#8b261d',
};

const PROTV_COLORS: Record<number, string> = {
  ...CLASSIC_COLORS,
  4: '#e11d74',
  7: '#0891b2',
  12: '#e11d74',
  15: '#0891b2',
};

function makeBall(
  id: number,
  number: number,
  kind: BallState['kind'],
  color: string,
  x: number,
  z: number,
  value: number,
  name: string,
): BallState {
  return {
    id,
    number,
    kind,
    color,
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    wx: 0,
    wy: 0,
    wz: 0,
    qx: 0,
    qy: 0,
    qz: 0,
    qw: 1,
    pocketed: false,
    pocketIndex: -1,
    value,
    name,
  };
}

export function createInitialRack(mode: GameMode, ballSetId = 'balls_classic'): BallState[] {
  const dims = getTableDims(mode);
  const r = dims.ballRadius;
  const palette = ballSetId === 'balls_protv' ? PROTV_COLORS : CLASSIC_COLORS;
  const balls: BallState[] = [];

  // Head string (cue ball) at +length/4 (closer to player camera at +Z)
  const cueZ = dims.length * 0.25;
  balls.push(makeBall(0, 0, 'cue', palette[0], 0, cueZ, 0, 'Cue Ball'));

  const footZ = -dims.length * 0.25; // Foot spot at -Z

  if (mode === '8ball' || mode === 'practice') {
    // Authentic 8-ball triangle: 1 at apex, 8 in center (row 3 middle), corners solid+stripe
    const order = [
      1,
      2, 9,
      3, 8, 10,
      11, 4, 14, 5,
      6, 12, 15, 7, 13,
    ];
    const rowSpacing = r * Math.sqrt(3) * 1.015;
    const colSpacing = r * 2.02;
    let idx = 0;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        const num = order[idx++];
        const bx = (col - row / 2) * colSpacing;
        const bz = footZ - row * rowSpacing;
        const kind: BallState['kind'] =
          num === 8 ? 'eight' : num < 8 ? 'solid' : 'stripe';
        balls.push(makeBall(num, num, kind, palette[num], bx, bz, num, `Ball ${num}`));
      }
    }
  } else if (mode === '9ball') {
    // 9-ball diamond rack: 1 at apex, 9 at center, 2 at back
    const order = [1, 2, 3, 4, 9, 5, 6, 7, 8];
    const rowOffsets = [
      [0],
      [-0.5, 0.5],
      [-1, 0, 1],
      [-0.5, 0.5],
      [0],
    ];
    const rowSpacing = r * Math.sqrt(3) * 1.015;
    const colSpacing = r * 2.02;
    let idx = 0;
    for (let row = 0; row < rowOffsets.length; row++) {
      for (const offset of rowOffsets[row]) {
        const num = order[idx++];
        const bx = offset * colSpacing;
        const bz = footZ - row * rowSpacing;
        const kind: BallState['kind'] = num === 9 ? 'nine' : 'solid';
        balls.push(makeBall(num, num, kind, palette[num], bx, bz, num, `Ball ${num}`));
      }
    }
  } else if (mode === 'snooker') {
    // Baulk colors: Yellow (+X right? standard: Yellow left, Brown center, Green right looking up table toward -Z)
    const baulkZ = dims.length * 0.25;
    const dRadius = dims.width * 0.16;
    balls[0].x = -dRadius * 0.35;
    balls[0].z = baulkZ + dRadius * 0.4;

    // 15 reds in triangle behind pink
    const pinkZ = -dims.length * 0.25;
    const apexZ = pinkZ - r * 2.4;
    const rowSpacing = r * Math.sqrt(3) * 1.02;
    const colSpacing = r * 2.02;
    let id = 1;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col <= row; col++) {
        const bx = (col - row / 2) * colSpacing;
        const bz = apexZ - row * rowSpacing;
        balls.push(makeBall(id, 1, 'snooker_red', '#c61c22', bx, bz, 1, 'Red'));
        id++;
      }
    }

    // 6 color balls: Yellow(2), Green(3), Brown(4), Blue(5), Pink(6), Black(7)
    const colors: Array<{ id: number; val: number; color: string; x: number; z: number; name: string }> = [
      { id: 16, val: 2, color: '#eab308', x: dRadius, z: baulkZ, name: 'Yellow' },
      { id: 17, val: 3, color: '#16a34a', x: -dRadius, z: baulkZ, name: 'Green' },
      { id: 18, val: 4, color: '#78350f', x: 0, z: baulkZ, name: 'Brown' },
      { id: 19, val: 5, color: '#2563eb', x: 0, z: 0, name: 'Blue' },
      { id: 20, val: 6, color: '#ec4899', x: 0, z: pinkZ, name: 'Pink' },
      { id: 21, val: 7, color: '#14161a', x: 0, z: -dims.length * 0.41, name: 'Black' },
    ];
    for (const c of colors) {
      balls.push(makeBall(c.id, c.val, 'snooker_color', c.color, c.x, c.z, c.val, c.name));
    }
  }

  return balls;
}

/**
 * Cannon-es 3D pocket-drop simulation world for realistic ball drop gravity
 * and vertical pocket-well bounce once a ball enters a pocket opening.
 */
export class PocketDropPhysics {
  private world: CANNON.World;
  private bodies = new Map<number, { body: CANNON.Body; pocketX: number; pocketZ: number; pocketR: number; elapsed: number }>();
  private dims: TableDimensions;

  constructor(dims: TableDimensions) {
    this.dims = dims;
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -6.5, 0),
    });
    // Floor of pocket leather cup below table slate
    const floorBody = new CANNON.Body({
      mass: 0,
      shape: new CANNON.Plane(),
      position: new CANNON.Vec3(0, -0.125, 0),
    });
    floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(floorBody);
  }

  public addDroppingBall(ball: BallState, pocket?: PocketSpec) {
    if (this.bodies.has(ball.id)) return;
    const px = pocket?.x ?? ball.x;
    const pz = pocket?.z ?? ball.z;
    const pr = pocket?.radius ?? this.dims.cornerPocketRadius;
    const body = new CANNON.Body({
      mass: 0.17,
      shape: new CANNON.Sphere(this.dims.ballRadius),
      position: new CANNON.Vec3(ball.x, Math.min(ball.y, -0.002), ball.z),
      velocity: new CANNON.Vec3(ball.vx * 0.18, -0.22, ball.vz * 0.18),
      linearDamping: 0.42,
    });
    this.world.addBody(body);
    this.bodies.set(ball.id, { body, pocketX: px, pocketZ: pz, pocketR: pr, elapsed: 0 });
  }

  public step(dt: number, balls: BallState[]) {
    if (this.bodies.size === 0) return;
    this.world.step(1 / 120, dt, 3);
    for (const ball of balls) {
      const entry = this.bodies.get(ball.id);
      if (entry) {
        entry.elapsed += dt;
        const { body, pocketX, pocketZ, pocketR } = entry;
        // Gently funnel and contain ball inside the pocket well cylinder so it never clips outward
        const dx = body.position.x - pocketX;
        const dz = body.position.z - pocketZ;
        const dist = Math.hypot(dx, dz);
        const maxOffset = Math.max(0.004, pocketR * 0.35 - this.dims.ballRadius * 0.25);
        body.position.x = pocketX + (body.position.x - pocketX) * Math.max(0, 1 - dt * 9);
        body.position.z = pocketZ + (body.position.z - pocketZ) * Math.max(0, 1 - dt * 9);
        if (dist > maxOffset && dist > 1e-5) {
          body.position.x = pocketX + (dx / dist) * maxOffset;
          body.position.z = pocketZ + (dz / dist) * maxOffset;
        }
        ball.x = body.position.x;
        ball.y = body.position.y;
        ball.z = body.position.z;
      }
    }
  }

  public reset(dims: TableDimensions) {
    this.dims = dims;
    for (const entry of this.bodies.values()) {
      this.world.removeBody(entry.body);
    }
    this.bodies.clear();
  }
}

export interface PhysicsStepEvents {
  ballCollisions: Array<{ a: number; b: number; speed: number; x: number; z: number }>;
  cushionHits: Array<{ ballId: number; speed: number; x: number; z: number }>;
  pocketed: Array<{ ballId: number; pocketIndex: number; speed: number; x: number; z: number }>;
  allStopped: boolean;
}

/**
 * Apply an authentic billiard cue-tip strike to the cue ball.
 * Models velocity impulse, follow/draw topspin/backspin (wx/wz),
 * sidespin/english (wy), and subtle cue-tip squirt.
 */
export function applyCueStrike(cueBall: BallState, shot: ShotInput, dims: TableDimensions) {
  const clampedPower = Math.max(0.05, Math.min(1, shot.power));
  // Max break speed ~ 7.6 m/s; soft touch ~ 0.65 m/s
  const speed = 0.55 + Math.pow(clampedPower, 1.35) * 7.15;

  // Subtle cue squirt when applying heavy sidespin at high speed
  const squirtAngle = -shot.spin.x * 0.018 * clampedPower;
  const effectiveAngle = shot.angle + squirtAngle;
  const dirX = Math.cos(effectiveAngle);
  const dirZ = Math.sin(effectiveAngle);

  cueBall.vx = dirX * speed;
  cueBall.vy = 0;
  cueBall.vz = dirZ * speed;

  // Pure rolling angular speed around horizontal axis perpendicular to motion:
  // v = w x R => for motion (+dirX, 0, +dirZ), pure forward roll has:
  // wx = dirZ * (v / R), wz = -dirX * (v / R)
  const r = dims.ballRadius;
  const naturalRoll = speed / r;

  // spin.y in [-1, 1]: +1 = topspin (follow, ~2.2x natural roll), 0 = center stun, -1 = heavy draw (-2.1x roll)
  const spinFactor = shot.spin.y * 2.15;
  const forwardSpinMag = naturalRoll * (0.35 + spinFactor);

  cueBall.wx = dirZ * forwardSpinMag;
  cueBall.wz = -dirX * forwardSpinMag;

  // Sidespin (english) around Y axis
  cueBall.wy = -shot.spin.x * (speed / r) * 1.45;
}

function integrateBallOrientation(ball: BallState, dt: number) {
  const wx = ball.wx;
  const wy = ball.wy;
  const wz = ball.wz;
  const wMag = Math.hypot(wx, wy, wz);
  if (wMag < 1e-5) return;

  const halfAngle = 0.5 * wMag * dt;
  const s = Math.sin(halfAngle) / wMag;
  const dqX = wx * s;
  const dqY = wy * s;
  const dqZ = wz * s;
  const dqW = Math.cos(halfAngle);

  // q' = dq * q
  const nx = dqW * ball.qx + dqX * ball.qw + dqY * ball.qz - dqZ * ball.qy;
  const ny = dqW * ball.qy - dqX * ball.qz + dqY * ball.qw + dqZ * ball.qx;
  const nz = dqW * ball.qz + dqX * ball.qy - dqY * ball.qx + dqZ * ball.qw;
  const nw = dqW * ball.qw - dqX * ball.qx - dqY * ball.qy - dqZ * ball.qz;

  const len = Math.hypot(nx, ny, nz, nw) || 1;
  ball.qx = nx / len;
  ball.qy = ny / len;
  ball.qz = nz / len;
  ball.qw = nw / len;
}

function isNearPocketMouth(x: number, z: number, pockets: PocketSpec[]): PocketSpec | null {
  for (const p of pockets) {
    const dx = x - p.x;
    const dz = z - p.z;
    if (dx * dx + dz * dz < p.radius * p.radius) {
      return p;
    }
  }
  return null;
}

/**
 * High-precision sub-stepped 3D billiard physics solver (240 Hz internal step).
 * Handles sliding->rolling cloth friction, follow/draw spin coupling,
 * elastic ball-ball collisions, spin-coupled cushion rebounds, and pocket capture.
 */
export function stepBilliardPhysics(
  balls: BallState[],
  dims: TableDimensions,
  dt: number,
  turnTracker?: TurnResolutionInput,
  pocketDrop?: PocketDropPhysics,
): PhysicsStepEvents {
  const events: PhysicsStepEvents = {
    ballCollisions: [],
    cushionHits: [],
    pocketed: [],
    allStopped: true,
  };

  const clampedDt = Math.min(dt, 0.05);
  const subSteps = Math.max(4, Math.ceil(clampedDt * 240));
  const subDt = clampedDt / subSteps;
  const pockets = getPockets(dims);
  const r = dims.ballRadius;
  const minDist = r * 2;
  const minDistSq = minDist * minDist;
  const halfW = dims.width / 2 - r;
  const halfL = dims.length / 2 - r;
  const g = 9.81;

  for (let step = 0; step < subSteps; step++) {
    // 1. Cloth friction & spin-velocity coupling
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.pocketed) continue;

      // Contact patch velocity relative to cloth:
      // v_contact = v + w x (0, -r, 0) = (vx + wz * r, 0, vz - wx * r)
      const relVx = b.vx + b.wz * r;
      const relVz = b.vz - b.wx * r;
      const relSpeed = Math.hypot(relVx, relVz);

      if (relSpeed > 0.015) {
        // Sliding phase: strong cloth friction aligns linear velocity and roll spin
        const accel = dims.slidingFriction * g;
        const dvMax = accel * subDt;
        const ux = relVx / relSpeed;
        const uz = relVz / relSpeed;

        const dv = Math.min(dvMax, relSpeed * 0.35);
        b.vx -= ux * dv;
        b.vz -= uz * dv;

        // Spin torque from cloth friction: tau = (0,-r,0) x F
        const dw = (2.5 * dv) / r;
        b.wx += uz * dw;
        b.wz -= ux * dw;
      } else {
        // Pure rolling phase
        const speed = Math.hypot(b.vx, b.vz);
        if (speed > 0.0001) {
          const decel = dims.rollingFriction * g * subDt;
          const nextSpeed = Math.max(0, speed - decel);
          const scale = nextSpeed / speed;
          b.vx *= scale;
          b.vz *= scale;
          b.wx = b.vz / r;
          b.wz = -b.vx / r;
        }
      }

      // Sidespin (english) air/cloth drag decay
      b.wy *= Math.pow(dims.spinDecay, subDt * 60);

      // Clean stop threshold
      if (Math.hypot(b.vx, b.vz) < 0.012 && Math.hypot(b.wx, b.wz) < 0.4) {
        b.vx = 0;
        b.vz = 0;
        b.wx = 0;
        b.wy = 0;
        b.wz = 0;
      }

      // Integrate position
      b.x += b.vx * subDt;
      b.z += b.vz * subDt;
      integrateBallOrientation(b, subDt);

      // 2. Pocket funneling & capture check
      let capturedPocket: PocketSpec | null = isNearPocketMouth(b.x, b.z, pockets);
      if (!capturedPocket) {
        // Gentle mouth funneling when ball enters outer pocket jaw throat
        for (const p of pockets) {
          const dx = p.x - b.x;
          const dz = p.z - b.z;
          const dist = Math.hypot(dx, dz);
          const mouthOuter = p.radius * 1.42;
          if (dist < mouthOuter && dist > 1e-5) {
            const nx = dx / dist;
            const nz = dz / dist;
            const approachSpeed = b.vx * nx + b.vz * nz;
            // Funnel into pocket when moving toward pocket or well past rail line
            const pastRail =
              Math.abs(b.x) > halfW - r * 0.15 || Math.abs(b.z) > halfL - r * 0.15;
            if (approachSpeed > 0.04 || pastRail) {
              const pull = (1 - dist / mouthOuter) * 5.2 * subDt;
              b.vx += nx * pull;
              b.vz += nz * pull;
            }
            if (dist < p.radius * 1.08) {
              capturedPocket = p;
              break;
            }
          }
        }
      }

      if (capturedPocket) {
        const dropSpeed = Math.hypot(b.vx, b.vz);
        b.pocketed = true;
        b.pocketIndex = capturedPocket.index;
        b.y = -0.005;
        pocketDrop?.addDroppingBall(b, capturedPocket);
        events.pocketed.push({
          ballId: b.id,
          pocketIndex: capturedPocket.index,
          speed: dropSpeed,
          x: capturedPocket.x,
          z: capturedPocket.z,
        });
        if (turnTracker) {
          if (b.id === 0) turnTracker.cuePocketed = true;
          else if (!turnTracker.pocketedBallIds.includes(b.id)) {
            turnTracker.pocketedBallIds.push(b.id);
          }
        }
        continue;
      }

      // 3. Cushion collisions (wider pocket mouth corridors so angled shots enter freely)
      let hitCushion = false;
      let hitSpeed = 0;

      // Side pocket opening gap along X rails around z = 0
      const inSideGap = Math.abs(b.z) < dims.sidePocketRadius * 1.12;
      // Corner pocket opening gap along rails
      const inCornerGapX = Math.abs(b.z) > dims.length / 2 - dims.cornerPocketRadius * 1.38;
      const inCornerGapZ = Math.abs(b.x) > dims.width / 2 - dims.cornerPocketRadius * 1.38;

      if (b.x < -halfW && !inSideGap && !inCornerGapX) {
        b.x = -halfW;
        hitSpeed = Math.abs(b.vx);
        b.vx = Math.abs(b.vx) * dims.cushionRestitution;
        b.vz += b.wy * r * 0.22;
        b.wy *= 0.65;
        hitCushion = true;
      } else if (b.x > halfW && !inSideGap && !inCornerGapX) {
        b.x = halfW;
        hitSpeed = Math.abs(b.vx);
        b.vx = -Math.abs(b.vx) * dims.cushionRestitution;
        b.vz -= b.wy * r * 0.22;
        b.wy *= 0.65;
        hitCushion = true;
      }

      if (b.z < -halfL && !inCornerGapZ) {
        b.z = -halfL;
        hitSpeed = Math.max(hitSpeed, Math.abs(b.vz));
        b.vz = Math.abs(b.vz) * dims.cushionRestitution;
        b.vx -= b.wy * r * 0.22;
        b.wy *= 0.65;
        hitCushion = true;
      } else if (b.z > halfL && !inCornerGapZ) {
        b.z = halfL;
        hitSpeed = Math.max(hitSpeed, Math.abs(b.vz));
        b.vz = -Math.abs(b.vz) * dims.cushionRestitution;
        b.vx += b.wy * r * 0.22;
        b.wy *= 0.65;
        hitCushion = true;
      }

      // Outer pocket-well backstop boundary (prevents balls passing through cushion gaps from escaping table bounds)
      const outerMaxX = dims.width / 2 + r * 0.85;
      const outerMaxZ = dims.length / 2 + r * 0.85;
      if (Math.abs(b.x) > outerMaxX || Math.abs(b.z) > outerMaxZ) {
        // Snap into nearest pocket if past rail inside mouth corridor
        let nearest = pockets[0];
        let bestD = Infinity;
        for (const p of pockets) {
          const d = Math.hypot(b.x - p.x, b.z - p.z);
          if (d < bestD) {
            bestD = d;
            nearest = p;
          }
        }
        if (bestD < nearest.radius * 1.65) {
          b.pocketed = true;
          b.pocketIndex = nearest.index;
          b.y = -0.005;
          pocketDrop?.addDroppingBall(b, nearest);
          events.pocketed.push({
            ballId: b.id,
            pocketIndex: nearest.index,
            speed: Math.hypot(b.vx, b.vz),
            x: nearest.x,
            z: nearest.z,
          });
          if (turnTracker) {
            if (b.id === 0) turnTracker.cuePocketed = true;
            else if (!turnTracker.pocketedBallIds.includes(b.id)) {
              turnTracker.pocketedBallIds.push(b.id);
            }
          }
          continue;
        }
        b.x = Math.max(-outerMaxX, Math.min(outerMaxX, b.x));
        b.z = Math.max(-outerMaxZ, Math.min(outerMaxZ, b.z));
      }

      if (hitCushion && hitSpeed > 0.05) {
        if (turnTracker && turnTracker.firstHitBallId !== null) {
          turnTracker.railContactsAfterHit += 1;
        }
        if (step === 0 || hitSpeed > 0.3) {
          events.cushionHits.push({ ballId: b.id, speed: hitSpeed, x: b.x, z: b.z });
        }
      }
    }

    // 4. Elastic ball-to-ball collisions
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.pocketed) continue;

      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.pocketed) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minDistSq || distSq < 1e-12) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;

        // Positional overlap correction
        const overlap = minDist - dist;
        a.x -= nx * overlap * 0.5;
        a.z -= nz * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.z += nz * overlap * 0.5;

        // Relative velocity along normal
        const rvx = a.vx - b.vx;
        const rvz = a.vz - b.vz;
        const velAlongNormal = rvx * nx + rvz * nz;

        if (velAlongNormal > 0) {
          const impulse = ((1 + dims.ballRestitution) * velAlongNormal) * 0.5;
          a.vx -= impulse * nx;
          a.vz -= impulse * nz;
          b.vx += impulse * nx;
          b.vz += impulse * nz;

          // Subtle collision-induced throw from tangential friction + sidespin
          const tx = -nz;
          const tz = nx;
          const relTangent = rvx * tx + rvz * tz;
          const throwImpulse = relTangent * 0.025 + (a.wy - b.wy) * r * 0.015;
          a.vx -= throwImpulse * tx;
          a.vz -= throwImpulse * tz;
          b.vx += throwImpulse * tx;
          b.vz += throwImpulse * tz;

          if (turnTracker && turnTracker.firstHitBallId === null) {
            if (a.id === 0) turnTracker.firstHitBallId = b.id;
            else if (b.id === 0) turnTracker.firstHitBallId = a.id;
          }

          if (velAlongNormal > 0.06) {
            events.ballCollisions.push({
              a: a.id,
              b: b.id,
              speed: velAlongNormal,
              x: (a.x + b.x) * 0.5,
              z: (a.z + b.z) * 0.5,
            });
          }
        }
      }
    }
  }

  // Step 3D pocket drops
  pocketDrop?.step(clampedDt, balls);

  // Check if all non-pocketed balls are stationary
  events.allStopped = balls.every(
    (b) => b.pocketed || (Math.hypot(b.vx, b.vz) < 0.005 && Math.hypot(b.wx, b.wz) < 0.2),
  );

  return events;
}

/**
 * Predicts exact ghost-ball contact position, target ball trajectory,
 * and cue-ball deflection tangent for the pro aiming HUD.
 */
export function predictShotTrajectory(
  balls: BallState[],
  angle: number,
  dims: TableDimensions,
  isTargetLegal: (ball: BallState) => boolean = () => true,
): PredictionResult {
  const cue = balls.find((b) => b.id === 0);
  if (!cue || cue.pocketed) {
    return {
      cueEndX: 0,
      cueEndZ: 0,
      hitType: 'none',
      hitBallId: null,
      targetBallX: null,
      targetBallZ: null,
      targetDirX: 0,
      targetDirZ: 0,
      cueDeflectX: 0,
      cueDeflectZ: 0,
      isLegalTarget: true,
    };
  }

  const dx = Math.cos(angle);
  const dz = Math.sin(angle);
  const r = dims.ballRadius;
  const hitDist = 2 * r;
  const hitDistSq = hitDist * hitDist;

  let bestT = Infinity;
  let hitBall: BallState | null = null;

  for (const ball of balls) {
    if (ball.id === 0 || ball.pocketed) continue;
    const ocX = ball.x - cue.x;
    const ocZ = ball.z - cue.z;
    const proj = ocX * dx + ocZ * dz;
    if (proj <= 0) continue;

    const perpSq = ocX * ocX + ocZ * ocZ - proj * proj;
    if (perpSq >= hitDistSq) continue;

    const thc = Math.sqrt(hitDistSq - perpSq);
    const t = proj - thc;
    if (t > 0 && t < bestT) {
      bestT = t;
      hitBall = ball;
    }
  }

  // Cushion ray intersections
  const halfW = dims.width / 2 - r;
  const halfL = dims.length / 2 - r;
  let wallT = Infinity;
  let wallHitX = dx;
  let wallHitZ = dz;

  if (dx > 1e-6) {
    const t = (halfW - cue.x) / dx;
    if (t > 0 && t < wallT) {
      wallT = t;
      wallHitX = -dx;
      wallHitZ = dz;
    }
  } else if (dx < -1e-6) {
    const t = (-halfW - cue.x) / dx;
    if (t > 0 && t < wallT) {
      wallT = t;
      wallHitX = -dx;
      wallHitZ = dz;
    }
  }
  if (dz > 1e-6) {
    const t = (halfL - cue.z) / dz;
    if (t > 0 && t < wallT) {
      wallT = t;
      wallHitX = dx;
      wallHitZ = -dz;
    }
  } else if (dz < -1e-6) {
    const t = (-halfL - cue.z) / dz;
    if (t > 0 && t < wallT) {
      wallT = t;
      wallHitX = dx;
      wallHitZ = -dz;
    }
  }

  if (hitBall && bestT < wallT) {
    const cueEndX = cue.x + dx * bestT;
    const cueEndZ = cue.z + dz * bestT;
    const tDirX = hitBall.x - cueEndX;
    const tDirZ = hitBall.z - cueEndZ;
    const tLen = Math.hypot(tDirX, tDirZ) || 1;
    const nx = tDirX / tLen;
    const nz = tDirZ / tLen;

    // 90-degree tangent deflection direction of cue ball
    const dot = dx * nx + dz * nz;
    let cDefX = dx - dot * nx;
    let cDefZ = dz - dot * nz;
    const cLen = Math.hypot(cDefX, cDefZ);
    if (cLen > 1e-4) {
      cDefX /= cLen;
      cDefZ /= cLen;
    }

    return {
      cueEndX,
      cueEndZ,
      hitType: 'ball',
      hitBallId: hitBall.id,
      targetBallX: hitBall.x,
      targetBallZ: hitBall.z,
      targetDirX: nx,
      targetDirZ: nz,
      cueDeflectX: cDefX,
      cueDeflectZ: cDefZ,
      isLegalTarget: isTargetLegal(hitBall),
    };
  }

  const endT = Number.isFinite(wallT) ? wallT : 1.5;
  return {
    cueEndX: cue.x + dx * endT,
    cueEndZ: cue.z + dz * endT,
    hitType: 'cushion',
    hitBallId: null,
    targetBallX: null,
    targetBallZ: null,
    targetDirX: 0,
    targetDirZ: 0,
    cueDeflectX: wallHitX,
    cueDeflectZ: wallHitZ,
    isLegalTarget: true,
  };
}

export function isValidCueBallPlacement(
  x: number,
  z: number,
  balls: BallState[],
  dims: TableDimensions,
  inKitchenOnly: boolean,
): boolean {
  const r = dims.ballRadius;
  const maxX = dims.width / 2 - r - 0.005;
  const maxZ = dims.length / 2 - r - 0.005;
  if (Math.abs(x) > maxX || Math.abs(z) > maxZ) return false;
  if (inKitchenOnly && z < dims.length * 0.25) return false;

  const minDistSq = (r * 2.04) ** 2;
  for (const b of balls) {
    if (b.id === 0 || b.pocketed) continue;
    const dx = b.x - x;
    const dz = b.z - z;
    if (dx * dx + dz * dz < minDistSq) return false;
  }
  return true;
}
