export type GameMode = '8ball' | '9ball' | 'snooker' | 'practice';
export type OpponentType = 'ai' | 'local' | 'online';
export type AIDifficulty = 'easy' | 'medium' | 'hard';
export type BallGroup = 'solids' | 'stripes' | null;
export type GraphicsQuality = 'high' | 'medium' | 'low';
export type CameraPreset = 'aim' | 'overhead' | 'free';
export type ScreenView =
  | 'menu'
  | 'modeSelect'
  | 'tournament'
  | 'online'
  | 'shop'
  | 'profile'
  | 'settings'
  | 'playing';

export type BallKind =
  | 'cue'
  | 'solid'
  | 'stripe'
  | 'eight'
  | 'nine'
  | 'snooker_red'
  | 'snooker_color';

export interface BallState {
  id: number; // 0 = cue, 1-15 for pool, 1-21 for snooker (1..15 reds, 16..21 colors)
  number: number; // Display number (0 for cue, 1..15 pool; or point value for snooker colors)
  kind: BallKind;
  color: string;
  x: number;
  y: number; // vertical height (0 = resting on felt; negative = dropping into pocket)
  z: number;
  vx: number;
  vy: number;
  vz: number;
  wx: number; // spin around X (affects Z roll: topspin/backspin)
  wy: number; // spin around Y (sidespin / english)
  wz: number; // spin around Z (affects X roll)
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  pocketed: boolean;
  pocketIndex: number; // -1 if on table, 0..5 if pocketed
  value: number; // Snooker points or ball number
  name: string;
}

export interface TableDimensions {
  width: number; // X axis (short axis, e.g. 1.27m for 9ft pool)
  length: number; // Z axis (long axis, e.g. 2.54m for 9ft pool)
  ballRadius: number;
  cornerPocketRadius: number;
  sidePocketRadius: number;
  cushionRestitution: number;
  ballRestitution: number;
  slidingFriction: number;
  rollingFriction: number;
  spinDecay: number;
}

export interface SpinInput {
  x: number; // -1 (left english) to +1 (right english)
  y: number; // -1 (draw/backspin) to +1 (follow/topspin)
}

export interface ShotInput {
  angle: number; // radians in XZ plane: vx = cos(angle), vz = sin(angle)
  power: number; // 0..1 normalized shot power
  spin: SpinInput;
}

export interface PredictionResult {
  cueEndX: number;
  cueEndZ: number;
  hitType: 'none' | 'ball' | 'cushion' | 'pocket';
  hitBallId: number | null;
  targetBallX: number | null;
  targetBallZ: number | null;
  targetDirX: number;
  targetDirZ: number;
  cueDeflectX: number;
  cueDeflectZ: number;
  isLegalTarget: boolean;
}

export interface PlayerMatchState {
  id: string;
  name: string;
  avatarId: string;
  isAI: boolean;
  score: number;
  group: BallGroup;
  pottedBalls: number[];
  elo: number;
}

export interface MatchRulesState {
  mode: GameMode;
  opponentType: OpponentType;
  aiDifficulty: AIDifficulty;
  currentTurn: 0 | 1;
  players: [PlayerMatchState, PlayerMatchState];
  breakShot: boolean;
  tableOpen: boolean;
  ballInHand: boolean;
  inKitchenOnly: boolean; // Break shot cue placement
  lowestTargetBall: number; // Used in 9-ball
  snookerPhase: 'red' | 'color' | 'clearing_colors';
  snookerNextColorIndex: number; // 0=yellow(2)..5=black(7)
  snookerRedsRemaining: number;
  foulMessage: string | null;
  statusMessage: string;
  shotCount: number;
  winnerIndex: 0 | 1 | null;
  winReason: string | null;
  turnTimerSeconds: number;
  isTournamentMatch?: boolean;
  tournamentRound?: number;
}

export interface TurnResolutionInput {
  pocketedBallIds: number[];
  firstHitBallId: number | null;
  railContactsAfterHit: number;
  cuePocketed: boolean;
}

export interface TurnResolutionResult {
  nextState: MatchRulesState;
  respotBallIds: number[];
  foul: boolean;
  foulReason: string | null;
  keepTurn: boolean;
  matchEnded: boolean;
}

export interface CustomizationItem {
  id: string;
  category: 'cue' | 'table' | 'lighting' | 'balls' | 'avatar' | 'effect';
  name: string;
  description: string;
  price: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  stats?: { power: number; aim: number; spin: number };
}

export interface UserPreferences {
  graphicsQuality: GraphicsQuality;
  lowPowerMode: boolean;
  soundEnabled: boolean;
  soundVolume: number;
  aimLineLength: 'short' | 'medium' | 'pro';
  cameraSensitivity: number;
  autoCamera: boolean;
}

export interface MatchHistoryEntry {
  id: string;
  mode: GameMode;
  opponentName: string;
  opponentType: OpponentType;
  result: 'win' | 'loss';
  scoreSummary: string;
  eloDelta: number;
  timestamp: number;
}

export type DailyMissionKind = 'play_matches' | 'pot_balls' | 'win_matches' | 'play_mode';

export interface DailyMission {
  id: string;
  title: string;
  description: string;
  kind: DailyMissionKind;
  targetMode?: GameMode;
  progress: number;
  target: number;
  rewardCoins: number;
  bonusElo?: number;
  claimed: boolean;
}

export interface DailyMissionsState {
  dateKey: string; // YYYY-MM-DD (local date)
  checkInStreak: number; // consecutive days checked in (1..7+)
  checkInClaimed: boolean;
  missions: DailyMission[];
  grandBonusClaimed: boolean;
}

export interface PlayerProfile {
  id: string;
  name: string;
  elo: number;
  coins: number;
  wins: number;
  losses: number;
  winStreak: number;
  bestStreak: number;
  totalPots: number;
  unlockedIds: string[];
  equipped: {
    cue: string;
    table: string;
    lighting: string;
    balls: string;
    avatar: string;
    effect: string;
  };
  tournamentStage: number; // 0 = Quarterfinal, 1 = Semifinal, 2 = Final, 3 = Champion
  history: MatchHistoryEntry[];
  daily?: DailyMissionsState;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  avatarId: string;
  elo: number;
  wins: number;
  losses: number;
  winRate: number;
}

export interface OnlinePlayer {
  id: string;
  name: string;
  avatarId: string;
  elo: number;
  status: 'idle' | 'in_room' | 'in_match';
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  timestamp: number;
  system?: boolean;
}

export interface OnlineRoom {
  code: string;
  mode: GameMode;
  hostId: string;
  hostName: string;
  players: OnlinePlayer[];
  status: 'waiting' | 'playing' | 'finished';
  messages: ChatMessage[];
}
