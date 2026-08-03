/**
 * Ludo board map — 15×15 grid (0-indexed rows/cols).
 *
 * Layout matches classic Ludo:
 * - Red yard TL, Green TR, Yellow BR, Blue BL
 * - Clockwise 52-cell main path
 * - Color starts, star safes, home lanes, center finish
 */
import type { PlayerColor } from "../types";
import { PLAYER_COLORS } from "../types";

export type Cell = { r: number; c: number };

export const BOARD_SIZE = 15;
/** Progress values */
export const YARD = -1;
export const MAX_MAIN = 50; // 0..50 = 51 main-path steps after leaving yard
export const HOME_START = 51; // 51..55 home lane
export const FINISHED = 56;

export type CellKind =
  | "empty"
  | "yard"
  | "yard-inner"
  | "path"
  | "start"
  | "safe"
  | "home"
  | "finish"
  | "center";

export type BoardCellMeta = {
  r: number;
  c: number;
  kind: CellKind;
  /** Main-path index 0–51, if on MAIN_PATH */
  pathIndex?: number;
  /** Owner color for yard / start / home / finish */
  color?: PlayerColor;
  isSafe: boolean;
  isStart: boolean;
  isHomeEntry: boolean;
};

/**
 * Clockwise main route (52 cells).
 * Index 0 = Red start. Then → Green → Yellow → Blue → back toward Red.
 */
export const MAIN_PATH: Cell[] = [
  // Red start + top-left arm going right, then up toward green
  { r: 6, c: 1 }, // 0  RED START
  { r: 6, c: 2 }, // 1
  { r: 6, c: 3 }, // 2
  { r: 6, c: 4 }, // 3
  { r: 6, c: 5 }, // 4
  { r: 5, c: 6 }, // 5
  { r: 4, c: 6 }, // 6
  { r: 3, c: 6 }, // 7
  { r: 2, c: 6 }, // 8  STAR
  { r: 1, c: 6 }, // 9
  { r: 0, c: 6 }, // 10
  { r: 0, c: 7 }, // 11
  { r: 0, c: 8 }, // 12
  { r: 1, c: 8 }, // 13 GREEN START
  { r: 2, c: 8 }, // 14
  { r: 3, c: 8 }, // 15
  { r: 4, c: 8 }, // 16
  { r: 5, c: 8 }, // 17
  { r: 6, c: 9 }, // 18
  { r: 6, c: 10 }, // 19
  { r: 6, c: 11 }, // 20
  { r: 6, c: 12 }, // 21 STAR
  { r: 6, c: 13 }, // 22
  { r: 6, c: 14 }, // 23
  { r: 7, c: 14 }, // 24
  { r: 8, c: 14 }, // 25
  { r: 8, c: 13 }, // 26 YELLOW START
  { r: 8, c: 12 }, // 27
  { r: 8, c: 11 }, // 28
  { r: 8, c: 10 }, // 29
  { r: 8, c: 9 }, // 30
  { r: 9, c: 8 }, // 31
  { r: 10, c: 8 }, // 32
  { r: 11, c: 8 }, // 33
  { r: 12, c: 8 }, // 34 STAR
  { r: 13, c: 8 }, // 35
  { r: 14, c: 8 }, // 36
  { r: 14, c: 7 }, // 37
  { r: 14, c: 6 }, // 38
  { r: 13, c: 6 }, // 39 BLUE START
  { r: 12, c: 6 }, // 40
  { r: 11, c: 6 }, // 41
  { r: 10, c: 6 }, // 42
  { r: 9, c: 6 }, // 43
  { r: 8, c: 5 }, // 44
  { r: 8, c: 4 }, // 45
  { r: 8, c: 3 }, // 46
  { r: 8, c: 2 }, // 47 STAR
  { r: 8, c: 1 }, // 48  home-entry approach for red
  { r: 8, c: 0 }, // 49
  { r: 7, c: 0 }, // 50
  { r: 6, c: 0 }, // 51 last before red loop / red home gate
];

/** Absolute main-path index where each color enters from yard */
export const START_INDEX: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

