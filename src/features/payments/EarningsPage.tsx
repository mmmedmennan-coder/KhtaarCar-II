import { useCallback, useEffect, useState } from "react";
import { Badge } from "../../shared/components/ui/Badge";
import { Card } from "../../shared/components/ui/Card";
import { EmptyState } from "../../shared/components/ui/EmptyState";
import { Skeleton } from "../../shared/components/ui/Skeleton";
import { useAuth } from "../../shared/hooks/useAuth";
import {
  PAYOUT_STATUS_META,
  paymentsApi,
  type Earnings,
  type Payout,
} from "../../shared/api/payments";
import { formatDate, formatMAD } from "../../../shared/format";

/**
 * Agency earnings.
 *
 * Held and released money are presented as two separate figures, never as
 * one total: an agency planning against funds still in escrow is planning
 * against money it does not have yet.
 */
export function EarningsPage() {
  const { user } = useAuth();
  const [earnings, setEarnings] = useState<Earnings | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summary, list] = await Promise.all([
        paymentsApi.earnings(),
        paymentsApi.listPayouts({ pageSize: 50 }),
      ]);
      setEarnings(summary);
      setPayouts(list.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger vos revenus.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!user || user.role !== "agency") {
    return (
      <EmptyState
        title="Réservé aux agences"
        description="Connectez-vous avec un compte agence pour consulter vos revenus."
      />
    );
  }

  return (
    <section className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8">
      <header>
        <h1 className="font-display text-2xl font-semibold" style={{ color: "var(--text-primary)" }}>
          Mes revenus
        </h1>
        {earnings && (
          <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
            Commission plateforme : {earnings.commissionPct} %
          </p>
        )}
      </header>

      {error && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
          {error}
        </p>
      )}

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : (
        earnings && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Tile
                label="Versé à ce jour"
                value={formatMAD(earnings.releasedNet)}
                hint={`${earnings.released.count} versement(s)`}
              />
              <Tile
                label="En attente de libération"
                value={formatMAD(earnings.pendingNet)}
                hint="Fonds encore séquestrés"
              />
              <Tile
                label="Commission retenue"
                value={formatMAD(earnings.released.commission)}
                hint="Sur les versements effectués"
              />
            </div>

            {earnings.reversed.count > 0 && (
              <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
                {earnings.reversed.count} versement(s) suspendu(s) par la plateforme, pour un total
                de {formatMAD(earnings.reversed.net)}.
              </p>
            )}
          </>
        )
      )}

      <h2 className="font-display text-lg font-semibold" style={{ color: "var(--text-primary)" }}>
        Historique
      </h2>

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : payouts.length === 0 ? (
        <EmptyState
          title="Aucun versement pour l'instant"
          description="Vos versements apparaîtront ici après la remise des véhicules."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {payouts.map((payout) => {
            const meta = PAYOUT_STATUS_META[payout.status];
            return (
              <li key={payout.id}>
                <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div>
                    <p className="font-medium" style={{ color: "var(--text-primary)" }}>
                      {formatMAD(payout.netAmount)} net
                    </p>
                    <p className="text-sm" style={{ color: "var(--text-secondary)" }}>
                      {formatMAD(payout.grossAmount)} brut · commission{" "}
                      {formatMAD(payout.commissionAmount)} ({payout.commissionPct} %)
                    </p>
                    <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
                      {payout.releasedAt
                        ? `Versé le ${formatDate(payout.releasedAt)}`
                        : `Créé le ${formatDate(payout.createdAt)}`}
                      {payout.autoReleased && " · libération automatique"}
                    </p>
                    {payout.notes && (
                      <p className="mt-1 text-xs" style={{ color: "var(--text-tertiary)" }}>
                        {payout.notes}
                      </p>
                    )}
                  </div>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
        {label}
      </p>
      <p className="font-display text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
        {value}
      </p>
      <p className="text-xs" style={{ color: "var(--text-tertiary)" }}>
        {hint}
      </p>
    </Card>
  );
}
