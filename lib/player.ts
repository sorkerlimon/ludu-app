"use client";

import type { LocalPlayer } from "./types";

const PLAYER_KEY = "ludu-player";

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getLocalPlayer(): LocalPlayer | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(PLAYER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LocalPlayer;
  } catch {
    return null;
  }
}

export function saveLocalPlayer(name: string): LocalPlayer {
  const existing = getLocalPlayer();
  const player: LocalPlayer = {
    id: existing?.id ?? createId(),
    name: name.trim().slice(0, 16),
  };
  localStorage.setItem(PLAYER_KEY, JSON.stringify(player));
  return player;
}

export function ensureLocalPlayer(name?: string): LocalPlayer {
  const existing = getLocalPlayer();
  if (existing && (!name || existing.name === name.trim())) {
    return existing;
  }
  return saveLocalPlayer(name || existing?.name || "Player");
}
