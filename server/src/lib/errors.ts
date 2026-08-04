/**
 * Domain-level HTTP errors. Services/repositories throw these; the
 * error-handling middleware maps them to the right status code and a
 * client-safe message (never leaking stack traces or internals).
 */
export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export class UnauthorizedError extends HttpError {
  constructor(message = "Authentification requise.") {
    super(401, message);
  }
}

export class ForbiddenError extends HttpError {
  constructor(message = "Vous n'avez pas la permission d'effectuer cette action.") {
    super(403, message);
  }
}

export class NotFoundError extends HttpError {
  constructor(message = "Ressource introuvable.") {
    super(404, message);
  }
}

export class ConflictError extends HttpError {
  constructor(message = "Conflit de données.") {
    super(409, message);
  }
}

export class ValidationError extends HttpError {
  constructor(message = "Données invalides.", details?: unknown) {
    super(422, message, details);
  }
}
