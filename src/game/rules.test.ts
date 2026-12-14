import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCueStrike,
  createInitialRack,
  getTableDims,
  predictShotTrajectory,
  stepBilliardPhysics,
} from './physics';
import { createInitialMatchState, resolveTurn } from './rules';
import { computeAIShot } from './ai';

test('8-ball rack creates 16 balls with 8-ball at rack center', () => {
  const rack = createInitialRack('8ball');
  assert.equal(rack.length, 16);
  const cue = rack.find((b) => b.id === 0);
  const eight = rack.find((b) => b.id === 8);
  assert.ok(cue);
  assert.ok(eight);
  assert.equal(cue.pocketed, false);
  assert.ok(eight.z < 0);
});

test('9-ball rack creates 10 balls and snooker creates 22 balls', () => {
  const rack9 = createInitialRack('9ball');
  assert.equal(rack9.length, 10);
  const rackSnooker = createInitialRack('snooker');
  assert.equal(rackSnooker.length, 22);
});

test('physics transfers momentum cleanly in head-on ball collision and rebounds off cushions', () => {
  const dims = getTableDims('8ball');
  const balls = createInitialRack('8ball').slice(0, 2);
  balls[0].x = 0;
  balls[0].z = 0.4;
  balls[1].x = 0;
  balls[1].z = 0.0;

  applyCueStrike(balls[0], { angle: -Math.PI / 2, power: 0.6, spin: { x: 0, y: 0 } }, dims);
  for (let i = 0; i < 60; i++) {
    stepBilliardPhysics(balls, dims, 1 / 60);
  }
  assert.ok(balls[1].z < -0.1, 'Target ball should be driven forward past center');
});

test('draw spin pulls cue ball backward after straight contact', () => {
  const dims = getTableDims('8ball');
  const balls = createInitialRack('8ball').slice(0, 2);
  balls[0].x = 0;
  balls[0].z = 0.5;
  balls[1].x = 0;
  balls[1].z = 0.1;

  applyCueStrike(balls[0], { angle: -Math.PI / 2, power: 0.75, spin: { x: 0, y: -1 } }, dims);
  for (let i = 0; i < 25; i++) {
    stepBilliardPhysics(balls, dims, 1 / 60);
  }
  assert.ok(balls[0].vz > 0, 'Heavy backspin should reverse cue ball velocity after impact');
});

test('shot trajectory prediction detects target ball and computes deflection', () => {
  const dims = getTableDims('8ball');
  const rack = createInitialRack('8ball');
  const pred = predictShotTrajectory(rack, -Math.PI / 2, dims);
  assert.equal(pred.hitType, 'ball');
  assert.equal(pred.hitBallId, 1);
  assert.ok(pred.targetBallZ !== null);
});

test('8-ball rules assign groups after break and award win on legal 8-ball pot', () => {
  const rack = createInitialRack('8ball');
  let state = createInitialMatchState({
    mode: '8ball',
    opponentType: 'ai',
    aiDifficulty: 'medium',
    player1Name: 'Alice',
    player1Avatar: 'avatar_ace',
    player1Elo: 1200,
  });

  // Break shot without potting
  const r1 = resolveTurn(state, rack, {
    pocketedBallIds: [],
    firstHitBallId: 1,
    railContactsAfterHit: 3,
    cuePocketed: false,
  });
  state = r1.nextState;
  assert.equal(state.breakShot, false);
  assert.equal(state.currentTurn, 1);

  // Player 2 pots solid #2 -> gets solids, keeps turn
  rack.find((b) => b.id === 2)!.pocketed = true;
  const r2 = resolveTurn(state, rack, {
    pocketedBallIds: [2],
    firstHitBallId: 2,
    railContactsAfterHit: 1,
    cuePocketed: false,
  });
  state = r2.nextState;
  assert.equal(state.players[1].group, 'solids');
  assert.equal(state.players[0].group, 'stripes');
  assert.equal(state.currentTurn, 1);

  // Clear remaining solids for Player 2 and sink 8-ball legally
  for (const b of rack) {
    if (b.id >= 1 && b.id <= 7) b.pocketed = true;
  }
  rack.find((b) => b.id === 8)!.pocketed = true;
  const r3 = resolveTurn(state, rack, {
    pocketedBallIds: [8],
    firstHitBallId: 8,
    railContactsAfterHit: 1,
    cuePocketed: false,
  });
  assert.equal(r3.matchEnded, true);
  assert.equal(r3.nextState.winnerIndex, 1);
});

