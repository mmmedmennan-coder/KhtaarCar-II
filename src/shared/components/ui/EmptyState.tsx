import type { ReactNode } from "react";
import { AlertCircle, Loader2, SearchX } from "lucide-react";
import { Button } from "./Button";

export function Spinner({ size = 24 }: { size?: number }) {
  return <Loader2 size={size} className="animate-spin" style={{ color: "var(--accent)" }} aria-label="Chargement" />;
}

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-16 text-center" style={{ borderColor: "var(--border-default)" }}>
      <div className="flex h-12 w-12 items-center justify-center rounded-full" style={{ background: "var(--surface-hover)" }}>
        {icon ?? <SearchX size={22} style={{ color: "var(--text-tertiary)" }} />}
      </div>
      <div>
        <p className="font-display text-base font-semibold" style={{ color: "var(--text-primary)" }}>
          {title}
        </p>
        {description && (
          <p className="mt-1 max-w-sm text-sm" style={{ color: "var(--text-secondary)" }}>
            {description}
          </p>
        )}
      </div>
      {action && (
        <Button variant="secondary" size="sm" onClick={action.onClick} className="mt-2">
          {action.label}
        </Button>
      )}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Une erreur est survenue",
  description = "Impossible de charger ces données pour le moment.",
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border px-6 py-16 text-center" style={{ borderColor: "var(--border-subtle)" }}>
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10">
        <AlertCircle size={22} className="text-red-500" />
      </div>
      <div>
        <p className="font-display text-base font-semibold" style={{ color: "var(--text-primary)" }}>
          {title}
        </p>
        <p className="mt-1 max-w-sm text-sm" style={{ color: "var(--text-secondary)" }}>
          {description}
        </p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-2">
          Réessayer
        </Button>
      )}
    </div>
  );
}
