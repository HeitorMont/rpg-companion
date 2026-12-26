// src/hooks/useToast.ts
import { createContext, useContext } from "react";

export type ToastVariant = "info" | "success" | "error" | "warning";

export interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void;
}

export const ToastContext = createContext<ToastContextValue>({
  showToast: () => undefined,
});

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
