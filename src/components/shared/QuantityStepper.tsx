"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface QuantityStepperProps {
  value: number;
  min?: number;
  max?: number;
  onChange: (nextValue: number) => void;
  itemName?: string;
  navGroup?: string;
  compact?: boolean;
  disabled?: boolean;
}

/**
 * Saisie rapide de quantité avec boutons -10, -1, +1, +10
 * + navigation clavier au suivant sur appui sur Entrée avec sélection automatique.
 */
export function QuantityStepper({
  value,
  min = 0,
  max,
  onChange,
  itemName,
  navGroup = "default",
  compact = false,
  disabled = false,
}: QuantityStepperProps) {
  function clampValue(raw: number): number {
    const clean = Number.isFinite(raw) ? Math.floor(raw) : min;
    const low = Math.max(min, clean);
    return typeof max === "number" ? Math.min(max, low) : low;
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();

    const inputs = Array.from(
      document.querySelectorAll<HTMLInputElement>(
        `input[data-qty-nav="${navGroup}"]:not(:disabled)`
      )
    );
    const currentIndex = inputs.indexOf(e.currentTarget);
    if (currentIndex >= 0 && currentIndex + 1 < inputs.length) {
      const nextInput = inputs[currentIndex + 1];
      nextInput.focus();
      nextInput.select();
    } else {
      e.currentTarget.blur();
    }
  }

  const btnBase = cn(
    "rounded-lg border font-bold transition-colors disabled:opacity-35 disabled:cursor-not-allowed select-none",
    compact ? "h-7 px-1.5 text-[11px]" : "h-8 px-2 text-xs"
  );

  const labelSuffix = itemName ? ` pour ${itemName}` : "";

  return (
    <div className="flex items-center gap-1 shrink-0">
      <button
        type="button"
        disabled={disabled || value <= min}
        onClick={() => onChange(clampValue(value - 10))}
        aria-label={`Retirer 10${labelSuffix}`}
        title="-10"
        className={cn(
          btnBase,
          "border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
        )}
      >
        -10
      </button>
      <button
        type="button"
        disabled={disabled || value <= min}
        onClick={() => onChange(clampValue(value - 1))}
        aria-label={`Retirer 1${labelSuffix}`}
        title="-1"
        className={cn(
          btnBase,
          "border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
        )}
      >
        -1
      </button>
      <input
        type="number"
        min={min}
        max={max}
        disabled={disabled}
        value={value}
        data-qty-nav={navGroup}
        aria-label={`Quantité${labelSuffix}`}
        onFocus={(e) => e.currentTarget.select()}
        onKeyDown={handleKeyDown}
        onChange={(e) => {
          const parsed = parseInt(e.target.value, 10);
          onChange(clampValue(Number.isNaN(parsed) ? 0 : parsed));
        }}
        className={cn(
          "text-center rounded-lg border border-slate-300 bg-white font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none",
          compact ? "w-14 py-1 px-1.5 text-xs" : "w-16 py-1.5 px-2 text-sm"
        )}
      />
      <button
        type="button"
        disabled={disabled || (typeof max === "number" && value >= max)}
        onClick={() => onChange(clampValue(value + 1))}
        aria-label={`Ajouter 1${labelSuffix}`}
        title="+1"
        className={cn(
          btnBase,
          "border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
        )}
      >
        +1
      </button>
      <button
        type="button"
        disabled={disabled || (typeof max === "number" && value >= max)}
        onClick={() => onChange(clampValue(value + 10))}
        aria-label={`Ajouter 10${labelSuffix}`}
        title="+10"
        className={cn(
          btnBase,
          "border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900"
        )}
      >
        +10
      </button>
    </div>
  );
}
