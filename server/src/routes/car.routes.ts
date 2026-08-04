import { Router } from "express";
import { carService } from "../services/car.service";
import { validate } from "../middleware/validate";
import { optionalAuth, requireAuth, requireRole, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { writeLimiter } from "../middleware/rateLimit";
import {
  carAvailabilitySchema,
  carDocumentsSchema,
  carQuerySchema,
  carStatusSchema,
  createCarSchema,
  quoteSchema,
  updateCarSchema,
} from "../domain/schemas/car.schema";

export const carRouter = Router();

/* ------------------------------------------------------------ public read */

carRouter.get(
  "/",
  validate(carQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    res.json(await carService.search(req.query as never));
  })
);

/**
 * Price preview. Public because a visitor should see the real total before
 * being asked to sign up — hiding it until login is a dark pattern.
 */
carRouter.post(
  "/quote",
  validate(quoteSchema),
  asyncHandler(async (req, res) => {
    res.json(await carService.quote(req.body));
  })
);

/* --------------------------------------------------------- agency-scoped */

carRouter.get(
  "/agency/:agencyId",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await carService.listForAgency(req.params.agencyId!, req.user!));
  })
);

carRouter.post(
  "/",
  requireAuth,
  requireRole("agency", "admin", "superadmin"),
  writeLimiter,
  validate(createCarSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json(await carService.create(req.body, req.user!));
  })
);

carRouter.patch(
  "/:id",
  requireAuth,
  writeLimiter,
  validate(updateCarSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await carService.update(req.params.id!, req.body, req.user!));
  })
);

carRouter.patch(
  "/:id/status",
  requireAuth,
  writeLimiter,
  validate(carStatusSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await carService.setStatus(req.params.id!, req.body, req.user!));
  })
);

carRouter.patch(
  "/:id/availability",
  requireAuth,
  writeLimiter,
  validate(carAvailabilitySchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await carService.updateAvailability(req.params.id!, req.body, req.user!));
  })
);

carRouter.post(
  "/:id/documents",
  requireAuth,
  writeLimiter,
  validate(carDocumentsSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await carService.submitDocuments(req.params.id!, req.body, req.user!));
  })
);

carRouter.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await carService.remove(req.params.id!, req.user!);
    res.status(204).send();
  })
);

/* -------------------------------------------------------------------------
 * Registered last: `/:id` would otherwise swallow `/quote` and `/agency/...`.
 * Optional auth, because the owner sees private fields (negotiation floor,
 * plate, documents) that a renter must not.
 * ---------------------------------------------------------------------- */
carRouter.get(
  "/:id",
  optionalAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await carService.getById(req.params.id!, req.user));
  })
);
