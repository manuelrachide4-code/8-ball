import {
  AIDifficulty,
  BallGroup,
  BallState,
  GameMode,
  MatchRulesState,
  OpponentType,
  TurnResolutionInput,
  TurnResolutionResult,
} from './types';
import { getTableDims } from './physics';

const SNOOKER_COLOR_ORDER = [16, 17, 18, 19, 20, 21]; // Yellow(2), Green(3), Brown(4), Blue(5), Pink(6), Black(7)

export function getSnookerSpotPosition(ballId: number, mode: GameMode = 'snooker'): { x: number; z: number } {
  const dims = getTableDims(mode);
  const baulkZ = dims.length * 0.25;
  const dRadius = dims.width * 0.16;
  const pinkZ = -dims.length * 0.25;
  switch (ballId) {
    case 16:
      return { x: dRadius, z: baulkZ };
    case 17:
      return { x: -dRadius, z: baulkZ };
    case 18:
      return { x: 0, z: baulkZ };
    case 19:
      return { x: 0, z: 0 };
    case 20:
      return { x: 0, z: pinkZ };
    case 21:
      return { x: 0, z: -dims.length * 0.41 };
    default:
      return { x: 0, z: 0 };
  }
}

export function createInitialMatchState(params: {
  mode: GameMode;
  opponentType: OpponentType;
  aiDifficulty: AIDifficulty;
  player1Name: string;
  player1Avatar: string;
  player1Elo: number;
  player2Name?: string;
  player2Avatar?: string;
  player2Elo?: number;
  isTournamentMatch?: boolean;
  tournamentRound?: number;
}): MatchRulesState {
  const p2Name =
    params.opponentType === 'ai'
      ? params.player2Name ??
        (params.aiDifficulty === 'easy'
          ? 'Leo Mercer (Easy AI)'
          : params.aiDifficulty === 'medium'
            ? 'Elena Vance (Pro AI)'
            : 'Viktor Kael (Master AI)')
      : params.opponentType === 'local'
        ? params.player2Name ?? 'Player Two'
        : params.player2Name ?? 'Online Rival';

  return {
    mode: params.mode,
    opponentType: params.opponentType,
    aiDifficulty: params.aiDifficulty,
    currentTurn: 0,
    players: [
      {
        id: 'p1',
        name: params.player1Name,
        avatarId: params.player1Avatar,
        isAI: false,
        score: 0,
        group: null,
        pottedBalls: [],
        elo: params.player1Elo,
      },
      {
        id: 'p2',
        name: p2Name,
        avatarId: params.player2Avatar ?? 'avatar_shark',
        isAI: params.opponentType === 'ai',
        score: 0,
        group: null,
        pottedBalls: [],
        elo: params.player2Elo ?? (params.aiDifficulty === 'hard' ? 1550 : params.aiDifficulty === 'medium' ? 1320 : 1080),
      },
    ],
    breakShot: true,
    tableOpen: true,
    ballInHand: params.mode !== 'snooker',
    inKitchenOnly: true,
    lowestTargetBall: 1,
    snookerPhase: 'red',
    snookerNextColorIndex: 0,
    snookerRedsRemaining: 15,
    foulMessage: null,
    statusMessage:
      params.mode === 'practice'
        ? 'Practice Mode — Free Table'
        : `${params.player1Name} to Break`,
    shotCount: 0,
    winnerIndex: null,
    winReason: null,
    turnTimerSeconds: 45,
    isTournamentMatch: params.isTournamentMatch,
    tournamentRound: params.tournamentRound,
  };
}

export function getLegalTargetChecker(state: MatchRulesState, balls: BallState[]): (ball: BallState) => boolean {
  if (state.mode === 'practice') {
    return (b) => b.id !== 0 && !b.pocketed;
  }

  if (state.mode === '9ball') {
    const lowest = getLowestBallOnTable(balls);
    return (b) => b.id === lowest;
  }

  if (state.mode === 'snooker') {
    if (state.snookerPhase === 'red') {
      return (b) => b.kind === 'snooker_red' && !b.pocketed;
    }
    if (state.snookerPhase === 'color') {
      return (b) => b.kind === 'snooker_color' && !b.pocketed;
    }
    const targetColorId = SNOOKER_COLOR_ORDER[state.snookerNextColorIndex] ?? 21;
    return (b) => b.id === targetColorId;
  }

  // 8-ball pool
  const currentPlayer = state.players[state.currentTurn];
  if (state.tableOpen || currentPlayer.group === null) {
    return (b) => b.id !== 0 && b.id !== 8 && !b.pocketed;
  }

  const remainingInGroup = balls.filter(
    (b) =>
      !b.pocketed &&
      ((currentPlayer.group === 'solids' && b.id >= 1 && b.id <= 7) ||
        (currentPlayer.group === 'stripes' && b.id >= 9 && b.id <= 15)),
  );

  if (remainingInGroup.length === 0) {
    return (b) => b.id === 8 && !b.pocketed;
  }

  return (b) =>
    !b.pocketed &&
    ((currentPlayer.group === 'solids' && b.id >= 1 && b.id <= 7) ||
      (currentPlayer.group === 'stripes' && b.id >= 9 && b.id <= 15));
}