/** Alias used by engine */
export const ENTRY_INDEX = START_INDEX;

export const START_CELL: Record<PlayerColor, Cell> = {
  red: MAIN_PATH[0],
  green: MAIN_PATH[13],
  yellow: MAIN_PATH[26],
  blue: MAIN_PATH[39],
};

/**
 * Star / colored safe cells on the main path (absolute indices).
 * Includes all four starts + four star cells.
 */
export const SAFE_INDICES = new Set([
  0, // red start
  8, // star
  13, // green start
  21, // star
  26, // yellow start
  34, // star
  39, // blue start
  47, // star
]);

/** Cell just before turning into that color's home lane (progress MAX_MAIN) */
export const HOME_ENTRY_INDEX: Record<PlayerColor, number> = {
  red: 51, // MAIN_PATH[51] relative… actually each color's progress 50 maps to different abs
  green: (13 + 50) % 52, // 11
  yellow: (26 + 50) % 52, // 24
  blue: (39 + 50) % 52, // 37
};

/** Final colored lane before center (progress 51–55) */
export const HOME_STRETCH: Record<PlayerColor, Cell[]> = {
  red: [
    { r: 7, c: 1 },
    { r: 7, c: 2 },
    { r: 7, c: 3 },
    { r: 7, c: 4 },
    { r: 7, c: 5 },
  ],
  green: [
    { r: 1, c: 7 },
    { r: 2, c: 7 },
    { r: 3, c: 7 },
    { r: 4, c: 7 },
    { r: 5, c: 7 },
  ],
  yellow: [
    { r: 7, c: 13 },
    { r: 7, c: 12 },
    { r: 7, c: 11 },
    { r: 7, c: 10 },
    { r: 7, c: 9 },
  ],
  blue: [
    { r: 13, c: 7 },
    { r: 12, c: 7 },
    { r: 11, c: 7 },
    { r: 10, c: 7 },
    { r: 9, c: 7 },
  ],
};

/** Center triangle / finishing cell per color (progress 56) */
export const FINISH_CELL: Record<PlayerColor, Cell> = {
  red: { r: 7, c: 6 },
  green: { r: 6, c: 7 },
  yellow: { r: 7, c: 8 },
  blue: { r: 8, c: 7 },
};

export const CENTER_CELL: Cell = { r: 7, c: 7 };

export const YARD_BOUNDS: Record<
  PlayerColor,
  { r0: number; r1: number; c0: number; c1: number }
> = {
  red: { r0: 0, r1: 5, c0: 0, c1: 5 },
  green: { r0: 0, r1: 5, c0: 9, c1: 14 },
  yellow: { r0: 9, r1: 14, c0: 9, c1: 14 },
  blue: { r0: 9, r1: 14, c0: 0, c1: 5 },
};

export const YARD_SLOTS: Record<PlayerColor, Cell[]> = {
  red: [
    { r: 2, c: 2 },
    { r: 2, c: 3 },
    { r: 3, c: 2 },
    { r: 3, c: 3 },
  ],
  green: [
    { r: 2, c: 11 },
    { r: 2, c: 12 },
    { r: 3, c: 11 },
    { r: 3, c: 12 },
  ],
  yellow: [
    { r: 11, c: 11 },
    { r: 11, c: 12 },
    { r: 12, c: 11 },
    { r: 12, c: 12 },
  ],
  blue: [
    { r: 11, c: 2 },
    { r: 11, c: 3 },
    { r: 12, c: 2 },
    { r: 12, c: 3 },
  ],
};

export function cellKey(r: number, c: number): string {
  return `${r}-${c}`;
}

export function cellsEqual(a: Cell, b: Cell): boolean {
  return a.r === b.r && a.c === b.c;
}

export function colorAtYard(r: number, c: number): PlayerColor | null {
  for (const color of PLAYER_COLORS) {
    const b = YARD_BOUNDS[color];
    if (r >= b.r0 && r <= b.r1 && c >= b.c0 && c <= b.c1) return color;
  }
  return null;
}

