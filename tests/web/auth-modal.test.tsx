import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthModal } from "../../src/features/auth/AuthModal";
import { AuthProvider } from "../../src/shared/hooks/useAuth";
import { ToastProvider } from "../../src/shared/components/ui/Toast";
import { flattenApiDetails } from "../../src/features/auth/useApiErrors";

/**
 * The auth flow is wired to a stubbed `fetch` rather than a mocked module,
 * so these exercise the real API client, the real token handling and the
 * real error-to-field mapping — everything except the network itself.
 */
function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const spy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init)
  );
  vi.stubGlobal("fetch", spy);
  return spy;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const USER = {
  id: "u1",
  email: "yasmine@khtaarcar.ma",
  name: "Yasmine Bennani",
  phone: "+212612345678",
  role: "renter",
  verified: false,
  status: "pending",
  emailVerified: false,
  phoneVerified: false,
  createdAt: "2026-08-04T00:00:00Z",
  documents: { status: "unuploaded" },
  capabilities: { canBrowse: true, canNegotiate: false, canBook: false, canListCars: false },
};

function renderModal() {
  return render(
    <ToastProvider>
      <AuthProvider>
        <AuthModal open onClose={() => {}} />
      </AuthProvider>
    </ToastProvider>
  );
}

describe("flattenApiDetails", () => {
  it("maps the server's per-field arrays onto single messages", () => {
    expect(flattenApiDetails({ email: ["Adresse e-mail invalide."] })).toEqual({
      email: "Adresse e-mail invalide.",
    });
  });

  it("survives a details payload that is not an object", () => {
    expect(flattenApiDetails("oops")).toEqual({});
  });
});

