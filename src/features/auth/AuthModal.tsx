import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Building2, Loader2, ShieldCheck, User as UserIcon } from "lucide-react";
import { Modal } from "../../shared/components/ui/Modal";
import { Input } from "../../shared/components/ui/Input";
import { Button } from "../../shared/components/ui/Button";
import { useAuth } from "../../shared/hooks/useAuth";
import { useToast } from "../../shared/components/ui/Toast";
import { authApi } from "../../shared/api/auth";
import { useApiErrors } from "./useApiErrors";
import { checkPassword, isValidEmail, isValidMoroccanPhone } from "../../../shared/validation";
import { cn } from "../../shared/lib/cn";

type Mode = "login" | "register";
type Role = "renter" | "agency";

/**
 * Registration is a 3-step wizard rather than one long form:
 *  1. who you are (renter or company),
 *  2. your credentials,
 *  3. the 6-digit code we just sent you.
 * Splitting it keeps each screen short on mobile and lets each step
 * validate locally before the network round-trip.
 */
type Step = "role" | "details" | "verify";

const emptyForm = {
  email: "",
  password: "",
  name: "",
  phone: "",
  agencyName: "",
  agencyCity: "",
};

export function AuthModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("login");
  // Login has no role step, so the modal opens straight on the credentials
  // form; switching to the register tab rewinds to step 1.
  const [step, setStep] = useState<Step>("details");
  const [role, setRole] = useState<Role>("renter");
  const [form, setForm] = useState(emptyForm);
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Local validation messages only appear once a field has been visited, so
  // a fresh form isn't a wall of red before the user has typed anything.
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const { login, register, refreshUser } = useAuth();
  const { toast } = useToast();
  const { fieldErrors, formError, capture, reset: resetErrors } = useApiErrors();

  // Reopening the modal should never resume a half-finished signup.
  useEffect(() => {
    if (open) return;
    const timer = window.setTimeout(() => {
      setMode("login");
      setStep("details");
      setForm(emptyForm);
      setTouched({});
      setCode("");
      setSentTo(null);
      resetErrors();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [open, resetErrors]);

  const update = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const markTouched = (field: string) => setTouched((t) => ({ ...t, [field]: true }));

  const passwordCheck = useMemo(() => checkPassword(form.password), [form.password]);

  /** Client-side gate for the details step; the server re-checks all of it. */
  const detailsProblems = useMemo(() => {
    const problems: Record<string, string> = {};
    if (!isValidEmail(form.email)) problems.email = "Adresse e-mail invalide.";
    if (mode === "register") {
      if (form.name.trim().length < 2) problems.name = "Le nom est requis.";
      if (!isValidMoroccanPhone(form.phone)) problems.phone = "Numéro de téléphone marocain invalide.";
      if (!passwordCheck.valid) problems.password = passwordCheck.problems[0]!;
      if (role === "agency") {
        if (form.agencyName.trim().length < 2) problems.agencyName = "Le nom de l'agence est requis.";
        if (form.agencyCity.trim().length < 2) problems.agencyCity = "La ville de l'agence est requise.";
      }
    } else if (form.password.length === 0) {
      problems.password = "Le mot de passe est requis.";
    }
    return problems;
  }, [form, mode, role, passwordCheck]);

  /**
   * A field shows the server's complaint if there is one, otherwise its own
   * local rule — but only after the user has left the field, so the message
   * reads as feedback rather than an accusation.
   */
  const errorFor = (field: string): string | undefined =>
    fieldErrors[field] ?? (touched[field] ? detailsProblems[field] : undefined);

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    resetErrors();
    setIsSubmitting(true);
    try {
      await login(form.email, form.password);
      toast({ title: "Bienvenue !", description: "Connexion réussie.", variant: "success" });
      onClose();
    } catch (err) {
      // The message is rendered inline as a banner or a field error; a toast
      // saying the same thing twice is noise.
      capture(err);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleRegister(event: FormEvent) {
    event.preventDefault();
    resetErrors();
    setIsSubmitting(true);
    try {
      await register({
        email: form.email,
        password: form.password,
        name: form.name,
        phone: form.phone,
        role,
        ...(role === "agency" ? { agencyName: form.agencyName, agencyCity: form.agencyCity } : {}),
      });
      // The server already sent a code at signup; move straight to step 3.
      setSentTo(form.email);
      setStep("verify");
      toast({
        title: "Compte créé",
        description: "Un code de vérification vous a été envoyé.",
        variant: "success",
      });
    } catch (err) {
      capture(err);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVerify(event: FormEvent) {
    event.preventDefault();
    resetErrors();
    setIsSubmitting(true);
    try {
      await authApi.confirmVerificationCode("email", code);
      await refreshUser();
      toast({ title: "E-mail vérifié", description: "Votre compte est confirmé.", variant: "success" });
      onClose();
    } catch (err) {
      capture(err);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function resendCode() {
    try {
      const result = await authApi.requestVerificationCode("email");
      setSentTo(result.sentTo);
      toast({ title: "Code renvoyé", description: `Envoyé à ${result.sentTo}.`, variant: "info" });
    } catch (err) {
      toast({ title: "Envoi impossible", description: capture(err), variant: "error" });
    }
  }

  const title =
    mode === "login"
      ? "Connexion"
      : step === "verify"
        ? "Vérifiez votre e-mail"
        : "Créer un compte";

  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <div className="flex flex-col gap-4 p-5">
        {step !== "verify" && (
          <div
            className="grid grid-cols-2 gap-1 rounded-lg p-1"
            style={{ background: "var(--surface-hover)" }}
            role="tablist"
            aria-label="Mode d'authentification"
          >
            {(["login", "register"] as const).map((value) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={mode === value}
                onClick={() => {
                  setMode(value);
                  setStep(value === "register" ? "role" : "details");
                  resetErrors();
                }}
                className={cn(
                  "rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  mode === value
                    ? "bg-[var(--surface-base)] text-[var(--text-primary)] shadow-soft"
                    : "text-[var(--text-secondary)]"
                )}
              >
                {value === "login" ? "Se connecter" : "S'inscrire"}
              </button>
            ))}
          </div>
        )}

        {mode === "register" && step !== "verify" && <StepDots current={step === "role" ? 1 : 2} total={3} />}
        {mode === "register" && step === "verify" && <StepDots current={3} total={3} />}

        {formError && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
            {formError}
          </p>
        )}

        {/* ---------------------------------------------------- step 1 */}
        {mode === "register" && step === "role" && (
          <div className="flex flex-col gap-3">
            <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
              Comment comptez-vous utiliser KhtaarCar&nbsp;?
            </p>
            <RoleCard
              icon={<UserIcon size={18} />}
              title="Je loue un véhicule"
              description="Recherchez, négociez et réservez auprès d'agences vérifiées."
              selected={role === "renter"}
              onSelect={() => setRole("renter")}
            />
            <RoleCard
              icon={<Building2 size={18} />}
              title="Je suis une société de location"
              description="Publiez votre flotte, gérez le calendrier et les demandes."
              selected={role === "agency"}
              onSelect={() => setRole("agency")}
            />
            <Button onClick={() => setStep("details")}>Continuer</Button>
          </div>
        )}

        {/* ---------------------------------------------------- step 2 */}
        {step === "details" && (
          <form
            onSubmit={mode === "login" ? handleLogin : handleRegister}
            className="flex flex-col gap-4"
            noValidate
          >
            {mode === "register" && (
              <Input
                label="Nom complet"
                value={form.name}
                onChange={(e) => update({ name: e.target.value })}
                  error={errorFor("name")}
                onBlur={() => markTouched("name")}
                autoComplete="name"
                required
              />
            )}

            <Input
              label="Adresse e-mail"
              type="email"
              value={form.email}
              onChange={(e) => update({ email: e.target.value })}
                error={errorFor("email")}
                onBlur={() => markTouched("email")}
              autoComplete="email"
              required
            />

            {mode === "register" && (
              <Input
                label="Téléphone"
                type="tel"
                value={form.phone}
                onChange={(e) => update({ phone: e.target.value })}
                  error={errorFor("phone")}
                onBlur={() => markTouched("phone")}
                hint="Format marocain : 06 12 34 56 78"
                autoComplete="tel"
                required
              />
            )}

            <div className="flex flex-col gap-1.5">
              <Input
                label="Mot de passe"
                type="password"
                value={form.password}
                onChange={(e) => update({ password: e.target.value })}
                  error={errorFor("password")}
                onBlur={() => markTouched("password")}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                required
              />
              {mode === "register" && form.password.length > 0 && (
                <PasswordStrength score={passwordCheck.score} />
              )}
            </div>

            {mode === "register" && role === "agency" && (
              <>
                <Input
                  label="Nom de l'agence"
                  value={form.agencyName}
                  onChange={(e) => update({ agencyName: e.target.value })}
                    error={errorFor("agencyName")}
                onBlur={() => markTouched("agencyName")}
                  required
                />
                <Input
                  label="Ville"
                  value={form.agencyCity}
                  onChange={(e) => update({ agencyCity: e.target.value })}
                    error={errorFor("agencyCity")}
                onBlur={() => markTouched("agencyCity")}
                  required
                />
              </>
            )}

            <div className="flex gap-2">
              {mode === "register" && (
                <Button type="button" variant="outline" onClick={() => setStep("role")}>
                  Retour
                </Button>
              )}
              <Button
                type="submit"
                className="flex-1"
                loading={isSubmitting}
                disabled={Object.keys(detailsProblems).length > 0}
              >
                {mode === "login" ? "Se connecter" : "Créer mon compte"}
              </Button>
            </div>
          </form>
        )}

        {/* ---------------------------------------------------- step 3 */}
        {step === "verify" && (
          <form onSubmit={handleVerify} className="flex flex-col gap-4" noValidate>
            <div className="flex items-start gap-3 rounded-lg p-3" style={{ background: "var(--surface-hover)" }}>
              <ShieldCheck size={18} className="mt-0.5 shrink-0 text-emerald-500" />
              <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                Nous avons envoyé un code à 6 chiffres à{" "}
                <strong style={{ color: "var(--text-primary)" }}>{sentTo}</strong>. Il expire dans 10
                minutes.
              </p>
            </div>

            <Input
              label="Code de vérification"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              error={fieldErrors.code}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              className="text-center text-lg tracking-[0.4em]"
              required
            />

            <Button type="submit" loading={isSubmitting} disabled={code.length !== 6}>
              Vérifier
            </Button>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={resendCode}
                className="underline"
                style={{ color: "var(--text-secondary)" }}
              >
                Renvoyer le code
              </button>
              <button
                type="button"
                onClick={onClose}
                style={{ color: "var(--text-tertiary)" }}
              >
                Vérifier plus tard
              </button>
            </div>
          </form>
        )}

        {isSubmitting && (
          <span className="sr-only" role="status">
            <Loader2 aria-hidden="true" /> Traitement en cours…
          </span>
        )}
      </div>
    </Modal>
  );
}

function RoleCard({
  icon,
  title,
  description,
  selected,
  onSelect,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex items-start gap-3 rounded-xl border p-3 text-left transition-colors",
        selected
          ? "border-[var(--accent)] bg-[var(--accent)]/5"
          : "border-[var(--border-default)] hover:bg-[var(--surface-hover)]"
      )}
    >
      <span className="mt-0.5 shrink-0" style={{ color: selected ? "var(--accent)" : "var(--text-tertiary)" }}>
        {icon}
      </span>
      <span>
        <span className="block text-sm font-medium" style={{ color: "var(--text-primary)" }}>
          {title}
        </span>
        <span className="block text-xs" style={{ color: "var(--text-secondary)" }}>
          {description}
        </span>
      </span>
    </button>
  );
}

function StepDots({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-2" aria-label={`Étape ${current} sur ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={cn("h-1.5 flex-1 rounded-full transition-colors")}
          style={{ background: i < current ? "var(--accent)" : "var(--surface-hover)" }}
        />
      ))}
    </div>
  );
}

function PasswordStrength({ score }: { score: number }) {
  const labels = ["Très faible", "Faible", "Moyen", "Bon", "Excellent"];
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-1" role="img" aria-label={`Force du mot de passe : ${labels[score]}`}>
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="h-1 flex-1 rounded-full"
            style={{
              background:
                i < score
                  ? score <= 1
                    ? "var(--accent)"
                    : score === 2
                      ? "#d97706"
                      : "#059669"
                  : "var(--surface-hover)",
            }}
          />
        ))}
      </div>
    </div>
  );
}