export function isPathCell(r: number, c: number): boolean {
  return MAIN_PATH.some((p) => p.r === r && p.c === c);
}

export function pathIndexAt(r: number, c: number): number | null {
  const idx = MAIN_PATH.findIndex((p) => p.r === r && p.c === c);
  return idx >= 0 ? idx : null;
}

export function isHomeStretchCell(r: number, c: number): PlayerColor | null {
  for (const color of PLAYER_COLORS) {
    if (HOME_STRETCH[color].some((p) => p.r === r && p.c === c)) return color;
    if (FINISH_CELL[color].r === r && FINISH_CELL[color].c === c) return color;
  }
  return null;
}

export function isSafePathIndex(pathIndex: number): boolean {
  return SAFE_INDICES.has(pathIndex);
}

/** Build full 15×15 metadata map once */
function buildBoardMap(): BoardCellMeta[][] {
  const map: BoardCellMeta[][] = [];

  for (let r = 0; r < BOARD_SIZE; r += 1) {
    const row: BoardCellMeta[] = [];
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      const yard = colorAtYard(r, c);
      const pathIndex = pathIndexAt(r, c);
      const homeColor = isHomeStretchCell(r, c);
      const isCenterCore = r === 7 && c === 7;

      let kind: CellKind = "empty";
      let color: PlayerColor | undefined;
      let isSafe = false;
      let isStart = false;
      let isHomeEntry = false;

      if (yard) {
        color = yard;
        const b = YARD_BOUNDS[yard];
        const inner =
          r >= b.r0 + 1 && r <= b.r1 - 1 && c >= b.c0 + 1 && c <= b.c1 - 1;
        kind = inner ? "yard-inner" : "yard";
      }

      if (pathIndex != null) {
        kind = "path";
        isSafe = isSafePathIndex(pathIndex);
        for (const pc of PLAYER_COLORS) {
          if (START_INDEX[pc] === pathIndex) {
            kind = "start";
            color = pc;
            isStart = true;
            isSafe = true;
          }
        }
        if (isSafe && !isStart) {
          kind = "safe";
        }
        // Red home gate: last cell before red stretch is path index 51 for red's loop;
        // home entry approach cells marked for UI
        for (const pc of PLAYER_COLORS) {
          if ((START_INDEX[pc] + MAX_MAIN) % 52 === pathIndex) {
            isHomeEntry = true;
          }
        }
      }

      if (homeColor) {
        color = homeColor;
        const finish = FINISH_CELL[homeColor];
        if (finish.r === r && finish.c === c) {
          kind = "finish";
          isSafe = true;
        } else {
          kind = "home";
          isSafe = true;
        }
      }

      if (isCenterCore) {
        kind = "center";
        isSafe = true;
      }

      row.push({
        r,
        c,
        kind,
        pathIndex: pathIndex ?? undefined,
        color,
        isSafe,
        isStart,
        isHomeEntry,
      });
    }
    map.push(row);
  }

  return map;
}

export const BOARD_MAP: BoardCellMeta[][] = buildBoardMap();

export function getCellMeta(r: number, c: number): BoardCellMeta {
  return BOARD_MAP[r][c];
}

/** Resolve board coordinates for a token progress value */
export function progressToCell(
  color: PlayerColor,
  progress: number,
  tokenId = 0,
): Cell {
  if (progress < 0) return YARD_SLOTS[color][tokenId];
  if (progress === FINISHED) return FINISH_CELL[color];
  if (progress >= HOME_START) {
    return HOME_STRETCH[color][progress - HOME_START];
  }
  const abs = (START_INDEX[color] + progress) % 52;
  return MAIN_PATH[abs];
}

/** Export board summary for debugging / docs */
export const BOARD_SUMMARY = {
  size: BOARD_SIZE,
  mainPathLength: MAIN_PATH.length,
  starts: START_CELL,
  safePathIndices: [...SAFE_INDICES].sort((a, b) => a - b),
  homeStretch: HOME_STRETCH,
  finish: FINISH_CELL,
  center: CENTER_CELL,
} as const;
