import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "../lib/utils";

type ToastType = "success" | "error" | "info";

interface Toast {
  id: string;
  title: string;
  description?: string;
  type?: ToastType;
}

interface ToastContextType {
  toast: (options: Omit<Toast, "id">) => void;
  addToast: (titleOrMessage: string, type?: ToastType, description?: string) => void;
}

const MAX_VISIBLE_TOASTS = 4;
const TOAST_DURATION_MS = 4500;

const ToastContext = createContext<ToastContextType>({
  toast: () => {},
  addToast: () => {},
});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const removeToast = useCallback((id: string) => {
    const existingTimer = timersRef.current.get(id);
    if (existingTimer) {
      clearTimeout(existingTimer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleRemoval = useCallback(
    (id: string) => {
      const existingTimer = timersRef.current.get(id);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, TOAST_DURATION_MS);
      timersRef.current.set(id, timer);
    },
    []
  );

  const toast = useCallback(
    ({ title, description, type = "info" }: Omit<Toast, "id">) => {
      setToasts((prev) => {
        // Deduplicate identical active toasts so transient errors never flood the screen
        const existing = prev.find(
          (t) =>
            t.title === title &&
            (t.description || "") === (description || "") &&
            (t.type || "info") === type
        );
        if (existing) {
          scheduleRemoval(existing.id);
          return prev;
        }

        const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        scheduleRemoval(id);
        const next = [...prev, { id, title, description, type }];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const dropped = next.shift();
          if (dropped) {
            const droppedTimer = timersRef.current.get(dropped.id);
            if (droppedTimer) {
              clearTimeout(droppedTimer);
              timersRef.current.delete(dropped.id);
            }
          }
        }
        return next;
      });
    },
    [scheduleRemoval]
  );

  const addToast = useCallback(
    (titleOrMessage: string, type: ToastType = "info", description?: string) => {
      toast({ title: titleOrMessage, type, description });
    },
    [toast]
  );

  const value = useMemo(() => ({ toast, addToast }), [toast, addToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2.5 pointer-events-none max-w-sm w-[calc(100vw-2rem)] sm:w-auto"
        role="region"
        aria-live="polite"
        aria-label="Notifications"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={cn(
              "pointer-events-auto flex items-start gap-3 rounded-xl px-4 py-3.5 shadow-lg min-w-[300px] max-w-[380px] border transition-all duration-200",
              t.type === "success" && "bg-emerald-50 border-emerald-200 text-emerald-950",
              t.type === "error" && "bg-rose-50 border-rose-200 text-rose-950",
              (!t.type || t.type === "info") && "bg-white border-slate-200 text-slate-900"
            )}
          >
            <div className="mt-0.5 shrink-0">
              {t.type === "success" ? (
                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600" />
              ) : t.type === "error" ? (
                <AlertCircle className="h-4.5 w-4.5 text-rose-600" />
              ) : (
                <Info className="h-4.5 w-4.5 text-slate-500" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="font-semibold text-sm leading-snug">{t.title}</h4>
              {t.description && (
                <p className="text-xs opacity-85 mt-0.5 leading-relaxed">{t.description}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => removeToast(t.id)}
              aria-label="Dismiss notification"
              className="text-current opacity-50 hover:opacity-100 p-0.5 rounded transition-opacity shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
