import { forwardRef, useId } from "react";
import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, error, hint, id, ...props }, ref) => {
    const generatedId = useId();
    const inputId = id ?? generatedId;
    const hintId = hint ? `${inputId}-hint` : undefined;
    const errorId = error ? `${inputId}-error` : undefined;

    return (
      <div className="flex flex-col gap-1.5">
        {label && (
          <label htmlFor={inputId} className="text-sm font-medium" style={{ color: "var(--text-primary)" }}>
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={cn(hintId, errorId) || undefined}
          className={cn(
            "h-10 w-full rounded-lg border px-3 text-sm transition-colors duration-150",
            "placeholder:text-[var(--text-tertiary)]",
            "focus:border-[var(--accent)]",
            error ? "border-red-500" : "border-[var(--border-default)]",
            className
          )}
          style={{ background: "var(--surface-base)", color: "var(--text-primary)" }}
          {...props}
        />
        {hint && !error && (
          <p id={hintId} className="text-xs" style={{ color: "var(--text-tertiary)" }}>
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} className="text-xs text-red-500" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }
);
Input.displayName = "Input";
