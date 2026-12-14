import { DailyMission, DailyMissionsState, GameMode, PlayerProfile } from './types';

export const DAILY_CHECKIN_REWARDS = [100, 150, 200, 250, 300, 400, 500] as const;
export const DAILY_GRAND_BONUS_COINS = 300;
export const DAILY_GRAND_BONUS_ELO = 15;

interface MissionTemplate {
  id: string;
  title: string;
  description: string;
  kind: DailyMission['kind'];
  targetMode?: GameMode;
  target: number;
  rewardCoins: number;
  bonusElo?: number;
}

const MATCH_TEMPLATES: MissionTemplate[] = [
  {
    id: 'daily_play_2',
    title: 'Table Regular',
    description: 'Complete 2 matches in any competitive mode',
    kind: 'play_matches',
    target: 2,
    rewardCoins: 120,
  },
  {
    id: 'daily_play_3',
    title: 'Session Grinder',
    description: 'Complete 3 matches on the felt today',
    kind: 'play_matches',
    target: 3,
    rewardCoins: 180,
    bonusElo: 5,
  },
];

const POT_TEMPLATES: MissionTemplate[] = [
  {
    id: 'daily_pots_6',
    title: 'Sharp Eye',
    description: 'Pocket 6 balls in competitive matches',
    kind: 'pot_balls',
    target: 6,
    rewardCoins: 140,
  },
  {
    id: 'daily_pots_10',
    title: 'Precision Cueist',
    description: 'Pocket 10 balls across today’s matches',
    kind: 'pot_balls',
    target: 10,
    rewardCoins: 220,
    bonusElo: 5,
  },
];

const WIN_TEMPLATES: MissionTemplate[] = [
  {
    id: 'daily_win_1',
    title: 'First Victory',
    description: 'Win 1 match against AI or Online rival',
    kind: 'win_matches',
    target: 1,
    rewardCoins: 180,
    bonusElo: 8,
  },
  {
    id: 'daily_win_2',
    title: 'Lounge Contender',
    description: 'Win 2 matches today',
    kind: 'win_matches',
    target: 2,
    rewardCoins: 280,
    bonusElo: 12,
  },
  {
    id: 'daily_9ball_1',
    title: '9-Ball Specialist',
    description: 'Finish 1 match in 9-Ball Pool',
    kind: 'play_mode',
    targetMode: '9ball',
    target: 1,
    rewardCoins: 160,
    bonusElo: 6,
  },
  {
    id: 'daily_snooker_1',
    title: 'Crucible Frame',
    description: 'Finish 1 match in Snooker',
    kind: 'play_mode',
    targetMode: 'snooker',
    target: 1,
    rewardCoins: 175,
    bonusElo: 6,
  },
];

export function getLocalDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() - 1);
  return getLocalDateKey(dt.getTime());
}

function hashDateKey(dateKey: string): number {
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }
  return hash;
}

export function generateDailyMissions(dateKey: string): DailyMission[] {
  const h = hashDateKey(dateKey);
  const picks = [
    MATCH_TEMPLATES[h % MATCH_TEMPLATES.length],
    POT_TEMPLATES[(h >> 2) % POT_TEMPLATES.length],
    WIN_TEMPLATES[(h >> 4) % WIN_TEMPLATES.length],
  ];
  return picks.map((tpl) => ({
    ...tpl,
    progress: 0,
    claimed: false,
  }));
}

export function createDailyState(
  dateKey: string,
  prev?: DailyMissionsState,
): DailyMissionsState {
  let carryStreak = 0;
  if (prev) {
    const yesterday = getPreviousDateKey(dateKey);
    if (prev.dateKey === yesterday && prev.checkInClaimed) {
      carryStreak = prev.checkInStreak;
    }
  }
  return {
    dateKey,
    checkInStreak: carryStreak,
    checkInClaimed: false,
    missions: generateDailyMissions(dateKey),
    grandBonusClaimed: false,
  };
}

export function ensureDailyStateUpToDate(
  state: DailyMissionsState | undefined,
  nowMs: number = Date.now(),
): DailyMissionsState {
  const today = getLocalDateKey(nowMs);
  if (!state || !Array.isArray(state.missions) || state.missions.length === 0) {
    return createDailyState(today);
  }
  if (state.dateKey === today) {
    return state;
  }
  return createDailyState(today, state);
}

