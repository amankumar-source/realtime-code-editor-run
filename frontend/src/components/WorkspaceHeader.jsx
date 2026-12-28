import { useState } from "react";
import { LANGUAGES } from "../config/constants";
import {
  CheckIcon,
  CodeLogoIcon,
  CopyIcon,
  DownloadIcon,
  MoonIcon,
  PanelLeftIcon,
  PlayIcon,
  ShareIcon,
  SpinnerIcon,
  SunIcon,
} from "./Icons";

const WorkspaceHeader = ({
  language,
  users,
  theme,
  onToggleTheme,
  onRunCode,
  isCompiling,
  isConnected,
  onCopyCode,
  onDownload,
  onShareLink,
  sidebarOpen,
  onToggleSidebar,
  isMobile,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const lang = LANGUAGES[language] || LANGUAGES.javascript;
  const visibleAvatars = users.slice(0, 4);
  const extraCount = Math.max(0, users.length - visibleAvatars.length);

  const handleCopyCode = async () => {
    const ok = await onCopyCode();
    if (ok) {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1500);
    }
  };

  return (
    <header className="workspace-header">
      <div className="workspace-header-left">
        {!isMobile && (
          <button
            type="button"
            className={`icon-btn ${sidebarOpen ? "is-active" : ""}`}
            onClick={onToggleSidebar}
            title={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
            aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
          >
            <PanelLeftIcon size={15} />
          </button>
        )}

        <div className="brand brand-compact">
          <div className="brand-mark brand-mark-sm">
            <CodeLogoIcon size={13} />
          </div>
          <span className="brand-name">CodeJunction</span>
        </div>

        <span className="header-sep" aria-hidden="true">/</span>

        <div className="active-file" title={`${lang.label} source file`}>
          <span
            className="lang-dot"
            style={{ backgroundColor: lang.accent }}
            aria-hidden="true"
          />
          <span className="active-file-name">{lang.fileName}</span>
        </div>
      </div>

      <div className="workspace-header-right">
        {!isMobile && users.length > 0 && (
          <div className="avatar-stack" aria-label={`${users.length} active collaborators`}>
            {visibleAvatars.map((u) => (
              <span
                key={u.id}
                className="avatar-stack-item"
                style={{ backgroundColor: u.color || "#3b82f6" }}
                title={u.name}
              >
                {(u.name || "?").charAt(0).toUpperCase()}
              </span>
            ))}
            {extraCount > 0 && (
              <span className="avatar-stack-item avatar-stack-more">
                +{extraCount}
              </span>
            )}
          </div>
        )}

        {!isMobile && (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            onClick={onShareLink}
            title="Copy room invite link"
          >
            <ShareIcon size={13} />
            <span>Share</span>
          </button>
        )}

        <button
          type="button"
          className="icon-btn icon-btn-bordered"
          onClick={handleCopyCode}
          title={copiedCode ? "Code copied" : "Copy code"}
          aria-label="Copy code to clipboard"
        >
          {copiedCode ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
        </button>

        <button
          type="button"
          className="icon-btn icon-btn-bordered"
          onClick={onDownload}
          title={`Download ${lang.fileName} (Ctrl+S)`}
          aria-label="Download code file"
        >
          <DownloadIcon size={14} />
        </button>

        <button
          type="button"
          className="icon-btn icon-btn-bordered"
          onClick={onToggleTheme}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        >
          {theme === "dark" ? <SunIcon size={14} /> : <MoonIcon size={14} />}
        </button>

        <span className="header-divider" aria-hidden="true" />

        <button
          type="button"
          className="btn btn-sm btn-run"
          onClick={onRunCode}
          disabled={isCompiling || !isConnected}
          title={
            !isConnected
              ? "Reconnect to run code"
              : "Run code (Ctrl+Enter)"
          }
        >
          {isCompiling ? <SpinnerIcon size={13} /> : <PlayIcon size={12} />}
          <span>{isCompiling ? "Running" : "Run"}</span>
          {!isMobile && !isCompiling && <kbd className="kbd-hint">^↵</kbd>}
        </button>
      </div>
    </header>
  );
};

export default WorkspaceHeader;
