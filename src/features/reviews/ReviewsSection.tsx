import { useCallback, useEffect, useState } from "react";
import { Star } from "lucide-react";
import { Badge } from "../../shared/components/ui/Badge";
import { Button } from "../../shared/components/ui/Button";
import { Card } from "../../shared/components/ui/Card";
import { EmptyState } from "../../shared/components/ui/EmptyState";
import { Skeleton } from "../../shared/components/ui/Skeleton";
import { Select, Textarea } from "../../shared/components/ui/Select";
import { useToast } from "../../shared/components/ui/Toast";
import { useAuth } from "../../shared/hooks/useAuth";
import {
  histogramBars,
  reviewsApi,
  type Review,
  type ReviewFilters,
  type ReviewList,
} from "../../shared/api/reviews";
import { formatDate } from "../../../shared/format";
import { cn } from "../../shared/lib/cn";

/** Read-only star row. `interactive` turns it into a rating input. */
export function StarRating({
  value,
  onChange,
  size = 16,
  label,
}: {
  value: number;
  onChange?: (next: number) => void;
  size?: number;
  label?: string;
}) {
  const interactive = typeof onChange === "function";

  return (
    <div
      className="inline-flex items-center gap-0.5"
      role={interactive ? "radiogroup" : "img"}
      aria-label={label ?? `Note : ${value} sur 5`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= Math.round(value);
        const icon = (
          <Star
            size={size}
            className={cn(filled ? "fill-amber-400 text-amber-400" : "text-[var(--text-tertiary)]")}
            aria-hidden="true"
          />
        );

        return interactive ? (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={star === value}
            aria-label={`${star} étoile${star > 1 ? "s" : ""}`}
            onClick={() => onChange!(star)}
            className="p-0.5"
          >
            {icon}
          </button>
        ) : (
          <span key={star}>{icon}</span>
        );
      })}
    </div>
  );
}

/**
 * Reviews for a car, an agency, or a user.
 *
 * There is deliberately no edit control anywhere in this component: reviews
 * are permanent once written, and the agency's only response is a single
 * public reply.
 */
export function ReviewsSection({ filters }: { filters: ReviewFilters }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [data, setData] = useState<ReviewList | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<NonNullable<ReviewFilters["sort"]>>("recent");
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");

  const serialised = JSON.stringify(filters);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await reviewsApi.list({ ...(JSON.parse(serialised) as ReviewFilters), sort }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger les avis.");
    } finally {
      setLoading(false);
    }
  }, [serialised, sort]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submitReply(review: Review) {
    try {
      const updated = await reviewsApi.reply(review.id, replyText.trim());
      setData((prev) =>
        prev
          ? { ...prev, items: prev.items.map((r) => (r.id === updated.id ? updated : r)) }
          : prev
      );
      setReplyingTo(null);
      setReplyText("");
      toast({ title: "Réponse publiée", variant: "success" });
    } catch (err) {
      toast({
        title: "Réponse impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  if (isLoading) return <Skeleton className="h-64" />;
  if (error) {
    return (
      <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
        {error}
      </p>
    );
  }
  if (!data) return null;

  const canReply = user?.role === "agency" && user.agencyId;

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="text-center">
            <p className="font-display text-3xl font-bold" style={{ color: "var(--text-primary)" }}>
              {data.summary.count > 0 ? data.summary.average.toFixed(1) : "—"}
            </p>
            <StarRating value={data.summary.average} />
            <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
              {data.summary.count} avis
            </p>
          </div>

          {data.summary.count > 0 && (
            <ul className="flex min-w-[10rem] flex-col gap-0.5">
              {histogramBars(data.summary).map((bar) => (
                <li key={bar.stars} className="flex items-center gap-2 text-xs">
                  <span style={{ color: "var(--text-tertiary)" }}>{bar.stars}★</span>
                  <span
                    className="h-1.5 flex-1 overflow-hidden rounded-full"
                    style={{ background: "var(--surface-hover)" }}
                  >
                    <span
                      className="block h-full rounded-full bg-amber-400"
                      style={{ width: `${bar.pct}%` }}
                    />
                  </span>
                  <span style={{ color: "var(--text-tertiary)" }}>{bar.count}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {data.summary.count > 1 && (
          <Select
            label="Trier"
            value={sort}
            onChange={(e) => setSort(e.target.value as NonNullable<ReviewFilters["sort"]>)}
            className="w-44"
          >
            <option value="recent">Plus récents</option>
            <option value="rating_desc">Meilleures notes</option>
            <option value="rating_asc">Notes les plus basses</option>
          </Select>
        )}
      </header>

      {data.items.length === 0 ? (
        <EmptyState
          title="Aucun avis pour l'instant"
          description="Les avis apparaissent après une location terminée."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {data.items.map((review) => (
            <li key={review.id}>
              <Card className="flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-medium" style={{ color: "var(--text-primary)" }}>
                      {review.authorName}
                    </span>
                    <StarRating value={review.rating} size={14} />
                  </div>
                  <div className="flex items-center gap-2">
                    {review.direction === "agency_to_renter" && (
                      <Badge tone="info">Avis de l'agence</Badge>
                    )}
                    <span className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                      {formatDate(review.createdAt)}
                    </span>
                  </div>
                </div>

                <p className="whitespace-pre-wrap text-sm" style={{ color: "var(--text-secondary)" }}>
                  {review.text}
                </p>

                {review.reply && (
                  <div
                    className="rounded-lg p-3"
                    style={{ background: "var(--surface-hover)" }}
                  >
                    <p className="text-xs font-medium" style={{ color: "var(--text-primary)" }}>
                      Réponse de l'agence
                    </p>
                    <p className="whitespace-pre-wrap text-sm" style={{ color: "var(--text-secondary)" }}>
                      {review.reply}
                    </p>
                  </div>
                )}

                {canReply &&
                  !review.reply &&
                  review.direction === "renter_to_agency" &&
                  review.agencyId === user.agencyId && (
                    <div>
                      {replyingTo === review.id ? (
                        <div className="flex flex-col gap-2">
                          <Textarea
                            label="Votre réponse"
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            rows={2}
                          />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              onClick={() => submitReply(review)}
                              disabled={replyText.trim().length < 2}
                            >
                              Publier
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setReplyingTo(null)}>
                              Annuler
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setReplyingTo(review.id);
                            setReplyText("");
                          }}
                        >
                          Répondre
                        </Button>
                      )}
                    </div>
                  )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Compose a review for a finished rental. */
export function WriteReviewCard({
  bookingId,
  carLabel,
  onSubmitted,
}: {
  bookingId: string;
  carLabel: string;
  onSubmitted?: () => void;
}) {
  const { toast } = useToast();
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [isBusy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    try {
      await reviewsApi.create({ bookingId, rating, text: text.trim() });
      toast({
        title: "Merci pour votre avis",
        description: "Il est désormais visible publiquement et ne peut plus être modifié.",
        variant: "success",
      });
      onSubmitted?.();
    } catch (err) {
      toast({
        title: "Publication impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4">
      <h3 className="font-medium" style={{ color: "var(--text-primary)" }}>
        Évaluer {carLabel}
      </h3>

      <StarRating value={rating} onChange={setRating} size={24} label="Votre note" />

      <Textarea
        label="Votre avis"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="Décrivez votre expérience (au moins 10 caractères)."
      />

      <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
        Un avis publié ne peut pas être modifié ni supprimé.
      </p>

      <Button onClick={submit} loading={isBusy} disabled={rating === 0 || text.trim().length < 10}>
        Publier mon avis
      </Button>
    </Card>
  );
}
