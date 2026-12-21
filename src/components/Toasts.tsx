// Result toasts (spec §6). A polite live region; actions (Undo) are real buttons.
import { toasts, dismissToast } from '../ops/toasts';

export function Toasts() {
  const list = toasts.value;
  return (
    <div class="toasts" role="status" aria-live="polite" data-testid="toasts">
      {list.map((t) => (
        <div key={t.id} class={`toast ${t.kind}`} data-testid="toast">
          <span class="toast-msg">{t.message}</span>
          {t.action && (
            <button
              class="toast-action"
              data-testid="toast-action"
              onClick={() => {
                dismissToast(t.id);
                void t.action!.run();
              }}
            >
              {t.action.label}
            </button>
          )}
          <button
            class="icon-btn toast-close"
            aria-label="Dismiss"
            onClick={() => dismissToast(t.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
