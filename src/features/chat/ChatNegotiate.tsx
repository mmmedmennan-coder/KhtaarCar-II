import { useCallback, useEffect, useRef, useState } from "react";
import { Ban, Flag, Paperclip, Send } from "lucide-react";
import { Badge } from "../../shared/components/ui/Badge";
import { Button } from "../../shared/components/ui/Button";
import { Card } from "../../shared/components/ui/Card";
import { Input } from "../../shared/components/ui/Input";
import { Modal } from "../../shared/components/ui/Modal";
import { Select, Textarea } from "../../shared/components/ui/Select";
import { EmptyState } from "../../shared/components/ui/EmptyState";
import { Skeleton } from "../../shared/components/ui/Skeleton";
import { useToast } from "../../shared/components/ui/Toast";
import { useAuth } from "../../shared/hooks/useAuth";
import {
  NEGOTIATION_STATUS_META,
  REPORT_REASON_LABELS,
  negotiationsApi,
  turnLabel,
  type AgencyNegotiation,
  type Message,
  type Negotiation,
  type ReportReason,
} from "../../shared/api/negotiations";
import { formatMAD, formatRelative } from "../../../shared/format";
import { cn } from "../../shared/lib/cn";

function hasFloor(n: Negotiation | AgencyNegotiation): n is AgencyNegotiation {
  return "minPrice" in n;
}

/**
 * Chat plus price negotiation, in one screen.
 *
 * The two are deliberately not separate features: an offer only makes sense
 * alongside the conversation that produced it, which is why offers appear
 * inline in the same timeline as the messages.
 */
