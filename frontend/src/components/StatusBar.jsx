import { LANGUAGES } from "../config/constants";

const StatusBar = ({
  connectionStatus,
  language,
  cursorPosition,
  tabSize,
  typingNames,
  roomId,
}) => {
  const lang = LANGUAGES[language] || LANGUAGES.javascript;
  const statusKey = connectionStatus.toLowerCase().replace(/\s+/g, "-");

  return (
    <footer className="status-bar" aria-label="Editor status bar">
      <div className="status-bar-left">
        <div className="status-bar-item" role="status" aria-live="polite">
          <span className={`status-dot ${statusKey}`} aria-hidden="true" />
          <span>{connectionStatus}</span>
        </div>

        {roomId && (
          <div className="status-bar-item status-bar-room" title={`Room: ${roomId}`}>
            #{roomId.slice(0, 12)}
            {roomId.length > 12 ? "…" : ""}
          </div>
        )}

        {typingNames.length > 0 && (
          <div className="status-bar-item status-bar-typing">
            <span className="typing-wave" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span>
              {typingNames.length === 1
                ? `${typingNames[0]} is typing`
                : `${typingNames.slice(0, 2).join(", ")} are typing`}
            </span>
          </div>
        )}
      </div>

      <div className="status-bar-right">
        <span className="status-bar-item">
          Ln {cursorPosition.line}, Col {cursorPosition.column}
        </span>
        <span className="status-bar-item hide-xs">Spaces: {tabSize}</span>
        <span className="status-bar-item hide-xs">UTF-8</span>
        <span className="status-bar-item">{lang.label}</span>
      </div>
    </footer>
  );
};

export default StatusBar;
