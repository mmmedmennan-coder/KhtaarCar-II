import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CheckoutModal } from "../../src/features/booking/CheckoutModal";
import { ToastProvider } from "../../src/shared/components/ui/Toast";
import type { Car } from "../../src/shared/api/cars";

const CAR = {
  id: "car-1",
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
  imageUrl: "https://cdn.test/a.jpg",
  images: [],
  videos: [],
  features: [],
  rating: 4.5,
  reviewsCount: 3,
  mode: "RENT",
  status: "published",
  blockedDates: [],
  deliveryAvailable: true,
  deliveryFee: 150,
  weekendSurchargePct: 10,
  weeklyDiscountPct: 10,
  monthlyDiscountPct: 25,
  bookingFlow: "instant",
  minRentalDays: 1,
  maxRentalDays: 30,
  cancellationRefundPct: 50,
  cancellationCutoffHours: 24,
  createdAt: "2026-08-01T00:00:00Z",
} as unknown as Car;

const QUOTE = {
  days: 3,
  pricePerDay: 400,
  baseSubtotal: 1200,
  weekendSurchargeTotal: 0,
  weekendDays: 0,
  longTermDiscount: 0,
  discountTier: "none",
  deliveryFee: 0,
  taxes: 240,
  totalPrice: 1440,
};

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

