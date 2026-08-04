import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import {
  Badge,
  Body,
  Button,
  Card,
  ErrorState,
  Field,
  Heading,
  Loading,
  type BadgeTone,
} from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useApi } from "../../api";
import { ApiError } from "../../api/client";
import { useRouteParams } from "../../navigation/NavigationContext";
import { useAuth } from "../auth/AuthContext";
import {
  NEGOTIATION_STATUS_LABELS,
  canDecide,
  canOffer,
  createNegotiationsApi,
  turnLabel,
  type Message,
  type Negotiation,
  type NegotiationStatus,
} from "../../api/negotiations";
import { formatMAD, formatRelative } from "../../../../shared/format";

const STATUS_TONES: Record<NegotiationStatus, BadgeTone> = {
  open: "warning",
  accepted: "success",
  declined: "danger",
  converted: "info",
};

export function ChatScreen() {
  const theme = useTheme();
  const client = useApi();
  const { user } = useAuth();
  const params = useRouteParams<"chat">();
  const api = useMemo(() => createNegotiationsApi(client), [client]);

  const [negotiation, setNegotiation] = useState<Negotiation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [offer, setOffer] = useState("");
  const [isBusy, setBusy] = useState(false);

  const viewer: "renter" | "agency" = user?.role === "agency" ? "agency" : "renter";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [thread, msgs] = await Promise.all([
        api.getById(params.negotiationId),
        api.messages(params.negotiationId),
      ]);
      setNegotiation(thread);
      setMessages(msgs);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger la conversation.");
    } finally {
      setLoading(false);
    }
  }, [api, params.negotiationId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function send() {
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    try {
      const message = await api.send(params.negotiationId, { text });
      setMessages((prev) => [...prev, message]);
      setDraft("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Envoi impossible.");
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
          ? await api.counter(params.negotiationId, { offeredPrice: price })
          : await api.respond(params.negotiationId, { action: "counter", counterPrice: price });
      setNegotiation(updated);
      setMessages(await api.messages(params.negotiationId));
      setOffer("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Offre refusée.");
    } finally {
      setBusy(false);
    }
  }

  async function decide(action: "accept" | "decline") {
    setBusy(true);
    try {
      setNegotiation(await api.respond(params.negotiationId, { action }));
      setMessages(await api.messages(params.negotiationId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Action impossible.");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <Loading label="Chargement de la conversation…" />;
  if (error && !negotiation) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!negotiation) return <ErrorState message="Conversation introuvable." />;

  const offerAllowed = canOffer(negotiation, viewer);
  const decisionAllowed = canDecide(negotiation, viewer);

  return (
    <ScrollView contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}>
      <Card style={{ gap: theme.spacing.xs }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: theme.spacing.sm }}>
          <Heading style={{ marginBottom: 0, flex: 1 }}>
            {negotiation.carMake} {negotiation.carModel}
          </Heading>
          <Badge
            label={NEGOTIATION_STATUS_LABELS[negotiation.status]}
            tone={STATUS_TONES[negotiation.status]}
          />
        </View>
        <Body muted>
          Catalogue {formatMAD(negotiation.initialPrice)}/jour · offre actuelle{" "}
          {formatMAD(negotiation.offeredPrice)}/jour
        </Body>
        <Body muted>
          {turnLabel(negotiation, viewer)} · {negotiation.roundsRemaining} échange(s) restant(s)
        </Body>
        {negotiation.minPrice !== undefined ? (
          <Body muted>
            Votre plancher : {formatMAD(negotiation.minPrice)} — jamais visible par le locataire.
          </Body>
        ) : null}
      </Card>

      {error ? <Body style={{ color: theme.colors.danger }}>{error}</Body> : null}

      <Card style={{ gap: theme.spacing.md }}>
        {messages.map((message) => {
          const mine =
            message.senderId === user?.id ||
            (viewer === "agency" && message.senderId === negotiation.agencyId);

          return (
            <View
              key={message.id}
              style={{
                alignSelf: message.isSystem ? "center" : mine ? "flex-end" : "flex-start",
                maxWidth: "85%",
                backgroundColor: message.isSystem
                  ? "transparent"
                  : mine
                    ? theme.colors.primary
                    : theme.colors.surfaceSunken,
                borderRadius: theme.radius.lg,
                paddingHorizontal: theme.spacing.md,
                paddingVertical: theme.spacing.sm,
              }}
            >
              {!mine && !message.isSystem ? (
                <Body muted style={{ fontSize: theme.fontSize.xs }}>
                  {message.senderName}
                </Body>
              ) : null}
              <Body
                style={{
                  color: message.isSystem
                    ? theme.colors.textMuted
                    : mine
                      ? theme.colors.primaryText
                      : theme.colors.text,
                  fontSize: message.isSystem ? theme.fontSize.xs : theme.fontSize.md,
                }}
              >
                {message.text}
              </Body>
              <Body
                muted
                style={{
                  fontSize: theme.fontSize.xs,
                  color: mine && !message.isSystem ? theme.colors.primaryText : theme.colors.textMuted,
                }}
              >
                {formatRelative(message.createdAt)}
                {mine && message.readAt ? " · lu" : ""}
              </Body>
            </View>
          );
        })}
      </Card>

      {decisionAllowed ? (
        <View style={{ flexDirection: "row", gap: theme.spacing.sm }}>
          <Button
            label={`Accepter ${formatMAD(negotiation.offeredPrice)}`}
            onPress={() => void decide("accept")}
            loading={isBusy}
          />
          <Button
            label="Refuser"
            variant="secondary"
            onPress={() => void decide("decline")}
            loading={isBusy}
          />
        </View>
      ) : null}

      {negotiation.status === "open" ? (
        <Card>
          <Field
            label={viewer === "renter" ? "Votre offre (MAD/jour)" : "Contre-proposition (MAD/jour)"}
            testID="offer-input"
            value={offer}
            onChangeText={setOffer}
            keyboardType="numeric"
          />
          <Button
            label="Proposer"
            testID="offer-submit"
            onPress={submitOffer}
            loading={isBusy}
            disabled={!offerAllowed || offer.trim() === ""}
            fullWidth
          />
          {!offerAllowed ? (
            <Body muted style={{ marginTop: theme.spacing.sm }}>
              En attente de la réponse d'en face.
            </Body>
          ) : null}
        </Card>
      ) : null}

      <Card>
        <Field
          label="Message"
          testID="message-input"
          value={draft}
          onChangeText={setDraft}
          multiline
          placeholder="Écrivez votre message…"
        />
        <Button
          label="Envoyer"
          testID="message-send"
          onPress={send}
          loading={isBusy}
          disabled={draft.trim() === ""}
          fullWidth
        />
      </Card>
    </ScrollView>
  );
}
