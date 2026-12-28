import { useState } from "react";
import { ROOM_ID_PATTERN } from "../config/constants";
import {
  ArrowRightIcon,
  CodeLogoIcon,
  MoonIcon,
  PlusIcon,
  SparklesIcon,
  SunIcon,
  UsersIcon,
  ZapIcon,
} from "./Icons";

const JoinScreen = ({
  roomId,
  userName,
  onRoomIdChange,
  onUserNameChange,
  onGenerateRoomId,
  onJoin,
  isJoining,
  connectionStatus,
  theme,
  onToggleTheme,
  invitedFromUrl,
}) => {
  const [errors, setErrors] = useState({});

  const statusKey = connectionStatus.toLowerCase().replace(/\s+/g, "-");

  const handleSubmit = (e) => {
    e.preventDefault();
    const nextErrors = {};
    const trimmedRoom = roomId.trim();
    const trimmedName = userName.trim();

    if (!trimmedRoom) {
      nextErrors.roomId = "Enter a room ID or generate a new one.";
    } else if (!ROOM_ID_PATTERN.test(trimmedRoom)) {
      nextErrors.roomId = "Use 3–64 letters, numbers, hyphens, or underscores.";
    }

    if (!trimmedName) {
      nextErrors.userName = "Enter your display name.";
    } else if (trimmedName.length > 32) {
      nextErrors.userName = "Display name must be 32 characters or fewer.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      onJoin(trimmedRoom, trimmedName);
    }
  };

  return (
    <div className="landing">
      <div className="landing-bg-grid" aria-hidden="true" />
      <div className="landing-glow landing-glow-primary" aria-hidden="true" />
      <div className="landing-glow landing-glow-secondary" aria-hidden="true" />

      <header className="landing-nav">
        <div className="brand">
          <div className="brand-mark">
            <CodeLogoIcon size={17} />
          </div>
          <span className="brand-name">CodeJunction</span>
        </div>

        <div className="landing-nav-actions">
          <div className="status-pill" role="status" aria-live="polite">
            <span className={`status-dot ${statusKey}`} aria-hidden="true" />
            <span>{connectionStatus}</span>
          </div>
          <button
            type="button"
            className="icon-btn icon-btn-bordered"
            onClick={onToggleTheme}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? <SunIcon size={15} /> : <MoonIcon size={15} />}
          </button>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <div className="hero-badge">
            <SparklesIcon size={13} />
            <span>Real-time collaborative IDE</span>
          </div>

          <h1 className="hero-title">
            Code together,
            <span className="hero-title-accent">ship faster.</span>
          </h1>

          <p className="hero-subtitle">
            Spin up a shared coding room in one click. Write, debug, and run code
            across 6 languages with live sync, custom input, and zero account setup.
          </p>

          <div className="hero-features">
            <div className="feature-item">
              <div className="feature-icon">
                <UsersIcon size={15} />
              </div>
              <div>
                <h3>Live Collaboration</h3>
                <p>Instant room sync with presence &amp; typing indicators</p>
              </div>
            </div>
            <div className="feature-item">
              <div className="feature-icon">
                <ZapIcon size={15} />
              </div>
              <div>
                <h3>Instant Execution</h3>
                <p>Run JS, Python, Java, C++, C &amp; Rust with stdin</p>
              </div>
            </div>
          </div>

          <div className="hero-preview" aria-hidden="true">
            <div className="preview-bar">
              <div className="preview-dots">
                <span />
                <span />
                <span />
              </div>
              <span className="preview-file">main.py</span>
              <span className="preview-live">● 3 online</span>
            </div>
            <pre className="preview-code">
              <code>
                <span className="tok-kw">def</span>{" "}
                <span className="tok-fn">two_sum</span>(nums, target):{"\n"}
                {"    "}seen = {"{}"}{"\n"}
                {"    "}<span className="tok-kw">for</span> i, n <span className="tok-kw">in</span>{" "}
                <span className="tok-fn">enumerate</span>(nums):{"\n"}
                {"        "}<span className="tok-kw">if</span> target - n <span className="tok-kw">in</span> seen:{"\n"}
                {"            "}<span className="tok-kw">return</span> [seen[target - n], i]{"\n"}
                {"        "}seen[n] = i
              </code>
            </pre>
          </div>
        </section>

        <section className="join-card-wrapper">
          <form className="join-card" onSubmit={handleSubmit} noValidate>
            <div className="join-card-header">
              <h2>{invitedFromUrl ? "Join invited room" : "Start a session"}</h2>
              <p>
                {invitedFromUrl
                  ? "Room ID loaded from your invite link. Enter your name to jump in."
                  : "Create a fresh workspace or join an existing room ID."}
              </p>
            </div>

            {invitedFromUrl && (
              <div className="invite-banner" role="status">
                Invited room detected and ready to join
              </div>
            )}

            <div className="form-field">
              <div className="form-label-row">
                <label htmlFor="room-id-input">Room ID</label>
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    onGenerateRoomId();
                    setErrors((prev) => ({ ...prev, roomId: undefined }));
                  }}
                >
                  <PlusIcon size={13} />
                  Generate ID
                </button>
              </div>
              <input
                id="room-id-input"
                type="text"
                className={`input input-mono ${errors.roomId ? "input-error" : ""}`}
                placeholder="e.g. interview-room-42"
                value={roomId}
                onChange={(e) => {
                  onRoomIdChange(e.target.value);
                  if (errors.roomId) setErrors((prev) => ({ ...prev, roomId: undefined }));
                }}
                autoComplete="off"
                spellCheck="false"
                aria-invalid={Boolean(errors.roomId)}
                aria-describedby={errors.roomId ? "room-id-error" : undefined}
              />
              {errors.roomId && (
                <span id="room-id-error" className="field-error" role="alert">
                  {errors.roomId}
                </span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="user-name-input">Display Name</label>
              <input
                id="user-name-input"
                type="text"
                className={`input ${errors.userName ? "input-error" : ""}`}
                placeholder="How teammates should see you"
                value={userName}
                maxLength={32}
                onChange={(e) => {
                  onUserNameChange(e.target.value);
                  if (errors.userName) setErrors((prev) => ({ ...prev, userName: undefined }));
                }}
                autoComplete="nickname"
                spellCheck="false"
                aria-invalid={Boolean(errors.userName)}
                aria-describedby={errors.userName ? "user-name-error" : undefined}
              />
              {errors.userName && (
                <span id="user-name-error" className="field-error" role="alert">
                  {errors.userName}
                </span>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-block btn-lg"
              disabled={isJoining}
            >
              <span>{isJoining ? "Joining Room..." : "Enter Workspace"}</span>
              {!isJoining && <ArrowRightIcon size={16} />}
            </button>

            <p className="join-card-footnote">
              Rooms are ephemeral and cleared after collaborators leave.
            </p>
          </form>
        </section>
      </main>
    </div>
  );
};

export default JoinScreen;
