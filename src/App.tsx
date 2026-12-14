import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AIDifficulty,
  BallState,
  CameraPreset,
  ChatMessage,
  CustomizationItem,
  GameMode,
  MatchHistoryEntry,
  MatchRulesState,
  OnlineRoom,
  OpponentType,
  PlayerProfile,
  PredictionResult,
  ScreenView,
  ShotInput,
  SpinInput,
  TurnResolutionInput,
  UserPreferences,
} from './game/types';
import {
  createInitialRack,
  getTableDims,
} from './game/physics';
import {
  createInitialMatchState,
  getLegalTargetChecker,
  getSnookerSpotPosition,
  resolveTurn,
} from './game/rules';
import {
  applyMatchProgressToDaily,
  claimDailyCheckIn,
  claimDailyGrandBonus,
  claimDailyMission,
} from './game/missions';
import { chooseAICueBallPlacement, computeAIShot } from './game/ai';
import { PoolSceneController } from './three/PoolScene';
import { audioEngine } from './three/audio';
import {
  loadPreferences,
  loadProfile,
  reportMatchToServer,
  savePreferences,
  saveProfile,
} from './services/storage';
import { multiplayerClient } from './services/multiplayer';
import { MainMenu } from './components/MainMenu';
import { OnlineLobby } from './components/OnlineLobby';
import { ShopModal } from './components/ShopModal';
import { ProfileModal } from './components/ProfileModal';
import { SettingsModal } from './components/SettingsModal';
import { GameHUD } from './components/GameHUD';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PoolSceneController | null>(null);

  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadPreferences());
  const [screen, setScreen] = useState<ScreenView>('menu');
  const [isPaused, setIsPaused] = useState(false);

  const [match, setMatch] = useState<MatchRulesState | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('aim');
  const [spin, setSpin] = useState<SpinInput>({ x: 0, y: 0 });
  const [pullPower, setPullPower] = useState(0);
  const [prediction, setPrediction] = useState<PredictionResult | null>(null);
  const [onlineMessages, setOnlineMessages] = useState<ChatMessage[]>([]);
  const [localOnlineSeat, setLocalOnlineSeat] = useState<0 | 1>(0);
  const [crowdBanner, setCrowdBanner] = useState<string | null>(null);
  const crowdBannerTimerRef = useRef<number | null>(null);

  // Refs for stable callbacks inside 3D scene loop
  const matchRef = useRef<MatchRulesState | null>(null);
  const ballsRef = useRef<BallState[]>([]);
  const profileRef = useRef(profile);
  const localOnlineSeatRef = useRef<0 | 1>(0);
  const aiTimerRef = useRef<number | null>(null);

  profileRef.current = profile;
  matchRef.current = match;
  localOnlineSeatRef.current = localOnlineSeat;

  // Sync audio preferences
  useEffect(() => {
    audioEngine.setSettings(prefs.soundEnabled, prefs.soundVolume);
    savePreferences(prefs);
    sceneRef.current?.updatePreferences({
      graphicsQuality: prefs.graphicsQuality,
      lowPowerMode: prefs.lowPowerMode,
      aimLineLength: prefs.aimLineLength,
      cameraSensitivity: prefs.cameraSensitivity,
    });
  }, [prefs]);

  // Persist profile
  useEffect(() => {
    saveProfile(profile);
    sceneRef.current?.applyCustomization({
      cue: profile.equipped.cue,
      table: profile.equipped.table,
      lighting: profile.equipped.lighting,
      balls: profile.equipped.balls,
      effect: profile.equipped.effect,
    });
  }, [profile]);

  // Mirror game state to document.body.dataset.state
  useEffect(() => {
    if (screen !== 'playing' || !match) {
      document.body.dataset.state = 'title';
    } else if (match.winnerIndex !== null) {
      document.body.dataset.state = 'gameover';
    } else if (isPaused) {
      document.body.dataset.state = 'paused';
    } else {
      document.body.dataset.state = 'playing';
    }
  }, [screen, match, isPaused]);

  const recordMatchOutcome = useCallback((finalState: MatchRulesState) => {
    const p = profileRef.current;
    const isOnline = finalState.opponentType === 'online';
    const myIdx = isOnline ? localOnlineSeatRef.current : 0;
    const didWin = finalState.winnerIndex === myIdx;
    const eloDelta = didWin ? 24 : -14;

    const entry: MatchHistoryEntry = {
      id: `match_${Date.now()}`,
      mode: finalState.mode,
      opponentName: finalState.players[myIdx === 0 ? 1 : 0].name,
      opponentType: finalState.opponentType,
      result: didWin ? 'win' : 'loss',
      scoreSummary: `${finalState.players[0].score} - ${finalState.players[1].score}`,
      eloDelta,
      timestamp: Date.now(),
    };

    const nextStreak = didWin ? p.winStreak + 1 : 0;
    const coinsReward = didWin
      ? finalState.isTournamentMatch
        ? 250 * ((finalState.tournamentRound ?? 0) + 1)
        : 150
      : 35;

    const nextTournamentStage =
      finalState.isTournamentMatch && didWin
        ? Math.max(p.tournamentStage, (finalState.tournamentRound ?? 0) + 1)
        : p.tournamentStage;

    const matchPots = finalState.players[myIdx].pottedBalls.length;
    const updated: PlayerProfile = {
      ...p,
      elo: Math.max(800, p.elo + eloDelta),
      coins: p.coins + coinsReward,
      wins: p.wins + (didWin ? 1 : 0),
      losses: p.losses + (didWin ? 0 : 1),
      winStreak: nextStreak,
      bestStreak: Math.max(p.bestStreak, nextStreak),
      totalPots: p.totalPots + matchPots,
      tournamentStage: Math.min(3, nextTournamentStage),
      history: [entry, ...p.history].slice(0, 30),
      daily: applyMatchProgressToDaily(p.daily, {
        mode: finalState.mode,
        won: didWin,
        pots: matchPots,
      }),
    };
    setProfile(updated);
    reportMatchToServer({ profile: updated, entry });

    if (didWin) {
      audioEngine.playVictory();
      audioEngine.playApplause('victory');
      sceneRef.current?.triggerCrowdReaction('victory', 8);
    } else {
      audioEngine.playFoul();
    }
  }, []);

  const scheduleAITurnIfNeeded = useCallback((nextMatch: MatchRulesState, currentBalls: BallState[]) => {
    if (aiTimerRef.current !== null) {
      clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    if (
      nextMatch.winnerIndex !== null ||
      nextMatch.opponentType !== 'ai' ||
      nextMatch.currentTurn !== 1
    ) {
      return;
    }

    aiTimerRef.current = window.setTimeout(() => {
      const m = matchRef.current;
      const sc = sceneRef.current;
      if (!m || !sc || m.currentTurn !== 1 || m.winnerIndex !== null) return;

      const dims = getTableDims(m.mode);
      let workingBalls = ballsRef.current.map((b) => ({ ...b }));

      if (m.ballInHand) {
        const pos = chooseAICueBallPlacement(m, workingBalls, dims);
        const cue = workingBalls.find((b) => b.id === 0);
        if (cue) {
          cue.x = pos.x;
          cue.z = pos.z;
          cue.pocketed = false;
        }
        ballsRef.current = workingBalls;
        sc.respotBalls([0], { 0: pos });
      }

      const shot = computeAIShot(m, workingBalls, dims, m.aiDifficulty);
      setIsSimulating(true);
      sc.executeShot(shot);
    }, 850);
  }, []);

  const startMatch = useCallback(
    (params: {
      mode: GameMode;
      opponentType: OpponentType;
      aiDifficulty: AIDifficulty;
      player2Name?: string;
      player2Avatar?: string;
      player2Elo?: number;
      onlineSeat?: 0 | 1;
      isTournamentMatch?: boolean;
      tournamentRound?: number;
    }) => {
      if (aiTimerRef.current !== null) {
        clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }

      const seat = params.onlineSeat ?? 0;
      setLocalOnlineSeat(seat);
      localOnlineSeatRef.current = seat;

      const p = profileRef.current;
      const rack = createInitialRack(params.mode, p.equipped.balls);
      const state = createInitialMatchState({
        mode: params.mode,
        opponentType: params.opponentType,
        aiDifficulty: params.aiDifficulty,
        player1Name: seat === 0 ? p.name : (params.player2Name ?? 'Challenger'),
        player1Avatar: seat === 0 ? p.equipped.avatar : (params.player2Avatar ?? 'avatar_shark'),
        player1Elo: seat === 0 ? p.elo : (params.player2Elo ?? 1200),
        player2Name: seat === 1 ? p.name : params.player2Name,
        player2Avatar: seat === 1 ? p.equipped.avatar : params.player2Avatar,
        player2Elo: seat === 1 ? p.elo : params.player2Elo,
        isTournamentMatch: params.isTournamentMatch,
        tournamentRound: params.tournamentRound,
      });

      ballsRef.current = rack;
      matchRef.current = state;
      setMatch(state);
      setIsPaused(false);
      setIsSimulating(false);
      setSpin({ x: 0, y: 0 });
      setPullPower(0);
      setCameraPreset('aim');
      setScreen('playing');

      const sc = sceneRef.current;
      if (sc) {
        const isLegal = getLegalTargetChecker(state, rack);
        sc.syncRack(rack, state.mode, isLegal);
        sc.setCameraPreset('aim');
        sc.setSpin({ x: 0, y: 0 });
        sc.setAimAngle(-Math.PI / 2);

        const canControl =
          state.opponentType === 'local' ||
          (state.opponentType === 'ai' && state.currentTurn === 0) ||
          (state.opponentType === 'online' && state.currentTurn === seat);

        sc.setPhase(state.ballInHand ? 'placing' : 'aiming', {
          userCanControl: canControl,
          inKitchenOnly: state.inKitchenOnly,
        });
      }
    },
    [],
  );

  // Initialize Three.js Scene once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialRack = createInitialRack('8ball', profileRef.current.equipped.balls);
    ballsRef.current = initialRack;

    const sc = new PoolSceneController(
      container,
      {
        mode: '8ball',
        equipped: {
          cue: profileRef.current.equipped.cue,
          table: profileRef.current.equipped.table,
          lighting: profileRef.current.equipped.lighting,
          balls: profileRef.current.equipped.balls,
          effect: profileRef.current.equipped.effect,
        },
        graphicsQuality: prefs.graphicsQuality,
        lowPowerMode: prefs.lowPowerMode,
        aimLineLength: prefs.aimLineLength,
        cameraSensitivity: prefs.cameraSensitivity,
      },
      {
        onAimChange: (_angle, pred) => {
          setPrediction(pred);
        },
        onCueBallPlaced: (x, z) => {
          const cue = ballsRef.current.find((b) => b.id === 0);
          if (cue) {
            cue.x = x;
            cue.z = z;
          }
          if (matchRef.current?.opponentType === 'online') {
            multiplayerClient.sendBallPlace(x, z);
          }
        },
        onBallPocketedLive: (ballId: number) => {
          if (crowdBannerTimerRef.current !== null) clearTimeout(crowdBannerTimerRef.current);
          const label = ballId === 0 ? 'Scratch!' : `Ball #${ballId} Pocketed! 👏`;
          setCrowdBanner(label);
          crowdBannerTimerRef.current = window.setTimeout(() => setCrowdBanner(null), 2100);
        },
        onShotComplete: (tracker: TurnResolutionInput, updatedBalls: BallState[]) => {
          setIsSimulating(false);
          const currentMatch = matchRef.current;
          if (!currentMatch) return;

          ballsRef.current = updatedBalls;
          const result = resolveTurn(currentMatch, updatedBalls, tracker);
          const nextState = result.nextState;

          // Respot cue ball or snooker colors as required
          if (result.respotBallIds.length > 0) {
            const dims = getTableDims(nextState.mode);
            const spots: Record<number, { x: number; z: number }> = {};
            for (const id of result.respotBallIds) {
              if (id === 0) {
                spots[0] = { x: 0, z: dims.length * 0.25 };
              } else if (id === 8 || id === 9) {
                spots[id] = { x: 0, z: -dims.length * 0.25 };
              } else {
                spots[id] = getSnookerSpotPosition(id, nextState.mode);
              }
              const target = ballsRef.current.find((b) => b.id === id);
              if (target) {
                target.pocketed = false;
                target.x = spots[id].x;
                target.z = spots[id].z;
              }
            }
            sc.respotBalls(result.respotBallIds, spots);
          }

          if (result.foul) audioEngine.playFoul();

          matchRef.current = nextState;
          setMatch(nextState);
          setSpin({ x: 0, y: 0 });
          sc.setSpin({ x: 0, y: 0 });

          if (result.matchEnded) {
            sc.setPhase('tour', { userCanControl: false });
            recordMatchOutcome(nextState);
            return;
          }

          const isLegal = getLegalTargetChecker(nextState, ballsRef.current);
          sc.setLegalTargetChecker(isLegal);

          const canControl =
            nextState.opponentType === 'local' ||
            (nextState.opponentType === 'ai' && nextState.currentTurn === 0) ||
            (nextState.opponentType === 'online' && nextState.currentTurn === localOnlineSeatRef.current);

          sc.setPhase(nextState.ballInHand ? 'placing' : 'aiming', {
            userCanControl: canControl,
            inKitchenOnly: nextState.inKitchenOnly,
          });

          scheduleAITurnIfNeeded(nextState, ballsRef.current);
        },
      },
    );

    sc.syncRack(initialRack, '8ball', () => true);
    sc.setPhase('tour', { userCanControl: false });
    sceneRef.current = sc;

    // Support ?autostart=1 and PWA manifest shortcut routes (?view=online, ?view=practice)
    const params = new URLSearchParams(window.location.search);
    const viewParam = params.get('view');
    if (params.get('autostart') === '1') {
      startMatch({
        mode: '8ball',
        opponentType: 'ai',
        aiDifficulty: 'medium',
      });
    } else if (viewParam === 'practice') {
      startMatch({
        mode: 'practice',
        opponentType: 'local',
        aiDifficulty: 'medium',
      });
    } else if (viewParam === 'online') {
      setScreen('online');
    }

    return () => {
      if (aiTimerRef.current !== null) clearTimeout(aiTimerRef.current);
      if (crowdBannerTimerRef.current !== null) clearTimeout(crowdBannerTimerRef.current);
      sc.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wire Online Multiplayer In-Match Listeners when playing online
  useEffect(() => {
    if (screen !== 'playing' || match?.opponentType !== 'online') return;
    multiplayerClient.setListeners({
      onRemoteShot: (shot: ShotInput) => {
        setIsSimulating(true);
        sceneRef.current?.executeShot(shot);
      },
      onRemoteBallPlaced: (x: number, z: number) => {
        const cue = ballsRef.current.find((b) => b.id === 0);
        if (cue) {
          cue.x = x;
          cue.z = z;
        }
        sceneRef.current?.respotBalls([0], { 0: { x, z } });
      },
      onChatMessage: (msg: ChatMessage) => {
        setOnlineMessages((prev) => [...prev, msg]);
      },
    });
  }, [screen, match?.opponentType]);

  const handleShoot = useCallback((power: number) => {
    const m = matchRef.current;
    const sc = sceneRef.current;
    if (!m || !sc || isSimulating || isPaused || m.winnerIndex !== null) return;

    const myTurn =
      m.opponentType === 'local' ||
      (m.opponentType === 'ai' && m.currentTurn === 0) ||
      (m.opponentType === 'online' && m.currentTurn === localOnlineSeatRef.current);
    if (!myTurn) return;

    const shot: ShotInput = {
      angle: sc.getAimAngle(),
      power: Math.max(0.08, Math.min(1, power)),
      spin: { ...spin },
    };

    if (m.opponentType === 'online') {
      multiplayerClient.sendShot(shot);
    }
    setIsSimulating(true);
    sc.executeShot(shot);
  }, [isSimulating, isPaused, spin]);

  // Global keyboard shortcuts (Title Enter/Space, Playing Aim/Shoot/Pause/Camera/Mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (screen === 'menu') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          audioEngine.unlock();
          startMatch({ mode: '8ball', opponentType: 'ai', aiDifficulty: 'medium' });
        }
        return;
      }

      if (screen === 'playing' && matchRef.current) {
        if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
          e.preventDefault();
          setIsPaused((prev) => {
            const next = !prev;
            sceneRef.current?.setPhase(next ? 'paused' : matchRef.current?.ballInHand ? 'placing' : 'aiming');
            return next;
          });
        } else if (e.key.toLowerCase() === 'm') {
          setPrefs((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
        } else if (e.key.toLowerCase() === 'c') {
          setCameraPreset((prev) => {
            const order: CameraPreset[] = ['aim', 'overhead', 'free'];
            const next = order[(order.indexOf(prev) + 1) % order.length];
            sceneRef.current?.setCameraPreset(next);
            return next;
          });
        } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') {
          const sc = sceneRef.current;
          if (sc) sc.setAimAngle(sc.getAimAngle() - 0.025);
        } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') {
          const sc = sceneRef.current;
          if (sc) sc.setAimAngle(sc.getAimAngle() + 0.025);
        } else if (e.key.toLowerCase() === 'q') {
          sceneRef.current?.rotateView(-0.18, 0);
        } else if (e.key.toLowerCase() === 'e') {
          sceneRef.current?.rotateView(0.18, 0);
        } else if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') {
          sceneRef.current?.rotateView(0, 0.08);
        } else if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's') {
          sceneRef.current?.rotateView(0, -0.08);
        } else if (e.key.toLowerCase() === 'r') {
          sceneRef.current?.resetViewOrbit();
        } else if (e.key === ' ') {
          e.preventDefault();
          handleShoot(0.65);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, startMatch, handleShoot]);

  const handleBuyOrEquip = (item: CustomizationItem) => {
    audioEngine.playUIClick();
    setProfile((prev) => {
      const owned = prev.unlockedIds.includes(item.id);
      if (!owned && prev.coins < item.price) return prev;
      const nextCoins = owned ? prev.coins : prev.coins - item.price;
      const nextUnlocked = owned ? prev.unlockedIds : [...prev.unlockedIds, item.id];
      return {
        ...prev,
        coins: nextCoins,
        unlockedIds: nextUnlocked,
        equipped: {
          ...prev.equipped,
          [item.category === 'effect' ? 'effect' : item.category]: item.id,
        },
      };
    });
  };

  const handleStartOnlineMatch = useCallback(
    (room: OnlineRoom, selfId: string) => {
      const seatIdx: 0 | 1 = room.players[0]?.id === selfId ? 0 : 1;
      const rival = room.players[seatIdx === 0 ? 1 : 0];
      setOnlineMessages(room.messages);
      startMatch({
        mode: room.mode,
        opponentType: 'online',
        aiDifficulty: 'hard',
        player2Name: rival?.name ?? 'Online Rival',
        player2Avatar: rival?.avatarId ?? 'avatar_shark',
        player2Elo: rival?.elo ?? 1200,
        onlineSeat: seatIdx,
      });
    },
    [startMatch],
  );

  const isMyTurn = match
    ? match.opponentType === 'local' ||
      (match.opponentType === 'ai' && match.currentTurn === 0) ||
      (match.opponentType === 'online' && match.currentTurn === localOnlineSeat)
    : false;

  return (
    <div className="relative w-full h-dvh overflow-hidden bg-[#0e0c0b]">
      {/* Isolated 3D WebGL Canvas Mount */}
      <div
        ref={mountRef}
        data-testid="pool-canvas-container"
        className="fixed inset-0 z-0"
      />

      {/* Main Menu / Title Screen */}
      {screen !== 'playing' && (
        <MainMenu
          profile={profile}
          onUpdateName={(name) => setProfile((p) => ({ ...p, name }))}
          onStartMatch={(opts) => {
            audioEngine.unlock();
            audioEngine.playUIClick();
            startMatch(opts);
          }}
          onOpenOnline={() => {
            audioEngine.unlock();
            setScreen('online');
          }}
          onOpenShop={() => {
            audioEngine.unlock();
            setScreen('shop');
          }}
          onOpenProfile={() => {
            audioEngine.unlock();
            setScreen('profile');
          }}
          onOpenSettings={() => {
            audioEngine.unlock();
            setScreen('settings');
          }}
        />
      )}

      {/* Sub-Modals over Title Screen */}
      {screen === 'online' && (
        <OnlineLobby
          profile={profile}
          onClose={() => setScreen('menu')}
          onMatchStarted={handleStartOnlineMatch}
        />
      )}

      {screen === 'shop' && (
        <ShopModal
          profile={profile}
          onBuyOrEquip={handleBuyOrEquip}
          onClose={() => setScreen('menu')}
        />
      )}

      {screen === 'profile' && (
        <ProfileModal
          profile={profile}
          onUpdateName={(name) => setProfile((p) => ({ ...p, name }))}
          onClaimCheckIn={() => {
            const res = claimDailyCheckIn(profileRef.current);
            if (!res) return null;
            audioEngine.unlock();
            audioEngine.playReward();
            setProfile(res.profile);
            return { coinsAwarded: res.coinsAwarded, newStreak: res.newStreak };
          }}
          onClaimMission={(missionId) => {
            const res = claimDailyMission(profileRef.current, missionId);
            if (!res) return null;
            audioEngine.unlock();
            audioEngine.playReward();
            setProfile(res.profile);
            return { coinsAwarded: res.coinsAwarded, bonusElo: res.bonusElo };
          }}
          onClaimGrandBonus={() => {
            const res = claimDailyGrandBonus(profileRef.current);
            if (!res) return null;
            audioEngine.unlock();
            audioEngine.playReward();
            setProfile(res.profile);
            return { coinsAwarded: res.coinsAwarded, bonusElo: res.bonusElo };
          }}
          onClose={() => setScreen('menu')}
        />
      )}

      {screen === 'settings' && (
        <SettingsModal
          prefs={prefs}
          onChange={setPrefs}
          onClose={() => setScreen('menu')}
        />
      )}

      {/* Active Gameplay HUD */}
      {screen === 'playing' && match && (
        <GameHUD
          match={match}
          cameraPreset={cameraPreset}
          soundEnabled={prefs.soundEnabled}
          isMyTurn={isMyTurn}
          isSimulating={isSimulating}
          isPaused={isPaused}
          spin={spin}
          pullPower={pullPower}
          prediction={prediction}
          crowdBanner={crowdBanner}
          onlineMessages={onlineMessages}
          onPullPowerChange={(p) => {
            setPullPower(p);
            sceneRef.current?.setPullAmount(p);
          }}
          onShoot={handleShoot}
          onSpinChange={(nextSpin) => {
            setSpin(nextSpin);
            sceneRef.current?.setSpin(nextSpin);
          }}
          onFineAimDelta={(delta) => {
            const sc = sceneRef.current;
            if (sc) sc.setAimAngle(sc.getAimAngle() + delta);
          }}
          onRotateCamera={(dYaw, dPitch = 0) => {
            sceneRef.current?.rotateView(dYaw, dPitch);
          }}
          onResetCameraOrbit={() => {
            sceneRef.current?.resetViewOrbit();
          }}
          onCycleCamera={() => {
            const order: CameraPreset[] = ['aim', 'overhead', 'free'];
            const next = order[(order.indexOf(cameraPreset) + 1) % order.length];
            setCameraPreset(next);
            sceneRef.current?.setCameraPreset(next);
          }}
          onToggleMute={() =>
            setPrefs((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
          }
          onTogglePause={() => {
            setIsPaused((prev) => {
              const next = !prev;
              sceneRef.current?.setPhase(
                next ? 'paused' : match.ballInHand ? 'placing' : 'aiming',
              );
              return next;
            });
          }}
          onResetPracticeRack={() => {
            startMatch({
              mode: 'practice',
              opponentType: 'local',
              aiDifficulty: 'medium',
            });
          }}
          onResume={() => {
            setIsPaused(false);
            sceneRef.current?.setPhase(match.ballInHand ? 'placing' : 'aiming');
          }}
          onRematch={() => {
            startMatch({
              mode: match.mode,
              opponentType: match.opponentType === 'online' ? 'ai' : match.opponentType,
              aiDifficulty: match.aiDifficulty,
              isTournamentMatch: match.isTournamentMatch,
              tournamentRound: match.tournamentRound,
            });
          }}
          onExitToMenu={() => {
            if (aiTimerRef.current !== null) clearTimeout(aiTimerRef.current);
            if (match.opponentType === 'online') multiplayerClient.leaveRoom();
            setMatch(null);
            setIsPaused(false);
            setScreen('menu');
            const demoRack = createInitialRack('8ball', profile.equipped.balls);
            sceneRef.current?.syncRack(demoRack, '8ball', () => true);
            sceneRef.current?.setPhase('tour', { userCanControl: false });
          }}
          onSendOnlineChat={(text) => multiplayerClient.sendChat(text)}
          onNextTournamentRound={() => {
            const nextRound = (match.tournamentRound ?? 0) + 1;
            const diffs: AIDifficulty[] = ['easy', 'medium', 'hard'];
            startMatch({
              mode: '8ball',
              opponentType: 'ai',
              aiDifficulty: diffs[Math.min(2, nextRound)],
              isTournamentMatch: true,
              tournamentRound: nextRound,
            });
          }}
        />
      )}
    </div>
  );
}
