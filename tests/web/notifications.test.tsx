import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NotificationsPanel } from "../../src/features/notifications/NotificationsPanel";
import { NotificationPreferences } from "../../src/features/notifications/NotificationPreferences";
import { ToastProvider } from "../../src/shared/components/ui/Toast";

const NOTIFICATIONS = [
  {
    id: "n1",
    title: "Réservation confirmée",
    message: "Votre Dacia Duster est réservée.",
    type: "booking",
    read: false,
    link: "/bookings/b1",
    channels: ["in_app", "email"],
    createdAt: "2026-08-10T10:00:00Z",
  },
  {
    id: "n2",
    title: "Nouveau message",
    message: "Atlas Cars vous a répondu.",
    type: "message",
    read: true,
    channels: ["in_app"],
    createdAt: "2026-08-09T10:00:00Z",
  },
];

const PREFERENCES = [
  { type: "booking", inApp: true, email: true, sms: false, push: true, isDefault: true },
  { type: "payment", inApp: true, email: true, sms: true, push: true, isDefault: true },
];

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

describe("NotificationsPanel", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  function renderPanel(
    onOpen?: (link: string) => void,
    handler?: (url: string, init?: RequestInit) => Response | null
  ) {
    const spy = stubFetch((url, init) => {
      const custom = handler?.(url, init);
      if (custom) return custom;
      if (url.includes("/api/notifications/read-all")) return json(200, { updated: 1 });
      if (/\/api\/notifications\/n\d+\/read$/.test(url)) return json(200, { ...NOTIFICATIONS[0], read: true });
      if (url.includes("/api/notifications")) {
        return json(200, {
          items: NOTIFICATIONS,
          page: 1,
          pageSize: 50,
          total: 2,
          totalPages: 1,
          unread: 1,
        });
      }
      return json(404, { message: "unexpected" });
    });

    render(
      <ToastProvider>
        <NotificationsPanel onOpen={onOpen} />
      </ToastProvider>
    );
    return spy;
  }

  it("lists notifications with their unread count", async () => {
    renderPanel();

    expect(await screen.findByText("Réservation confirmée")).toBeInTheDocument();
    expect(screen.getByText("Nouveau message")).toBeInTheDocument();
    expect(screen.getByText("1 non lue(s)")).toBeInTheDocument();
  });

  it("drops the badge immediately on tap, before the request lands", async () => {
    // The mark-read call never settles during the assertion, so anything the
    // UI shows must have come from the optimistic update alone.
    const pending = new Promise<Response>(() => {});
    renderPanel(undefined, (url) =>
      /\/read$/.test(url) ? (pending as unknown as Response) : null
    );

    await userEvent.click(await screen.findByText("Réservation confirmée"));

    await waitFor(() => expect(screen.queryByText("1 non lue(s)")).not.toBeInTheDocument());
  });

  it("follows the notification's link when one is set", async () => {
    const onOpen = vi.fn();
    renderPanel(onOpen);

    await userEvent.click(await screen.findByText("Réservation confirmée"));
    expect(onOpen).toHaveBeenCalledWith("/bookings/b1");
  });

  it("marks everything read", async () => {
    const spy = renderPanel();

    await userEvent.click(await screen.findByRole("button", { name: /Tout marquer comme lu/ }));

    await waitFor(() =>
      expect(spy.mock.calls.some(([u]) => String(u).includes("read-all"))).toBe(true)
    );
    expect(screen.queryByText("1 non lue(s)")).not.toBeInTheDocument();
  });

  it("hides the mark-all control when nothing is unread", async () => {
    stubFetch((url) => {
      if (url.includes("/api/notifications")) {
        return json(200, {
          items: [NOTIFICATIONS[1]],
          page: 1,
          pageSize: 50,
          total: 1,
          totalPages: 1,
          unread: 0,
        });
      }
      return json(404, { message: "unexpected" });
    });

    render(
      <ToastProvider>
        <NotificationsPanel />
      </ToastProvider>
    );

    await screen.findByText("Nouveau message");
    expect(screen.queryByRole("button", { name: /Tout marquer comme lu/ })).not.toBeInTheDocument();
  });

  it("filters by unread", async () => {
    const spy = renderPanel();
    await screen.findByText("Réservation confirmée");

    await userEvent.click(screen.getByRole("button", { name: "Non lues" }));

    await waitFor(() =>
      expect(spy.mock.calls.some(([u]) => String(u).includes("unreadOnly=true"))).toBe(true)
    );
  });

  it("removes a notification optimistically and restores it on failure", async () => {
    renderPanel(undefined, (url, init) =>
      init?.method === "DELETE" && url.includes("/api/notifications/n1")
        ? json(500, { message: "Panne" })
        : null
    );

    await screen.findByText("Réservation confirmée");
    await userEvent.click(screen.getAllByRole("button", { name: "Supprimer la notification" })[0]!);

    // Put back once the delete fails.
    expect(await screen.findByText("Réservation confirmée")).toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    stubFetch((url) =>
      url.includes("/api/notifications")
        ? json(200, { items: [], page: 1, pageSize: 50, total: 0, totalPages: 1, unread: 0 })
        : json(404, { message: "unexpected" })
    );

    render(
      <ToastProvider>
        <NotificationsPanel />
      </ToastProvider>
    );

    expect(await screen.findByText("Aucune notification")).toBeInTheDocument();
  });
});

describe("NotificationPreferences", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  function renderPrefs(handler?: (url: string, init?: RequestInit) => Response | null) {
    const spy = stubFetch((url, init) => {
      const custom = handler?.(url, init);
      if (custom) return custom;
      if (init?.method === "PATCH") return json(200, { ...PREFERENCES[0], email: false });
      if (url.includes("/api/notifications/preferences")) return json(200, PREFERENCES);
      return json(404, { message: "unexpected" });
    });

    render(
      <ToastProvider>
        <NotificationPreferences />
      </ToastProvider>
    );
    return spy;
  }

  it("renders a row per type and a column per channel", async () => {
    renderPrefs();

    expect(await screen.findByText("Réservations")).toBeInTheDocument();
    expect(screen.getByText("Paiements")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "SMS" })).toBeInTheDocument();
  });

  it("locks the in-app channel rather than pretending it can be switched off", async () => {
    renderPrefs();

    const inApp = await screen.findByRole("checkbox", { name: "Réservations — Dans l'app" });
    expect(inApp).toBeDisabled();
    expect(inApp).toBeChecked();
  });

  it("saves a toggled channel", async () => {
    const spy = renderPrefs();

    const email = await screen.findByRole("checkbox", { name: "Réservations — E-mail" });
    await userEvent.click(email);

    await waitFor(() =>
      expect(spy.mock.calls.some(([u, i]) => (i as RequestInit)?.method === "PATCH" && String(u).includes("booking"))).toBe(true)
    );
    expect(email).not.toBeChecked();
  });

  it("rolls the toggle back when saving fails", async () => {
    renderPrefs((_url, init) => (init?.method === "PATCH" ? json(500, { message: "Panne" }) : null));

    const sms = await screen.findByRole("checkbox", { name: "Paiements — SMS" });
    expect(sms).toBeChecked();

    await userEvent.click(sms);

    await waitFor(() => expect(sms).toBeChecked());
  });
});
