import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  buildMonthGrid,
  diffSelection,
} from "../../src/features/fleet/AvailabilityCalendar";
import { FleetDashboard } from "../../src/features/fleet/FleetDashboard";
import { ToastProvider } from "../../src/shared/components/ui/Toast";
import { AuthProvider } from "../../src/shared/hooks/useAuth";
import type { OwnedCar } from "../../src/shared/api/cars";

describe("buildMonthGrid", () => {
  it("pads so the 1st lands under the right weekday (Monday-first)", () => {
    // 1 Aug 2026 is a Saturday → 5 leading blanks in a Monday-first grid.
    const cells = buildMonthGrid(2026, 7);
    expect(cells.slice(0, 5)).toEqual([null, null, null, null, null]);
    expect(cells[5]).toBe("2026-08-01");
  });

  it("emits every day of the month and nothing beyond it", () => {
    const days = buildMonthGrid(2026, 7).filter((d): d is string => d !== null);
    expect(days).toHaveLength(31);
    expect(days.at(-1)).toBe("2026-08-31");
  });

  it("handles a leap February", () => {
    const days = buildMonthGrid(2028, 1).filter(Boolean);
    expect(days).toHaveLength(29);
  });

  it("starts a month that begins on Monday with no padding", () => {
    // 1 June 2026 is a Monday.
    expect(buildMonthGrid(2026, 5)[0]).toBe("2026-06-01");
  });
});

describe("diffSelection", () => {
  it("reports nothing to do when the selection is unchanged", () => {
    expect(diffSelection(["2026-08-01"], new Set(["2026-08-01"]))).toEqual({
      block: [],
      unblock: [],
    });
  });

  it("reports only the days that were added", () => {
    expect(diffSelection(["2026-08-01"], new Set(["2026-08-01", "2026-08-02"]))).toEqual({
      block: ["2026-08-02"],
      unblock: [],
    });
  });

  it("reports only the days that were removed", () => {
    expect(diffSelection(["2026-08-01", "2026-08-02"], new Set(["2026-08-02"]))).toEqual({
      block: [],
      unblock: ["2026-08-01"],
    });
  });

  it("handles adds and removals in the same edit", () => {
    expect(diffSelection(["2026-08-01"], new Set(["2026-08-05"]))).toEqual({
      block: ["2026-08-05"],
      unblock: ["2026-08-01"],
    });
  });

  it("sorts both lists so requests are deterministic", () => {
    const { block } = diffSelection([], new Set(["2026-08-09", "2026-08-02"]));
    expect(block).toEqual(["2026-08-02", "2026-08-09"]);
  });
});

/* ------------------------------------------------------------- dashboard */

const AGENCY_USER = {
  id: "u1",
  email: "agence@khtaarcar.ma",
  name: "Atlas Cars",
  phone: "+212612345678",
  role: "agency",
  agencyId: "agency-1",
  agencyName: "Atlas Cars",
  verified: true,
  status: "verified",
  emailVerified: true,
  phoneVerified: true,
  createdAt: "2026-08-01T00:00:00Z",
  documents: { status: "verified" },
  capabilities: { canBrowse: true, canNegotiate: true, canBook: false, canListCars: true },
};

function makeCar(overrides: Partial<OwnedCar> & { id: string }): OwnedCar {
  return {
    make: "Dacia",
    model: "Duster",
    year: 2024,
    category: "SUV",
    transmission: "Manual",
    fuel: "Diesel",
    seats: 5,
    city: "Casablanca",
    agencyId: "agency-1",
    agencyName: "Atlas Cars",
    agencyVerified: true,
    basePrice: 400,
    minPrice: 320,
    imageUrl: "https://cdn.test/a.jpg",
    images: [],
    videos: [],
    features: [],
    rating: 0,
    reviewsCount: 0,
    mode: "RENT",
    status: "draft",
    blockedDates: [],
    deliveryAvailable: false,
    deliveryFee: 150,
    weekendSurchargePct: 10,
    weeklyDiscountPct: 10,
    monthlyDiscountPct: 25,
    bookingFlow: "instant",
    minRentalDays: 1,
    maxRentalDays: 90,
    cancellationRefundPct: 50,
    cancellationCutoffHours: 24,
    createdAt: "2026-08-01T00:00:00Z",
    documents: { status: "unuploaded" },
    ...overrides,
  } as OwnedCar;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init)
  );
  vi.stubGlobal("fetch", spy);
  return spy;
}

function renderDashboard(cars: OwnedCar[], extra?: (url: string, init?: RequestInit) => Response | null) {
  const spy = stubFetch((url, init) => {
    const custom = extra?.(url, init);
    if (custom) return custom;
    if (url.endsWith("/api/auth/refresh")) {
      return json(200, { accessToken: "a", refreshToken: "r", user: AGENCY_USER });
    }
    if (url.endsWith("/api/auth/me")) return json(200, AGENCY_USER);
    if (url.includes("/api/cars/agency/")) return json(200, cars);
    return json(404, { message: "unexpected" });
  });

  render(
    <ToastProvider>
      <AuthProvider>
        <FleetDashboard />
      </AuthProvider>
    </ToastProvider>
  );
  return spy;
}

