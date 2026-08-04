import { useState } from "react";
import type { FormEvent } from "react";
import { BadgeCheck, Clock, FileWarning, ShieldAlert, Upload } from "lucide-react";
import { Badge } from "../../shared/components/ui/Badge";
import { Button } from "../../shared/components/ui/Button";
import { Card } from "../../shared/components/ui/Card";
import { Input } from "../../shared/components/ui/Input";
import { useAuth } from "../../shared/hooks/useAuth";
import { useToast } from "../../shared/components/ui/Toast";
import { authApi } from "../../shared/api/auth";
import { useApiErrors } from "./useApiErrors";

type DocStatus = "unuploaded" | "pending" | "verified" | "rejected";

const STATUS_META: Record<DocStatus, { label: string; tone: "neutral" | "warning" | "success" | "error"; icon: typeof Clock }> = {
  unuploaded: { label: "Non transmis", tone: "neutral", icon: Upload },
  pending: { label: "En cours de vérification", tone: "warning", icon: Clock },
  verified: { label: "Vérifié", tone: "success", icon: BadgeCheck },
  rejected: { label: "Refusé", tone: "error", icon: FileWarning },
};

const RENTER_FIELDS = [
  { key: "cinFront", label: "CIN — recto" },
  { key: "cinBack", label: "CIN — verso" },
  { key: "licenseFront", label: "Permis de conduire — recto" },
  { key: "licenseBack", label: "Permis de conduire — verso" },
] as const;

const AGENCY_FIELDS = [
  { key: "registreCommerce", label: "N° Registre de Commerce", isText: true },
  { key: "taxId", label: "Identifiant fiscal", isText: true },
  { key: "rcDocUrl", label: "Certificat d'immatriculation (RC)", isText: false },
  { key: "taxDocUrl", label: "Attestation fiscale", isText: false },
  { key: "insuranceDocUrl", label: "Attestation d'assurance", isText: false },
] as const;

/**
 * Self-service KYC.
 *
 * Files are uploaded straight to object storage by the caller; this screen
 * only records the resulting HTTPS links, which is why the server accepts
 * URLs rather than multipart bodies — the API never proxies binary data.
 */
export function IdentityVerification() {
  const { user, refreshUser } = useAuth();
  const { toast } = useToast();
  const { fieldErrors, formError, capture, reset } = useApiErrors();
  const [values, setValues] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!user) {
    return (
      <Card className="p-6">
        <p style={{ color: "var(--text-secondary)" }}>Connectez-vous pour gérer vos documents.</p>
      </Card>
    );
  }

  const isAgency = user.role === "agency";
  const status = (user.documents?.status ?? "unuploaded") as DocStatus;
  const meta = STATUS_META[status];
  const StatusIcon = meta.icon;

  const fields = isAgency ? AGENCY_FIELDS : RENTER_FIELDS;
  const filled = Object.entries(values).filter(([, v]) => v.trim().length > 0);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    reset();
    setIsSubmitting(true);
    try {
      const payload = Object.fromEntries(filled.map(([k, v]) => [k, v.trim()]));

      if (isAgency) {
        if (!user!.agencyId) throw new Error("Aucune agence rattachée à ce compte.");
        await authApi.submitAgencyDocuments(user!.agencyId, payload);
      } else {
        await authApi.submitRenterDocuments(payload);
      }

      await refreshUser();
      setValues({});
      toast({
        title: "Documents transmis",
        description: "Un administrateur les examinera sous 48 h.",
        variant: "success",
      });
    } catch (err) {
      toast({ title: "Envoi impossible", description: capture(err), variant: "error" });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Card className="flex flex-col gap-5 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
            Vérification d'identité
          </h2>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            {isAgency
              ? "Transmettez les documents légaux de votre société pour publier des véhicules."
              : "Transmettez votre CIN et votre permis pour pouvoir réserver."}
          </p>
        </div>
        <Badge tone={meta.tone}>
          <StatusIcon size={14} aria-hidden="true" />
          {meta.label}
        </Badge>
      </header>

      {status === "rejected" && user.documents?.rejectionReason && (
        <p className="flex items-start gap-2 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
          <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            Motif du refus&nbsp;: {user.documents.rejectionReason}. Corrigez et renvoyez vos documents.
          </span>
        </p>
      )}

      {status === "verified" ? (
        <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Vos documents ont été validés. Aucune action n'est requise.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          {formError && (
            <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
              {formError}
            </p>
          )}

          {fields.map((field) => {
            const isText = "isText" in field && field.isText;
            return (
              <Input
                key={field.key}
                label={field.label}
                value={values[field.key] ?? ""}
                onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
                error={fieldErrors[field.key]}
                type={isText ? "text" : "url"}
                placeholder={isText ? undefined : "https://…"}
                hint={isText ? undefined : "Lien HTTPS vers le document téléversé"}
              />
            );
          })}

          <Button type="submit" loading={isSubmitting} disabled={filled.length === 0}>
            {status === "rejected" ? "Renvoyer les documents" : "Envoyer pour vérification"}
          </Button>

          {filled.length === 0 && (
            <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
              Renseignez au moins un document.
            </p>
          )}
        </form>
      )}
    </Card>
  );
}
