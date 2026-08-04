import { prisma } from "../lib/prisma";
import type { Prisma } from "@prisma/client";

/**
 * Repository pattern: services never talk to Prisma directly for User data.
 * This keeps the persistence details (table shape, ORM) swappable and
 * gives us one seam to add caching, soft-deletes, etc. later.
 */
export const userRepository = {
  findByEmail(email: string) {
    return prisma.user.findUnique({ where: { email } });
  },

  findById(id: string) {
    return prisma.user.findUnique({ where: { id } });
  },

  create(data: Prisma.UserCreateInput) {
    return prisma.user.create({ data });
  },

  /** Selects only the fields safe to ever send to a client. */
  toPublic(user: {
    id: string;
    email: string;
    name: string;
    phone: string;
    role: string;
    agencyId: string | null;
    verified: boolean;
    docStatus: string;
    cinFrontUrl: string | null;
    cinBackUrl: string | null;
    licenseFrontUrl: string | null;
    licenseBackUrl: string | null;
  }) {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone,
      role: user.role,
      agencyId: user.agencyId ?? undefined,
      verified: user.verified,
      documents: {
        cinFront: user.cinFrontUrl ?? undefined,
        cinBack: user.cinBackUrl ?? undefined,
        licenseFront: user.licenseFrontUrl ?? undefined,
        licenseBack: user.licenseBackUrl ?? undefined,
        status: user.docStatus,
      },
    };
  },
};
