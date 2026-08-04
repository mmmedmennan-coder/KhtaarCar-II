import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { HttpError, NotFoundError } from "../lib/errors";
import { isProd, isTest } from "../lib/env";

/** Shape of the errors body-parser throws; not exported by @types/express. */
interface BodyParserError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
}

/** Everything the API ever sends on a failure. No other shape exists. */
interface ErrorBody {
  message: string;
  details?: unknown;
  debug?: string;
}

/**
 * Translates the handful of error types that reach us from libraries into the
 * same client-safe envelope our own HttpErrors use. Returns `null` when the
 * error is genuinely unexpected, which is the only case that gets logged and
 * reported as a 500.
 */
function translate(err: unknown): { status: number; body: ErrorBody } | null {
  if (err instanceof HttpError) {
    return {
      status: err.status,
      body: { message: err.message, ...(err.details ? { details: err.details } : {}) },
    };
  }

  // A zod error escaping a service (rather than the validate middleware)
  // is still the caller's fault, not a server fault.
  if (err instanceof ZodError) {
    return {
      status: 422,
      body: { message: "Certains champs sont invalides.", details: err.flatten().fieldErrors },
    };
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch (err.code) {
      case "P2002":
        return { status: 409, body: { message: "Cette valeur est déjà utilisée." } };
      case "P2003":
        return { status: 409, body: { message: "Référence invalide vers une ressource liée." } };
      case "P2025":
        return { status: 404, body: { message: "Ressource introuvable." } };
      default:
        break;
    }
  }

  // Malformed JSON, oversized bodies, unsupported charsets — body-parser
  // tags all of these with a status; anything 4xx is the client's problem.
  const parserError = err as BodyParserError;
  const parserStatus = parserError?.status ?? parserError?.statusCode;
  if (typeof parserStatus === "number" && parserStatus >= 400 && parserStatus < 500) {
    const message =
      parserError.type === "entity.too.large"
        ? "Le corps de la requête est trop volumineux."
        : "Requête malformée.";
    return { status: parserStatus, body: { message } };
  }

  return null;
}

/**
 * Single place where every thrown error in the app ends up.
 * Guarantees the client always gets a consistent `{ message, details? }` and
 * that raw stack traces / internals never leak in production.
 */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  // Express can't rewrite headers once the response has started streaming;
  // the only correct move is to abort the connection.
  if (res.headersSent) {
    res.destroy();
    return;
  }

  const translated = translate(err);
  if (translated) {
    res.status(translated.status).json(translated.body);
    return;
  }

  // Only genuinely unexpected errors reach here — worth the log line.
  if (!isTest) {
    // eslint-disable-next-line no-console
    console.error(`[unhandled] ${req.method} ${req.path}:`, err);
  }

  res.status(500).json({
    message: "Une erreur interne est survenue. Veuillez réessayer.",
    ...(isProd ? {} : { debug: err instanceof Error ? err.message : String(err) }),
  });
}

/**
 * Catch-all for unmatched API paths. Registered after every router so a
 * typo'd endpoint returns the same JSON envelope as everything else instead
 * of Express's default HTML page.
 */
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  // originalUrl, not path: the latter is relative to the mount point and
  // would report "/nope" for a request to "/api/nope".
  next(new NotFoundError(`Route inconnue : ${req.method} ${req.originalUrl}`));
};

/**
 * Wraps an async route handler so rejected promises reach errorHandler.
 *
 * Generic over the request type so handlers can declare
 * `(req: AuthenticatedRequest, ...)` and still be accepted by Express.
 */
type AsyncRequestHandler<Req extends Request> = (
  req: Req,
  res: Response,
  next: NextFunction
) => Promise<unknown>;

export function asyncHandler<Req extends Request = Request>(
  fn: AsyncRequestHandler<Req>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as Req, res, next)).catch(next);
  };
}
