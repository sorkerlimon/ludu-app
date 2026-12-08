"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { isFirebaseConfigured } from "@/lib/firebase";
import {
  bindLocalPlayer,
  ensureLocalPlayer,
  getLastRoom,
  getLocalPlayer,
  saveLastRoom,
} from "@/lib/player";
import { joinRoom } from "@/lib/rooms";

export function LobbyForm() {
  const router = useRouter();
  const configured = useMemo(() => isFirebaseConfigured(), []);
  const [name, setName] = useState("");
  const [roomId, setRoomId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasLastRoom, setHasLastRoom] = useState(false);

  useEffect(() => {
    setName(getLocalPlayer()?.name ?? "");
    const last = getLastRoom();
    if (last) {
      setRoomId(last.roomId);
      setPassword(last.password);
      setHasLastRoom(true);
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!configured) {
      setError("Firebase keys are missing. Add your Web app keys to .env.");
      return;
    }

    if (!name.trim()) {
      setError("Enter your player name.");
      return;
    }

    if (!roomId.trim()) {
      setError("Enter a room ID.");
      return;
    }

    if (!password.trim() || password.trim().length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }

    setLoading(true);
    try {
      let player = ensureLocalPlayer(name);
      const result = await joinRoom(roomId, password, player);

      // If we reclaimed an offline seat under a different id, stick to that seat
      if (result.playerId !== player.id) {
        player = bindLocalPlayer(result.playerId, player.name);
      }

      saveLastRoom(result.room.id, password);
      router.push(`/room/${result.room.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="lobby-panel">
      <h2 className="lobby-title">
        {hasLastRoom ? "Join / resume room" : "Join room"}
      </h2>
      <form className="lobby-form" onSubmit={handleSubmit}>
        <label>
          <span>Your name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Limon"
            maxLength={16}
            autoComplete="nickname"
            required
          />
        </label>

        <label>
          <span>Room ID</span>
          <input
            value={roomId}
            onChange={(e) => setRoomId(e.target.value.toUpperCase())}
            placeholder="ABC123"
            maxLength={8}
            autoCapitalize="characters"
            autoComplete="off"
            required
          />
        </label>

        <label>
          <span>Room password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 4 characters"
            minLength={4}
            maxLength={24}
            autoComplete="off"
            required
          />
        </label>

        {error && <p className="form-error">{error}</p>}

        {!configured && (
          <p className="form-hint">
            Add your Firebase Web config to <code>.env</code> and restart the
            dev server.
          </p>
        )}

        <button className="primary-btn" type="submit" disabled={loading}>
          {loading
            ? "Connecting…"
            : hasLastRoom
              ? "Join / resume match"
              : "Join lobby"}
        </button>
      </form>
    </div>
  );
}
