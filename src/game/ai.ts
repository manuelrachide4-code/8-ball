import {
  AIDifficulty,
  BallState,
  MatchRulesState,
  ShotInput,
  TableDimensions,
} from './types';
import { getPockets, isValidCueBallPlacement } from './physics';
import { getLegalTargetChecker } from './rules';

function isLineClear(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  balls: BallState[],
  ignoreIds: number[],
  radius: number,
): boolean {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) return true;
  const len = Math.sqrt(lenSq);
  const ux = dx / len;
  const uz = dz / len;
  const clearanceSq = (radius * 2.02) ** 2;

  for (const b of balls) {
    if (b.pocketed || ignoreIds.includes(b.id)) continue;
    const px = b.x - x1;
    const pz = b.z - z1;
    const proj = px * ux + pz * uz;
    if (proj <= 0 || proj >= len) continue;
    const perpSq = px * px + pz * pz - proj * proj;
    if (perpSq < clearanceSq) return false;
  }
  return true;
}

export function chooseAICueBallPlacement(
  state: MatchRulesState,
  balls: BallState[],
  dims: TableDimensions,
): { x: number; z: number } {
  // Prefer placing behind an easy target ball lined up with a pocket
  const isLegal = getLegalTargetChecker(state, balls);
  const targets = balls.filter(isLegal);
  const pockets = getPockets(dims);
  const r = dims.ballRadius;

  for (const target of targets) {
    for (const pocket of pockets) {
      const toPocketX = pocket.x - target.x;
      const toPocketZ = pocket.z - target.z;
      const dist = Math.hypot(toPocketX, toPocketZ) || 1;
      const gx = target.x - (toPocketX / dist) * (r * 2);
      const gz = target.z - (toPocketZ / dist) * (r * 2);
      const placeX = gx - (toPocketX / dist) * 0.28;
      const placeZ = gz - (toPocketZ / dist) * 0.28;

      if (
        isValidCueBallPlacement(placeX, placeZ, balls, dims, state.inKitchenOnly) &&
        isLineClear(target.x, target.z, pocket.x, pocket.z, balls, [0, target.id], r)
      ) {
        return { x: placeX, z: placeZ };
      }
    }
  }

  // Fallback grid search
  const minZ = state.inKitchenOnly ? dims.length * 0.26 : -dims.length * 0.38;
  const maxZ = dims.length * 0.38;
  for (let z = minZ; z <= maxZ; z += 0.12) {
    for (let x = -dims.width * 0.35; x <= dims.width * 0.35; x += 0.12) {
      if (isValidCueBallPlacement(x, z, balls, dims, state.inKitchenOnly)) {
        return { x, z };
      }
    }
  }
  return { x: 0, z: dims.length * 0.25 };
}

interface CandidateShot {
  score: number;
  angle: number;
  power: number;
  spinX: number;
  spinY: number;
  isSafety: boolean;
}

/**
 * Computes an intelligent AI shot analyzing ball positions, collision angles,
 * line-of-sight obstructions, shot power, spin, and defensive safety fallbacks.
 */
