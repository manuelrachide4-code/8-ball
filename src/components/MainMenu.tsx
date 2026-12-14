import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  Check,
  Cpu,
  Globe,
  Pencil,
  Play,
  Settings,
  ShoppingBag,
  Sparkles,
  Target,
  Trophy,
  User,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { getClaimableDailyCount } from '../game/missions';
import { AIDifficulty, GameMode, OpponentType, PlayerProfile } from '../game/types';
import { useOnlineStatus } from '../hooks/usePWAInstall';
import { PWAInstallButton } from './PWAInstallButton';
import { AvatarBadge, TitleEmblem } from './TitleEmblem';

interface MainMenuProps {
  profile: PlayerProfile;
  onUpdateName: (name: string) => void;
  onStartMatch: (params: {
    mode: GameMode;
    opponentType: OpponentType;
    aiDifficulty: AIDifficulty;
    isTournamentMatch?: boolean;
    tournamentRound?: number;
  }) => void;
  onOpenOnline: () => void;
  onOpenShop: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
}

const TOURNAMENT_ROUNDS = [
  { round: 0, title: 'Quarterfinal', opponent: 'Leo Mercer', elo: 1120, difficulty: 'easy' as AIDifficulty, prize: 250 },
  { round: 1, title: 'Semifinal', opponent: 'Elena Vance', elo: 1380, difficulty: 'medium' as AIDifficulty, prize: 500 },
  { round: 2, title: 'Grand Final', opponent: 'Viktor Kael', elo: 1650, difficulty: 'hard' as AIDifficulty, prize: 1000 },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  profile,
  onUpdateName,
  onStartMatch,
  onOpenOnline,
  onOpenShop,
  onOpenProfile,
  onOpenSettings,
}) => {
  const [subPanel, setSubPanel] = useState<'home' | 'play' | 'tournament'>('home');
  const [selectedMode, setSelectedMode] = useState<GameMode>('8ball');
  const [selectedOpponent, setSelectedOpponent] = useState<OpponentType>('ai');
  const [selectedDifficulty, setSelectedDifficulty] = useState<AIDifficulty>('medium');
  const [editingNick, setEditingNick] = useState(false);
  const [nickDraft, setNickDraft] = useState(profile.name);
  const isOnline = useOnlineStatus();
  const claimableDaily = getClaimableDailyCount(profile);

  const commitNickname = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nickDraft.trim().slice(0, 24);
    if (trimmed) {
      onUpdateName(trimmed);
    } else {
      setNickDraft(profile.name);
    }
    setEditingNick(false);
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-8 [@media(max-height:520px)]:p-2.5 overflow-y-auto">
      {/* Top Bar: Compact Profile + Direct Nickname Creator, Install/Shortcut & Utility Controls */}
      <motion.div
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        className="flex items-center justify-between gap-3"
      >
        <div className="pointer-events-auto flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#111419]/92 border border-[#d4af37]/30 hover:border-[#d4af37] transition-colors">
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Open Player Card"
            className="flex items-center gap-2.5 text-left"
          >
            <AvatarBadge avatarId={profile.equipped.avatar} size={36} />
            {!editingNick && (
              <div>
                <div className="text-sm font-bold text-stone-100 leading-tight">{profile.name}</div>
                <div className="text-xs text-amber-300/90 font-semibold tabular-nums">
                  ELO {profile.elo} · {profile.coins} Coins
                </div>
              </div>
            )}
          </button>

          {editingNick ? (
            <form onSubmit={commitNickname} className="flex items-center gap-1.5">
              <input
                type="text"
                value={nickDraft}
                onChange={(e) => setNickDraft(e.target.value)}
                aria-label="Player Nickname"
                placeholder="Your Nick..."
                maxLength={24}
                autoFocus
                className="w-32 sm:w-40 px-2.5 py-1 rounded-lg bg-[#0b0e13] border border-[#d4af37]/60 text-xs font-bold text-stone-100 focus:outline-none focus:border-emerald-400"
              />
              <button
                type="submit"
                aria-label="Save Nickname"
                className="p-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label="Cancel Nickname Edit"
                onClick={() => {
                  setNickDraft(profile.name);
                  setEditingNick(false);
                }}
                className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                setNickDraft(profile.name);
                setEditingNick(true);
              }}
              aria-label="Edit Nickname"
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-800/90 hover:bg-stone-700 border border-stone-600/70 text-[11px] font-bold text-amber-300 transition-colors"
            >
              <Pencil className="w-3 h-3" />
              <span>{profile.name === 'Player One' ? 'Nick' : 'Edit'}</span>
            </button>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {!isOnline && (
            <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-amber-950/90 border border-amber-500/40 text-amber-300 text-xs font-bold">
              <WifiOff className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Offline Ready</span>
            </div>
          )}
          <PWAInstallButton />
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={onOpenShop}
            aria-label="Open Customization Shop"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#111419]/90 border border-stone-700 hover:border-amber-400/70 text-stone-100 text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <ShoppingBag className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">Shop</span>
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={onOpenProfile}
            aria-label="Open Player Profile"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#111419]/90 border border-stone-700 hover:border-amber-400/70 text-stone-100 text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <User className="w-4 h-4 text-emerald-400" />
            <span className="hidden sm:inline">Profile</span>
            {claimableDaily > 0 && (
              <span
                aria-label={`${claimableDaily} daily rewards ready`}
                className="px-1.5 py-0.5 rounded bg-amber-400 text-stone-950 text-[10px] font-black tabular-nums leading-none"
              >
                {claimableDaily}
              </span>
            )}
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            onClick={onOpenSettings}
            aria-label="Open Settings"
            className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#111419]/90 border border-stone-700 hover:border-amber-400/70 text-stone-100 text-xs font-bold uppercase tracking-wider transition-colors"
          >
            <Settings className="w-4 h-4 text-sky-400" />
            <span className="hidden sm:inline">Settings</span>
          </motion.button>
        </div>
      </motion.div>

      {/* Main Left-Third Stage Area (leaves center/right 3D table & cheering lounge crowd open!) */}
      <div className="my-auto max-w-md w-full pointer-events-auto">
        <AnimatePresence mode="wait">
          {subPanel === 'home' && (
            <motion.div
              key="home"
              initial={{ opacity: 0, x: -24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ type: 'spring', stiffness: 320, damping: 28 }}
              className="space-y-4 sm:space-y-6 [@media(max-height:520px)]:space-y-2.5"
            >
              <motion.div
                initial={{ opacity: 0, y: 10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.4 }}
              >
                <TitleEmblem />
              </motion.div>

              <div className="grid grid-cols-1 gap-2.5">
                {/* Primary CTA */}
                <motion.button
                  type="button"
                  data-start="true"
                  whileHover={{ scale: 1.02, y: -1 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setSubPanel('play')}
                  className="group flex items-center justify-between px-6 py-4 rounded-xl bg-[#d4af37] hover:bg-[#e5c150] text-[#111419] font-black text-lg tracking-wide shadow-xl transition-colors"
                >
                  <span className="flex items-center gap-3">
                    <Play className="w-5 h-5 fill-current" />
                    PLAY
                  </span>
                  <span className="text-xs font-bold uppercase tracking-widest opacity-80">
                    8-Ball · 9-Ball · Snooker
                  </span>
                </motion.button>

                <div className="grid grid-cols-2 gap-2.5">
                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={onOpenOnline}
                    className="flex items-center gap-2.5 px-4 py-3.5 rounded-xl bg-[#111419]/92 hover:bg-[#191e26] border border-emerald-500/40 hover:border-emerald-400 text-stone-100 font-bold text-sm tracking-wide transition-colors"
                  >
                    <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                    ONLINE MATCH
                  </motion.button>

                  <motion.button
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() =>
                      onStartMatch({
                        mode: 'practice',
                        opponentType: 'local',
                        aiDifficulty: 'medium',
                      })
                    }
                    className="flex items-center gap-2.5 px-4 py-3.5 rounded-xl bg-[#111419]/92 hover:bg-[#191e26] border border-stone-700 hover:border-sky-400 text-stone-100 font-bold text-sm tracking-wide transition-colors"
                  >
                    <Target className="w-4 h-4 text-sky-400 shrink-0" />
                    PRACTICE
                  </motion.button>
                </div>

                <motion.button
                  type="button"
                  whileHover={{ scale: 1.015 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setSubPanel('tournament')}
                  className="flex items-center justify-between px-4 py-3.5 rounded-xl bg-[#111419]/92 hover:bg-[#191e26] border border-stone-700 hover:border-amber-400 text-stone-100 font-bold text-sm tracking-wide transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    <Trophy className="w-4 h-4 text-amber-400" />
                    TOURNAMENT
                  </span>
                  <span className="text-xs text-amber-300/90 tabular-nums">
                    Round {Math.min(profile.tournamentStage + 1, 3)} / 3
                  </span>
                </motion.button>
              </div>
            </motion.div>
          )}

          {subPanel === 'play' && (
            <motion.div
              key="play"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ type: 'spring', stiffness: 340, damping: 28 }}
              className="p-5 rounded-2xl bg-[#111419]/95 border border-[#d4af37]/35 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-black text-stone-100 tracking-wide">MATCH SETUP</h2>
                <button
                  type="button"
                  onClick={() => setSubPanel('home')}
                  className="text-xs font-bold text-stone-400 hover:text-stone-100 uppercase tracking-wider"
                >
                  Back
                </button>
              </div>

              {/* Game Mode */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-stone-400 mb-2">
                  Game Discipline
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: '8ball', label: '8-Ball' },
                      { id: '9ball', label: '9-Ball' },
                      { id: 'snooker', label: 'Snooker' },
                    ] as Array<{ id: GameMode; label: string }>
                  ).map((m) => (
                    <motion.button
                      key={m.id}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => setSelectedMode(m.id)}
                      className={`py-2.5 px-3 rounded-lg text-xs font-bold uppercase tracking-wider border transition-colors ${
                        selectedMode === m.id
                          ? 'bg-emerald-600 border-emerald-400 text-white'
                          : 'bg-[#1a1f28] border-stone-700 text-stone-300 hover:border-stone-500'
                      }`}
                    >
                      {m.label}
                    </motion.button>
                  ))}
                </div>
              </div>

              {/* Opponent */}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-stone-400 mb-2">
                  Opponent
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setSelectedOpponent('ai')}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold uppercase tracking-wider border ${
                      selectedOpponent === 'ai'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-[#1a1f28] border-stone-700 text-stone-300'
                    }`}
                  >
                    <Cpu className="w-4 h-4" />
                    Vs Computer
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => setSelectedOpponent('local')}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold uppercase tracking-wider border ${
                      selectedOpponent === 'local'
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-[#1a1f28] border-stone-700 text-stone-300'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    2P Same Device
                  </motion.button>
                </div>
              </div>

              {/* AI Difficulty */}
              {selectedOpponent === 'ai' && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-widest text-stone-400 mb-2">
                    AI Difficulty
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['easy', 'medium', 'hard'] as AIDifficulty[]).map((diff) => (
                      <motion.button
                        key={diff}
                        type="button"
                        whileTap={{ scale: 0.96 }}
                        onClick={() => setSelectedDifficulty(diff)}
                        className={`py-2 px-3 rounded-lg text-xs font-bold uppercase tracking-wider border ${
                          selectedDifficulty === diff
                            ? 'bg-sky-600 border-sky-400 text-white'
                            : 'bg-[#1a1f28] border-stone-700 text-stone-300'
                        }`}
                      >
                        {diff}
                      </motion.button>
                    ))}
                  </div>
                </div>
              )}

              <motion.button
                type="button"
                data-start="true"
                whileHover={{ scale: 1.015 }}
                whileTap={{ scale: 0.98 }}
                onClick={() =>
                  onStartMatch({
                    mode: selectedMode,
                    opponentType: selectedOpponent,
                    aiDifficulty: selectedDifficulty,
                  })
                }
                className="w-full py-3.5 rounded-xl bg-[#d4af37] hover:bg-[#e5c150] text-[#111419] font-black text-sm uppercase tracking-widest shadow-lg transition-colors"
              >
                Start Match
              </motion.button>
            </motion.div>
          )}

          {subPanel === 'tournament' && (
            <motion.div
              key="tournament"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ type: 'spring', stiffness: 340, damping: 28 }}
              className="p-5 rounded-2xl bg-[#111419]/95 border border-[#d4af37]/35 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-black text-stone-100 flex items-center gap-2">
                  <Award className="w-5 h-5 text-amber-400" />
                  MASTERS TOURNAMENT
                </h2>
                <button
                  type="button"
                  onClick={() => setSubPanel('home')}
                  className="text-xs font-bold text-stone-400 hover:text-stone-100 uppercase tracking-wider"
                >
                  Back
                </button>
              </div>

              <div className="space-y-2.5">
                {TOURNAMENT_ROUNDS.map((r) => {
                  const locked = r.round > profile.tournamentStage;
                  const cleared = r.round < profile.tournamentStage;
                  return (
                    <div
                      key={r.round}
                      className={`flex items-center justify-between p-3 rounded-xl border ${
                        locked
                          ? 'bg-[#151820]/60 border-stone-800 opacity-60'
                          : 'bg-[#181d26] border-amber-500/35'
                      }`}
                    >
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                          {r.title} {cleared ? '· Cleared' : ''}
                        </div>
                        <div className="text-sm font-bold text-stone-100">{r.opponent}</div>
                        <div className="text-xs text-stone-400 tabular-nums">
                          ELO {r.elo} · Prize +{r.prize} Coins
                        </div>
                      </div>
                      <motion.button
                        type="button"
                        disabled={locked}
                        whileTap={locked ? undefined : { scale: 0.95 }}
                        onClick={() =>
                          onStartMatch({
                            mode: '8ball',
                            opponentType: 'ai',
                            aiDifficulty: r.difficulty,
                            isTournamentMatch: true,
                            tournamentRound: r.round,
                          })
                        }
                        className={`px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider ${
                          locked
                            ? 'bg-stone-800 text-stone-500 cursor-not-allowed'
                            : 'bg-[#d4af37] hover:bg-[#e5c150] text-[#111419]'
                        }`}
                      >
                        {locked ? 'Locked' : cleared ? 'Replay' : 'Play'}
                      </motion.button>
                    </div>
                  );
                })}
              </div>
              {profile.tournamentStage >= 3 && (
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                  <Sparkles className="w-4 h-4" />
                  Championship Trophy Unlocked!
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div aria-hidden="true" />
    </div>
  );
};
