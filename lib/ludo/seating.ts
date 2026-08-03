type PlayerColor = "red" | "green" | "yellow" | "blue";

/** Opposite corners on the board */
export const OPPOSITE_COLOR: Record<PlayerColor, PlayerColor> = {
  red: "yellow",
  yellow: "red",
  green: "blue",
  blue: "green",
};

export const DIAGONAL_PAIRS: [PlayerColor, PlayerColor][] = [
  ["red", "yellow"],
  ["green", "blue"],
];

/**
 * Assign seat colors by player count so matches face across corners.
 * 1 → red
 * 2 → red + yellow (diagonal)
 * 3 → red, green, yellow
 * 4 → red, green, yellow, blue
 */
export function colorsForPlayerCount(count: number): PlayerColor[] {
  if (count <= 1) return ["red"];
  if (count === 2) return ["red", "yellow"];
  if (count === 3) return ["red", "green", "yellow"];
  return ["red", "green", "yellow", "blue"];
}

/** Next free color preferring opposite corner of the first seated player */
export function pickJoinColor(
  used: Set<PlayerColor>,
  preferredOrder: PlayerColor[] = ["red", "green", "yellow", "blue"],
): PlayerColor {
  if (used.size === 0) return "red";

  if (used.size === 1) {
    const only = [...used][0];
    const opposite = OPPOSITE_COLOR[only];
    if (!used.has(opposite)) return opposite;
  }

  for (const color of preferredOrder) {
    if (!used.has(color)) return color;
  }
  return "red";
}

export function remapPlayersToCorners<
  T extends { id: string; color: PlayerColor; joinedAt: number },
>(players: T[]): T[] {
  const sorted = [...players].sort((a, b) => a.joinedAt - b.joinedAt);
  const seats = colorsForPlayerCount(sorted.length);
  return sorted.map((player, index) => ({
    ...player,
    color: seats[index] ?? player.color,
  }));
}