export function getCheckInRewardForNextDay(
  state: DailyMissionsState,
): { dayIndex: number; coins: number } {
  const nextDay = state.checkInClaimed ? state.checkInStreak : state.checkInStreak + 1;
  const idx = Math.max(0, Math.min(DAILY_CHECKIN_REWARDS.length - 1, nextDay - 1));
  return { dayIndex: nextDay, coins: DAILY_CHECKIN_REWARDS[idx] };
}

export function applyMatchProgressToDaily(
  prevState: DailyMissionsState | undefined,
  event: { mode: GameMode; won: boolean; pots: number },
  nowMs: number = Date.now(),
): DailyMissionsState {
  const current = ensureDailyStateUpToDate(prevState, nowMs);
  if (event.mode === 'practice') {
    return current;
  }

  const nextMissions = current.missions.map((m) => {
    let delta = 0;
    if (m.kind === 'play_matches') delta = 1;
    else if (m.kind === 'pot_balls') delta = Math.max(0, event.pots);
    else if (m.kind === 'win_matches') delta = event.won ? 1 : 0;
    else if (m.kind === 'play_mode' && m.targetMode === event.mode) delta = 1;

    if (delta <= 0) return m;
    return {
      ...m,
      progress: Math.min(m.target, m.progress + delta),
    };
  });

  return {
    ...current,
    missions: nextMissions,
  };
}

export function claimDailyCheckIn(
  profile: PlayerProfile,
  nowMs: number = Date.now(),
): { profile: PlayerProfile; coinsAwarded: number; newStreak: number } | null {
  const daily = ensureDailyStateUpToDate(profile.daily, nowMs);
  if (daily.checkInClaimed) return null;

  const { dayIndex, coins } = getCheckInRewardForNextDay(daily);
  const nextDaily: DailyMissionsState = {
    ...daily,
    checkInStreak: dayIndex,
    checkInClaimed: true,
  };

  return {
    profile: {
      ...profile,
      coins: profile.coins + coins,
      daily: nextDaily,
    },
    coinsAwarded: coins,
    newStreak: dayIndex,
  };
}

export function claimDailyMission(
  profile: PlayerProfile,
  missionId: string,
  nowMs: number = Date.now(),
): { profile: PlayerProfile; coinsAwarded: number; bonusElo: number } | null {
  const daily = ensureDailyStateUpToDate(profile.daily, nowMs);
  const targetMission = daily.missions.find((m) => m.id === missionId);
  if (!targetMission || targetMission.claimed || targetMission.progress < targetMission.target) {
    return null;
  }

  const bonusElo = targetMission.bonusElo ?? 0;
  const nextDaily: DailyMissionsState = {
    ...daily,
    missions: daily.missions.map((m) =>
      m.id === missionId ? { ...m, claimed: true } : m,
    ),
  };

  return {
    profile: {
      ...profile,
      coins: profile.coins + targetMission.rewardCoins,
      elo: profile.elo + bonusElo,
      daily: nextDaily,
    },
    coinsAwarded: targetMission.rewardCoins,
    bonusElo,
  };
}

export function canClaimGrandBonus(daily: DailyMissionsState): boolean {
  return (
    !daily.grandBonusClaimed &&
    daily.missions.length > 0 &&
    daily.missions.every((m) => m.claimed)
  );
}

export function claimDailyGrandBonus(
  profile: PlayerProfile,
  nowMs: number = Date.now(),
): { profile: PlayerProfile; coinsAwarded: number; bonusElo: number } | null {
  const daily = ensureDailyStateUpToDate(profile.daily, nowMs);
  if (!canClaimGrandBonus(daily)) return null;

  return {
    profile: {
      ...profile,
      coins: profile.coins + DAILY_GRAND_BONUS_COINS,
      elo: profile.elo + DAILY_GRAND_BONUS_ELO,
      daily: {
        ...daily,
        grandBonusClaimed: true,
      },
    },
    coinsAwarded: DAILY_GRAND_BONUS_COINS,
    bonusElo: DAILY_GRAND_BONUS_ELO,
  };
}

export function getClaimableDailyCount(
  profile: PlayerProfile,
  nowMs: number = Date.now(),
): number {
  const daily = ensureDailyStateUpToDate(profile.daily, nowMs);
  let count = daily.checkInClaimed ? 0 : 1;
  for (const m of daily.missions) {
    if (!m.claimed && m.progress >= m.target) count += 1;
  }
  if (canClaimGrandBonus(daily)) count += 1;
  return count;
}