/** A future date, so the "no past dates" rule never makes tests time-bombs. */
function future(days: number): string {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function renderCheckout(handler?: (url: string, init?: RequestInit) => Response | null) {
  const spy = stubFetch((url, init) => {
    const custom = handler?.(url, init);
    if (custom) return custom;
    if (url.endsWith("/api/pricing/calculate")) return json(200, QUOTE);
    return json(404, { message: "unexpected" });
  });

  render(
    <ToastProvider>
      <CheckoutModal car={CAR} open onClose={() => {}} />
    </ToastProvider>
  );
  return spy;
}

/** Fills the dates step and advances to the given step. */
async function advanceTo(step: "options" | "payment" | "review") {
  await userEvent.type(screen.getByLabelText("Date de départ"), future(10));
  await userEvent.type(screen.getByLabelText("Date de retour"), future(13));
  await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
  if (step === "options") return;

  await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
  if (step === "payment") return;

  await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
}

describe("CheckoutModal", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens on the dates step", () => {
    renderCheckout();
    expect(screen.getByLabelText("Date de départ")).toBeInTheDocument();
    expect(screen.getByLabelText("Date de retour")).toBeInTheDocument();
  });

  it("blocks progress past dates that are inverted", async () => {
    renderCheckout();
    await userEvent.type(screen.getByLabelText("Date de départ"), future(13));
    await userEvent.type(screen.getByLabelText("Date de retour"), future(10));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));

    expect(await screen.findByText(/postérieure à la date de départ/)).toBeInTheDocument();
    // Still on the dates step.
    expect(screen.getByLabelText("Date de départ")).toBeInTheDocument();
  });

  it("refuses a rental shorter than the vehicle's minimum", async () => {
    render(
      <ToastProvider>
        <CheckoutModal car={{ ...CAR, minRentalDays: 3 } as Car} open onClose={() => {}} />
      </ToastProvider>
    );
    stubFetch(() => json(200, QUOTE));

    await userEvent.type(screen.getByLabelText("Date de départ"), future(10));
    await userEvent.type(screen.getByLabelText("Date de retour"), future(11));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));

    // The hint text also mentions the minimum, so match the field error.
    expect(await screen.findByRole("alert")).toHaveTextContent(/durée minimale/i);
  });

  it("asks for an address once delivery is chosen", async () => {
    renderCheckout();
    await advanceTo("options");

    await userEvent.click(screen.getByRole("checkbox", { name: /Livraison/ }));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));

    expect(await screen.findByText(/adresse de livraison complète/i)).toBeInTheDocument();
  });

  it("hides delivery entirely for a vehicle that doesn't offer it", async () => {
    render(
      <ToastProvider>
        <CheckoutModal car={{ ...CAR, deliveryAvailable: false } as Car} open onClose={() => {}} />
      </ToastProvider>
    );
    stubFetch(() => json(200, QUOTE));

    await advanceTo("options");
    expect(screen.queryByRole("checkbox", { name: /Livraison/ })).not.toBeInTheDocument();
    expect(screen.getByText(/uniquement à l'agence/)).toBeInTheDocument();
  });

  it("shows the server's price breakdown on the review step", async () => {
    renderCheckout();
    await advanceTo("review");

    expect(await screen.findByText("Total")).toBeInTheDocument();
    expect(screen.getByText("1 440 MAD")).toBeInTheDocument();
    expect(screen.getByText("TVA (20 %)")).toBeInTheDocument();
  });

  it("spells out the cancellation policy before the confirm button", async () => {
    renderCheckout();
    await advanceTo("review");

    expect(await screen.findByText(/Annulation gratuite jusqu'à 7 jours/)).toBeInTheDocument();
    expect(screen.getByText(/50 % remboursés/)).toBeInTheDocument();
  });

  it("keeps confirmation disabled until the policy is accepted", async () => {
    renderCheckout();
    await advanceTo("review");

    const confirm = await screen.findByRole("button", { name: "Confirmer la réservation" });
    expect(confirm).toBeDisabled();

    await userEvent.click(screen.getByRole("checkbox", { name: /conditions d'annulation/ }));
    expect(confirm).toBeEnabled();
  });

  it("creates the booking without ever sending a price", async () => {
    const spy = renderCheckout((url, init) =>
      url.endsWith("/api/bookings") && init?.method === "POST"
        ? json(201, {
            id: "b1",
            carMake: "Dacia",
            carModel: "Duster",
            startDate: future(10),
            endDate: future(13),
            totalPrice: 1440,
            status: "paid_reserved",
          })
        : null
    );

    await advanceTo("review");
    await userEvent.click(await screen.findByRole("checkbox", { name: /conditions d'annulation/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmer la réservation" }));

    expect(await screen.findByText("C'est réservé !")).toBeInTheDocument();

    const call = spy.mock.calls.find(([u]) => String(u).endsWith("/api/bookings"));
    const body = JSON.parse((call![1] as RequestInit).body as string);
    expect(body).not.toHaveProperty("pricePerDay");
    expect(body).not.toHaveProperty("totalPrice");
    expect(body.carId).toBe("car-1");
  });

  it("tells the renter when the agency still has to approve", async () => {
    renderCheckout((url, init) =>
      url.endsWith("/api/bookings") && init?.method === "POST"
        ? json(201, {
            id: "b1",
            carMake: "Dacia",
            carModel: "Duster",
            startDate: future(10),
            endDate: future(13),
            totalPrice: 1440,
            status: "pending",
          })
        : null
    );

    await advanceTo("review");
    await userEvent.click(await screen.findByRole("checkbox", { name: /conditions d'annulation/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmer la réservation" }));

    // Rendered twice: as the confirmation heading and as a toast title.
    expect((await screen.findAllByText("Demande envoyée")).length).toBeGreaterThan(0);
    expect(screen.getByText(/L'agence doit valider votre demande/)).toBeInTheDocument();
  });

  it("sends the user back to the dates step when the window is taken mid-checkout", async () => {
    renderCheckout((url, init) =>
      url.endsWith("/api/bookings") && init?.method === "POST"
        ? json(409, { message: "Ces dates ne sont plus disponibles : 2026-08-11." })
        : null
    );

    await advanceTo("review");
    await userEvent.click(await screen.findByRole("checkbox", { name: /conditions d'annulation/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirmer la réservation" }));

    await waitFor(() => expect(screen.getByLabelText("Date de départ")).toBeInTheDocument());
    expect(screen.getByRole("alert")).toHaveTextContent(/plus disponibles/);
  });

  it("still lets the user proceed when the quote request fails", async () => {
    renderCheckout((url) =>
      url.endsWith("/api/pricing/calculate") ? json(500, { message: "Panne" }) : null
    );

    await advanceTo("review");
    expect(
      await screen.findByText(/montant définitif sera confirmé par le serveur/)
    ).toBeInTheDocument();
  });

  it("renders nothing when no car is selected", () => {
    const { container } = render(
      <ToastProvider>
        <CheckoutModal car={null} open onClose={() => {}} />
      </ToastProvider>
    );
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });
});
