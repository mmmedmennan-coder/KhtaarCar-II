import { prisma } from "../lib/prisma";
import { userRepository } from "../repositories/user.repository";
import { hashPassword } from "../lib/password";
import { notificationService } from "./notification.service";
import { carRepository } from "../repositories/car.repository";
import { ConflictError, NotFoundError } from "../lib/errors";
import type { z } from "zod";
import type { createStaffSchema } from "../domain/schemas/admin.schema";

export const adminService = {
  listUsers() {
    return prisma.user.findMany({ orderBy: { createdAt: "desc" } });
  },

  listAgencies() {
    return prisma.agency.findMany({ orderBy: { name: "asc" } });
  },

  async createStaff(input: z.infer<typeof createStaffSchema>) {
    const existing = await userRepository.findByEmail(input.email);
    if (existing) throw new ConflictError("Cet e-mail est déjà utilisé.");

    const passwordHash = await hashPassword(input.temporaryPassword);
    const user = await userRepository.create({
      email: input.email,
      passwordHash,
      name: input.name,
      phone: input.phone,
      role: input.role,
      verified: true,
      docStatus: "verified",
    });

    await notificationService.notifyUser(
      user.id,
      "Nouveau compte admin créé 🔑",
      `Le compte administrateur pour ${input.name} a été généré avec succès.`,
      "auth"
    );

    return user;
  },

  async verifyUser(userId: string) {
    const user = await userRepository.findById(userId);
    if (!user) throw new NotFoundError("Utilisateur introuvable.");

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { verified: true, docStatus: "verified" },
    });

    if (user.role === "agency") {
      if (user.agencyId) {
        await prisma.agency.update({ where: { id: user.agencyId }, data: { verified: true } });
      } else {
        const agency = await prisma.agency.create({
          data: { name: user.name, phone: user.phone, city: "Casablanca", verified: true },
        });
        await prisma.user.update({ where: { id: userId }, data: { agencyId: agency.id } });
      }
    }

    await notificationService.notifyUser(
      userId,
      "Compte vérifié par l'administration! 🛡️",
      `Félicitations ${user.name}, votre profil et vos justificatifs ont été validés.`,
      "document"
    );

    return updated;
  },

  async rejectDocuments(userId: string) {
    const user = await userRepository.findById(userId);
    if (!user) throw new NotFoundError("Utilisateur introuvable.");

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { verified: false, docStatus: "rejected" },
    });

    await notificationService.notifyUser(
      userId,
      "Documents rejetés ⚠️",
      `Désolé ${user.name}, vos justificatifs d'identité ne sont pas conformes. Veuillez les charger à nouveau.`,
      "document"
    );

    return updated;
  },

  async deleteUser(userId: string) {
    const user = await userRepository.findById(userId);
    if (!user) throw new NotFoundError("Utilisateur non trouvé.");
    await prisma.user.delete({ where: { id: userId } });
  },

  async deleteCar(carId: string) {
    const car = await carRepository.findById(carId);
    if (!car) throw new NotFoundError("Véhicule non trouvé.");
    await carRepository.delete(carId);
  },
};
