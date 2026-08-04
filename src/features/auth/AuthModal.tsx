import { useState } from "react";
import type { FormEvent } from "react";
import { Modal } from "../../shared/components/ui/Modal";
import { Input } from "../../shared/components/ui/Input";
import { Button } from "../../shared/components/ui/Button";
import { Select } from "../../shared/components/ui/Select";
import { useAuth } from "../../shared/hooks/useAuth";
import { useToast } from "../../shared/components/ui/Toast";
import { ApiError } from "../../shared/api/client";

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

type Mode = "login" | "register";

export function AuthModal({ open, onClose }: AuthModalProps) {
  const [mode, setMode] = useState<Mode>("login");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const { login, register } = useAuth();
  const { toast } = useToast();

  const [form, setForm] = useState({
    email: "",
    password: "",
    name: "",
    phone: "",
    role: "renter" as "renter" | "agency",
  });

  const update = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFieldErrors({});
    setIsSubmitting(true);
    try {
      if (mode === "login") {
        await login(form.email, form.password);
        toast({ title: "Bienvenue !", description: "Connexion réussie.", variant: "success" });
      } else {
        await register(form);
        toast({ title: "Compte créé", description: "Bienvenue sur KhtaarCar.", variant: "success" });
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.details && typeof err.details === "object") {
          const flat: Record<string, string> = {};
          for (const [key, messages] of Object.entries(err.details as Record<string, string[]>)) {
            flat[key] = Array.isArray(messages) ? messages[0] : String(messages);
          }
          setFieldErrors(flat);
        }
        toast({ title: "Échec", description: err.message, variant: "error" });
      } else {
        toast({ title: "Échec", description: "Une erreur inattendue est survenue.", variant: "error" });
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={mode === "login" ? "Connexion" : "Créer un compte"} size="sm">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 p-5">
        <div className="grid grid-cols-2 gap-1 rounded-lg p-1" style={{ background: "var(--surface-hover)" }}>
          <button
            type="button"
            onClick={() => setMode("login")}
            className="rounded-md py-1.5 text-sm font-medium transition"
            style={mode === "login" ? { background: "var(--surface-raised)", color: "var(--text-primary)" } : { color: "var(--text-tertiary)" }}
          >
            Connexion
          </button>
          <button
            type="button"
            onClick={() => setMode("register")}
            className="rounded-md py-1.5 text-sm font-medium transition"
            style={mode === "register" ? { background: "var(--surface-raised)", color: "var(--text-primary)" } : { color: "var(--text-tertiary)" }}
          >
            Inscription
          </button>
        </div>

        {mode === "register" && (
          <>
            <Input
              label="Nom complet"
              required
              value={form.name}
              onChange={(e) => update({ name: e.target.value })}
              error={fieldErrors.name}
            />
            <Input
              label="Téléphone"
              required
              placeholder="+212 6XX-XXXXXX"
              value={form.phone}
              onChange={(e) => update({ phone: e.target.value })}
              error={fieldErrors.phone}
            />
            <Select label="Je suis..." value={form.role} onChange={(e) => update({ role: e.target.value as "renter" | "agency" })}>
              <option value="renter">Locataire</option>
              <option value="agency">Agence de location</option>
            </Select>
          </>
        )}

        <Input
          label="E-mail"
          type="email"
          required
          value={form.email}
          onChange={(e) => update({ email: e.target.value })}
          error={fieldErrors.email}
        />
        <Input
          label="Mot de passe"
          type="password"
          required
          minLength={mode === "register" ? 8 : undefined}
          hint={mode === "register" ? "8 caractères min., avec une majuscule et un chiffre." : undefined}
          value={form.password}
          onChange={(e) => update({ password: e.target.value })}
          error={fieldErrors.password}
        />

        <Button type="submit" loading={isSubmitting} className="mt-1">
          {mode === "login" ? "Se connecter" : "Créer mon compte"}
        </Button>
      </form>
    </Modal>
  );
}
