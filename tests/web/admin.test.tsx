import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AdminDashboard } from "../../src/features/admin/AdminDashboard";
import { AuthProvider } from "../../src/shared/hooks/useAuth";
import { ToastProvider } from "../../src/shared/components/ui/Toast";

const ADMIN_USER = {
  id: "admin-1",
  email: "admin@khtaarcar.ma",
  name: "Karim Admin",
  phone: "+212600000000",
  role: "admin",
  verified: true,
  status: "verified",
  emailVerified: true,
  phoneVerified: true,
  createdAt: "2026-08-01T00:00:00Z",
  documents: { status: "verified" },
  capabilities: { canBrowse: true, canNegotiate: true, canBook: true, canListCars: true },
};

const SUPERADMIN_USER = { ...ADMIN_USER, id: "super-1", role: "superadmin" };

const ANALYTICS = {
  range: {},
  accounts: {
    roles: { renter: 40, agency: 8, admin: 2 },
    statuses: { verified: 44, pending: 6 },
    pendingDocs: 3,
    agencies: 8,
    pendingAgencyDocs: 0,
    pendingCarDocs: 2,
    openReports: 1,
  },
  bookings: {
    pending: { count: 1, amount: 500 },
    completed: { count: 9, amount: 9000 },
    cancelled: { count: 2, amount: 1000 },
  },
  cancellationRate: 16.7,
  revenue: {
    gmv: 12_000,
    commission: 1440,
    agencyNet: 10_560,
    pendingCommission: 440,
    releasedCommission: 1000,
    reversedAmount: 750,
    bookingsCounted: 10,
  },
  payoutsByStatus: [],
  topAgencies: [
    { agencyId: "a1", name: "Atlas Cars", city: "Casablanca", rating: 4.6, bookings: 6, gross: 7000, commission: 840 },
  ],
  commission: { pct: 12, source: "database", updatedAt: "2026-08-01T00:00:00Z" },
  queues: { pendingUserDocs: 3, pendingAgencyDocs: 0, pendingCarDocs: 2, openReports: 1 },
};

const PENDING_USER = {
  id: "u-9",
  email: "amine@example.ma",
  name: "Amine Locataire",
  phone: "+212611111111",
  role: "renter",
  verified: false,
  status: "pending",
  emailVerified: true,
  phoneVerified: false,
  createdAt: "2026-08-02T00:00:00Z",
  updatedAt: "2026-08-02T00:00:00Z",
  ratingAvg: 0,
  ratingCount: 0,
  documents: { status: "pending", cinFront: "https://cdn.test/cin.jpg" },
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function page<T>(items: T[]) {
  return { items, page: 1, pageSize: 20, total: items.length, totalPages: 1 };
}

interface Options {
  user?: unknown;
  analytics?: unknown;
  users?: unknown[];
  onDecision?: (body: unknown) => void;
  decisionStatus?: number;
}

function renderDashboard(options: Options = {}) {
  const user = options.user ?? ADMIN_USER;

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.endsWith("/api/auth/refresh")) {
        return json(200, { accessToken: "a", refreshToken: "r", user });
      }
      if (url.endsWith("/api/auth/me")) return json(200, user);
      if (url.includes("/api/admin/analytics")) return json(200, options.analytics ?? ANALYTICS);

      if (url.includes("/documents") && init?.method === "POST") {
        options.onDecision?.(JSON.parse(String(init.body)));
        if (options.decisionStatus && options.decisionStatus >= 400) {
          return json(options.decisionStatus, { message: "Ces documents sont déjà validés." });
        }
        return json(200, { ...PENDING_USER, documents: { status: "verified" }, status: "verified" });
      }

      if (url.includes("/api/admin/users")) return json(200, page(options.users ?? [PENDING_USER]));
      if (url.includes("/api/admin/agencies")) return json(200, page([]));
      if (url.includes("/api/admin/cars")) return json(200, page([]));
      if (url.includes("/api/admin/reports")) return json(200, page([]));
      if (url.includes("/api/admin/disputes")) return json(200, page([]));
      if (url.includes("/api/admin/payouts")) return json(200, page([]));

      return json(404, { message: "unexpected" });
    })
  );

  return render(
    <ToastProvider>
      <AuthProvider>
        <AdminDashboard />
      </AuthProvider>
    </ToastProvider>
  );
}

