import { Router } from "express";
import { adminService } from "../services/admin.service";
import { userRepository } from "../repositories/user.repository";
import { validate } from "../middleware/validate";
import { requireAuth, requireRole } from "../middleware/auth";
import { asyncHandler } from "../middleware/errorHandler";
import { createStaffSchema } from "../domain/schemas/admin.schema";

export const adminRouter = Router();

// Every route below requires an authenticated admin or superadmin.
adminRouter.use(requireAuth, requireRole("admin", "superadmin"));

adminRouter.get(
  "/users",
  asyncHandler(async (_req, res) => {
    const users = await adminService.listUsers();
    res.json(users.map(userRepository.toPublic));
  })
);

adminRouter.get(
  "/agencies",
  asyncHandler(async (_req, res) => {
    res.json(await adminService.listAgencies());
  })
);

adminRouter.post(
  "/users/create",
  validate(createStaffSchema),
  asyncHandler(async (req, res) => {
    const user = await adminService.createStaff(req.body);
    res.status(201).json(userRepository.toPublic(user));
  })
);

adminRouter.post(
  "/users/:id/verify",
  asyncHandler(async (req, res) => {
    const user = await adminService.verifyUser(req.params.id);
    res.json({ success: true, user: userRepository.toPublic(user) });
  })
);

adminRouter.post(
  "/users/:id/reject-docs",
  asyncHandler(async (req, res) => {
    const user = await adminService.rejectDocuments(req.params.id);
    res.json({ success: true, user: userRepository.toPublic(user) });
  })
);

adminRouter.delete(
  "/users/:id",
  asyncHandler(async (req, res) => {
    await adminService.deleteUser(req.params.id);
    res.json({ success: true, message: "Utilisateur supprimé" });
  })
);

adminRouter.delete(
  "/cars/:id",
  asyncHandler(async (req, res) => {
    await adminService.deleteCar(req.params.id);
    res.json({ success: true, message: "Véhicule supprimé du catalogue" });
  })
);
