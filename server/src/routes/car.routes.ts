import { Router } from "express";
import { carService } from "../services/car.service";
import { validate } from "../middleware/validate";
import { requireAuth, requireRole, type AuthenticatedRequest } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { carQuerySchema, createCarSchema } from "../domain/schemas/car.schema";

export const carRouter = Router();

carRouter.get(
  "/",
  validate(carQuerySchema, "query"),
  asyncHandler(async (req, res) => {
    res.json(await carService.list(req.query as any));
  })
);

carRouter.get(
  "/:id",
  asyncHandler(async (req, res) => {
    res.json(await carService.getById(req.params.id));
  })
);

carRouter.post(
  "/",
  requireAuth,
  requireRole("agency", "admin", "superadmin"),
  validate(createCarSchema),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const car = await carService.create(req.body, req.user!);
    res.status(201).json(car);
  })
);

carRouter.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await carService.remove(req.params.id, req.user!);
    res.status(204).send();
  })
);
