import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Menu,
  MessageSquare,
  RotateCcw,
  RotateCw,
  Send,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CameraPreset,
  ChatMessage,
  MatchRulesState,
  PredictionResult,
  SpinInput,
} from '../game/types';
import { AvatarBadge, BallMiniIcon } from './TitleEmblem';

interface GameHUDProps {
  match: MatchRulesState;
  cameraPreset: CameraPreset;
  soundEnabled: boolean;
  isMyTurn: boolean;
  isSimulating: boolean;
  isPaused: boolean;
  spin: SpinInput;
  pullPower: number;
  prediction: PredictionResult | null;
  crowdBanner?: string | null;
  onlineMessages: ChatMessage[];
  onPullPowerChange: (power: number) => void;
  onShoot: (power: number) => void;
  onSpinChange: (spin: SpinInput) => void;
  onFineAimDelta: (deltaRad: number) => void;
  onRotateCamera: (dYaw: number, dPitch?: number) => void;
  onResetCameraOrbit: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onResetPracticeRack: () => void;
  onResume: () => void;
  onRematch: () => void;
  onExitToMenu: () => void;
  onSendOnlineChat?: (text: string) => void;
  onNextTournamentRound?: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  match,
  cameraPreset,
  soundEnabled,
  isMyTurn,
  isSimulating,
  isPaused,
  spin,
  pullPower,
  prediction,
  crowdBanner,
  onlineMessages,
  onPullPowerChange,
  onShoot,
  onSpinChange,
  onFineAimDelta,
  onRotateCamera,
  onResetCameraOrbit,
  onCycleCamera,
  onToggleMute,
  onTogglePause,
  onResetPracticeRack,
  onResume,
  onRematch,
  onExitToMenu,
  onSendOnlineChat,
  onNextTournamentRound,
}) => {
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [finePower, setFinePower] = useState(0.62);

  const powerTrackRef = useRef<HTMLDivElement | null>(null);
  const spinPadRef = useRef<HTMLDivElement | null>(null);
  const isPullingRef = useRef(false);
  const isSpinningRef = useRef(false);
  const pullStartYRef = useRef(0);
  const lastPowerRef = useRef(0);

  const p1 = match.players[0];
  const p2 = match.players[1];
  const canAct = isMyTurn && !isSimulating && !isPaused && match.winnerIndex === null;

  const updatePullFromClientY = (clientY: number) => {
    const dy = Math.max(0, clientY - pullStartYRef.current);
    const p = Math.min(1, dy / 170);
    lastPowerRef.current = p;
    onPullPowerChange(p);
  };

  const updateSpinFromPointer = (clientX: number, clientY: number) => {
    const el = spinPadRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width * 0.42;
    let sx = (clientX - cx) / radius;
    let sy = -(clientY - cy) / radius;
    const mag = Math.hypot(sx, sy);
    if (mag > 1) {
      sx /= mag;
      sy /= mag;
    }
    onSpinChange({ x: Number(sx.toFixed(2)), y: Number(sy.toFixed(2)) });
  };

  const renderGroupLabel = (idx: 0 | 1) => {
    if (match.mode === '8ball') {
      const grp = match.players[idx].group;
      if (!grp) return 'OPEN';
      return grp === 'solids' ? 'SOLIDS 1-7' : 'STRIPES 9-15';
    }
    if (match.mode === '9ball') return `TARGET #${match.lowestTargetBall}`;
    if (match.mode === 'snooker') {
      return match.snookerPhase === 'red'
        ? `REDS (${match.snookerRedsRemaining})`
        : match.snookerPhase === 'color'
          ? 'COLOR'
          : 'CLEAR COLORS';
    }
    return 'FREE TABLE';
  };

  const formatPottedLabel = (count: number) =>
    match.mode === '8ball' ? `${count}/7` : `${count}`;

  const spinLabel = (() => {
    const parts: string[] = [];
    if (spin.y > 0.25) parts.push('Top');
    else if (spin.y < -0.25) parts.push('Back');
    if (spin.x < -0.25) parts.push('Left');
    else if (spin.x > 0.25) parts.push('Right');
    return parts.length > 0 ? parts.join(' · ') : 'Center';
  })();

  const isGameOver = match.winnerIndex !== null;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none flex flex-col justify-between p-1.5 sm:p-4 [@media(max-height:520px)]:p-1.5">
      {/* TOP BAR (Players, Live Potted Ball Counts, Score, Utility Icons) */}
      <motion.div
        initial={{ opacity: 0, y: -18 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        className="flex flex-col items-center gap-1 [@media(max-height:520px)]:gap-0.5 w-full"
      >
        <div className="w-full max-w-5xl flex items-center justify-between gap-1 sm:gap-2">
          {/* Left: Menu + Player 1 */}
          <motion.div
            animate={{
              borderColor: match.currentTurn === 0 && !isGameOver ? 'rgba(52, 211, 153, 0.75)' : 'rgba(68, 64, 60, 0.8)',
              scale: match.currentTurn === 0 && !isGameOver ? 1.015 : 1,
            }}
            transition={{ duration: 0.25 }}
            className="pointer-events-auto min-w-0 flex items-center gap-1.5 sm:gap-2.5 bg-[#10141a]/92 border rounded-xl px-1.5 sm:px-2.5 py-1 sm:py-1.5 shadow-lg"
          >
            <button
              type="button"
              onClick={onTogglePause}
              aria-label="Pause Menu"
              tabIndex={-1}
              className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 flex items-center justify-center rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="shrink-0">
              <AvatarBadge avatarId={p1.avatarId} size={30} active={match.currentTurn === 0 && !isGameOver} />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <span className="text-[11px] sm:text-sm font-black text-stone-100 truncate max-w-[58px] sm:max-w-[120px]">
                  {p1.name}
                </span>
                <span
                  data-testid="p1-potted-count"
                  aria-label={`${p1.name} potted ${p1.pottedBalls.length} balls`}
                  className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-black text-emerald-300 tabular-nums shrink-0"
                >
                  {formatPottedLabel(p1.pottedBalls.length)}
                </span>
                <span className="text-[10px] font-bold uppercase text-amber-300 hidden lg:inline">
                  {renderGroupLabel(0)}
                </span>
              </div>
              <div className="flex items-center gap-0.5 mt-0.5 h-3.5 sm:h-4">
                {p1.pottedBalls.slice(-5).map((id) => (
                  <motion.div
                    key={id}
                    initial={{ scale: 0, rotate: -90 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 450, damping: 20 }}
                  >
                    <BallMiniIcon num={id} size={13} />
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.div>

          {/* Center Scoreboard */}
          <div className="flex flex-col items-center px-2 sm:px-4 py-1 rounded-xl bg-[#10141a]/92 border border-[#d4af37]/40 shadow-lg shrink-0">
            <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-amber-400">
              {match.mode.toUpperCase()}
            </div>
            <motion.div
              key={`${p1.score}-${p2.score}`}
              initial={{ scale: 1.25, color: '#fbbf24' }}
              animate={{ scale: 1, color: '#ffffff' }}
              transition={{ type: 'spring', stiffness: 360, damping: 22 }}
              className="text-sm sm:text-xl font-black tabular-nums leading-tight whitespace-nowrap"
            >
              {p1.score} - {p2.score}
            </motion.div>
          </div>

          {/* Right: Player 2 (always visible on all viewports) + Desktop Utility Controls */}
          <motion.div
            animate={{
              borderColor: match.currentTurn === 1 && !isGameOver ? 'rgba(52, 211, 153, 0.75)' : 'rgba(68, 64, 60, 0.8)',
              scale: match.currentTurn === 1 && !isGameOver ? 1.015 : 1,
            }}
            transition={{ duration: 0.25 }}
            className="pointer-events-auto min-w-0 flex items-center gap-1.5 sm:gap-2.5 bg-[#10141a]/92 border rounded-xl px-1.5 sm:px-2.5 py-1 sm:py-1.5 shadow-lg"
          >
            {match.mode !== 'practice' ? (
              <>
                <div className="min-w-0 text-right">
                  <div className="flex items-center justify-end gap-1">
                    <span className="text-[10px] font-bold uppercase text-amber-300 hidden lg:inline">
                      {renderGroupLabel(1)}
                    </span>
                    <span
                      data-testid="p2-potted-count"
                      aria-label={`${p2.name} potted ${p2.pottedBalls.length} balls`}
                      className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-500/40 text-[10px] font-black text-sky-300 tabular-nums shrink-0"
                    >
                      {formatPottedLabel(p2.pottedBalls.length)}
                    </span>
                    <span className="text-[11px] sm:text-sm font-black text-stone-100 truncate max-w-[58px] sm:max-w-[110px]">
                      {p2.name}
                    </span>
                  </div>
                  <div className="flex items-center justify-end gap-0.5 mt-0.5 h-3.5 sm:h-4">
                    {p2.pottedBalls.slice(-5).map((id) => (
                      <motion.div
                        key={id}
                        initial={{ scale: 0, rotate: 90 }}
                        animate={{ scale: 1, rotate: 0 }}
                        transition={{ type: 'spring', stiffness: 450, damping: 20 }}
                      >
                        <BallMiniIcon num={id} size={13} />
                      </motion.div>
                    ))}
                  </div>
                </div>
                <div className="shrink-0">
                  <AvatarBadge avatarId={p2.avatarId} size={30} active={match.currentTurn === 1 && !isGameOver} />
                </div>
              </>
            ) : (
              <button
                type="button"
                onClick={onResetPracticeRack}
                aria-label="Re-rack Practice Table"
                tabIndex={-1}
                className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200"
              >
                <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
                <span className="hidden sm:inline">Re-Rack</span>
              </button>
            )}

            {/* Utility buttons shown inline on sm+ */}
            <div className="hidden sm:flex items-center gap-1.5">
              <button
                type="button"
                onClick={onCycleCamera}
                aria-label={`Camera Mode: ${cameraPreset}`}
                tabIndex={-1}
                className="flex items-center gap-1 px-2.5 h-8 sm:h-9 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 text-[11px] font-bold uppercase"
              >
                <Camera className="w-4 h-4 text-sky-400" />
                <span className="hidden md:inline">{cameraPreset}</span>
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                aria-label={soundEnabled ? 'Mute Audio' : 'Unmute Audio'}
                tabIndex={-1}
                className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200"
              >
                {soundEnabled ? <Volume2 className="w-4 h-4 text-amber-400" /> : <VolumeX className="w-4 h-4 text-stone-400" />}
              </button>

              {match.opponentType === 'online' && (
                <button
                  type="button"
                  onClick={() => setChatOpen((v) => !v)}
                  aria-label="Toggle Match Chat"
                  tabIndex={-1}
                  className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg bg-stone-800 hover:bg-stone-700 text-emerald-400"
                >
                  <MessageSquare className="w-4 h-4" />
                </button>
              )}
            </div>
          </motion.div>
        </div>

        {/* Turn / Foul Status + Camera Rotation Strip */}
        <div className="w-full max-w-5xl flex flex-wrap items-center justify-center gap-1.5">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${match.statusMessage}-${match.foulMessage ?? ''}-${match.ballInHand}`}
              initial={{ opacity: 0, y: -6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.2 }}
              className={`px-3 py-0.5 sm:py-1 rounded-lg text-[11px] sm:text-xs font-bold tracking-wide shadow ${
                match.foulMessage
                  ? 'bg-red-900/95 border border-red-400/60 text-red-100'
                  : match.ballInHand && isMyTurn
                    ? 'bg-amber-500 text-stone-950'
                    : 'bg-[#10141a]/88 border border-stone-700/70 text-stone-200'
              }`}
            >
              {match.ballInHand && isMyTurn
                ? `${match.statusMessage} — Drag Cue Ball on Table to Place`
                : match.statusMessage}
              {prediction?.hitType === 'ball' && !prediction.isLegalTarget && canAct && (
                <span className="ml-2 text-red-300 uppercase">· Illegal Target</span>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Compact 3D View Rotation & Mobile Utility Controls */}
          <div className="pointer-events-auto flex items-center gap-1 bg-[#10141a]/92 border border-stone-700/80 rounded-lg px-1.5 py-0.5 shadow">
            <button
              type="button"
              onClick={() => onRotateCamera(-0.32, 0)}
              aria-label="Rotate Camera Left"
              tabIndex={-1}
              className="w-7 h-7 flex items-center justify-center rounded bg-stone-800 hover:bg-stone-700 text-stone-200"
            >
              <RotateCcw className="w-3.5 h-3.5 text-sky-400" />
            </button>
            <button
              type="button"
              onClick={() => onRotateCamera(0.32, 0)}
              aria-label="Rotate Camera Right"
              tabIndex={-1}
              className="w-7 h-7 flex items-center justify-center rounded bg-stone-800 hover:bg-stone-700 text-stone-200"
            >
              <RotateCw className="w-3.5 h-3.5 text-sky-400" />
            </button>
            <button
              type="button"
              onClick={onResetCameraOrbit}
              aria-label="Reset Camera Angle"
              tabIndex={-1}
              className="px-2 h-7 flex items-center gap-1 rounded bg-stone-800 hover:bg-stone-700 text-[10px] font-bold uppercase text-stone-200"
            >
              <Compass className="w-3 h-3 text-amber-400" />
              <span className="hidden sm:inline">Center</span>
            </button>
            <button
              type="button"
              onClick={onCycleCamera}
              aria-label={`Switch Camera View (${cameraPreset})`}
              tabIndex={-1}
              className="sm:hidden px-2 h-7 flex items-center gap-1 rounded bg-stone-800 hover:bg-stone-700 text-[10px] font-bold uppercase text-sky-300"
            >
              <Camera className="w-3 h-3" />
              {cameraPreset}
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={soundEnabled ? 'Mute Audio Mobile' : 'Unmute Audio Mobile'}
              tabIndex={-1}
              className="sm:hidden w-7 h-7 flex items-center justify-center rounded bg-stone-800 hover:bg-stone-700 text-stone-200"
            >
              {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-amber-400" /> : <VolumeX className="w-3.5 h-3.5 text-stone-400" />}
            </button>
            {match.opponentType === 'online' && (
              <button
                type="button"
                onClick={() => setChatOpen((v) => !v)}
                aria-label="Toggle Match Chat Mobile"
                tabIndex={-1}
                className="sm:hidden w-7 h-7 flex items-center justify-center rounded bg-stone-800 hover:bg-stone-700 text-emerald-400"
              >
                <MessageSquare className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Crowd Applause Live Celebration Toast */}
        <AnimatePresence>
          {crowdBanner && (
            <motion.div
              key={crowdBanner}
              initial={{ opacity: 0, scale: 0.78, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: -10 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
              className="flex items-center gap-1.5 px-4 py-1 rounded-xl bg-[#d4af37] text-stone-950 font-black text-xs uppercase tracking-wider shadow-xl"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {crowdBanner}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* MIDDLE ROW: Left Power Meter + Right Spin & Fine Aim (Responsive for Portrait & Landscape) */}
      <div className="flex items-center justify-between my-auto">
        {/* LEFT: Pull-Back Cue Power Slider */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: canAct ? 1 : 0.4, x: 0 }}
          transition={{ duration: 0.25 }}
          className={`pointer-events-auto flex flex-col items-center gap-1.5 sm:gap-2 ${
            canAct ? '' : 'pointer-events-none'
          }`}
        >
          <div
            ref={powerTrackRef}
            onPointerDown={(e) => {
              if (!canAct) return;
              isPullingRef.current = true;
              pullStartYRef.current = e.clientY;
              lastPowerRef.current = 0.08;
              onPullPowerChange(0.08);
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!isPullingRef.current) return;
              updatePullFromClientY(e.clientY);
            }}
            onPointerUp={(e) => {
              if (!isPullingRef.current) return;
              isPullingRef.current = false;
              (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
              const shotPwr = lastPowerRef.current;
              onPullPowerChange(0);
              if (shotPwr >= 0.08) {
                onShoot(shotPwr);
              }
            }}
            className="relative w-11 sm:w-14 h-40 sm:h-60 [@media(max-height:520px)]:h-28 rounded-2xl bg-[#11151b]/92 border-2 border-stone-600 flex flex-col items-center justify-between py-1.5 sm:py-2 cursor-ns-resize touch-none shadow-xl"
            aria-label="Drag down and release to shoot"
            role="slider"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(pullPower * 100)}
          >
            <span className="text-[10px] font-black text-stone-400 tabular-nums">
              {Math.round(pullPower * 100)}%
            </span>

            {/* Visual Cue-Power Fill Bar */}
            <div className="relative w-5 sm:w-6 flex-1 my-1 rounded-lg bg-[#1d232d] overflow-hidden border border-stone-700">
              <div
                className="absolute top-0 left-0 right-0 rounded-t-lg transition-none"
                style={{
                  height: `${Math.round(pullPower * 100)}%`,
                  background:
                    pullPower > 0.75
                      ? '#ef4444'
                      : pullPower > 0.45
                        ? '#f59e0b'
                        : '#22c55e',
                }}
              />
              <div
                className="absolute left-0 right-0 h-3 bg-stone-200 border-y border-stone-500 rounded-sm"
                style={{ top: `calc(${Math.min(92, Math.round(pullPower * 92))}%)` }}
              />
            </div>

            <span className="text-[9px] sm:text-[10px] font-black text-amber-400 tracking-wider">MAX</span>
          </div>

          {/* Quick Shoot Button */}
          <div className="flex flex-col items-center gap-1">
            <motion.button
              type="button"
              disabled={!canAct}
              whileHover={canAct ? { scale: 1.05 } : undefined}
              whileTap={canAct ? { scale: 0.94 } : undefined}
              onClick={() => onShoot(finePower)}
              className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-[#d4af37] hover:bg-[#e5c150] text-[#111419] text-[11px] sm:text-xs font-black uppercase tracking-wider shadow-lg"
            >
              Shoot
            </motion.button>
            <input
              type="range"
              min={0.15}
              max={1}
              step={0.05}
              value={finePower}
              onChange={(e) => setFinePower(Number(e.target.value))}
              aria-label="Quick shot power"
              className="w-12 sm:w-14 accent-amber-400 [@media(max-height:520px)]:hidden"
            />
          </div>
        </motion.div>

        {/* RIGHT: Cue Ball Spin Selector & Fine Aim Vernier */}
        <motion.div
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: canAct ? 1 : 0.4, x: 0 }}
          transition={{ duration: 0.25 }}
          className={`pointer-events-auto flex flex-col items-center gap-1.5 sm:gap-2.5 ${
            canAct ? '' : 'pointer-events-none'
          }`}
        >
          {/* Cue Ball Spin Pad */}
          <div className="flex flex-col items-center gap-1 bg-[#11151b]/92 border border-stone-700 rounded-2xl p-1.5 sm:p-2 shadow-xl">
            <div
              ref={spinPadRef}
              onPointerDown={(e) => {
                isSpinningRef.current = true;
                updateSpinFromPointer(e.clientX, e.clientY);
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!isSpinningRef.current) return;
                updateSpinFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={(e) => {
                isSpinningRef.current = false;
                (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
              }}
              className="relative w-12 h-12 sm:w-16 sm:h-16 [@media(max-height:520px)]:w-11 [@media(max-height:520px)]:h-11 rounded-full bg-stone-100 border-2 border-stone-400 shadow-inner cursor-crosshair touch-none"
              aria-label="Cue ball spin contact point"
            >
              <div className="absolute inset-x-2 top-1/2 h-px bg-stone-300" />
              <div className="absolute inset-y-2 left-1/2 w-px bg-stone-300" />
              <div
                className="absolute w-3.5 h-3.5 rounded-full bg-red-600 border border-white shadow -translate-x-1/2 -translate-y-1/2"
                style={{
                  left: `${50 + spin.x * 38}%`,
                  top: `${50 - spin.y * 38}%`,
                }}
              />
            </div>

            <div className="text-[9px] font-black uppercase tracking-wider text-amber-300">
              {spinLabel}
            </div>

            <button
              type="button"
              onClick={() => onSpinChange({ x: 0, y: 0 })}
              className="text-[9px] sm:text-[10px] font-bold uppercase text-stone-300 hover:text-amber-300"
            >
              Reset
            </button>
          </div>

          {/* Fine Aim Micro-Adjusters */}
          <div className="flex flex-col items-center gap-1 bg-[#11151b]/92 border border-stone-700 rounded-2xl p-1.5 sm:p-2 shadow-xl">
            <Crosshair className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-sky-400" />
            <div className="flex gap-1">
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => onFineAimDelta(-0.015)}
                aria-label="Fine aim left"
                className="w-7 h-8 sm:w-8 sm:h-9 flex items-center justify-center rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-100"
              >
                <ChevronLeft className="w-4 h-4" />
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.9 }}
                onClick={() => onFineAimDelta(0.015)}
                aria-label="Fine aim right"
                className="w-7 h-8 sm:w-8 sm:h-9 flex items-center justify-center rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-100"
              >
                <ChevronRight className="w-4 h-4" />
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>

      {/* BOTTOM CONTROL HINT */}
      <div className="mx-auto w-fit px-3 py-0.5 rounded-md bg-[#10141a]/82 text-center text-[10px] sm:text-[11px] font-medium text-stone-200/90 [@media(max-height:520px)]:hidden">
        Drag to Aim & Tilt · Rotate Icons / Right-Drag 360° · Pull Left Meter to Shoot · Space Shoot
      </div>

      {/* ONLINE IN-MATCH CHAT DRAWER */}
      <AnimatePresence>
        {match.opponentType === 'online' && chatOpen && onSendOnlineChat && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className="pointer-events-auto fixed bottom-12 right-4 w-72 h-64 rounded-xl bg-[#11151b]/95 border border-emerald-500/40 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-3 py-2 border-b border-stone-800 text-xs font-bold uppercase text-emerald-400 flex justify-between items-center">
              <span>Table Chat</span>
              <button type="button" onClick={() => setChatOpen(false)} className="text-stone-400 hover:text-white">
                Close
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 text-xs">
              {onlineMessages.map((m) => (
                <div key={m.id} className={m.system ? 'text-amber-300 italic' : 'text-stone-200'}>
                  {!m.system && <strong className="text-emerald-400 mr-1">{m.senderName}:</strong>}
                  {m.text}
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatText.trim()) return;
                onSendOnlineChat(chatText.trim());
                setChatText('');
              }}
              className="p-2 border-t border-stone-800 flex gap-1.5"
            >
              <input
                type="text"
                value={chatText}
                onChange={(e) => setChatText(e.target.value)}
                placeholder="Message..."
                aria-label="In-match chat"
                className="flex-1 px-2.5 py-1.5 rounded bg-[#0c0f14] border border-stone-700 text-xs text-white"
              />
              <button type="submit" aria-label="Send" className="px-2.5 py-1.5 rounded bg-emerald-600 text-white">
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* PAUSE MODAL */}
      <AnimatePresence>
        {isPaused && !isGameOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 360, damping: 26 }}
              className="w-full max-w-sm p-6 rounded-2xl bg-[#11151b] border border-[#d4af37]/40 shadow-2xl text-center space-y-4"
            >
              <h2 className="text-xl font-black text-stone-100 tracking-wide">MATCH PAUSED</h2>
              <p className="text-xs text-stone-400">
                {match.mode.toUpperCase()} · Shot #{match.shotCount}
              </p>
              <div className="space-y-2.5 pt-2">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={onResume}
                  className="w-full py-3 rounded-xl bg-[#d4af37] hover:bg-[#e5c150] text-stone-950 font-black text-xs uppercase tracking-widest"
                >
                  Resume Match
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={onRematch}
                  className="w-full py-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 font-bold text-xs uppercase tracking-widest"
                >
                  Restart Table
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  onClick={onExitToMenu}
                  className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 font-bold text-xs uppercase tracking-widest"
                >
                  Main Menu
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* VICTORY / GAME OVER MODAL */}
      <AnimatePresence>
        {isGameOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/75"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ type: 'spring', stiffness: 300, damping: 24 }}
              className="w-full max-w-md p-6 rounded-2xl bg-[#11151b] border border-[#d4af37]/50 shadow-2xl text-center space-y-5"
            >
              <motion.div
                initial={{ scale: 0, rotate: -25 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: 'spring', stiffness: 360, damping: 18, delay: 0.1 }}
                className="flex justify-center"
              >
                <div className="w-14 h-14 rounded-full bg-amber-500/20 border border-amber-400 flex items-center justify-center">
                  <Trophy className="w-7 h-7 text-amber-400" />
                </div>
              </motion.div>
              <div>
                <div className="text-xs font-black uppercase tracking-widest text-amber-400">
                  {match.winnerIndex === 0 ? 'VICTORY · CROWD OVATION' : 'MATCH COMPLETE'}
                </div>
                <h2 className="text-2xl font-black text-white mt-1">
                  {match.players[match.winnerIndex!].name} Wins!
                </h2>
                <p className="text-xs text-stone-300 mt-1">{match.winReason}</p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-center tabular-nums">
                <div className="p-3 rounded-xl bg-[#161b24] border border-stone-800">
                  <div className="text-[10px] font-bold uppercase text-stone-400">Score</div>
                  <div className="text-lg font-black text-white">
                    {p1.score} - {p2.score}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#161b24] border border-stone-800">
                  <div className="text-[10px] font-bold uppercase text-stone-400">Shots</div>
                  <div className="text-lg font-black text-sky-400">{match.shotCount}</div>
                </div>
                <div className="p-3 rounded-xl bg-[#161b24] border border-stone-800">
                  <div className="text-[10px] font-bold uppercase text-stone-400">Reward</div>
                  <div className="text-lg font-black text-emerald-400">
                    +{match.winnerIndex === 0 ? 150 : 35}
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                {match.isTournamentMatch &&
                  match.winnerIndex === 0 &&
                  (match.tournamentRound ?? 0) < 2 &&
                  onNextTournamentRound && (
                    <motion.button
                      type="button"
                      data-start="true"
                      whileTap={{ scale: 0.96 }}
                      onClick={onNextTournamentRound}
                      className="flex-1 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-black text-xs uppercase tracking-widest"
                    >
                      Next Round
                    </motion.button>
                  )}
                <motion.button
                  type="button"
                  data-start="true"
                  whileTap={{ scale: 0.96 }}
                  onClick={onRematch}
                  className="flex-1 py-3 rounded-xl bg-[#d4af37] hover:bg-[#e5c150] text-stone-950 font-black text-xs uppercase tracking-widest"
                >
                  Play Again
                </motion.button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  onClick={onExitToMenu}
                  className="flex-1 py-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 font-bold text-xs uppercase tracking-widest"
                >
                  Main Menu
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
