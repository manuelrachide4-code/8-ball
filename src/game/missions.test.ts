import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PROFILE } from './catalog';
import {
  applyMatchProgressToDaily,
  canClaimGrandBonus,
  claimDailyCheckIn,
  claimDailyGrandBonus,
  claimDailyMission,
  createDailyState,
  DAILY_CHECKIN_REWARDS,
  DAILY_GRAND_BONUS_COINS,
  ensureDailyStateUpToDate,
  getClaimableDailyCount,
  getLocalDateKey,
} from './missions';
import { PlayerProfile } from './types';

function makeProfile(nowMs: number): PlayerProfile {
  return {
    ...structuredClone(DEFAULT_PROFILE),
    daily: createDailyState(getLocalDateKey(nowMs)),
  };
}

test('daily state generates 3 distinct missions deterministically for a date', () => {
  const d1 = createDailyState('2026-12-14');
  const d2 = createDailyState('2026-12-14');
  assert.equal(d1.missions.length, 3);
  assert.deepEqual(d1.missions, d2.missions);
  assert.equal(d1.checkInClaimed, false);
  assert.equal(d1.grandBonusClaimed, false);
});

test('daily check-in awards escalating coins and preserves streak on consecutive day rollover', () => {
  const day1 = new Date(2026, 11, 14, 10, 0, 0).getTime();
  const day2 = new Date(2026, 11, 15, 10, 0, 0).getTime();
  const day4 = new Date(2026, 11, 17, 10, 0, 0).getTime();

  let profile = makeProfile(day1);
  const startCoins = profile.coins;

  const claim1 = claimDailyCheckIn(profile, day1);
  assert.ok(claim1);
  assert.equal(claim1.coinsAwarded, DAILY_CHECKIN_REWARDS[0]);
  assert.equal(claim1.newStreak, 1);
  assert.equal(claim1.profile.coins, startCoins + DAILY_CHECKIN_REWARDS[0]);
  assert.equal(claimDailyCheckIn(claim1.profile, day1), null, 'Cannot claim twice same day');

  // Next consecutive day preserves streak -> Day 2 reward
  const rolledDay2 = ensureDailyStateUpToDate(claim1.profile.daily, day2);
  assert.equal(rolledDay2.checkInStreak, 1);
  assert.equal(rolledDay2.checkInClaimed, false);
  const claim2 = claimDailyCheckIn({ ...claim1.profile, daily: rolledDay2 }, day2);
  assert.ok(claim2);
  assert.equal(claim2.newStreak, 2);
  assert.equal(claim2.coinsAwarded, DAILY_CHECKIN_REWARDS[1]);

  // Skipping a day resets streak
  const rolledDay4 = ensureDailyStateUpToDate(claim2.profile.daily, day4);
  assert.equal(rolledDay4.checkInStreak, 0);
});

test('match progress advances missions and unlocks mission & grand bonus claims', () => {
  const now = new Date(2026, 11, 14, 12, 0, 0).getTime();
  let profile = makeProfile(now);
  // Make sure all 3 missions can complete cleanly in test
  profile.daily!.missions = [
    {
      id: 'm_play',
      title: 'Table Regular',
      description: 'Play 2 matches',
      kind: 'play_matches',
      progress: 0,
      target: 2,
      rewardCoins: 120,
      claimed: false,
    },
    {
      id: 'm_pots',
      title: 'Sharp Eye',
      description: 'Pot 6 balls',
      kind: 'pot_balls',
      progress: 0,
      target: 6,
      rewardCoins: 140,
      claimed: false,
    },
    {
      id: 'm_win',
      title: 'First Victory',
      description: 'Win 1 match',
      kind: 'win_matches',
      progress: 0,
      target: 1,
      rewardCoins: 180,
      bonusElo: 8,
      claimed: false,
    },
  ];

  // Practice should not advance competitive daily missions
  profile.daily = applyMatchProgressToDaily(
    profile.daily,
    { mode: 'practice', won: true, pots: 5 },
    now,
  );
  assert.equal(profile.daily.missions[0].progress, 0);

  // Match 1: win with 4 pots -> m_win complete, others partial
  profile.daily = applyMatchProgressToDaily(
    profile.daily,
    { mode: '8ball', won: true, pots: 4 },
    now,
  );
  assert.equal(profile.daily.missions[0].progress, 1);
  assert.equal(profile.daily.missions[1].progress, 4);
  assert.equal(profile.daily.missions[2].progress, 1);

  // Cannot claim incomplete mission
  assert.equal(claimDailyMission(profile, 'm_play', now), null);

  // Claim completed win mission
  const winClaim = claimDailyMission(profile, 'm_win', now);
  assert.ok(winClaim);
  profile = winClaim.profile;
  assert.equal(winClaim.coinsAwarded, 180);
  assert.equal(winClaim.bonusElo, 8);
  assert.equal(profile.elo, 1208);

  // Match 2: loss with 3 pots -> finishes play & pots missions
  profile.daily = applyMatchProgressToDaily(
    profile.daily,
    { mode: '9ball', won: false, pots: 3 },
    now,
  );
  assert.equal(profile.daily.missions[0].progress, 2);
  assert.equal(profile.daily.missions[1].progress, 6);

  // Claim remaining two missions
  profile = claimDailyMission(profile, 'm_play', now)!.profile;
  profile = claimDailyMission(profile, 'm_pots', now)!.profile;
  assert.equal(canClaimGrandBonus(profile.daily!), true);

  // Check-in (1) + Grand Bonus (1) = 2 claimable items
  assert.equal(getClaimableDailyCount(profile, now), 2);

  const coinsBeforeGrand = profile.coins;
  const grand = claimDailyGrandBonus(profile, now);
  assert.ok(grand);
  assert.equal(grand.coinsAwarded, DAILY_GRAND_BONUS_COINS);
  assert.equal(grand.profile.coins, coinsBeforeGrand + DAILY_GRAND_BONUS_COINS);
  assert.equal(claimDailyGrandBonus(grand.profile, now), null);
});
