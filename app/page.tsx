import { LobbyForm } from "@/components/LobbyForm";

export default function Home() {
  return (
    <div className="home-shell">
      <div className="board-wash" aria-hidden />
      <main className="home-content">
        <section className="brand-block">
          <p className="brand-tagline">Game Of Unity</p>
          <h1>Ludoo</h1>
          <p>
            Enter the room ID and password from your host. If you close the
            browser mid-match, join again with the same name to resume.
          </p>
          <div className="color-row" aria-hidden>
            <span className="color-dot" />
            <span className="color-dot" />
            <span className="color-dot" />
            <span className="color-dot" />
          </div>
        </section>

        <LobbyForm />
      </main>
    </div>
  );
}
