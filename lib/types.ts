export const PLAYER_COLORS = ["red", "green", "yellow", "blue"] as const;

export type PlayerColor = (typeof PLAYER_COLORS)[number];

/** Each player has this long to roll (and move) before the turn auto-skips. */
export const TURN_TIME_MS = 60_000;
export const TURN_SECONDS = 60;

/** 3 → 2 → 1 kickoff overlay before the first roll is allowed. */
export const MATCH_COUNTDOWN_MS = 3_000;
export const MATCH_GO_MS = 900;

export type RoomStatus = "waiting" | "playing" | "finished";

export type Player = {
  id: string;
  name: string;
  color: PlayerColor;
  isHost: boolean;
  online: boolean;
  joinedAt: number;
};

/** -1 yard, 0–50 main path, 51–55 home stretch, 56 finished */
export type Token = {
  id: number;
  progress: number;
};

export type GameState = {
  tokens: Record<PlayerColor, Token[]>;
  turnColor: PlayerColor;
  dice: number | null;
  consecutiveSixes: number;
  selectableTokenIds: number[];
  message: string;
  winner: PlayerColor | null;
  activeColors: PlayerColor[];
  startedAt?: number;
  /** When the current turn started (Date.now()) — drives the 60s countdown */
  turnStartedAt?: number;
  /** When play officially begins (after 3-2-1). Dice locked until then. */
  kickoffAt?: number;
  /** Latest roll for UI animation (kept after auto-moves clear dice) */
  lastRoll?: { value: number; at: number; color: PlayerColor };
};

export type MatchPlayerResult = {
  id: string;
  name: string;
  color: PlayerColor;
  tokensHome: number;
  isWinner: boolean;
};

export type MatchResult = {
  id: string;
  roomId: string;
  finishedAt: number;
  startedAt: number | null;
  winnerColor: PlayerColor;
  winnerName: string;
  winnerId: string;
  players: MatchPlayerResult[];
  reason?: "completed" | "forfeit";
  leftPlayerName?: string;
};

export type Room = {
  id: string;
  password: string;
  hostId: string;
  status: RoomStatus;
  maxPlayers: number;
  createdAt: number;
  players: Record<string, Player>;
  game?: GameState;
  lastResult?: MatchResult;
};

export type LocalPlayer = {
  id: string;
  name: string;
};
