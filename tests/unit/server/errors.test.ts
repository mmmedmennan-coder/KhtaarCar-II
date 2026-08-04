import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import {
  ConflictError,
  ForbiddenError,
  HttpError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "../../../server/src/lib/errors";
import { asyncHandler } from "../../../server/src/middleware/errorHandler";

describe("HttpError hierarchy", () => {
  it("maps each error class to its HTTP status", () => {
    expect(new UnauthorizedError().status).toBe(401);
    expect(new ForbiddenError().status).toBe(403);
    expect(new NotFoundError().status).toBe(404);
    expect(new ConflictError().status).toBe(409);
    expect(new ValidationError().status).toBe(422);
  });

  it("carries a French default message that is safe to show a user", () => {
    expect(new NotFoundError().message).toBe("Ressource introuvable.");
    expect(new UnauthorizedError().message).toBe("Authentification requise.");
  });

  it("lets callers override the message", () => {
    expect(new NotFoundError("Véhicule non trouvé.").message).toBe("Véhicule non trouvé.");
  });

  it("keeps field-level details on validation errors", () => {
    const err = new ValidationError("Champs invalides.", { email: ["requis"] });
    expect(err.details).toEqual({ email: ["requis"] });
  });

  it("is a real Error, so stack traces and instanceof both work", () => {
    const err = new ConflictError();
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(HttpError);
    expect(err.stack).toBeTruthy();
  });
});

describe("asyncHandler", () => {
  const req = {} as Request;
  const res = {} as Response;

  it("forwards a rejected promise to next(), where the error handler picks it up", async () => {
    const next = vi.fn() as unknown as NextFunction;
    const boom = new NotFoundError();

    await asyncHandler(async () => {
      throw boom;
    })(req, res, next);

    expect(next).toHaveBeenCalledWith(boom);
  });

  it("does not call next() when the handler resolves", async () => {
    const next = vi.fn() as unknown as NextFunction;

    await asyncHandler(async () => "ok")(req, res, next);

    expect(next).not.toHaveBeenCalled();
  });

  it("also catches synchronous throws inside the async function", async () => {
    const next = vi.fn() as unknown as NextFunction;

    await asyncHandler(async () => {
      JSON.parse("{oops");
      return null;
    })(req, res, next);

    expect(next).toHaveBeenCalledOnce();
  });
});
