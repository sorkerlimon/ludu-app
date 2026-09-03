"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  adminCleanupBrokenRooms,
  adminCreateRoom,
  adminDeleteRoom,
  adminResetMatch,
  adminUpdateRoom,
  subscribeToAllRooms,
} from "@/lib/rooms";
import { startGame } from "@/lib/game";
import { deleteMatchResult, subscribeToResults } from "@/lib/results";
import type { MatchResult, Room, RoomStatus } from "@/lib/types";
import { isAdminAuthed, setAdminAuthed } from "@/lib/admin-auth";
import { ensureFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase";

function playerCount(room: Room): number {
  return Object.keys(room.players ?? {}).length;
}

function statusLabel(status: RoomStatus): string {
  if (status === "playing") return "Live";
  if (status === "finished") return "Finished";
  return "Waiting";
}

export function AdminPanel() {
  const configured = useMemo(() => isFirebaseConfigured(), []);
  const expectedPassword =
    process.env.NEXT_PUBLIC_ADMIN_PASSWORD?.trim() || "admin123";

  const [authReady, setAuthReady] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [loginPass, setLoginPass] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState("");
  const [newRoomId, setNewRoomId] = useState("");
  const [newMax, setNewMax] = useState(4);
  const creatingRef = useRef(false);

  useEffect(() => {
    setAuthed(isAdminAuthed());
    setAuthReady(true);
  }, []);

  useEffect(() => {
    if (!authed || !configured) return;
    let cancelled = false;

    void ensureFirebaseAuth()
      .then(() => {
        if (cancelled) return;
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : "Firebase auth failed.";
        setError(
          msg.includes("admin-restricted-operation") ||
            msg.includes("OPERATION_NOT_ALLOWED")
            ? "Enable Anonymous sign-in in Firebase Authentication, then refresh."
            : msg.includes("permission") || msg.includes("PERMISSION")
              ? "Permission denied — check Realtime Database rules and Anonymous Auth."
              : msg,
        );
      });

    const unsubRooms = subscribeToAllRooms((next) => {
      setRooms(next);
    });
    const unsubResults = subscribeToResults(setResults);
    return () => {
      cancelled = true;
      unsubRooms();
      unsubResults();
    };
  }, [authed, configured]);

  function handleLogin(event: FormEvent) {
    event.preventDefault();
    if (loginPass === expectedPassword) {
      setAdminAuthed(true);
      setAuthed(true);
      setLoginError(null);
    } else {
      setLoginError("Wrong admin password.");
    }
  }

  function logout() {
    setAdminAuthed(false);
    setAuthed(false);
  }

  async function run(id: string, action: () => Promise<void>, ok: string) {
    setBusyId(id);
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(ok);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (creatingRef.current || busyId === "__create") return;
    creatingRef.current = true;
    await run(
      "__create",
      async () => {
        const room = await adminCreateRoom({
          password: newPassword,
          maxPlayers: newMax,
          roomId: newRoomId || undefined,
        });
        setNewPassword("");
        setNewRoomId("");
        setMessage(`Room ${room.id} created.`);
      },
      "Room created.",
    );
    creatingRef.current = false;
  }

  async function handleCleanupBroken() {
    await run(
      "__cleanup",
      async () => {
        const removed = await adminCleanupBrokenRooms();
        setMessage(
          removed > 0
            ? `Removed ${removed} broken room(s).`
            : "No broken rooms found.",
        );
      },
      "Cleanup done.",
    );
  }

  const liveRooms = rooms.filter(
    (r) => r.status === "playing" || r.status === "finished",
  );
  const waitingCount = rooms.filter((r) => r.status === "waiting").length;
  const liveCount = rooms.filter((r) => r.status === "playing").length;

  if (!authReady) {
    return (
      <div className="admin-page">
        <div className="admin-glow" aria-hidden />
        <div className="admin-login">
          <p className="admin-kicker">Ludoo · Control</p>
          <h1>Loading…</h1>
          <p className="admin-lead">Restoring your session.</p>
        </div>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="admin-page">
        <div className="admin-glow" aria-hidden />
        <div className="admin-login">
          <div className="admin-brand-mark">LUDOO</div>
          <p className="admin-kicker">Control center</p>
          <h1>Admin access</h1>
          <p className="admin-lead">
            Manage rooms, spectate live matches, and review results.
          </p>
          <form className="admin-form" onSubmit={handleLogin}>
            <label>
              <span>Password</span>
              <input
                type="password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="Enter admin password"
                required
              />
            </label>
            {loginError && <p className="admin-alert error">{loginError}</p>}
            <button className="admin-btn primary" type="submit">
              Unlock dashboard
            </button>
          </form>
          <Link className="admin-text-link" href="/">
            ← Back to lobby
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-page">
      <div className="admin-glow" aria-hidden />

      <header className="admin-topbar">
        <div>
          <p className="admin-kicker">Ludoo · Control</p>
          <h1>Match manager</h1>
        </div>
        <div className="admin-topbar-actions">
          <Link className="admin-btn ghost" href="/">
            Lobby
          </Link>
          <button type="button" className="admin-btn ghost" onClick={logout}>
            Logout
          </button>
        </div>
      </header>

      <section className="admin-stats">
        <article className="admin-stat">
          <span>Rooms</span>
          <strong>{rooms.length}</strong>
        </article>
        <article className="admin-stat">
          <span>Waiting</span>
          <strong>{waitingCount}</strong>
        </article>
        <article className="admin-stat accent">
          <span>Live now</span>
          <strong>{liveCount}</strong>
        </article>
        <article className="admin-stat">
          <span>Results</span>
          <strong>{results.length}</strong>
        </article>
      </section>

      {message && <p className="admin-alert success">{message}</p>}
      {error && <p className="admin-alert error">{error}</p>}

      <section className="admin-panel">
        <div className="admin-panel-head">
          <div>
            <h2>Create room</h2>
            <p>Generate a private match lobby for players to join.</p>
          </div>
        </div>
        <form className="admin-create" onSubmit={handleCreate}>
          <label>
            <span>Room ID</span>
            <input
              value={newRoomId}
              onChange={(e) => setNewRoomId(e.target.value.toUpperCase())}
              placeholder="AUTO"
              maxLength={8}
            />
          </label>
          <label>
            <span>Password</span>
            <input
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="min 4 characters"
              minLength={4}
              required
            />
          </label>
          <label>
            <span>Players</span>
            <select
              value={newMax}
              onChange={(e) => setNewMax(Number(e.target.value))}
            >
              <option value={2}>2 · opposite corners</option>
              <option value={3}>3 players</option>
              <option value={4}>4 players</option>
            </select>
          </label>
          <button
            className="admin-btn primary"
            type="submit"
            disabled={busyId === "__create"}
          >
            {busyId === "__create" ? "Creating…" : "Create room"}
          </button>
        </form>
      </section>

      <section className="admin-panel">
        <div className="admin-panel-head">
          <div>
            <h2>Rooms</h2>
            <p>{rooms.length} total · manage passwords, status, and access</p>
          </div>
          <button
            type="button"
            className="admin-btn ghost"
            disabled={busyId === "__cleanup"}
            onClick={handleCleanupBroken}
          >
            {busyId === "__cleanup" ? "Cleaning…" : "Clean broken"}
          </button>
        </div>

        {rooms.length === 0 ? (
          <p className="admin-empty">No rooms yet. Create one above.</p>
        ) : (
          <div className="admin-room-grid">
            {rooms.map((room) => (
              <RoomCard
                key={room.id}
                room={room}
                busy={busyId === room.id}
                onSavePassword={(password) =>
                  run(
                    room.id,
                    () => adminUpdateRoom(room.id, { password }),
                    `Password updated for ${room.id}`,
                  )
                }
                onStatus={(status) =>
                  run(
                    room.id,
                    () => adminUpdateRoom(room.id, { status }),
                    `${room.id} → ${status}`,
                  )
                }
                onReset={() =>
                  run(
                    room.id,
                    () => adminResetMatch(room.id),
                    `${room.id} reset to waiting`,
                  )
                }
                onStart={() =>
                  run(
                    room.id,
                    () => startGame(room.id),
                    `${room.id} started`,
                  )
                }
                onDelete={() =>
                  run(
                    room.id,
                    () => adminDeleteRoom(room.id),
                    `${room.id} deleted`,
                  )
                }
              />
            ))}
          </div>
        )}
      </section>

      <section className="admin-panel">
        <div className="admin-panel-head">
          <div>
            <h2>Spectator</h2>
            <p>Watch live or finished boards in read-only mode</p>
          </div>
        </div>
        {liveRooms.length === 0 ? (
          <p className="admin-empty">No watchable matches right now.</p>
        ) : (
          <div className="admin-spec-grid">
            {liveRooms.map((room) => (
              <article key={room.id} className="admin-spec-card">
                <div>
                  <div className="admin-spec-id">{room.id}</div>
                  <p>
                    <span className={`admin-pill ${room.status}`}>
                      {statusLabel(room.status)}
                    </span>{" "}
                    {playerCount(room)} players
                    {room.lastResult
                      ? ` · ${room.lastResult.winnerName} won`
                      : ""}
                  </p>
                </div>
                <Link
                  className="admin-btn primary compact"
                  href={`/spectate/${room.id}`}
                >
                  Spectate
                </Link>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="admin-panel">
        <div className="admin-panel-head">
          <div>
            <h2>Match results</h2>
            <p>Saved history after wins and forfeits</p>
          </div>
        </div>
        {results.length === 0 ? (
          <p className="admin-empty">No finished matches saved yet.</p>
        ) : (
          <div className="admin-result-list">
            {results.map((result) => (
              <article key={result.id} className="admin-result-card">
                <div className="admin-result-main">
                  <div className="admin-result-room">{result.roomId}</div>
                  <p className="admin-result-meta">
                    {new Date(result.finishedAt).toLocaleString()}
                    {result.reason === "forfeit" ? " · forfeit" : ""}
                  </p>
                  <p>
                    Winner <strong>{result.winnerName}</strong>
                    <span className="admin-muted"> ({result.winnerColor})</span>
                  </p>
                  <p className="admin-muted">
                    {(result.players ?? [])
                      .map((p) => `${p.name} ${p.tokensHome}/4`)
                      .join(" · ")}
                  </p>
                </div>
                <div className="admin-result-actions">
                  <Link
                    className="admin-btn ghost compact"
                    href={`/spectate/${result.roomId}`}
                  >
                    View
                  </Link>
                  <button
                    type="button"
                    className="admin-btn danger compact"
                    disabled={busyId === result.id}
                    onClick={() =>
                      run(
                        result.id,
                        () => deleteMatchResult(result.id),
                        "Result deleted",
                      )
                    }
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function RoomCard({
  room,
  busy,
  onSavePassword,
  onStatus,
  onReset,
  onStart,
  onDelete,
}: {
  room: Room;
  busy: boolean;
  onSavePassword: (password: string) => void;
  onStatus: (status: RoomStatus) => void;
  onReset: () => void;
  onStart: () => void;
  onDelete: () => void;
}) {
  const [password, setPassword] = useState(room.password);

  useEffect(() => {
    setPassword(room.password);
  }, [room.password]);

  const canSpectate =
    room.status === "playing" || room.status === "finished";
  const broken = !room.password || !room.createdAt;

  return (
    <article className={`admin-room-card ${broken ? "broken" : ""}`}>
      <div className="admin-room-top">
        <div>
          <div className="admin-room-id">{room.id}</div>
          <p className="admin-muted">
            max {room.maxPlayers}
            {room.createdAt
              ? ` · ${new Date(room.createdAt).toLocaleString()}`
              : " · unknown date"}
            {broken ? " · needs cleanup" : ""}
          </p>
        </div>
        <span className={`admin-pill ${room.status}`}>
          {statusLabel(room.status)}
        </span>
      </div>

      <div className="admin-room-fields">
        <label>
          <span>Password</span>
          <div className="admin-field-row">
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
            />
            <button
              type="button"
              className="admin-btn ghost compact"
              disabled={busy || password === room.password}
              onClick={() => onSavePassword(password)}
            >
              Save
            </button>
          </div>
        </label>

        <div className="admin-room-meta-row">
          <div>
            <span className="admin-field-label">Players</span>
            <strong>{playerCount(room)}</strong>
          </div>
          <label>
            <span>Status</span>
            <select
              value={room.status}
              disabled={busy}
              onChange={(e) => onStatus(e.target.value as RoomStatus)}
            >
              <option value="waiting">waiting</option>
              <option value="playing">playing</option>
              <option value="finished">finished</option>
            </select>
          </label>
        </div>
      </div>

      <div className="admin-room-actions">
        {room.status === "waiting" && (
          <button
            type="button"
            className="admin-btn primary compact"
            disabled={busy || playerCount(room) < 1}
            onClick={onStart}
          >
            Start match
          </button>
        )}
        {canSpectate && (
          <Link
            className="admin-btn ghost compact"
            href={`/spectate/${room.id}`}
          >
            Spectate
          </Link>
        )}
        <button
          type="button"
          className="admin-btn ghost compact"
          disabled={busy}
          onClick={onReset}
        >
          Reset
        </button>
        <button
          type="button"
          className="admin-btn danger compact"
          disabled={busy}
          onClick={() => {
            if (confirm(`Delete room ${room.id}?`)) onDelete();
          }}
        >
          Delete
        </button>
      </div>
    </article>
  );
}