describe("AuthModal", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens on the login tab", async () => {
    stubFetch(() => json(401, { message: "no session" }));
    renderModal();

    expect(await screen.findByRole("tab", { name: "Se connecter" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.getByLabelText("Adresse e-mail")).toBeInTheDocument();
  });

  it("keeps the submit button disabled until the login form is plausible", async () => {
    stubFetch(() => json(401, { message: "no session" }));
    renderModal();

    const submit = await screen.findByRole("button", { name: "Se connecter" });
    expect(submit).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Adresse e-mail"), "yasmine@khtaarcar.ma");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "Passw0rd!");
    expect(submit).toBeEnabled();
  });

  it("logs in and reports success", async () => {
    const fetchSpy = stubFetch((url) => {
      if (url.endsWith("/api/auth/refresh")) return json(401, { message: "no session" });
      if (url.endsWith("/api/auth/login")) {
        return json(200, { accessToken: "a", refreshToken: "r", user: USER });
      }
      if (url.endsWith("/api/auth/me")) return json(200, USER);
      return json(404, { message: "unexpected" });
    });

    renderModal();
    await userEvent.type(await screen.findByLabelText("Adresse e-mail"), "yasmine@khtaarcar.ma");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "Passw0rd!");
    await userEvent.click(screen.getByRole("button", { name: "Se connecter" }));

    expect(await screen.findByText("Bienvenue !")).toBeInTheDocument();
    // /me is fetched after login: only it carries the capability set.
    await waitFor(() =>
      expect(fetchSpy.mock.calls.some(([u]) => String(u).endsWith("/api/auth/me"))).toBe(true)
    );
  });

  it("shows the server's message when credentials are rejected", async () => {
    stubFetch((url) => {
      if (url.endsWith("/api/auth/login")) {
        return json(401, { message: "E-mail ou mot de passe incorrect." });
      }
      return json(401, { message: "no session" });
    });

    renderModal();
    await userEvent.type(await screen.findByLabelText("Adresse e-mail"), "yasmine@khtaarcar.ma");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "Wrong123!");
    await userEvent.click(screen.getByRole("button", { name: "Se connecter" }));

    expect(await screen.findByText("E-mail ou mot de passe incorrect.")).toBeInTheDocument();
  });

  it("walks the three-step signup: role, details, code", async () => {
    stubFetch((url) => {
      if (url.endsWith("/api/auth/register")) {
        return json(201, { accessToken: "a", refreshToken: "r", user: USER });
      }
      if (url.endsWith("/api/auth/me")) return json(200, USER);
      return json(401, { message: "no session" });
    });

    renderModal();
    await userEvent.click(await screen.findByRole("tab", { name: "S'inscrire" }));

    // Step 1 — role.
    expect(screen.getByRole("button", { name: /Je loue un véhicule/ })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));

    // Step 2 — details.
    await userEvent.type(screen.getByLabelText("Nom complet"), "Yasmine Bennani");
    await userEvent.type(screen.getByLabelText("Adresse e-mail"), "yasmine@khtaarcar.ma");
    await userEvent.type(screen.getByLabelText("Téléphone"), "0612345678");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "Passw0rd!");
    await userEvent.click(screen.getByRole("button", { name: "Créer mon compte" }));

    // Step 3 — the code.
    expect(await screen.findByLabelText("Code de vérification")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Vérifier" })).toBeDisabled();
  });

  it("asks an agency signup for its company details", async () => {
    stubFetch(() => json(401, { message: "no session" }));
    renderModal();

    await userEvent.click(await screen.findByRole("tab", { name: "S'inscrire" }));
    await userEvent.click(screen.getByRole("button", { name: /société de location/ }));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));

    expect(screen.getByLabelText("Nom de l'agence")).toBeInTheDocument();
    expect(screen.getByLabelText("Ville")).toBeInTheDocument();
  });

  it("does not ask a renter signup for company details", async () => {
    stubFetch(() => json(401, { message: "no session" }));
    renderModal();

    await userEvent.click(await screen.findByRole("tab", { name: "S'inscrire" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));

    expect(screen.queryByLabelText("Nom de l'agence")).not.toBeInTheDocument();
  });

  it("blocks signup until the password meets policy", async () => {
    stubFetch(() => json(401, { message: "no session" }));
    renderModal();

    await userEvent.click(await screen.findByRole("tab", { name: "S'inscrire" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await userEvent.type(screen.getByLabelText("Nom complet"), "Yasmine Bennani");
    await userEvent.type(screen.getByLabelText("Adresse e-mail"), "yasmine@khtaarcar.ma");
    await userEvent.type(screen.getByLabelText("Téléphone"), "0612345678");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "weak");
    // Local rules surface on blur, not on every keystroke.
    await userEvent.tab();

    expect(screen.getByRole("button", { name: "Créer mon compte" })).toBeDisabled();
    expect(screen.getByText("Au moins 8 caractères.")).toBeInTheDocument();
  });

  it("rejects a non-Moroccan phone number before hitting the network", async () => {
    const fetchSpy = stubFetch(() => json(401, { message: "no session" }));
    renderModal();

    await userEvent.click(await screen.findByRole("tab", { name: "S'inscrire" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await userEvent.type(screen.getByLabelText("Nom complet"), "Yasmine Bennani");
    await userEvent.type(screen.getByLabelText("Adresse e-mail"), "yasmine@khtaarcar.ma");
    await userEvent.type(screen.getByLabelText("Téléphone"), "+33612345678");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "Passw0rd!");

    expect(screen.getByRole("button", { name: "Créer mon compte" })).toBeDisabled();
    expect(fetchSpy.mock.calls.some(([u]) => String(u).endsWith("/api/auth/register"))).toBe(false);
  });

  it("pins server-side validation errors onto their fields", async () => {
    stubFetch((url) => {
      if (url.endsWith("/api/auth/register")) {
        return json(422, {
          message: "Certains champs sont invalides.",
          details: { email: ["Cet e-mail est déjà utilisé."] },
        });
      }
      return json(401, { message: "no session" });
    });

    renderModal();
    await userEvent.click(await screen.findByRole("tab", { name: "S'inscrire" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await userEvent.type(screen.getByLabelText("Nom complet"), "Yasmine Bennani");
    await userEvent.type(screen.getByLabelText("Adresse e-mail"), "yasmine@khtaarcar.ma");
    await userEvent.type(screen.getByLabelText("Téléphone"), "0612345678");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "Passw0rd!");
    await userEvent.click(screen.getByRole("button", { name: "Créer mon compte" }));

    expect(await screen.findByText("Cet e-mail est déjà utilisé.")).toBeInTheDocument();
  });

  it("only accepts a 6-digit code in the verification step", async () => {
    stubFetch((url) => {
      if (url.endsWith("/api/auth/register")) {
        return json(201, { accessToken: "a", refreshToken: "r", user: USER });
      }
      if (url.endsWith("/api/auth/me")) return json(200, USER);
      return json(401, { message: "no session" });
    });

    renderModal();
    await userEvent.click(await screen.findByRole("tab", { name: "S'inscrire" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuer" }));
    await userEvent.type(screen.getByLabelText("Nom complet"), "Yasmine Bennani");
    await userEvent.type(screen.getByLabelText("Adresse e-mail"), "yasmine@khtaarcar.ma");
    await userEvent.type(screen.getByLabelText("Téléphone"), "0612345678");
    await userEvent.type(screen.getByLabelText("Mot de passe"), "Passw0rd!");
    await userEvent.click(screen.getByRole("button", { name: "Créer mon compte" }));

    const codeInput = await screen.findByLabelText("Code de vérification");
    // Letters are stripped as the user types, digits are capped at six.
    await userEvent.type(codeInput, "12ab3456789");
    expect(codeInput).toHaveValue("123456");
    expect(screen.getByRole("button", { name: "Vérifier" })).toBeEnabled();
  });
});
