import { useEffect, useState } from "react";
import { Modal } from "../../shared/components/ui/Modal";
import { Input } from "../../shared/components/ui/Input";
import { Button } from "../../shared/components/ui/Button";
import { Badge } from "../../shared/components/ui/Badge";
import { useToast } from "../../shared/components/ui/Toast";
import { carsApi, type OwnedCar } from "../../shared/api/cars";
import { useApiErrors } from "../auth/useApiErrors";

const FIELDS = [
  { key: "registrationDocUrl", label: "Carte grise", current: "registration" },
  { key: "insuranceDocUrl", label: "Attestation d'assurance", current: "insurance" },
  { key: "ownershipDocUrl", label: "Justificatif de propriété", current: "ownership" },
] as const;

const STATUS_META = {
  unuploaded: { label: "Non transmis", tone: "neutral" },
  pending: { label: "En vérification", tone: "warning" },
  verified: { label: "Validés", tone: "success" },
  rejected: { label: "Refusés", tone: "error" },
} as const;

/**
 * Vehicle document submission.
 *
 * Like the identity flow, the API stores links rather than binaries: files go
 * straight to object storage from the browser, so the API never proxies
 * multi-megabyte uploads.
 */
export function VehicleDocumentsModal({
  car,
  onClose,
  onSaved,
}: {
  car: OwnedCar | null;
  onClose: () => void;
  onSaved: (car: OwnedCar) => void;
}) {
  const { toast } = useToast();
  const { fieldErrors, formError, capture, reset } = useApiErrors();
  const [values, setValues] = useState<Record<string, string>>({});
  const [isSubmitting, setSubmitting] = useState(false);

  useEffect(() => {
    setValues({});
    reset();
  }, [car, reset]);

  if (!car) return <Modal open={false} onClose={onClose} children={null} />;

  const meta = STATUS_META[car.documents.status];
  const filled = Object.entries(values).filter(([, v]) => v.trim().length > 0);

  async function submit() {
    reset();
    setSubmitting(true);
    try {
      const payload = Object.fromEntries(filled.map(([k, v]) => [k, v.trim()]));
      onSaved(await carsApi.submitDocuments(car!.id, payload));
      toast({
        title: "Documents transmis",
        description: "Un administrateur les examinera avant publication.",
        variant: "success",
      });
      onClose();
    } catch (err) {
      capture(err);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={`Documents — ${car.make} ${car.model}`} size="md">
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Ces documents doivent être validés avant que le véhicule puisse être publié.
          </p>
          <Badge tone={meta.tone}>{meta.label}</Badge>
        </div>

        {car.documents.status === "rejected" && car.documents.rejectionReason && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
            Motif du refus : {car.documents.rejectionReason}
          </p>
        )}

        {formError && (
          <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
            {formError}
          </p>
        )}

        {FIELDS.map((field) => {
          const existing = car.documents[field.current];
          return (
            <Input
              key={field.key}
              label={field.label}
              type="url"
              value={values[field.key] ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value }))}
              error={fieldErrors[field.key]}
              placeholder={existing ?? "https://…"}
              hint={existing ? "Un document est déjà enregistré — laissez vide pour le conserver." : undefined}
            />
          );
        })}

        <footer className="flex justify-end gap-2 border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
          <Button variant="outline" onClick={onClose}>
            Fermer
          </Button>
          <Button onClick={submit} loading={isSubmitting} disabled={filled.length === 0}>
            Envoyer pour vérification
          </Button>
        </footer>
      </div>
    </Modal>
  );
}
