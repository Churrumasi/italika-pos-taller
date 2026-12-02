import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: "",
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Error inesperado en la aplicación.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("SVAS ErrorBoundary:", error, info.componentStack);
  }

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="login-shell">
        <div className="login-card">
          <h1>Ocurrió un error inesperado en la interfaz</h1>
          <p className="sub">
            El sistema detectó una falla de renderizado y protegió la sesión
            para evitar un colapso total.
          </p>
          <div className="alert error">{this.state.message}</div>
          <button
            type="button"
            className="btn primary"
            style={{ width: "100%" }}
            onClick={() => window.location.reload()}
          >
            Recargar aplicación
          </button>
        </div>
      </div>
    );
  }
}