describe("FleetDashboard", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows an empty state when the agency has no vehicles", async () => {
    renderDashboard([]);
    expect(await screen.findByText("Aucun véhicule pour l'instant")).toBeInTheDocument();
  });

  it("lists the fleet with its status badges", async () => {
    renderDashboard([
      makeCar({ id: "a", status: "published", documents: { status: "verified" } }),
      makeCar({ id: "b", model: "Sandero" }),
    ]);

    expect(await screen.findByText(/Dacia Duster/)).toBeInTheDocument();
    expect(screen.getByText(/Dacia Sandero/)).toBeInTheDocument();
    // "En ligne" is also a stat-tile label, so scope to the status badge.
    expect(screen.getByText("En ligne", { selector: "span" })).toBeInTheDocument();
    expect(screen.getByText("Brouillon", { selector: "span" })).toBeInTheDocument();
  });

  it("shows the negotiation floor to the owning agency", async () => {
    renderDashboard([makeCar({ id: "a" })]);
    expect(await screen.findByText(/plancher 320 MAD/)).toBeInTheDocument();
  });

  it("disables Publish until the vehicle's documents are verified", async () => {
    renderDashboard([makeCar({ id: "a", documents: { status: "pending" } })]);

    const publish = await screen.findByRole("button", { name: "Publier" });
    expect(publish).toBeDisabled();
  });

  it("enables Publish once documents are verified, and calls the API", async () => {
    const spy = renderDashboard(
      [makeCar({ id: "a", documents: { status: "verified" } })],
      (url, init) =>
        url.endsWith("/api/cars/a/status") && init?.method === "PATCH"
          ? json(200, makeCar({ id: "a", status: "published", documents: { status: "verified" } }))
          : null
    );

    const publish = await screen.findByRole("button", { name: "Publier" });
    expect(publish).toBeEnabled();
    await userEvent.click(publish);

    await waitFor(() =>
      expect(spy.mock.calls.some(([u]) => String(u).endsWith("/api/cars/a/status"))).toBe(true)
    );
    expect(await screen.findByText("Véhicule publié")).toBeInTheDocument();
  });

  it("warns when vehicles are waiting on documents", async () => {
    renderDashboard([
      makeCar({ id: "a", documents: { status: "pending" } }),
      makeCar({ id: "b", documents: { status: "verified" } }),
    ]);

    expect(await screen.findByText(/1 véhicule en attente de/)).toBeInTheDocument();
  });

  it("surfaces an admin's rejection reason on the card", async () => {
    renderDashboard([
      makeCar({
        id: "a",
        documents: { status: "rejected", rejectionReason: "Carte grise illisible" },
      }),
    ]);

    expect(await screen.findByText(/Carte grise illisible/)).toBeInTheDocument();
  });

  it("reports a failed load instead of showing an empty fleet", async () => {
    stubFetch((url) => {
      if (url.endsWith("/api/auth/refresh")) {
        return json(200, { accessToken: "a", refreshToken: "r", user: AGENCY_USER });
      }
      if (url.endsWith("/api/auth/me")) return json(200, AGENCY_USER);
      if (url.includes("/api/cars/agency/")) return json(500, { message: "Panne du serveur." });
      return json(404, { message: "unexpected" });
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <FleetDashboard />
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Panne du serveur.");
  });

  it("keeps a renter out of the fleet screen entirely", async () => {
    const renter = { ...AGENCY_USER, role: "renter", agencyId: undefined };
    stubFetch((url) => {
      if (url.endsWith("/api/auth/refresh")) {
        return json(200, { accessToken: "a", refreshToken: "r", user: renter });
      }
      if (url.endsWith("/api/auth/me")) return json(200, renter);
      return json(404, { message: "unexpected" });
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <FleetDashboard />
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("Réservé aux agences")).toBeInTheDocument();
  });

  it("summarises the fleet in the stat tiles", async () => {
    renderDashboard([
      makeCar({ id: "a", status: "published", basePrice: 400, documents: { status: "verified" } }),
      makeCar({ id: "b", status: "published", basePrice: 600, documents: { status: "verified" } }),
      makeCar({ id: "c" }),
    ]);

    // The tiles render immediately with zeroes; wait for the fleet itself to
    // arrive before asserting, or we'd be reading the pre-load state. All
    // three fixtures are Dusters, so match on the count rather than one node.
    await waitFor(() => expect(screen.getAllByText(/Dacia Duster/)).toHaveLength(3));

    // Each tile renders its label followed immediately by its value.
    const publishedLabel = screen.getByText("En ligne", { selector: "p" });
    expect(publishedLabel.nextElementSibling).toHaveTextContent("2");

    const totalLabel = screen.getByText("Véhicules", { selector: "p" });
    expect(totalLabel.nextElementSibling).toHaveTextContent("3");

    // Only published listings count toward the average: (400 + 600) / 2.
    expect(screen.getByText("500 MAD")).toBeInTheDocument();
  });
});
