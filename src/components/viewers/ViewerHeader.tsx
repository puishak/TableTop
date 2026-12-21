import type { ComponentChildren } from 'preact';
import type { Loc } from '../../providers/types';
import { basename } from '../../lib/paths';
import { openInNewTab, openInNewWindow } from '../../app/open';
import { docDirty } from './nav';

export function ViewerHeader({
  loc,
  children,
  onClose,
}: {
  loc: Loc;
  children?: ComponentChildren;
  onClose?: () => void;
}) {
  return (
    <div class="viewer-header">
      {onClose && (
        <button
          class="icon-btn"
          aria-label="Close"
          title="Close (Esc)"
          onClick={onClose}
          data-testid="viewer-close"
        >
          ✕
        </button>
      )}
      <h1 class="viewer-title" data-testid="viewer-title">
        {docDirty.value && <span aria-label="Unsaved changes">● </span>}
        {basename(loc.path)}
      </h1>
      {children}
      <span class="spacer-flex" />
      {onClose && (
        <>
          <button
            title="Open in new tab (Ctrl+Enter)"
            onClick={() => void openInNewTab(loc)}
            data-testid="open-new-tab"
          >
            Open in new tab
          </button>
          <button
            title="Open in new window (Shift+Enter)"
            onClick={() => void openInNewWindow(loc)}
          >
            New window
          </button>
        </>
      )}
    </div>
  );
}
