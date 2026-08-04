import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { EarningsPage } from "../../src/features/payments/EarningsPage";
import { AuthProvider } from "../../src/shared/hooks/useAuth";
import { ToastProvider } from "../../src/shared/components/ui/Toast";

const AGENCY_USER = {
  id: "u1",
  email: "agence@khtaarcar.ma",
  name: "Atlas Cars",
  phone: "+212612345678",
  role: "agency",
  agencyId: "agency-1",
  verified: true,
  status: "verified",
  emailVerified: true,
  phoneVerified: true,
  createdAt: "2026-08-01T00:00:00Z",
  documents: { status: "verified" },
  capabilities: { canBrowse: true, canNegotiate: true, canBook: false, canListCars: true },
};

const EARNINGS = {
  pending: { count: 1, gross: 1000, commission: 120, net: 880 },
  released: { count: 2, gross: 3000, commission: 360, net: 2640 },
  reversed: { count: 0, gross: 0, commission: 0, net: 0 },
  failed: { count: 0, gross: 0, commission: 0, net: 0 },
  commissionPct: 12,
  pendingNet: 880,
  releasedNet: 2640,
};

const PAYOUT = {
  id: "p1",
  bookingId: "b1",
  agencyId: "agency-1",
  grossAmount: 1500,
  commissionPct: 12,
  commissionAmount: 180,
  netAmount: 1320,
  status: "released",
  releasedAt: "2026-08-09T10:00:00Z",
  autoReleased: true,
  createdAt: "2026-08-08T10:00:00Z",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function renderPage(
  overrides: { user?: unknown; earnings?: unknown; payouts?: unknown[]; fail?: boolean } = {}
) {
  const user = overrides.user ?? AGENCY_USER;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/auth/refresh")) {
        return json(200, { accessToken: "a", refreshToken: "r", user });
      }
      if (url.endsWith("/api/auth/me")) return json(200, user);
      if (overrides.fail) return json(500, { message: "Service indisponible." });
      if (url.endsWith("/api/payouts/earnings")) return json(200, overrides.earnings ?? EARNINGS);
      if (url.includes("/api/payouts")) {
        return json(200, {
          items: overrides.payouts ?? [PAYOUT],
          page: 1,
          pageSize: 50,
          total: (overrides.payouts ?? [PAYOUT]).length,
          totalPages: 1,
        });
      }
      return json(404, { message: "unexpected" });
    })
  );

  render(
    <ToastProvider>
      <AuthProvider>
        <EarningsPage />
      </AuthProvider>
    </ToastProvider>
  );
}

describe("EarningsPage", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps released and still-held money as separate figures", async () => {
    renderPage();

    expect(await screen.findByText("2 640 MAD")).toBeInTheDocument(); // released net
    expect(screen.getByText("880 MAD")).toBeInTheDocument(); // pending net
    expect(screen.getByText("Versé à ce jour")).toBeInTheDocument();
    expect(screen.getByText("En attente de libération")).toBeInTheDocument();
  });

  it("states the platform commission rate", async () => {
    renderPage();
    expect(await screen.findByText(/Commission plateforme : 12 %/)).toBeInTheDocument();
  });

  it("shows the commission split on each payout", async () => {
    renderPage();

    expect(await screen.findByText("1 320 MAD net")).toBeInTheDocument();
    expect(screen.getByText(/1 500 MAD brut · commission 180 MAD \(12 %\)/)).toBeInTheDocument();
  });

  it("marks an automatically released payout as such", async () => {
    renderPage();
    expect(await screen.findByText(/libération automatique/)).toBeInTheDocument();
  });

  it("warns loudly when a payout has been suspended", async () => {
    renderPage({
      earnings: { ...EARNINGS, reversed: { count: 1, gross: 500, commission: 60, net: 440 } },
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(/1 versement\(s\) suspendu/);
  });

  it("shows an empty state when nothing has been paid yet", async () => {
    renderPage({ payouts: [] });
    expect(await screen.findByText("Aucun versement pour l'instant")).toBeInTheDocument();
  });

  it("reports a load failure rather than showing zeroes as fact", async () => {
    renderPage({ fail: true });
    expect(await screen.findByRole("alert")).toHaveTextContent("Service indisponible.");
  });

  it("keeps renters out", async () => {
    renderPage({ user: { ...AGENCY_USER, role: "renter", agencyId: undefined } });
    expect(await screen.findByText("Réservé aux agences")).toBeInTheDocument();
  });
});
