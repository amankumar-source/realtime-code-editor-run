import { useState } from "react";
import { LANGUAGE_LIST, LANGUAGES } from "../config/constants";
import {
  CheckIcon,
  CopyIcon,
  LeaveIcon,
  SettingsIcon,
  ShareIcon,
  UsersIcon,
} from "./Icons";

const Sidebar = ({
  roomId,
  users,
  selfId,
  typingUserIds,
  language,
  onLanguageChange,
  onCopyRoomId,
  onShareLink,
  onRequestLeave,
  editorSettings,
  onUpdateEditorSettings,
  onLoadTemplate,
}) => {
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const currentLang = LANGUAGES[language] || LANGUAGES.javascript;

  const handleCopyId = async () => {
    const ok = await onCopyRoomId();
    if (ok) {
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1600);
    }
  };

  const handleShare = async () => {
    const ok = await onShareLink();
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1600);
    }
  };

  return (
    <aside className="sidebar" aria-label="Workspace sidebar">
      <div className="sidebar-section">
        <div className="sidebar-section-label">Room</div>
        <div className="room-card">
          <div className="room-card-id" title={roomId}>
            {roomId}
          </div>
          <div className="room-card-actions">
            <button
              type="button"
              className={`btn btn-sm btn-secondary room-action-btn ${copiedId ? "is-success" : ""}`}
              onClick={handleCopyId}
              title="Copy room ID"
            >
              {copiedId ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
              <span>{copiedId ? "Copied" : "Copy ID"}</span>
            </button>
            <button
              type="button"
              className={`btn btn-sm btn-secondary room-action-btn ${copiedLink ? "is-success" : ""}`}
              onClick={handleShare}
              title="Copy invite link"
            >
              {copiedLink ? <CheckIcon size={13} /> : <ShareIcon size={13} />}
              <span>{copiedLink ? "Copied" : "Invite"}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="sidebar-section">
        <div className="sidebar-section-label">
          <span>Language</span>
          <button
            type="button"
            className="text-btn text-btn-subtle"
            onClick={onLoadTemplate}
            title={`Reset editor to ${currentLang.label} starter template`}
          >
            Starter
          </button>
        </div>
        <div className="select-wrapper">
          <span
            className="lang-dot"
            style={{ backgroundColor: currentLang.accent }}
            aria-hidden="true"
          />
          <select
            id="language-selector"
            className="select select-with-dot"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value)}
            aria-label="Select programming language"
          >
            {LANGUAGE_LIST.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.label} ({lang.fileName})
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="sidebar-section sidebar-section-grow">
        <div className="sidebar-section-label">
          <span className="label-with-icon">
            <UsersIcon size={13} />
            Collaborators
          </span>
          <span className="count-badge">{users.length}</span>
        </div>

        {users.length === 0 ? (
          <div className="empty-inline">Waiting for collaborators...</div>
        ) : (
          <ul className="collaborator-list" aria-label="Active collaborators">
            {users.map((user) => {
              const isSelf = user.id === selfId;
              const isTyping = typingUserIds.includes(user.id);
              return (
                <li key={user.id} className="collaborator-item">
                  <div
                    className="collaborator-avatar"
                    style={{ backgroundColor: user.color || "#60A5FA" }}
                    aria-hidden="true"
                  >
                    {(user.name || "?").charAt(0).toUpperCase()}
                    <span className="avatar-presence-dot" />
                  </div>
                  <div className="collaborator-meta">
                    <span className="collaborator-name" title={user.name}>
                      {user.name}
                      {isSelf && <span className="self-tag">you</span>}
                    </span>
                    <span className={`collaborator-status ${isTyping ? "is-typing" : ""}`}>
                      {isTyping ? "typing..." : "active"}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="sidebar-footer">
        <button
          type="button"
          className="sidebar-settings-toggle"
          onClick={() => setShowSettings((prev) => !prev)}
          aria-expanded={showSettings}
        >
          <span className="label-with-icon">
            <SettingsIcon size={14} />
            Editor Settings
          </span>
          <span className="settings-caret">{showSettings ? "−" : "+"}</span>
        </button>

        {showSettings && (
          <div className="settings-panel">
            <div className="setting-row">
              <label htmlFor="setting-font-size">Font Size</label>
              <div className="stepper">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEditorSettings({
                      fontSize: Math.max(11, editorSettings.fontSize - 1),
                    })
                  }
                  aria-label="Decrease font size"
                >
                  −
                </button>
                <span id="setting-font-size">{editorSettings.fontSize}px</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateEditorSettings({
                      fontSize: Math.min(24, editorSettings.fontSize + 1),
                    })
                  }
                  aria-label="Increase font size"
                >
                  +
                </button>
              </div>
            </div>

            <div className="setting-row">
              <label htmlFor="setting-tab-size">Tab Size</label>
              <select
                id="setting-tab-size"
                className="select select-compact"
                value={editorSettings.tabSize}
                onChange={(e) =>
                  onUpdateEditorSettings({ tabSize: Number(e.target.value) })
                }
              >
                <option value={2}>2 spaces</option>
                <option value={4}>4 spaces</option>
              </select>
            </div>

            <label className="setting-toggle">
              <span>Word Wrap</span>
              <input
                type="checkbox"
                checked={editorSettings.wordWrap === "on"}
                onChange={(e) =>
                  onUpdateEditorSettings({
                    wordWrap: e.target.checked ? "on" : "off",
                  })
                }
              />
            </label>

            <label className="setting-toggle">
              <span>Minimap</span>
              <input
                type="checkbox"
                checked={editorSettings.minimap}
                onChange={(e) =>
                  onUpdateEditorSettings({ minimap: e.target.checked })
                }
              />
            </label>
          </div>
        )}

        <button
          type="button"
          className="btn btn-danger-outline btn-block"
          onClick={onRequestLeave}
        >
          <LeaveIcon size={14} />
          <span>Leave Room</span>
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
