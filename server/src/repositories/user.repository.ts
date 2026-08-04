import type { Agency, Prisma, Role, User } from "@prisma/client";
import { prisma } from "../lib/prisma";

/**
 * Repository pattern: services never talk to Prisma directly for User data.
 * This keeps the persistence details (table shape, ORM) swappable and gives
 * us one seam to add caching, soft-deletes, etc. later.
 */
export type UserWithAgency = User & { agency: Agency | null };

const withAgency = { agency: true } as const;

export const userRepository = {
  findByEmail(email: string): Promise<UserWithAgency | null> {
    return prisma.user.findUnique({ where: { email }, include: withAgency });
  },

  findById(id: string): Promise<UserWithAgency | null> {
    return prisma.user.findUnique({ where: { id }, include: withAgency });
  },

  create(data: Prisma.UserCreateInput): Promise<UserWithAgency> {
    return prisma.user.create({ data, include: withAgency });
  },

  update(id: string, data: Prisma.UserUpdateInput): Promise<UserWithAgency> {
    return prisma.user.update({ where: { id }, data, include: withAgency });
  },

  /**
   * Creates the user and, for an agency signup, its Agency row in one
   * transaction — a half-created agency owner with no company would be
   * unable to do anything and impossible to repair from the UI.
   */
  createWithAgency(
    userData: Omit<Prisma.UserCreateInput, "agency">,
    agencyData: Prisma.AgencyCreateInput
  ): Promise<UserWithAgency> {
    return prisma.$transaction(async (tx) => {
      const agency = await tx.agency.create({ data: agencyData });
      return tx.user.create({
        data: { ...userData, agency: { connect: { id: agency.id } } },
        include: withAgency,
      });
    });
  },

  countByRole(role: Role): Promise<number> {
    return prisma.user.count({ where: { role } });
  },

  /**
   * Public projection — the only user shape that ever reaches a client.
   *
   * `agency` is optional rather than required so callers that fetched a bare
   * User (admin listings, for instance) can still project it; they simply
   * get no `agencyName`.
   */
  toPublic(user: User & { agency?: Agency | null }) {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      role: user.role,
      agencyId: user.agencyId ?? undefined,
      agencyName: user.agency?.name ?? undefined,
      verified: user.verified,
      status: user.status,
      emailVerified: user.emailVerifiedAt !== null,
      phoneVerified: user.phoneVerifiedAt !== null,
      createdAt: user.createdAt.toISOString(),
      documents: {
        cinFront: user.cinFrontUrl ?? undefined,
        cinBack: user.cinBackUrl ?? undefined,
        licenseFront: user.licenseFrontUrl ?? undefined,
        licenseBack: user.licenseBackUrl ?? undefined,
        status: user.docStatus,
        rejectionReason: user.docRejectionReason ?? undefined,
      },
    };
  },
};

export type PublicUser = ReturnType<typeof userRepository.toPublic>;
