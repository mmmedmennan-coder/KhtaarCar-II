import { useCallback, useState } from "react";
import { ApiError } from "../../shared/api/client";

export type FieldErrors = Record<string, string>;

/**
 * Turns the API's `{ message, details }` envelope into inline field errors.
 *
 * The server returns `details` as `{ field: string[] }`; forms want one
 * string per field. Centralised here so every form in the app reports
 * validation failures the same way instead of each re-flattening it.
 */
export function flattenApiDetails(details: unknown): FieldErrors {
  if (!details || typeof details !== "object") return {};

  const flat: FieldErrors = {};
  for (const [field, messages] of Object.entries(details as Record<string, unknown>)) {
    if (Array.isArray(messages) && messages.length > 0) {
      flat[field] = String(messages[0]);
    } else if (typeof messages === "string") {
      flat[field] = messages;
    }
  }
  return flat;
}

export interface ApiErrorsState {
  fieldErrors: FieldErrors;
  formError: string | null;
  /** Records an error and returns the message worth showing at form level. */
  capture: (error: unknown) => string;
  reset: () => void;
}

export function useApiErrors(): ApiErrorsState {
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);

  const reset = useCallback(() => {
    setFieldErrors({});
    setFormError(null);
  }, []);

  const capture = useCallback((error: unknown): string => {
    if (error instanceof ApiError) {
      const flat = flattenApiDetails(error.details);
      setFieldErrors(flat);
      // When every problem is already pinned to a field, repeating the
      // generic "some fields are invalid" banner is just noise.
      const message = Object.keys(flat).length > 0 ? "" : error.message;
      setFormError(message || null);
      return error.message;
    }

    const message = "Une erreur inattendue est survenue. Veuillez réessayer.";
    setFieldErrors({});
    setFormError(message);
    return message;
  }, []);

  return { fieldErrors, formError, capture, reset };
}
