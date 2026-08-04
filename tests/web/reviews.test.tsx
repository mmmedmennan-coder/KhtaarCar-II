import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  ReviewsSection,
  StarRating,
  WriteReviewCard,
} from "../../src/features/reviews/ReviewsSection";
import { histogramBars } from "../../src/shared/api/reviews";
import { ToastProvider } from "../../src/shared/components/ui/Toast";
import { AuthProvider } from "../../src/shared/hooks/useAuth";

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

const REVIEW = {
  id: "r1",
  bookingId: "b1",
  direction: "renter_to_agency",
  carId: "car-1",
  agencyId: "agency-1",
  authorId: "u9",
  authorName: "Yasmine Bennani",
  rating: 4,
  text: "Voiture propre et agence réactive.",
  createdAt: "2026-08-05T10:00:00Z",
};

const LIST = {
  items: [REVIEW],
  page: 1,
  pageSize: 20,
  total: 1,
  totalPages: 1,
  summary: { average: 4, count: 1, histogram: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 0 } },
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

describe("histogramBars", () => {
  it("scales the busiest bucket to full width", () => {
    const bars = histogramBars({
      average: 4,
      count: 6,
      histogram: { 1: 1, 2: 0, 3: 0, 4: 2, 5: 3 },
    });
    expect(bars[0]).toEqual({ stars: 5, count: 3, pct: 100 });
    expect(bars.find((b) => b.stars === 4)!.pct).toBe(67);
  });
});

describe("StarRating", () => {
  it("renders as an image with an accessible label when read-only", () => {
    render(<StarRating value={4} />);
    expect(screen.getByRole("img", { name: "Note : 4 sur 5" })).toBeInTheDocument();
  });

  it("becomes a radio group when interactive", async () => {
    const onChange = vi.fn();
    render(<StarRating value={0} onChange={onChange} />);

    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "4 étoiles" }));
    expect(onChange).toHaveBeenCalledWith(4);
  });
});

