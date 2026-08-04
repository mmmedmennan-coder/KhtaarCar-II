import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "./ui/Button";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error("Unhandled UI error:", error, info.componentStack);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-6 text-center" style={{ background: "var(--surface-sunken)" }}>
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500/10">
            <AlertTriangle size={28} className="text-red-500" />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
              Quelque chose s'est mal passé
            </h1>
            <p className="mt-1 max-w-md text-sm" style={{ color: "var(--text-secondary)" }}>
              Une erreur inattendue est survenue. Vous pouvez réessayer, ou revenir à l'accueil.
            </p>
          </div>
          <Button onClick={() => window.location.reload()}>
            <RefreshCw size={16} />
            Recharger la page
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