describe("AdminDashboard", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("badges each queue with what is waiting", async () => {
    renderDashboard();

    const users = await screen.findByRole("tab", { name: /Utilisateurs/ });
    expect(users).toHaveTextContent("3");

    // Nothing waiting means no badge at all, not a grey zero.
    expect(await screen.findByRole("tab", { name: /Agences/ })).not.toHaveTextContent("0");
  });

  it("keeps banked commission separate from money still in escrow", async () => {
    renderDashboard();

    expect(await screen.findByText("Commission encaissée")).toBeInTheDocument();
    expect(screen.getByText("1 000 MAD")).toBeInTheDocument();
    expect(screen.getByText(/440 MAD encore sous séquestre/)).toBeInTheDocument();
  });

  it("calls out reversed payouts instead of netting them off silently", async () => {
    renderDashboard();
    expect(await screen.findByText(/750 MAD/)).toBeInTheDocument();
    expect(screen.getByText(/exclu du chiffre d'affaires/)).toBeInTheDocument();
  });

  it("approves documents without demanding a reason", async () => {
    const decisions: unknown[] = [];
    renderDashboard({ onDecision: (body) => decisions.push(body) });

    await userEvent.click(await screen.findByRole("tab", { name: /Utilisateurs/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Valider" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Confirmer la validation" })
    );

    await waitFor(() => expect(decisions).toHaveLength(1));
    expect(decisions[0]).toMatchObject({ decision: "approve" });
    // An approval needs no justification, so no reason is sent.
    expect(decisions[0]).not.toHaveProperty("reason");
  });

  it("blocks a rejection until a reason is written", async () => {
    const decisions: unknown[] = [];
    renderDashboard({ onDecision: (body) => decisions.push(body) });

    await userEvent.click(await screen.findByRole("tab", { name: /Utilisateurs/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Refuser" }));

    // The confirm button stays disabled with an empty reason: that text is
    // the only explanation the user will ever receive.
    const confirm = await screen.findByRole("button", { name: "Confirmer le refus" });
    expect(confirm).toBeDisabled();

    await userEvent.type(
      screen.getByLabelText(/Motif du refus/),
      "La photo du permis est illisible."
    );
    expect(confirm).toBeEnabled();

    await userEvent.click(confirm);
    await waitFor(() => expect(decisions).toHaveLength(1));
    expect(decisions[0]).toMatchObject({
      decision: "reject",
      reason: "La photo du permis est illisible.",
    });
  });

  it("surfaces a server refusal rather than pretending it worked", async () => {
    renderDashboard({ decisionStatus: 409 });

    await userEvent.click(await screen.findByRole("tab", { name: /Utilisateurs/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Valider" }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Confirmer la validation" })
    );

    expect(await screen.findByText("Ces documents sont déjà validés.")).toBeInTheDocument();
  });

  it("locks the commission field for a plain admin", async () => {
    renderDashboard();

    await userEvent.click(await screen.findByRole("tab", { name: /Paramètres/ }));
    expect(await screen.findByLabelText(/Pourcentage prélevé/)).toBeDisabled();
    expect(
      screen.getByText("Seul un super-administrateur peut modifier la commission.")
    ).toBeInTheDocument();
  });

  it("opens the commission field for a superadmin", async () => {
    renderDashboard({ user: SUPERADMIN_USER });

    await userEvent.click(await screen.findByRole("tab", { name: /Paramètres/ }));
    const field = await screen.findByLabelText(/Pourcentage prélevé/);
    expect(field).toBeEnabled();
    expect(field).toHaveValue(12);
  });

  it("refuses a commission above the platform ceiling", async () => {
    renderDashboard({ user: SUPERADMIN_USER });

    await userEvent.click(await screen.findByRole("tab", { name: /Paramètres/ }));
    const field = await screen.findByLabelText(/Pourcentage prélevé/);
    await userEvent.clear(field);
    await userEvent.type(field, "95");

    expect(await screen.findByRole("alert")).toHaveTextContent("50 %");
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
  });

  it("shows an error state when the dashboard cannot load", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/api/auth/refresh")) {
          return json(200, { accessToken: "a", refreshToken: "r", user: ADMIN_USER });
        }
        if (url.endsWith("/api/auth/me")) return json(200, ADMIN_USER);
        return json(500, { message: "Service indisponible." });
      })
    );

    render(
      <ToastProvider>
        <AuthProvider>
          <AdminDashboard />
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("Service indisponible.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });
});
