import { useCallback, useState } from "react";
import { ApiError } from "../../api/client";
import {
  checkPassword,
  isValidEmail,
  isValidMoroccanPhone,
} from "../../../../shared/validation";

export type FieldErrors = Record<string, string>;

/**
 * Form state machine shared by the login and register screens.
 *
 * Deliberately free of any `react-native` import: the screens render it, but
 * every rule that decides whether a form can be submitted, and how a server
 * error maps onto a field, is testable in plain Node.
 */

export function flattenApiDetails(details: unknown): FieldErrors {
  if (!details || typeof details !== "object") return {};

  const flat: FieldErrors = {};
  for (const [field, messages] of Object.entries(details as Record<string, unknown>)) {
    if (Array.isArray(messages) && messages.length > 0) flat[field] = String(messages[0]);
    else if (typeof messages === "string") flat[field] = messages;
  }
  return flat;
}

export interface LoginValues {
  email: string;
  password: string;
}

export interface RegisterValues extends LoginValues {
  name: string;
  phone: string;
  role: "renter" | "agency";
  agencyName: string;
  agencyCity: string;
}

export function validateLogin(values: LoginValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!isValidEmail(values.email)) errors.email = "Adresse e-mail invalide.";
  if (values.password.length === 0) errors.password = "Le mot de passe est requis.";
  return errors;
}

export function validateRegister(values: RegisterValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!isValidEmail(values.email)) errors.email = "Adresse e-mail invalide.";
  if (values.name.trim().length < 2) errors.name = "Le nom est requis.";
  if (!isValidMoroccanPhone(values.phone)) errors.phone = "Numéro de téléphone marocain invalide.";

  const password = checkPassword(values.password);
  if (!password.valid) errors.password = password.problems[0]!;

  if (values.role === "agency") {
    if (values.agencyName.trim().length < 2) errors.agencyName = "Le nom de l'agence est requis.";
    if (values.agencyCity.trim().length < 2) errors.agencyCity = "La ville de l'agence est requise.";
  }
  return errors;
}

export function validateCode(code: string): FieldErrors {
  return /^\d{6}$/.test(code.trim()) ? {} : { code: "Le code doit contenir 6 chiffres." };
}

export interface FormController<V> {
  values: V;
  setField: <K extends keyof V>(key: K, value: V[K]) => void;
  errors: FieldErrors;
  formError: string | null;
  isSubmitting: boolean;
  submit: (action: (values: V) => Promise<void>) => Promise<void>;
  reset: () => void;
}

export function useAuthForm<V extends object>(
  initial: V,
  validate: (values: V) => FieldErrors
): FormController<V> {
  const [values, setValues] = useState<V>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const setField = useCallback(<K extends keyof V>(key: K, value: V[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    // Clearing the error as the user types avoids a stale "invalid" label
    // sitting under a field they have already fixed.
    setErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key as string];
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setValues(initial);
    setErrors({});
    setFormError(null);
  }, [initial]);

  const submit = useCallback(
    async (action: (values: V) => Promise<void>) => {
      const localErrors = validate(values);
      if (Object.keys(localErrors).length > 0) {
        setErrors(localErrors);
        setFormError(null);
        return;
      }

      setErrors({});
      setFormError(null);
      setIsSubmitting(true);
      try {
        await action(values);
      } catch (err) {
        if (err instanceof ApiError) {
          const flat = flattenApiDetails(err.details);
          setErrors(flat);
          setFormError(Object.keys(flat).length > 0 ? null : err.message);
        } else {
          setFormError("Une erreur inattendue est survenue. Veuillez réessayer.");
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [values, validate]
  );

  return { values, setField, errors, formError, isSubmitting, submit, reset };
}