export function ChatNegotiate({
  negotiationId,
  onConvertToBooking,
}: {
  negotiationId: string;
  onConvertToBooking?: (negotiation: Negotiation) => void;
}) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [negotiation, setNegotiation] = useState<Negotiation | AgencyNegotiation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState("");
  const [showAttachment, setShowAttachment] = useState(false);
  const [offer, setOffer] = useState("");
  const [isBusy, setBusy] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>("spam");
  const [reportDetails, setReportDetails] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const viewer: "renter" | "agency" = user?.role === "agency" ? "agency" : "renter";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [thread, msgs] = await Promise.all([
        negotiationsApi.getById(negotiationId),
        negotiationsApi.messages(negotiationId),
      ]);
      setNegotiation(thread);
      setMessages(msgs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger la conversation.");
    } finally {
      setLoading(false);
    }
  }, [negotiationId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Keep the newest message in view as the conversation grows.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function send() {
    const text = draft.trim();
    const url = attachment.trim();
    if (!text && !url) return;

    setBusy(true);
    try {
      const message = await negotiationsApi.send(negotiationId, {
        ...(text ? { text } : {}),
        ...(url ? { attachmentUrl: url } : {}),
      });
      setMessages((prev) => [...prev, message]);
      setDraft("");
      setAttachment("");
      setShowAttachment(false);
    } catch (err) {
      toast({
        title: "Envoi impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function submitOffer() {
    const price = Number(offer);
    if (!Number.isFinite(price) || price <= 0) return;

    setBusy(true);
    try {
      const updated =
        viewer === "renter"
          ? await negotiationsApi.counter(negotiationId, { offeredPrice: price })
          : await negotiationsApi.respond(negotiationId, {
              action: "counter",
              counterPrice: price,
            });
      setNegotiation(updated);
      setMessages(await negotiationsApi.messages(negotiationId));
      setOffer("");
    } catch (err) {
      toast({
        title: "Offre refusée",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function decide(action: "accept" | "decline") {
    setBusy(true);
    try {
      setNegotiation(await negotiationsApi.respond(negotiationId, { action }));
      setMessages(await negotiationsApi.messages(negotiationId));
      toast({
        title: action === "accept" ? "Offre acceptée" : "Offre refusée",
        variant: action === "accept" ? "success" : "info",
      });
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function blockCounterpart() {
    if (!negotiation) return;
    const targetId = viewer === "renter" ? negotiation.agencyId : negotiation.renterId;
    if (!window.confirm("Bloquer ce contact ? Vous ne pourrez plus échanger de messages.")) return;

    try {
      await negotiationsApi.block(targetId);
      toast({ title: "Contact bloqué", variant: "success" });
      await load();
    } catch (err) {
      toast({
        title: "Action impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  async function submitReport() {
    if (!negotiation) return;
    try {
      await negotiationsApi.report({
        reason: reportReason,
        details: reportDetails.trim() || undefined,
        negotiationId: negotiation.id,
        reportedUserId: viewer === "renter" ? undefined : negotiation.renterId,
      });
      setReportOpen(false);
      setReportDetails("");
      toast({
        title: "Signalement envoyé",
        description: "Notre équipe examinera cette conversation.",
        variant: "success",
      });
    } catch (err) {
      toast({
        title: "Signalement impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  if (isLoading) return <Skeleton className="h-96" />;
  if (error) {
    return (
      <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
        {error}
      </p>
    );
  }
  if (!negotiation) {
    return <EmptyState title="Conversation introuvable" />;
  }

  const meta = NEGOTIATION_STATUS_META[negotiation.status];
  const isOpen = negotiation.status === "open";
  const myTurn = negotiation.currentOfferBy !== viewer;
  const canDecide = viewer === "agency" && isOpen && negotiation.currentOfferBy === "renter";

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6">
      <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h1 className="font-medium" style={{ color: "var(--text-primary)" }}>
            {negotiation.carMake} {negotiation.carModel}
          </h1>
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Prix catalogue {formatMAD(negotiation.initialPrice)}/jour · offre actuelle{" "}
            <strong style={{ color: "var(--text-primary)" }}>
              {formatMAD(negotiation.offeredPrice)}
            </strong>
            /jour
          </p>
          {hasFloor(negotiation) && (
            <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
              Votre prix plancher : {formatMAD(negotiation.minPrice)} — jamais visible par le
              locataire.
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge tone={meta.tone}>{meta.label}</Badge>
          <span className="text-xs" style={{ color: "var(--text-tertiary)" }}>
            {turnLabel(negotiation, viewer)} · {negotiation.roundsRemaining} échange(s) restant(s)
          </span>
        </div>
      </Card>

      <Card className="flex max-h-[28rem] flex-col gap-3 overflow-y-auto p-4">
        {messages.map((message) => {
          const mine =
            message.senderId === user?.id ||
            (viewer === "agency" && message.senderId === negotiation.agencyId);

          if (message.isSystem) {
            return (
              <p
                key={message.id}
                className="self-center rounded-full px-3 py-1 text-center text-xs"
                style={{ background: "var(--surface-hover)", color: "var(--text-tertiary)" }}
              >
                {message.text}
              </p>
            );
          }

          return (
            <div
              key={message.id}
              className={cn(
                "max-w-[80%] rounded-2xl px-3 py-2",
                mine
                  ? "self-end bg-[var(--accent)] text-[var(--accent-contrast)]"
                  : "self-start bg-[var(--surface-hover)] text-[var(--text-primary)]"
              )}
            >
              {!mine && (
                <p className="text-xs font-medium opacity-70">{message.senderName}</p>
              )}
              {message.text && <p className="whitespace-pre-wrap text-sm">{message.text}</p>}
              {message.attachmentUrl && (
                <a
                  href={message.attachmentUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 text-xs underline"
                >
                  <Paperclip size={12} aria-hidden="true" />
                  Pièce jointe
                </a>
              )}
              <p className="mt-0.5 text-[10px] opacity-60">
                {formatRelative(message.createdAt)}
                {mine && message.readAt && " · lu"}
              </p>
            </div>
          );
        })}
        <div ref={endRef} />
      </Card>

      {isOpen && (
        <Card className="flex flex-col gap-3 p-4">
          {canDecide && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => decide("accept")} loading={isBusy}>
                Accepter {formatMAD(negotiation.offeredPrice)}/jour
              </Button>
              <Button size="sm" variant="outline" onClick={() => decide("decline")} loading={isBusy}>
                Refuser
              </Button>
            </div>
          )}

          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[10rem] flex-1">
              <Input
                label={viewer === "renter" ? "Votre offre (MAD/jour)" : "Contre-proposition (MAD/jour)"}
                type="number"
                value={offer}
                onChange={(e) => setOffer(e.target.value)}
                disabled={viewer === "renter" && !myTurn}
              />
            </div>
            <Button
              onClick={submitOffer}
              loading={isBusy}
              disabled={offer.trim() === "" || (viewer === "renter" && !myTurn)}
            >
              Proposer
            </Button>
          </div>

          {viewer === "renter" && !myTurn && (
            <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
              L'agence a fait une contre-proposition — répondez-y ou acceptez-la en réservant.
            </p>
          )}
        </Card>
      )}

      {negotiation.status === "accepted" && (
        <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Prix convenu : <strong>{formatMAD(negotiation.offeredPrice)}/jour</strong>. Valable
            jusqu'au {negotiation.expiresAt ? formatRelative(negotiation.expiresAt) : "—"}.
          </p>
          {viewer === "renter" && onConvertToBooking && (
            <Button onClick={() => onConvertToBooking(negotiation)}>Réserver à ce prix</Button>
          )}
        </Card>
      )}

      <Card className="flex flex-col gap-2 p-4">
        <div className="flex items-end gap-2">
          <div className="flex-1">
            <Textarea
              label="Message"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={2}
              placeholder="Écrivez votre message…"
            />
          </div>
          <Button
            size="icon"
            variant="outline"
            onClick={() => setShowAttachment((v) => !v)}
            aria-label="Ajouter une pièce jointe"
          >
            <Paperclip size={16} aria-hidden="true" />
          </Button>
          <Button
            size="icon"
            onClick={send}
            loading={isBusy}
            disabled={draft.trim() === "" && attachment.trim() === ""}
            aria-label="Envoyer"
          >
            <Send size={16} aria-hidden="true" />
          </Button>
        </div>

        {showAttachment && (
          <Input
            label="Lien de la pièce jointe"
            type="url"
            value={attachment}
            onChange={(e) => setAttachment(e.target.value)}
            placeholder="https://…"
            hint="Lien HTTPS vers le fichier téléversé"
          />
        )}

        <div className="flex gap-3 text-xs">
          <button
            type="button"
            onClick={blockCounterpart}
            className="inline-flex items-center gap-1 underline"
            style={{ color: "var(--text-tertiary)" }}
          >
            <Ban size={12} aria-hidden="true" />
            Bloquer
          </button>
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="inline-flex items-center gap-1 underline"
            style={{ color: "var(--text-tertiary)" }}
          >
            <Flag size={12} aria-hidden="true" />
            Signaler
          </button>
        </div>
      </Card>

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title="Signaler" size="sm">
        <div className="flex flex-col gap-4 p-5">
          <Select
            label="Motif"
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value as ReportReason)}
          >
            {Object.entries(REPORT_REASON_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
          <Textarea
            label="Détails"
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            placeholder="Décrivez ce qui s'est passé."
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setReportOpen(false)}>
              Annuler
            </Button>
            <Button
              onClick={submitReport}
              disabled={reportReason === "other" && reportDetails.trim().length < 10}
            >
              Envoyer
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
