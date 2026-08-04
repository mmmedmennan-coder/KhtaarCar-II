import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Button } from "../../src/shared/components/ui/Button";
import { ErrorBoundary } from "../../src/shared/components/ErrorBoundary";
import { ToastProvider, useToast } from "../../src/shared/components/ui/Toast";
import { cn } from "../../src/shared/lib/cn";

describe("cn", () => {
  it("joins truthy class names and drops the rest", () => {
    expect(cn("a", false, undefined, "b", null, 0 as unknown as string)).toBe("a b");
  });

  it("expands a conditional object", () => {
    expect(cn("base", { active: true, hidden: false, disabled: undefined })).toBe("base active");
  });

  it("returns an empty string when nothing applies", () => {
    expect(cn(false, undefined, null)).toBe("");
  });
});

describe("Button", () => {
  it("renders its label and fires onClick", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Réserver</Button>);

    await userEvent.click(screen.getByRole("button", { name: "Réserver" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("is disabled and inert while loading", async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Réserver
      </Button>
    );

    const button = screen.getByRole("button");
    expect(button).toBeDisabled();
    await userEvent.click(button, { pointerEventsCheck: 0 });
    expect(onClick).not.toHaveBeenCalled();
  });

  it("honours an explicit disabled prop", () => {
    render(<Button disabled>Réserver</Button>);
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("passes through native button attributes", () => {
    render(<Button type="submit" aria-label="Valider" />);
    expect(screen.getByRole("button", { name: "Valider" })).toHaveAttribute("type", "submit");
  });
});

describe("ErrorBoundary", () => {
  function Boom(): never {
    throw new Error("render exploded");
  }

  it("renders children when nothing throws", () => {
    render(
      <ErrorBoundary>
        <p>Contenu</p>
      </ErrorBoundary>
    );
    expect(screen.getByText("Contenu")).toBeInTheDocument();
  });

  it("shows a recovery screen instead of a blank page when a child throws", () => {
    // React logs the caught error; silence it so the run stays readable.
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>
    );

    expect(screen.getByText(/mal passé/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Recharger/i })).toBeInTheDocument();
    spy.mockRestore();
  });
});

describe("ToastProvider", () => {
  function Trigger() {
    const { toast } = useToast();
    return (
      <button onClick={() => toast({ title: "Réservation confirmée", variant: "success" })}>
        déclencher
      </button>
    );
  }

  it("exposes a live region for screen readers", () => {
    render(
      <ToastProvider>
        <span>enfant</span>
      </ToastProvider>
    );
    expect(screen.getByRole("region", { name: "Notifications" })).toBeInTheDocument();
  });

  it("renders a toast when one is raised", async () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    );

    await userEvent.click(screen.getByRole("button", { name: "déclencher" }));
    expect(await screen.findByText("Réservation confirmée")).toBeInTheDocument();
  });

  it("throws a clear error when useToast is used outside the provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Trigger />)).toThrow(/ToastProvider/);
    spy.mockRestore();
  });
});