test('9-ball requires lowest ball first and wins on legal 9-ball pot', () => {
  const rack = createInitialRack('9ball');
  let state = createInitialMatchState({
    mode: '9ball',
    opponentType: 'local',
    aiDifficulty: 'medium',
    player1Name: 'P1',
    player1Avatar: 'avatar_ace',
    player1Elo: 1200,
  });

  // Foul if hitting 2 before 1
  const foulRes = resolveTurn(state, rack, {
    pocketedBallIds: [],
    firstHitBallId: 2,
    railContactsAfterHit: 1,
    cuePocketed: false,
  });
  assert.equal(foulRes.foul, true);
  assert.equal(foulRes.nextState.ballInHand, true);

  // Legal 1-9 combo win
  rack.find((b) => b.id === 9)!.pocketed = true;
  const winRes = resolveTurn(foulRes.nextState, rack, {
    pocketedBallIds: [9],
    firstHitBallId: 1,
    railContactsAfterHit: 1,
    cuePocketed: false,
  });
  assert.equal(winRes.matchEnded, true);
  assert.equal(winRes.nextState.winnerIndex, 1);
});

test('snooker alternates Red -> Color and awards proper points', () => {
  const rack = createInitialRack('snooker');
  let state = createInitialMatchState({
    mode: 'snooker',
    opponentType: 'ai',
    aiDifficulty: 'hard',
    player1Name: 'Ronnie',
    player1Avatar: 'avatar_ace',
    player1Elo: 1400,
  });

  // Pot red #1
  rack.find((b) => b.id === 1)!.pocketed = true;
  const r1 = resolveTurn(state, rack, {
    pocketedBallIds: [1],
    firstHitBallId: 1,
    railContactsAfterHit: 1,
    cuePocketed: false,
  });
  state = r1.nextState;
  assert.equal(state.players[0].score, 1);
  assert.equal(state.snookerPhase, 'color');

  // Pot Black (id=21, value=7) -> respotted
  rack.find((b) => b.id === 21)!.pocketed = true;
  const r2 = resolveTurn(state, rack, {
    pocketedBallIds: [21],
    firstHitBallId: 21,
    railContactsAfterHit: 1,
    cuePocketed: false,
  });
  assert.equal(r2.nextState.players[0].score, 8);
  assert.equal(r2.nextState.snookerPhase, 'red');
  assert.ok(r2.respotBallIds.includes(21));
});

test('AI computes valid shot angles and power', () => {
  const dims = getTableDims('8ball');
  const rack = createInitialRack('8ball');
  const state = createInitialMatchState({
    mode: '8ball',
    opponentType: 'ai',
    aiDifficulty: 'hard',
    player1Name: 'P1',
    player1Avatar: 'avatar_ace',
    player1Elo: 1200,
  });
  state.breakShot = false;
  const shot = computeAIShot(state, rack, dims, 'hard');
  assert.ok(Number.isFinite(shot.angle));
  assert.ok(shot.power > 0.1 && shot.power <= 1);
});