export function getLowestBallOnTable(balls: BallState[]): number {
  let lowest = 99;
  for (const b of balls) {
    if (b.id > 0 && !b.pocketed && b.id < lowest) {
      lowest = b.id;
    }
  }
  return lowest === 99 ? 9 : lowest;
}

function cloneState(state: MatchRulesState): MatchRulesState {
  return {
    ...state,
    players: [
      { ...state.players[0], pottedBalls: [...state.players[0].pottedBalls] },
      { ...state.players[1], pottedBalls: [...state.players[1].pottedBalls] },
    ],
  };
}

export function resolveTurn(
  prevState: MatchRulesState,
  ballsAfterShot: BallState[],
  input: TurnResolutionInput,
): TurnResolutionResult {
  const next = cloneState(prevState);
  next.shotCount += 1;
  next.foulMessage = null;
  const activeIdx = prevState.currentTurn;
  const otherIdx: 0 | 1 = activeIdx === 0 ? 1 : 0;
  const activePlayer = next.players[activeIdx];
  const otherPlayer = next.players[otherIdx];
  const respotBallIds: number[] = [];

  if (prevState.mode === 'practice') {
    if (input.cuePocketed) {
      respotBallIds.push(0);
    }
    for (const pid of input.pocketedBallIds) {
      if (!activePlayer.pottedBalls.includes(pid)) {
        activePlayer.pottedBalls.push(pid);
      }
    }
    activePlayer.score += input.pocketedBallIds.length;
    next.breakShot = false;
    next.ballInHand = input.cuePocketed;
    next.inKitchenOnly = false;
    next.statusMessage = input.pocketedBallIds.length > 0
      ? `Nice shot! +${input.pocketedBallIds.length} potted`
      : 'Practice Mode — Aim & Shoot';
    return {
      nextState: next,
      respotBallIds,
      foul: false,
      foulReason: null,
      keepTurn: true,
      matchEnded: false,
    };
  }

  // ==================== 8-BALL POOL RULES ====================
  if (prevState.mode === '8ball') {
    const pocketed8 = input.pocketedBallIds.includes(8);
    const solidsPotted = input.pocketedBallIds.filter((id) => id >= 1 && id <= 7);
    const stripesPotted = input.pocketedBallIds.filter((id) => id >= 9 && id <= 15);

    let foul = false;
    let foulReason: string | null = null;

    if (input.cuePocketed) {
      foul = true;
      foulReason = 'Scratch — Cue ball pocketed';
      respotBallIds.push(0);
    } else if (input.firstHitBallId === null) {
      foul = true;
      foulReason = 'Foul — No ball contacted';
    } else if (!prevState.tableOpen && activePlayer.group !== null) {
      const remainingGroupBefore = ballsAfterShot.some((b) => {
        if (activePlayer.group === 'solids') {
          return b.id >= 1 && b.id <= 7 && (!b.pocketed || input.pocketedBallIds.includes(b.id));
        }
        return b.id >= 9 && b.id <= 15 && (!b.pocketed || input.pocketedBallIds.includes(b.id));
      });
      const hitId = input.firstHitBallId;
      const hitSolid = hitId >= 1 && hitId <= 7;
      const hitStripe = hitId >= 9 && hitId <= 15;
      if (remainingGroupBefore) {
        if (
          (activePlayer.group === 'solids' && !hitSolid) ||
          (activePlayer.group === 'stripes' && !hitStripe)
        ) {
          foul = true;
          foulReason = `Foul — Must strike ${activePlayer.group} first`;
        }
      } else if (hitId !== 8) {
        foul = true;
        foulReason = 'Foul — Must strike the 8-ball first';
      }
    } else if (prevState.tableOpen && input.firstHitBallId === 8 && !prevState.breakShot) {
      foul = true;
      foulReason = 'Foul — Cannot strike 8-ball first on open table';
    }

    // No rail after contact foul (unless a ball was pocketed)
    if (!foul && input.pocketedBallIds.length === 0 && input.railContactsAfterHit === 0) {
      foul = true;
      foulReason = 'Foul — No ball hit a cushion after contact';
    }

    // Record potted balls to appropriate players
    for (const id of solidsPotted) {
      const owner = activePlayer.group === 'stripes' ? otherPlayer : activePlayer;
      if (!owner.pottedBalls.includes(id)) owner.pottedBalls.push(id);
    }
    for (const id of stripesPotted) {
      const owner = activePlayer.group === 'solids' ? otherPlayer : activePlayer;
      if (!owner.pottedBalls.includes(id)) owner.pottedBalls.push(id);
    }

    // Check 8-ball potted win / loss
    if (pocketed8) {
      if (prevState.breakShot) {
        // On break, 8-ball is respotted if no foul, or loss if scratch
        if (foul) {
          next.winnerIndex = otherIdx;
          next.winReason = 'Scratch on 8-ball break';
          otherPlayer.score += 1;
          return { nextState: next, respotBallIds, foul: true, foulReason, keepTurn: false, matchEnded: true };
        }
        respotBallIds.push(8);
      } else {
        // Check if active player had cleared all their group balls BEFORE this shot
        const remainingOwnBalls = ballsAfterShot.filter((b) => {
          if (b.pocketed) return false;
          if (activePlayer.group === 'solids') return b.id >= 1 && b.id <= 7;
          if (activePlayer.group === 'stripes') return b.id >= 9 && b.id <= 15;
          return b.id !== 8 && b.id !== 0;
        });

        if (foul || activePlayer.group === null || remainingOwnBalls.length > 0) {
          next.winnerIndex = otherIdx;
          next.winReason = foul
            ? `${activePlayer.name} fouled while potting the 8-ball`
            : `${activePlayer.name} potted the 8-ball early`;
          otherPlayer.score += 1;
          return { nextState: next, respotBallIds, foul: true, foulReason, keepTurn: false, matchEnded: true };
        } else {
          next.winnerIndex = activeIdx;
          next.winReason = `${activePlayer.name} legally sank the 8-ball!`;
          activePlayer.score += 1;
          activePlayer.pottedBalls.push(8);
          return { nextState: next, respotBallIds, foul: false, foulReason: null, keepTurn: true, matchEnded: true };
        }
      }
    }

    // Assign groups if table was open (not on break)
    let assignedNow = false;
    if (prevState.tableOpen && !prevState.breakShot && !foul) {
      if (solidsPotted.length > 0 && stripesPotted.length === 0) {
        activePlayer.group = 'solids';
        otherPlayer.group = 'stripes';
        next.tableOpen = false;
        assignedNow = true;
      } else if (stripesPotted.length > 0 && solidsPotted.length === 0) {
        activePlayer.group = 'stripes';
        otherPlayer.group = 'solids';
        next.tableOpen = false;
        assignedNow = true;
      }
    }

    // Rebuild potted lists once groups are assigned
    if (assignedNow) {
      activePlayer.pottedBalls = ballsAfterShot
        .filter((b) => b.pocketed && (activePlayer.group === 'solids' ? b.id >= 1 && b.id <= 7 : b.id >= 9 && b.id <= 15))
        .map((b) => b.id);
      otherPlayer.pottedBalls = ballsAfterShot
        .filter((b) => b.pocketed && (otherPlayer.group === 'solids' ? b.id >= 1 && b.id <= 7 : b.id >= 9 && b.id <= 15))
        .map((b) => b.id);
    }

    // Keep live score equal to total balls pocketed by each player
    activePlayer.score = activePlayer.pottedBalls.length;
    otherPlayer.score = otherPlayer.pottedBalls.length;

    let pottedOwn = false;
    if (!foul) {
      if (prevState.tableOpen) {
        pottedOwn = solidsPotted.length > 0 || stripesPotted.length > 0;
      } else if (activePlayer.group === 'solids') {
        pottedOwn = solidsPotted.length > 0;
      } else if (activePlayer.group === 'stripes') {
        pottedOwn = stripesPotted.length > 0;
      }
    }

    next.breakShot = false;
    next.inKitchenOnly = false;
    const keepTurn = !foul && pottedOwn;
    next.currentTurn = keepTurn ? activeIdx : otherIdx;
    next.ballInHand = foul;
    next.foulMessage = foul ? foulReason : null;
    next.statusMessage = foul
      ? `${foulReason} — ${next.players[next.currentTurn].name} gets Ball in Hand`
      : keepTurn
        ? `${activePlayer.name} continues`
        : `${next.players[next.currentTurn].name}'s turn`;

    return { nextState: next, respotBallIds, foul, foulReason, keepTurn, matchEnded: false };
  }

  // ==================== 9-BALL POOL RULES ====================
  if (prevState.mode === '9ball') {
    const lowestRequired = prevState.lowestTargetBall;
    let foul = false;
    let foulReason: string | null = null;

    if (input.cuePocketed) {
      foul = true;
      foulReason = 'Scratch — Cue ball pocketed';
      respotBallIds.push(0);
    } else if (input.firstHitBallId === null) {
      foul = true;
      foulReason = 'Foul — Missed all balls';
    } else if (input.firstHitBallId !== lowestRequired) {
      foul = true;
      foulReason = `Foul — Must strike the ${lowestRequired}-ball first`;
    } else if (input.pocketedBallIds.length === 0 && input.railContactsAfterHit === 0) {
      foul = true;
      foulReason = 'Foul — No cushion after contact';
    }

    const potted9 = input.pocketedBallIds.includes(9);
    for (const id of input.pocketedBallIds) {
      if (!activePlayer.pottedBalls.includes(id)) activePlayer.pottedBalls.push(id);
    }
    activePlayer.score = activePlayer.pottedBalls.length;
    otherPlayer.score = otherPlayer.pottedBalls.length;

    if (potted9) {
      if (foul) {
        // In 9-ball, potting 9 on a foul respots the 9-ball!
        respotBallIds.push(9);
        activePlayer.pottedBalls = activePlayer.pottedBalls.filter((id) => id !== 9);
        activePlayer.score = activePlayer.pottedBalls.length;
      } else {
        next.winnerIndex = activeIdx;
        next.winReason = `${activePlayer.name} sank the 9-ball!`;
        return { nextState: next, respotBallIds, foul: false, foulReason: null, keepTurn: true, matchEnded: true };
      }
    }

    next.lowestTargetBall = getLowestBallOnTable(
      ballsAfterShot.map((b) => (respotBallIds.includes(b.id) ? { ...b, pocketed: false } : b)),
    );
    next.breakShot = false;
    next.inKitchenOnly = false;
    const keepTurn = !foul && input.pocketedBallIds.length > 0;
    next.currentTurn = keepTurn ? activeIdx : otherIdx;
    next.ballInHand = foul;
    next.foulMessage = foul ? foulReason : null;
    next.statusMessage = foul
      ? `${foulReason} — Ball in Hand`
      : keepTurn
        ? `${activePlayer.name} pockets & continues (Target: ${next.lowestTargetBall})`
        : `${next.players[next.currentTurn].name}'s turn (Target: ${next.lowestTargetBall})`;

    return { nextState: next, respotBallIds, foul, foulReason, keepTurn, matchEnded: false };
  }

  // ==================== SNOOKER RULES ====================
  const pottedBalls = input.pocketedBallIds
    .map((id) => ballsAfterShot.find((b) => b.id === id))
    .filter((b): b is BallState => Boolean(b));

  let foul = false;
  let foulReason: string | null = null;
  let foulPenalty = 4;

  const isRed = (id: number) => id >= 1 && id <= 15;
  const isColor = (id: number) => id >= 16 && id <= 21;
  const ballValue = (id: number) => {
    if (isRed(id)) return 1;
    const idx = SNOOKER_COLOR_ORDER.indexOf(id);
    return idx >= 0 ? idx + 2 : 4;
  };

  if (input.cuePocketed) {
    foul = true;
    foulReason = 'Scratch — Cue ball potted';
    respotBallIds.push(0);
  } else if (input.firstHitBallId === null) {
    foul = true;
    foulReason = 'Foul — Missed target ball';
  } else {
    const firstId = input.firstHitBallId;
    if (prevState.snookerPhase === 'red' && !isRed(firstId)) {
      foul = true;
      foulReason = 'Foul — Must strike a Red ball first';
      foulPenalty = Math.max(4, ballValue(firstId));
    } else if (prevState.snookerPhase === 'color' && !isColor(firstId)) {
      foul = true;
      foulReason = 'Foul — Must strike a Color ball first';
      foulPenalty = 4;
    } else if (prevState.snookerPhase === 'clearing_colors') {
      const expectedId = SNOOKER_COLOR_ORDER[prevState.snookerNextColorIndex] ?? 21;
      if (firstId !== expectedId) {
        foul = true;
        foulReason = `Foul — Must strike ${ballsAfterShot.find((b) => b.id === expectedId)?.name ?? 'target color'} first`;
        foulPenalty = Math.max(4, ballValue(expectedId), ballValue(firstId));
      }
    }
  }

  // Validate potted balls against current phase
  for (const b of pottedBalls) {
    if (prevState.snookerPhase === 'red' && !isRed(b.id)) {
      foul = true;
      foulReason = `Foul — Potted ${b.name} when on a Red`;
      foulPenalty = Math.max(foulPenalty, b.value);
    } else if (prevState.snookerPhase === 'color' && isRed(b.id)) {
      foul = true;
      foulReason = 'Foul — Potted Red when on a Color';
      foulPenalty = Math.max(foulPenalty, 4);
    } else if (prevState.snookerPhase === 'clearing_colors') {
      const expectedId = SNOOKER_COLOR_ORDER[prevState.snookerNextColorIndex] ?? 21;
      if (b.id !== expectedId) {
        foul = true;
        foulReason = `Foul — Potted wrong color (${b.name})`;
        foulPenalty = Math.max(foulPenalty, b.value, ballValue(expectedId));
      }
    }
  }

  const redsLeft = ballsAfterShot.filter((b) => b.kind === 'snooker_red' && !b.pocketed).length;
  next.snookerRedsRemaining = redsLeft;

  // Respot colors if reds were still on table at start of shot (or on foul during clearing)
  for (const b of pottedBalls) {
    if (isColor(b.id)) {
      if (prevState.snookerPhase !== 'clearing_colors' || foul) {
        respotBallIds.push(b.id);
      }
    }
  }

  if (foul) {
    otherPlayer.score += foulPenalty;
    next.currentTurn = otherIdx;
    next.snookerPhase = redsLeft > 0 ? 'red' : 'clearing_colors';
    next.ballInHand = input.cuePocketed;
    next.inKitchenOnly = input.cuePocketed;
    next.foulMessage = `${foulReason} (+${foulPenalty} pts to ${otherPlayer.name})`;
    next.statusMessage = next.foulMessage;
  } else if (pottedBalls.length > 0) {
    const pts = pottedBalls.reduce((sum, b) => sum + b.value, 0);
    activePlayer.score += pts;
    for (const b of pottedBalls) activePlayer.pottedBalls.push(b.id);
    next.ballInHand = false;

    if (prevState.snookerPhase === 'red') {
      next.snookerPhase = 'color';
      next.statusMessage = `${activePlayer.name} pots Red (+${pts}) — Nominate any Color`;
    } else if (prevState.snookerPhase === 'color') {
      next.snookerPhase = redsLeft > 0 ? 'red' : 'clearing_colors';
      next.statusMessage = redsLeft > 0
        ? `${activePlayer.name} pots Color (+${pts}) — On Reds`
        : `${activePlayer.name} clears Reds — Now Yellow to Black`;
    } else {
      next.snookerNextColorIndex += 1;
      if (next.snookerNextColorIndex >= SNOOKER_COLOR_ORDER.length) {
        // Frame over!
        const winner: 0 | 1 =
          next.players[0].score >= next.players[1].score ? 0 : 1;
        next.winnerIndex = winner;
        next.winReason = `Frame Complete (${next.players[0].score} - ${next.players[1].score})`;
        return { nextState: next, respotBallIds, foul: false, foulReason: null, keepTurn: false, matchEnded: true };
      }
      const nextColorId = SNOOKER_COLOR_ORDER[next.snookerNextColorIndex];
      const nextColorName = ballsAfterShot.find((b) => b.id === nextColorId)?.name ?? 'Color';
      next.statusMessage = `${activePlayer.name} (+${pts}) — Next: ${nextColorName}`;
    }
    return { nextState: next, respotBallIds, foul: false, foulReason: null, keepTurn: true, matchEnded: false };
  } else {
    // Clean miss / safety
    next.currentTurn = otherIdx;
    next.snookerPhase = redsLeft > 0 ? 'red' : 'clearing_colors';
    next.ballInHand = false;
    next.statusMessage = `${otherPlayer.name}'s turn`;
  }

  next.breakShot = false;
  next.inKitchenOnly = false;
  return {
    nextState: next,
    respotBallIds,
    foul,
    foulReason,
    keepTurn: !foul && pottedBalls.length > 0,
    matchEnded: false,
  };
}
