import React, { useState } from 'react';
import { motion } from 'motion/react';
import { History, Trophy, User, X } from 'lucide-react';
import { PlayerProfile } from '../game/types';
import { AvatarBadge } from './TitleEmblem';

interface ProfileModalProps {
  profile: PlayerProfile;
  onUpdateName: (name: string) => void;
  onClose: () => void;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({
  profile,
  onUpdateName,
  onClose,
}) => {
  const [editingName, setEditingName] = useState(profile.name);
  const totalGames = profile.wins + profile.losses;
  const winRate = totalGames > 0 ? Math.round((profile.wins / totalGames) * 100) : 0;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-black/75"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-[#11151b] border border-stone-700 shadow-2xl overflow-hidden text-stone-100"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-800 bg-[#0d1015]">
          <div className="flex items-center gap-3">
            <User className="w-5 h-5 text-emerald-400" />
            <h2 className="text-lg font-black tracking-wide">PLAYER PROFILE</h2>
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

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Identity */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-[#161b24] border border-stone-800">
            <div className="flex items-center gap-4">
              <AvatarBadge avatarId={profile.equipped.avatar} size={56} />
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-amber-400">
                  Pro Tour Card
                </div>
                <div className="text-xl font-black">{profile.name}</div>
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
                className="px-3 py-2 rounded-lg bg-[#0d1015] border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-emerald-400"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold uppercase"
              >
                Save
              </button>
            </form>
          </div>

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