test('corner and side pockets capture angled shots cleanly without escaping table bounds', () => {
  const dims = getTableDims('8ball');
  const cornerRack = createInitialRack('8ball').slice(0, 2);
  // Aim ball #1 into top-right corner pocket (+X, -Z) at an angle
  cornerRack[0].x = 0.25;
  cornerRack[0].z = -0.7;
  cornerRack[1].x = 0.42;
  cornerRack[1].z = -0.95;
  const cornerAngle = Math.atan2(-1.257 - (-0.95), 0.622 - 0.42);
  cornerRack[1].vx = Math.cos(cornerAngle) * 2.8;
  cornerRack[1].vz = Math.sin(cornerAngle) * 2.8;

  for (let i = 0; i < 60; i++) {
    stepBilliardPhysics(cornerRack, dims, 1 / 60);
  }
  assert.equal(cornerRack[1].pocketed, true, 'Corner shot should be pocketed cleanly');

  // Aim ball #1 into left side pocket (-X, 0) slightly off-center
  const sideRack = createInitialRack('8ball').slice(0, 2);
  sideRack[1].x = -0.2;
  sideRack[1].z = 0.03;
  const sideAngle = Math.atan2(-0.01 - 0.03, -0.65 - (-0.2));
  sideRack[1].vx = Math.cos(sideAngle) * 2.4;
  sideRack[1].vz = Math.sin(sideAngle) * 2.4;
  for (let i = 0; i < 60; i++) {
    stepBilliardPhysics(sideRack, dims, 1 / 60);
  }
  assert.equal(sideRack[1].pocketed, true, 'Side pocket shot should be pocketed cleanly');
});

test('opponent potted ball counts and scoreboard update immediately in 8-ball and 9-ball', () => {
  const rack8 = createInitialRack('8ball');
  let s8 = createInitialMatchState({
    mode: '8ball',
    opponentType: 'ai',
    aiDifficulty: 'medium',
    player1Name: 'Player',
    player1Avatar: 'avatar_ace',
    player1Elo: 1200,
  });
  // Break miss -> opponent turn
  s8 = resolveTurn(s8, rack8, {
    pocketedBallIds: [],
    firstHitBallId: 1,
    railContactsAfterHit: 2,
    cuePocketed: false,
  }).nextState;
  assert.equal(s8.currentTurn, 1);

  // Opponent pots 2 solid balls (#1 and #3)
  rack8.find((b) => b.id === 1)!.pocketed = true;
  rack8.find((b) => b.id === 3)!.pocketed = true;
  s8 = resolveTurn(s8, rack8, {
    pocketedBallIds: [1, 3],
    firstHitBallId: 1,
    railContactsAfterHit: 1,
    cuePocketed: false,
  }).nextState;
  assert.equal(s8.players[1].pottedBalls.length, 2);
  assert.equal(s8.players[1].score, 2);
  assert.equal(s8.players[0].score, 0);

  // Opponent accidentally pots a stripe (#10) while on solids -> counts for Player 1!
  rack8.find((b) => b.id === 10)!.pocketed = true;
  s8 = resolveTurn(s8, rack8, {
    pocketedBallIds: [10],
    firstHitBallId: 2,
    railContactsAfterHit: 1,
    cuePocketed: false,
  }).nextState;
  assert.equal(s8.players[0].pottedBalls.length, 1);
  assert.equal(s8.players[0].score, 1);
  assert.equal(s8.players[1].score, 2);

  // 9-ball opponent live pot count
  const rack9 = createInitialRack('9ball');
  let s9 = createInitialMatchState({
    mode: '9ball',
    opponentType: 'ai',
    aiDifficulty: 'medium',
    player1Name: 'Player',
    player1Avatar: 'avatar_ace',
    player1Elo: 1200,
  });
  s9 = resolveTurn(s9, rack9, {
    pocketedBallIds: [],
    firstHitBallId: 1,
    railContactsAfterHit: 2,
    cuePocketed: false,
  }).nextState;
  rack9.find((b) => b.id === 1)!.pocketed = true;
  s9 = resolveTurn(s9, rack9, {
    pocketedBallIds: [1],
    firstHitBallId: 1,
    railContactsAfterHit: 1,
    cuePocketed: false,
  }).nextState;
  assert.equal(s9.players[1].pottedBalls.length, 1);
  assert.equal(s9.players[1].score, 1);
});

