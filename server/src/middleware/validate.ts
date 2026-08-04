import type { NextFunction, Request, Response } from "express";
import type { ZodSchema } from "zod";
import { ValidationError } from "../lib/errors";

type RequestPart = "body" | "query" | "params";

/**
 * Validates and *replaces* req[part] with the parsed (and type-coerced)
 * result, so downstream handlers can trust the shape without re-checking.
 */
export function validate(schema: ZodSchema, part: RequestPart = "body") {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[part]);
    if (!result.success) {
      throw new ValidationError(
        "Certains champs sont invalides.",
        result.error.flatten().fieldErrors
      );
    }
    (req as any)[part] = result.data;
    next();
  };
}