describe("ReviewsSection", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  function renderSection(
    user: unknown = AGENCY_USER,
    handler?: (url: string, init?: RequestInit) => Response | null
  ) {
    const spy = stubFetch((url, init) => {
      const custom = handler?.(url, init);
      if (custom) return custom;
      if (url.endsWith("/api/auth/refresh")) {
        return json(200, { accessToken: "a", refreshToken: "r", user });
      }
      if (url.endsWith("/api/auth/me")) return json(200, user);
      if (url.includes("/api/reviews")) return json(200, LIST);
      return json(404, { message: "unexpected" });
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <ReviewsSection filters={{ carId: "car-1" }} />
        </AuthProvider>
      </ToastProvider>
    );
    return spy;
  }

  it("shows the average, the count and the review itself", async () => {
    renderSection();

    expect(await screen.findByText("4.0")).toBeInTheDocument();
    expect(screen.getByText("1 avis")).toBeInTheDocument();
    expect(screen.getByText("Voiture propre et agence réactive.")).toBeInTheDocument();
  });

  it("offers no way to edit or delete a review", async () => {
    renderSection();
    await screen.findByText("Voiture propre et agence réactive.");

    expect(screen.queryByRole("button", { name: /modifier/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /supprimer/i })).not.toBeInTheDocument();
  });

  it("lets the owning agency reply once", async () => {
    const spy = renderSection(AGENCY_USER, (url, init) =>
      url.endsWith("/api/reviews/r1/reply") && init?.method === "POST"
        ? json(200, { ...REVIEW, reply: "Merci beaucoup !", repliedAt: "2026-08-06T09:00:00Z" })
        : null
    );

    await userEvent.click(await screen.findByRole("button", { name: "Répondre" }));
    await userEvent.type(screen.getByLabelText("Votre réponse"), "Merci beaucoup !");
    await userEvent.click(screen.getByRole("button", { name: "Publier" }));

    expect(await screen.findByText("Réponse de l'agence")).toBeInTheDocument();
    await waitFor(() =>
      expect(spy.mock.calls.some(([u]) => String(u).endsWith("/api/reviews/r1/reply"))).toBe(true)
    );
    // The reply control is gone once a reply exists.
    expect(screen.queryByRole("button", { name: "Répondre" })).not.toBeInTheDocument();
  });

  it("does not offer a reply control to a renter", async () => {
    renderSection({ ...AGENCY_USER, role: "renter", agencyId: undefined });
    await screen.findByText("Voiture propre et agence réactive.");

    expect(screen.queryByRole("button", { name: "Répondre" })).not.toBeInTheDocument();
  });

  it("does not offer a reply control to a different agency", async () => {
    renderSection({ ...AGENCY_USER, agencyId: "agency-999" });
    await screen.findByText("Voiture propre et agence réactive.");

    expect(screen.queryByRole("button", { name: "Répondre" })).not.toBeInTheDocument();
  });

  it("shows an empty state when there are no reviews", async () => {
    stubFetch((url) => {
      if (url.endsWith("/api/auth/refresh")) {
        return json(200, { accessToken: "a", refreshToken: "r", user: AGENCY_USER });
      }
      if (url.endsWith("/api/auth/me")) return json(200, AGENCY_USER);
      if (url.includes("/api/reviews")) {
        return json(200, {
          ...LIST,
          items: [],
          total: 0,
          summary: { average: 0, count: 0, histogram: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } },
        });
      }
      return json(404, { message: "unexpected" });
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <ReviewsSection filters={{ carId: "car-1" }} />
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByText("Aucun avis pour l'instant")).toBeInTheDocument();
  });

  it("reports a load failure", async () => {
    stubFetch((url) => {
      if (url.endsWith("/api/auth/refresh")) return json(401, { message: "none" });
      if (url.includes("/api/reviews")) return json(500, { message: "Panne du serveur." });
      return json(404, { message: "unexpected" });
    });

    render(
      <ToastProvider>
        <AuthProvider>
          <ReviewsSection filters={{ carId: "car-1" }} />
        </AuthProvider>
      </ToastProvider>
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Panne du serveur.");
  });
});

describe("WriteReviewCard", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps publication disabled until a rating and enough text are given", async () => {
    stubFetch(() => json(201, REVIEW));
    render(
      <ToastProvider>
        <WriteReviewCard bookingId="b1" carLabel="Dacia Duster" />
      </ToastProvider>
    );

    const submit = screen.getByRole("button", { name: "Publier mon avis" });
    expect(submit).toBeDisabled();

    await userEvent.click(screen.getByRole("radio", { name: "5 étoiles" }));
    expect(submit).toBeDisabled(); // still no text

    await userEvent.type(screen.getByLabelText("Votre avis"), "Excellente expérience.");
    expect(submit).toBeEnabled();
  });

  it("warns that a published review is permanent", () => {
    stubFetch(() => json(201, REVIEW));
    render(
      <ToastProvider>
        <WriteReviewCard bookingId="b1" carLabel="Dacia Duster" />
      </ToastProvider>
    );

    expect(screen.getByText(/ne peut pas être modifié ni supprimé/)).toBeInTheDocument();
  });

  it("posts the review against the booking, not the car", async () => {
    const spy = stubFetch(() => json(201, REVIEW));
    const onSubmitted = vi.fn();

    render(
      <ToastProvider>
        <WriteReviewCard bookingId="b1" carLabel="Dacia Duster" onSubmitted={onSubmitted} />
      </ToastProvider>
    );

    await userEvent.click(screen.getByRole("radio", { name: "5 étoiles" }));
    await userEvent.type(screen.getByLabelText("Votre avis"), "Excellente expérience.");
    await userEvent.click(screen.getByRole("button", { name: "Publier mon avis" }));

    await waitFor(() => expect(onSubmitted).toHaveBeenCalled());
    const body = JSON.parse((spy.mock.calls[0]![1] as RequestInit).body as string);
    expect(body.bookingId).toBe("b1");
    expect(body).not.toHaveProperty("carId");
  });
});
