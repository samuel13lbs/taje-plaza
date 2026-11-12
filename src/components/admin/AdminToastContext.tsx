"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type AdminToastType = "success" | "error" | "info";

export interface AdminToastItem {
  id: string;
  type: AdminToastType;
  title?: string;
  message: string;
}

interface AdminToastContextValue {
  showToast: (type: AdminToastType, message: string, title?: string) => void;
  dismissToast: (id: string) => void;
}

const noop = () => {};

const AdminToastContext = createContext<AdminToastContextValue>({
  showToast: noop,
  dismissToast: noop,
});

export function AdminToastProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [toasts, setToasts] = useState<AdminToastItem[]>([]);
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const dismissToast = useCallback((id: string) => {
    if (timersRef.current[id]) {
      clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (type: AdminToastType, message: string, title?: string) => {
      if (!message) return;
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);

      timersRef.current[id] = setTimeout(() => {
        dismissToast(id);
      }, 4800);
    },
    [dismissToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of Object.values(timers)) {
        clearTimeout(timer);
      }
    };
  }, []);

  return (
    <AdminToastContext.Provider value={{ showToast, dismissToast }}>
      {children}

      {/* Pile de notifications Toast (Non imprimée) */}
      <div
        aria-live="polite"
        className="no-print fixed bottom-5 right-5 z-[100] flex flex-col gap-2.5 max-w-md w-[calc(100%-2.5rem)] pointer-events-none"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={cn(
              "pointer-events-auto rounded-2xl border shadow-xl p-4 flex items-start gap-3 transition-all backdrop-blur-md",
              toast.type === "success"
                ? "bg-emerald-950/95 border-emerald-700 text-white"
                : toast.type === "error"
                ? "bg-red-950/95 border-red-700 text-white"
                : "bg-slate-900/95 border-slate-700 text-white"
            )}
          >
            <div className="shrink-0 mt-0.5">
              {toast.type === "success" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              ) : toast.type === "error" ? (
                <AlertTriangle className="w-5 h-5 text-red-400" />
              ) : (
                <Info className="w-5 h-5 text-amber-400" />
              )}
            </div>

            <div className="flex-1 min-w-0">
              {toast.title && (
                <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300 mb-0.5">
                  {toast.title}
                </p>
              )}
              <p className="text-xs sm:text-sm font-medium leading-snug break-words">
                {toast.message}
              </p>
            </div>

            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Fermer la notification"
              className="p-1 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white shrink-0 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </AdminToastContext.Provider>
  );
}

export function useAdminToast() {
  return useContext(AdminToastContext);
}
