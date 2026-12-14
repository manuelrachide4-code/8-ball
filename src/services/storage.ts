import { DEFAULT_PREFERENCES, DEFAULT_PROFILE } from '../game/catalog';
import { ensureDailyStateUpToDate } from '../game/missions';
import {
  LeaderboardEntry,
  MatchHistoryEntry,
  PlayerProfile,
  UserPreferences,
} from '../game/types';

const PROFILE_KEY = 'real_pool_3d_profile_v1';
const PREFS_KEY = 'real_pool_3d_prefs_v1';

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) {
      return {
        ...structuredClone(DEFAULT_PROFILE),
        daily: ensureDailyStateUpToDate(undefined),
      };
    }
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      equipped: {
        ...DEFAULT_PROFILE.equipped,
        ...(parsed.equipped ?? {}),
      },
      unlockedIds: Array.isArray(parsed.unlockedIds)
        ? Array.from(new Set([...DEFAULT_PROFILE.unlockedIds, ...parsed.unlockedIds]))
        : [...DEFAULT_PROFILE.unlockedIds],
      history: Array.isArray(parsed.history) ? parsed.history : [...DEFAULT_PROFILE.history],
      daily: ensureDailyStateUpToDate(parsed.daily),
    };
  } catch {
    return {
      ...structuredClone(DEFAULT_PROFILE),
      daily: ensureDailyStateUpToDate(undefined),
    };
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore quota errors
  }
}

export function loadPreferences(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    return { ...DEFAULT_PREFERENCES, ...(JSON.parse(raw) as Partial<UserPreferences>) };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  try {
    const res = await fetch('/api/leaderboard');
    if (!res.ok) return [];
    const data = (await res.json()) as { leaderboard: LeaderboardEntry[] };
    return data.leaderboard ?? [];
  } catch {
    return [];
  }
}

export async function reportMatchToServer(params: {
  profile: PlayerProfile;
  entry: MatchHistoryEntry;
}): Promise<void> {
  try {
    await fetch('/api/matches/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: params.entry.mode,
        winnerName: params.entry.result === 'win' ? params.profile.name : params.entry.opponentName,
        loserName: params.entry.result === 'win' ? params.entry.opponentName : params.profile.name,
        winnerId: params.profile.id,
        winnerAvatar: params.profile.equipped.avatar,
        winnerElo: params.profile.elo,
        won: params.entry.result === 'win',
        summary: params.entry.scoreSummary,
      }),
    });
  } catch {
    // Offline fallback is already saved in localStorage
  }
}
