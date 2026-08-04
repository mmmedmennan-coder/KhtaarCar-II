import { useEffect, useState } from "react";
import { Button } from "../../shared/components/ui/Button";
import { Modal } from "../../shared/components/ui/Modal";
import { Textarea } from "../../shared/components/ui/Select";
import { validateDecision, type DecisionDraft } from "./adminModel";

export interface DecisionModalProps {
  open: boolean;
  title: string;
  /** What is being ruled on, shown so the reviewer can't lose their place. */
  subject: string;
  decision: "approve" | "reject";
  busy?: boolean;
  onClose: () => void;
  onConfirm: (draft: DecisionDraft) => void;
}

/**
 * Confirms an approval or a rejection, collecting the reason when one is
 * required.
 *
 * An approval needs no justification, so the field is optional and the
 * modal is a one-click confirmation. A rejection is the opposite: the text
 * goes straight to the account holder as the only explanation they get, so
 * it is required and the submit button stays disabled without it.
 */
export function DecisionModal({
  open,
  title,
  subject,
  decision,
  busy = false,
  onClose,
  onConfirm,
}: DecisionModalProps) {
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState(false);

  // Reopening for a different subject must not inherit the previous reason
  // — sending the wrong rejection text to the wrong person is unrecoverable.
  useEffect(() => {
    if (open) {
      setReason("");
      setTouched(false);
    }
  }, [open, subject]);

  const error = validateDecision({ decision, reason });
  const isReject = decision === "reject";

  return (
    <Modal open={open} onClose={onClose} title={title} description={subject}>
      <div className="flex flex-col gap-4">
        <Textarea
          label={isReject ? "Motif du refus (transmis à l'utilisateur)" : "Note interne (facultatif)"}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          onBlur={() => setTouched(true)}
          rows={4}
          maxLength={500}
          aria-invalid={touched && error ? true : undefined}
          placeholder={
            isReject
              ? "Ex. : la photo du permis est illisible, merci d'en déposer une nouvelle."
              : ""
          }
        />

        {touched && error && (
          <p className="text-sm text-red-500" role="alert">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button
            variant={isReject ? "destructive" : "primary"}
            loading={busy}
            disabled={busy || error !== null}
            onClick={() => onConfirm({ decision, reason: reason.trim() })}
          >
            {/* Names the outcome rather than repeating the row's verb, so
                the confirmation step is unambiguous. */}
            {isReject ? "Confirmer le refus" : "Confirmer la validation"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
