import { useState } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  SpinnerIcon,
  TerminalIcon,
  TrashIcon,
} from "./Icons";
import { copyToClipboard } from "../services/socket";

const ConsolePanel = ({
  result,
  isCompiling,
  compilingBy,
  stdin,
  onStdinChange,
  onClearOutput,
  height,
  collapsed,
  onToggleCollapse,
  onResizeStart,
  isMobile,
  activeTab,
  onTabChange,
}) => {
  const [copiedOutput, setCopiedOutput] = useState(false);

  const handleCopyOutput = async () => {
    if (!result?.output) return;
    try {
      await copyToClipboard(result.output);
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const hasError = result?.status === "error";
  const hasOutput = Boolean(result);

  return (
    <section
      className={`console-panel ${collapsed && !isMobile ? "is-collapsed" : ""}`}
      style={isMobile ? undefined : { height: collapsed ? 40 : height }}
      aria-label="Execution console"
    >
      {!isMobile && (
        <div
          className="console-resizer"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize console panel"
          onMouseDown={onResizeStart}
          onTouchStart={onResizeStart}
          title="Drag to resize"
        />
      )}

      <div className="console-header">
        <div className="console-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "output"}
            className={`console-tab ${activeTab === "output" ? "is-active" : ""}`}
            onClick={() => {
              onTabChange("output");
              if (collapsed && !isMobile) onToggleCollapse();
            }}
          >
            <TerminalIcon size={13} />
            <span>Output</span>
            {isCompiling && <SpinnerIcon size={12} />}
            {!isCompiling && hasOutput && (
              <span
                className={`console-status-dot ${hasError ? "is-error" : "is-success"}`}
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "stdin"}
            className={`console-tab ${activeTab === "stdin" ? "is-active" : ""}`}
            onClick={() => {
              onTabChange("stdin");
              if (collapsed && !isMobile) onToggleCollapse();
            }}
          >
            <span>Input (stdin)</span>
            {stdin.trim().length > 0 && <span className="stdin-badge" aria-hidden="true" />}
          </button>
        </div>

        <div className="console-actions">
          {result && !isCompiling && activeTab === "output" && (
            <div className="exec-meta">
              <span className={`exec-pill ${hasError ? "is-error" : "is-success"}`}>
                {hasError ? "Error" : "Success"}
                {result.exitCode !== null && result.exitCode !== undefined
                  ? ` · exit ${result.exitCode}`
                  : ""}
              </span>
              {typeof result.durationMs === "number" && result.durationMs > 0 && (
                <span className="exec-time">{result.durationMs} ms</span>
              )}
              {result.compiler && !isMobile && (
                <span className="exec-compiler" title={`Executed via ${result.provider}`}>
                  {result.compiler}
                </span>
              )}
            </div>
          )}

          {activeTab === "output" && hasOutput && (
            <>
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                onClick={handleCopyOutput}
                title="Copy output"
                aria-label="Copy output"
              >
                {copiedOutput ? <CheckIcon size={13} /> : <CopyIcon size={13} />}
              </button>
              <button
                type="button"
                className="icon-btn icon-btn-sm"
                onClick={onClearOutput}
                title="Clear output"
                aria-label="Clear output"
              >
                <TrashIcon size={13} />
              </button>
            </>
          )}

          {activeTab === "stdin" && stdin.length > 0 && (
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={() => onStdinChange("")}
              title="Clear input"
              aria-label="Clear input"
            >
              <TrashIcon size={13} />
            </button>
          )}

          {!isMobile && (
            <button
              type="button"
              className="icon-btn icon-btn-sm"
              onClick={onToggleCollapse}
              title={collapsed ? "Expand console" : "Collapse console"}
              aria-label={collapsed ? "Expand console" : "Collapse console"}
            >
              {collapsed ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />}
            </button>
          )}
        </div>
      </div>

      {(!collapsed || isMobile) && (
        <div className="console-body">
          {activeTab === "output" ? (
            isCompiling ? (
              <div className="console-state">
                <SpinnerIcon size={18} />
                <span>
                  Running code{compilingBy ? ` (triggered by ${compilingBy})` : ""}...
                </span>
              </div>
            ) : !result ? (
              <div className="console-empty">
                <TerminalIcon size={20} />
                <p>No output yet</p>
                <span>
                  Click <strong>Run</strong> or press <kbd>Ctrl</kbd>+<kbd>Enter</kbd> to
                  execute your code.
                </span>
              </div>
            ) : (
              <pre
                className={`console-output ${hasError ? "has-error" : ""}`}
                tabIndex={0}
              >
                {result.output || "(Program finished with no output)"}
              </pre>
            )
          ) : (
            <div className="stdin-wrapper">
              <textarea
                className="stdin-textarea"
                value={stdin}
                onChange={(e) => onStdinChange(e.target.value)}
                placeholder="Provide standard input (stdin) passed to your program on run. Synced with your room..."
                spellCheck="false"
                aria-label="Program standard input"
              />
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default ConsolePanel;