export function computeAIShot(
  state: MatchRulesState,
  balls: BallState[],
  dims: TableDimensions,
  difficulty: AIDifficulty,
): ShotInput {
  const cue = balls.find((b) => b.id === 0);
  if (!cue) {
    return { angle: -Math.PI / 2, power: 0.7, spin: { x: 0, y: 0 } };
  }

  // Break shot
  if (state.breakShot) {
    const jitter = difficulty === 'easy' ? 0.12 : difficulty === 'medium' ? 0.05 : 0.015;
    return {
      angle: -Math.PI / 2 + (Math.random() - 0.5) * jitter,
      power: difficulty === 'hard' ? 0.94 : 0.85,
      spin: { x: 0, y: 0.25 },
    };
  }

  const isLegal = getLegalTargetChecker(state, balls);
  const targets = balls.filter(isLegal);
  const pockets = getPockets(dims);
  const r = dims.ballRadius;

  const candidates: CandidateShot[] = [];

  for (const target of targets) {
    for (const pocket of pockets) {
      const tpX = pocket.x - target.x;
      const tpZ = pocket.z - target.z;
      const tpDist = Math.hypot(tpX, tpZ);
      if (tpDist < 1e-4) continue;
      const ux = tpX / tpDist;
      const uz = tpZ / tpDist;

      // Ghost ball position behind target
      const ghostX = target.x - ux * (r * 2);
      const ghostZ = target.z - uz * (r * 2);

      const cgX = ghostX - cue.x;
      const cgZ = ghostZ - cue.z;
      const cgDist = Math.hypot(cgX, cgZ);
      if (cgDist < 1e-4) continue;
      const cx = cgX / cgDist;
      const cz = cgZ / cgDist;

      // Cut angle alignment (1 = straight shot, 0 = 90deg thin cut)
      const alignment = cx * ux + cz * uz;
      if (alignment < 0.22) continue;

      const cueToGhostClear = isLineClear(cue.x, cue.z, ghostX, ghostZ, balls, [0, target.id], r);
      const targetToPocketClear = isLineClear(target.x, target.z, pocket.x, pocket.z, balls, [0, target.id], r);
      if (!cueToGhostClear || !targetToPocketClear) continue;

      const totalDist = cgDist + tpDist;
      const score =
        alignment * 100 -
        totalDist * 18 +
        (pocket.isSide ? 5 : 8) +
        (state.mode === 'snooker' ? target.value * 3 : 0);

      // Required power based on distance and cut thinness
      const power = Math.min(0.88, Math.max(0.28, 0.24 + totalDist * 0.19 + (1 - alignment) * 0.28));
      // Subtle follow or draw based on alignment
      const spinY = alignment > 0.85 ? 0.2 : -0.15;

      candidates.push({
        score,
        angle: Math.atan2(cgZ, cgX),
        power,
        spinX: 0,
        spinY,
        isSafety: false,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  let chosen: CandidateShot | null = candidates[0] ?? null;

  // Defensive safety strategy on Medium / Hard if no strong pot exists
  if ((!chosen || (difficulty === 'hard' && chosen.score < 28)) && targets.length > 0) {
    const safeties: CandidateShot[] = [];
    for (const target of targets) {
      const dx = target.x - cue.x;
      const dz = target.z - cue.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (isLineClear(cue.x, cue.z, target.x, target.z, balls, [0, target.id], r)) {
        // Gentle safety tap or thin hit toward cushion
        safeties.push({
          score: 20 - dist * 5,
          angle: Math.atan2(dz, dx) + (difficulty === 'hard' ? 0.04 : 0),
          power: Math.min(0.45, 0.22 + dist * 0.14),
          spinX: 0,
          spinY: -0.35, // slight draw to park cue ball safely
          isSafety: true,
        });
      }
    }
    if (!chosen && safeties.length > 0) {
      safeties.sort((a, b) => b.score - a.score);
      chosen = safeties[0];
    } else if (chosen && difficulty === 'hard' && chosen.score < 22 && safeties.length > 0) {
      chosen = safeties[0];
    }
  }

  // Fallback desperation hit toward any target
  if (!chosen && targets.length > 0) {
    const t = targets[0];
    chosen = {
      score: 0,
      angle: Math.atan2(t.z - cue.z, t.x - cue.x),
      power: 0.55,
      spinX: 0,
      spinY: 0,
      isSafety: true,
    };
  }

  if (!chosen) {
    return { angle: -Math.PI / 2, power: 0.5, spin: { x: 0, y: 0 } };
  }

  // Human-like variance by difficulty
  const angleJitter =
    difficulty === 'easy' ? 0.075 : difficulty === 'medium' ? 0.028 : 0.006;
  const powerJitter =
    difficulty === 'easy' ? 0.14 : difficulty === 'medium' ? 0.06 : 0.02;

  return {
    angle: chosen.angle + (Math.random() - 0.5) * 2 * angleJitter,
    power: Math.max(0.15, Math.min(0.96, chosen.power + (Math.random() - 0.5) * 2 * powerJitter)),
    spin: {
      x: chosen.spinX,
      y: chosen.spinY,
    },
  };
}
