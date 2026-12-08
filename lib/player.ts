"use client";

import type { LocalPlayer } from "./types";

const PLAYER_KEY = "ludu-player";
const LAST_ROOM_KEY = "ludu-last-room";

export type LastRoom = {
  roomId: string;
  password: string;
};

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

/** Bind this browser to an existing seat (e.g. after clearing storage). */
export function bindLocalPlayer(id: string, name: string): LocalPlayer {
  const player: LocalPlayer = {
    id,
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

export function saveLastRoom(roomId: string, password: string): void {
  if (typeof window === "undefined") return;
  const payload: LastRoom = {
    roomId: roomId.trim().toUpperCase(),
    password: password.trim(),
  };
  localStorage.setItem(LAST_ROOM_KEY, JSON.stringify(payload));
}

export function getLastRoom(): LastRoom | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(LAST_ROOM_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as LastRoom;
    if (!parsed?.roomId || !parsed?.password) return null;
    return {
      roomId: String(parsed.roomId).toUpperCase(),
      password: String(parsed.password),
    };
  } catch {
    return null;
  }
}

export function clearLastRoom(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(LAST_ROOM_KEY);
}
