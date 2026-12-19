import {
  Component,
  useEffect,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import { AlertTriangle, Home, RefreshCw, WifiOff } from "lucide-react";
import { btnPrimary, btnSecondary, cardCls, cx } from "../lib/ui";

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Al cambiar (por ejemplo, la ruta activa) se limpia el error capturado. */
  resetKey?: unknown;
  onGoHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/** Captura fallos de render o de carga de chunks (React.lazy) y muestra una
 * tarjeta cálida en lugar de dejar la pantalla en blanco. */
export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(
      "ErrorBoundary capturó un fallo de render:",
      error,
      info.componentStack
    );
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false });
    }
  }

  private handleGoHome = () => {
    this.setState({ hasError: false });
    this.props.onGoHome?.();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div
        role="alert"
        className="animate-fade-in flex min-h-[60vh] items-center justify-center px-2 py-10"
      >
        <div className={cx(cardCls, "w-full max-w-md p-6 text-center")}>
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-100 dark:bg-amber-500/15 dark:text-amber-300 dark:ring-amber-400/25">
            <AlertTriangle className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-lg font-bold tracking-tight text-stone-900 dark:text-[#F5F2ED]">
            No pudimos mostrar esta pantalla
          </h2>
          <p className="mt-1.5 text-sm leading-6 text-stone-500 dark:text-stone-400">
            Puede que la conexión se haya cortado o que haya una versión nueva
            disponible. Tus datos siguen a salvo.
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={btnPrimary}
            >
              <RefreshCw className="h-4 w-4" />
              Recargar aplicación
            </button>
            {this.props.onGoHome && (
              <button
                type="button"
                onClick={this.handleGoHome}
                className={btnSecondary}
              >
                <Home className="h-4 w-4" />
                Ir a Hoy
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}

/** Franja discreta cuando el navegador no tiene conexión. */
export function OfflineBanner() {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine
  );

  useEffect(() => {
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    setOnline(navigator.onLine);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[70] flex items-center justify-center gap-2 border-b border-amber-200/80 bg-amber-50/95 px-3 pb-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] text-center text-[11px] font-semibold leading-tight text-amber-900 shadow-sm backdrop-blur-md dark:border-amber-400/20 dark:bg-[#2A2418]/95 dark:text-amber-200"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Modo sin conexión: mostrando datos guardados en este dispositivo</span>
    </div>
  );
}
