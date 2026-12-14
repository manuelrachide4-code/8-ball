import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CalendarCheck2,
  Check,
  Coins,
  Gift,
  History,
  Sparkles,
  Target,
  Trophy,
  User,
  X,
} from 'lucide-react';
import {
  canClaimGrandBonus,
  DAILY_CHECKIN_REWARDS,
  DAILY_GRAND_BONUS_COINS,
  DAILY_GRAND_BONUS_ELO,
  ensureDailyStateUpToDate,
  getCheckInRewardForNextDay,
} from '../game/missions';
import { PlayerProfile } from '../game/types';
import { AvatarBadge } from './TitleEmblem';

interface ProfileModalProps {
  profile: PlayerProfile;
  onUpdateName: (name: string) => void;
  onClaimCheckIn: () => { coinsAwarded: number; newStreak: number } | null;
  onClaimMission: (missionId: string) => { coinsAwarded: number; bonusElo: number } | null;
  onClaimGrandBonus: () => { coinsAwarded: number; bonusElo: number } | null;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  onUpdateName,
  onClaimCheckIn,
  onClaimMission,
  onClaimGrandBonus,
  onClose,
}) => {
  const [editingName, setEditingName] = useState(profile.name);
  const [rewardBanner, setRewardBanner] = useState<string | null>(null);

  const totalGames = profile.wins + profile.losses;
  const winRate = totalGames > 0 ? Math.round((profile.wins / totalGames) * 100) : 0;

  const daily = ensureDailyStateUpToDate(profile.daily);
  const nextCheckIn = getCheckInRewardForNextDay(daily);
  const claimedMissionsCount = daily.missions.filter((m) => m.claimed).length;
  const grandReady = canClaimGrandBonus(daily);

  const flashReward = (text: string) => {
    setRewardBanner(text);
    window.setTimeout(() => {
      setRewardBanner((prev) => (prev === text ? null : prev));
    }, 2600);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 bg-black/75"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl bg-[#11151b] border border-stone-700 shadow-2xl overflow-hidden text-stone-100"
      >
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-stone-800 bg-[#0d1015]">
          <div className="flex items-center gap-3">
            <User className="w-5 h-5 text-emerald-400" />
            <h2 className="text-base sm:text-lg font-black tracking-wide">PLAYER PROFILE</h2>
          </div>

          <div className="flex items-center gap-2.5">
            <div
              data-testid="profile-coins"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/40 text-xs font-black text-amber-300 tabular-nums"
            >
              <Coins className="w-3.5 h-3.5 text-amber-400" />
              {profile.coins}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Profile"
              className="p-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Reward Toast */}
          <AnimatePresence>
            {rewardBanner && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6 }}
                className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 text-xs font-black uppercase tracking-wider"
              >
                <Sparkles className="w-4 h-4 text-amber-300" />
                {rewardBanner}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Identity */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#161b24] border border-stone-800">
            <div className="flex items-center gap-3.5">
              <AvatarBadge avatarId={profile.equipped.avatar} size={52} />
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
                  Pro Tour Card
                </div>
                <div className="text-lg sm:text-xl font-black">{profile.name}</div>
                <div className="text-xs text-stone-400 tabular-nums">
                  {profile.elo} ELO · {profile.coins} Coins
                </div>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (editingName.trim()) onUpdateName(editingName.trim().slice(0, 24));
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={editingName}
                onChange={(e) => setEditingName(e.target.value)}
                aria-label="Player display name"
                maxLength={24}
                className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#0d1015] border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-emerald-400"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold uppercase shrink-0"
              >
                Save
              </button>
            </form>
          </div>

          {/* Daily Check-In Bonus Ladder */}
          <section
            aria-label="Daily Check-In Bonus"
            className="p-4 rounded-xl bg-[#161b24] border border-amber-500/30 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarCheck2 className="w-4 h-4 text-amber-400" />
                <div>
                  <h3 className="text-xs font-black uppercase tracking-widest text-amber-300">
                    Daily Check-In Streak
                  </h3>
                  <p className="text-[11px] text-stone-400 tabular-nums">
                    Streak: {daily.checkInStreak} {daily.checkInStreak === 1 ? 'Day' : 'Days'} · Reset {daily.dateKey}
                  </p>
                </div>
              </div>

              {daily.checkInClaimed ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs font-black uppercase">
                  <Check className="w-3.5 h-3.5" />
                  Claimed Today
                </span>
              ) : (
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    const res = onClaimCheckIn();
                    if (res) {
                      flashReward(`Day ${res.newStreak} Bonus: +${res.coinsAwarded} Coins!`);
                    }
                  }}
                  className="px-3.5 py-2 rounded-lg bg-[#d4af37] hover:bg-[#e5c150] text-stone-950 text-xs font-black uppercase tracking-wider shadow"
                >
                  Claim +{nextCheckIn.coins} Coins
                </motion.button>
              )}
            </div>

            <div className="grid grid-cols-7 gap-1.5 tabular-nums">
              {DAILY_CHECKIN_REWARDS.map((coins, idx) => {
                const dayNum = idx + 1;
                const activeDay = Math.min(7, nextCheckIn.dayIndex);
                const isDone =
                  daily.checkInClaimed
                    ? dayNum <= Math.min(7, daily.checkInStreak)
                    : dayNum < activeDay;
                const isCurrent = !daily.checkInClaimed && dayNum === activeDay;

                return (
                  <div
                    key={dayNum}
                    className={`flex flex-col items-center justify-center py-2 px-1 rounded-lg border text-center ${
                      isDone
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                        : isCurrent
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#0f131a] border-stone-800 text-stone-400'
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase">D{dayNum}</span>
                    <span className="text-[11px] font-black mt-0.5">
                      {isDone ? '✓' : `+${coins}`}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Daily Missions & Grand Bonus */}
          <section aria-label="Daily Missions" className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-stone-300">
                <Target className="w-4 h-4 text-emerald-400" />
                Daily Missions
              </div>
              <span className="text-[11px] font-bold text-stone-400 tabular-nums">
                {claimedMissionsCount} / {daily.missions.length} Claimed
              </span>
            </div>

            <div className="space-y-2">
              {daily.missions.map((m) => {
                const complete = m.progress >= m.target;
                const pct = Math.min(100, Math.round((m.progress / m.target) * 100));

                return (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-xl border transition-colors ${
                      m.claimed
                        ? 'bg-[#131820] border-stone-800 opacity-75'
                        : complete
                          ? 'bg-[#17211d] border-emerald-500/50'
                          : 'bg-[#161b24] border-stone-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black text-stone-100">{m.title}</span>
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-black text-amber-300 tabular-nums">
                            +{m.rewardCoins} Coins{m.bonusElo ? ` · +${m.bonusElo} ELO` : ''}
                          </span>
                        </div>
                        <p className="text-xs text-stone-400 mt-0.5">{m.description}</p>
                      </div>

                      <div className="shrink-0">
                        {m.claimed ? (
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-800 text-emerald-400 text-[11px] font-black uppercase">
                            <Check className="w-3.5 h-3.5" />
                            Claimed
                          </span>
                        ) : complete ? (
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.04 }}
                            whileTap={{ scale: 0.95 }}
                            onClick={() => {
                              const res = onClaimMission(m.id);
                              if (res) {
                                flashReward(
                                  `${m.title}: +${res.coinsAwarded} Coins${res.bonusElo ? ` & +${res.bonusElo} ELO` : ''}!`,
                                );
                              }
                            }}
                            className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-black uppercase tracking-wider shadow"
                          >
                            Claim
                          </motion.button>
                        ) : (
                          <span className="text-xs font-black text-stone-300 tabular-nums">
                            {m.progress} / {m.target}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="mt-2.5 flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full bg-[#0c1016] overflow-hidden border border-stone-800">
                        <div
                          className={`h-full rounded-full transition-all ${
                            m.claimed || complete ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-stone-400 tabular-nums w-9 text-right">
                        {pct}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* All-Missions Daily Grand Bonus */}
            <div
              className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl border ${
                daily.grandBonusClaimed
                  ? 'bg-[#131820] border-stone-800 opacity-75'
                  : grandReady
                    ? 'bg-amber-500/15 border-amber-400'
                    : 'bg-[#141922] border-stone-800'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                  <Gift className="w-4 h-4 text-amber-400" />
                </div>
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                    Daily Completion Chest
                  </div>
                  <div className="text-xs text-stone-300 tabular-nums">
                    Claim all 3 missions for +{DAILY_GRAND_BONUS_COINS} Coins & +{DAILY_GRAND_BONUS_ELO} ELO
                  </div>
                </div>
              </div>

              {daily.grandBonusClaimed ? (
                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-stone-800 text-emerald-400 text-[11px] font-black uppercase shrink-0">
                  <Check className="w-3.5 h-3.5" />
                  Claimed
                </span>
              ) : (
                <button
                  type="button"
                  disabled={!grandReady}
                  onClick={() => {
                    const res = onClaimGrandBonus();
                    if (res) {
                      flashReward(`Grand Bonus: +${res.coinsAwarded} Coins & +${res.bonusElo} ELO!`);
                    }
                  }}
                  className={`px-3.5 py-2 rounded-lg text-xs font-black uppercase tracking-wider shrink-0 ${
                    grandReady
                      ? 'bg-[#d4af37] hover:bg-[#e5c150] text-stone-950 shadow'
                      : 'bg-stone-800 text-stone-500 cursor-not-allowed'
                  }`}
                >
                  {grandReady ? 'Claim Bonus' : `${claimedMissionsCount}/3 Done`}
                </button>
              )}
            </div>
          </section>

          {/* Career Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 tabular-nums">
            <div className="p-3.5 rounded-xl bg-[#161b24] border border-stone-800">
              <div className="text-[11px] font-bold uppercase text-stone-400">Wins / Losses</div>
              <div className="text-xl font-black text-stone-100 mt-1">
                {profile.wins} - {profile.losses}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#161b24] border border-stone-800">
              <div className="text-[11px] font-bold uppercase text-stone-400">Win Rate</div>
              <div className="text-xl font-black text-emerald-400 mt-1">{winRate}%</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#161b24] border border-stone-800">
              <div className="text-[11px] font-bold uppercase text-stone-400">Best Streak</div>
              <div className="text-xl font-black text-amber-400 mt-1">{profile.bestStreak}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#161b24] border border-stone-800">
              <div className="text-[11px] font-bold uppercase text-stone-400">Total Pots</div>
              <div className="text-xl font-black text-sky-400 mt-1">{profile.totalPots}</div>
            </div>
          </div>

          {/* Match History */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-stone-400">
              <History className="w-4 h-4 text-sky-400" />
              Match History
            </div>
            {profile.history.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-stone-800 text-xs text-stone-400 text-center">
                No matches played yet.
              </div>
            ) : (
              <div className="divide-y divide-stone-800 rounded-xl border border-stone-800 bg-[#161b24]">
                {profile.history.slice(0, 12).map((h) => (
                  <div key={h.id} className="flex items-center justify-between px-4 py-3 text-xs">
                    <div className="flex items-center gap-3">
                      <Trophy
                        className={`w-4 h-4 ${
                          h.result === 'win' ? 'text-emerald-400' : 'text-stone-500'
                        }`}
                      />
                      <div>
                        <div className="font-bold text-stone-100">
                          {h.result === 'win' ? 'Victory' : 'Defeat'} vs {h.opponentName}
                        </div>
                        <div className="text-stone-400 uppercase">
                          {h.mode} · {h.scoreSummary}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`font-black tabular-nums ${
                        h.eloDelta >= 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}
                    >
                      {h.eloDelta >= 0 ? `+${h.eloDelta}` : h.eloDelta} ELO
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
