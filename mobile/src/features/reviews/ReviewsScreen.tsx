import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Badge, Body, Button, Card, EmptyState, ErrorState, Field, Heading, Loading } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useApi } from "../../api";
import { ApiError } from "../../api/client";
import { useRouteParams } from "../../navigation/NavigationContext";
import {
  createReviewsApi,
  histogramBars,
  validateReviewDraft,
  type PendingReview,
  type ReviewList,
} from "../../api/reviews";
import { formatDate } from "../../../../shared/format";

/** Tappable star row; read-only when `onChange` is omitted. */
function Stars({
  value,
  onChange,
  size = 18,
}: {
  value: number;
  onChange?: (next: number) => void;
  size?: number;
}) {
  const theme = useTheme();
  return (
    <View
      style={{ flexDirection: "row", gap: 2 }}
      accessibilityRole={onChange ? "radiogroup" : "image"}
      accessibilityLabel={`Note : ${value} sur 5`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const filled = star <= Math.round(value);
        const glyph = (
          <Text style={{ fontSize: size, color: filled ? "#f59e0b" : theme.colors.border }}>★</Text>
        );
        return onChange ? (
          <Pressable
            key={star}
            accessibilityRole="radio"
            accessibilityState={{ selected: star === value }}
            accessibilityLabel={`${star} étoile${star > 1 ? "s" : ""}`}
            onPress={() => onChange(star)}
            hitSlop={6}
          >
            {glyph}
          </Pressable>
        ) : (
          <View key={star}>{glyph}</View>
        );
      })}
    </View>
  );
}

export function ReviewsScreen() {
  const theme = useTheme();
  const client = useApi();
  const params = useRouteParams<"reviews">();
  const api = useMemo(() => createReviewsApi(client), [client]);

  const [data, setData] = useState<ReviewList | null>(null);
  const [pending, setPending] = useState<PendingReview[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rating, setRating] = useState(0);
  const [text, setText] = useState("");
  const [isBusy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [reviews, todo] = await Promise.all([
        api.list({ carId: params.carId }),
        api.pending().catch(() => [] as PendingReview[]),
      ]);
      setData(reviews);
      setPending(todo);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger les avis.");
    } finally {
      setLoading(false);
    }
  }, [api, params.carId]);

  useEffect(() => {
    void load();
  }, [load]);

  const draftErrors = validateReviewDraft({ rating, text });
  const canSubmit = Object.keys(draftErrors).length === 0;

  async function submit(bookingId: string) {
    setBusy(true);
    try {
      await api.create({ bookingId, rating, text: text.trim() });
      setRating(0);
      setText("");
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Publication impossible.");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <Loading label="Chargement des avis…" />;
  if (error && !data) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!data) return <ErrorState message="Aucun avis disponible." onRetry={() => void load()} />;

  return (
    <ScrollView contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}>
      <Card style={{ gap: theme.spacing.sm }}>
        <Heading style={{ marginBottom: 0 }}>
          {data.summary.count > 0 ? data.summary.average.toFixed(1) : "—"} / 5
        </Heading>
        <Stars value={data.summary.average} />
        <Body muted>{data.summary.count} avis</Body>

        {data.summary.count > 0
          ? histogramBars(data.summary).map((bar) => (
              <View
                key={bar.stars}
                style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.sm }}
              >
                <Body muted style={{ width: 24 }}>
                  {bar.stars}★
                </Body>
                <View
                  style={{
                    flex: 1,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: theme.colors.surfaceSunken,
                    overflow: "hidden",
                  }}
                >
                  <View style={{ width: `${bar.pct}%`, height: "100%", backgroundColor: "#f59e0b" }} />
                </View>
                <Body muted style={{ width: 24 }}>
                  {bar.count}
                </Body>
              </View>
            ))
          : null}
      </Card>

      {pending.length > 0 ? (
        <Card style={{ gap: theme.spacing.sm }}>
          <Body>Évaluer {pending[0]!.carLabel}</Body>
          <Stars value={rating} onChange={setRating} size={28} />
          <Field
            label="Votre avis"
            testID="review-text"
            value={text}
            onChangeText={setText}
            error={draftErrors.text}
            multiline
            placeholder="Décrivez votre expérience."
          />
          <Body muted>Un avis publié ne peut pas être modifié ni supprimé.</Body>
          <Button
            label="Publier mon avis"
            testID="review-submit"
            onPress={() => void submit(pending[0]!.bookingId)}
            loading={isBusy}
            disabled={!canSubmit}
            fullWidth
          />
        </Card>
      ) : null}

      {error ? <Body style={{ color: theme.colors.danger }}>{error}</Body> : null}

      {data.items.length === 0 ? (
        <EmptyState
          title="Aucun avis pour l'instant"
          description="Les avis apparaissent après une location terminée."
        />
      ) : (
        data.items.map((review) => (
          <Card key={review.id} style={{ gap: theme.spacing.xs }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Body>{review.authorName}</Body>
              <Stars value={review.rating} size={14} />
            </View>
            <Body muted>{formatDate(review.createdAt)}</Body>
            {review.direction === "agency_to_renter" ? (
              <Badge label="Avis de l'agence" tone="info" />
            ) : null}
            <Body>{review.text}</Body>
            {review.reply ? (
              <View
                style={{
                  backgroundColor: theme.colors.surfaceSunken,
                  borderRadius: theme.radius.md,
                  padding: theme.spacing.md,
                }}
              >
                <Body muted>Réponse de l'agence</Body>
                <Body>{review.reply}</Body>
              </View>
            ) : null}
          </Card>
        ))
      )}
    </ScrollView>
  );
}
