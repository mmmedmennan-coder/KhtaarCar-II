import type { Agency } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { userRepository, type PublicUser } from "../repositories/user.repository";
import { ForbiddenError, NotFoundError, UnauthorizedError } from "../lib/errors";
import type {
  AgencyDocumentsInput,
  RenterDocumentsInput,
  UpdateProfileInput,
} from "../domain/schemas/auth.schema";

/**
 * KYC and profile self-service.
 *
 * Approving documents is an admin action and lives in the admin module; this
 * service only covers what the account holder can do to themselves.
 */
export const identityService = {
  async getProfile(userId: string): Promise<PublicUser> {
    const user = await userRepository.findById(userId);
    if (!user) throw new UnauthorizedError();
    return userRepository.toPublic(user);
  },

  async updateProfile(userId: string, input: UpdateProfileInput): Promise<PublicUser> {
    const user = await userRepository.findById(userId);
    if (!user) throw new UnauthorizedError();

    // Changing the phone number un-verifies it: the old confirmation said
    // nothing about the new number.
    const phoneChanged = input.phone !== undefined && input.phone !== user.phone;

    const updated = await userRepository.update(userId, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(phoneChanged ? { phoneVerifiedAt: null } : {}),
    });

    return userRepository.toPublic(updated);
  },

  /**
   * Stores renter KYC document links and moves the account back into review.
   *
   * Uploading always resets the status to `pending`, including after a
   * rejection — otherwise a rejected user could never get re-reviewed.
   */
  async submitRenterDocuments(userId: string, input: RenterDocumentsInput): Promise<PublicUser> {
    const user = await userRepository.findById(userId);
    if (!user) throw new UnauthorizedError();
    if (user.status === "suspended") {
      throw new ForbiddenError("Compte suspendu : dépôt de documents impossible.");
    }

    const updated = await userRepository.update(userId, {
      ...(input.cinFront !== undefined ? { cinFrontUrl: input.cinFront } : {}),
      ...(input.cinBack !== undefined ? { cinBackUrl: input.cinBack } : {}),
      ...(input.licenseFront !== undefined ? { licenseFrontUrl: input.licenseFront } : {}),
      ...(input.licenseBack !== undefined ? { licenseBackUrl: input.licenseBack } : {}),
      docStatus: "pending",
      docRejectionReason: null,
    });

    return userRepository.toPublic(updated);
  },

  /** Business documents for a rental company; only its own staff may submit. */
  async submitAgencyDocuments(
    requester: { id: string; role: string; agencyId?: string | null },
    agencyId: string,
    input: AgencyDocumentsInput
  ): Promise<Agency> {
    const isOwner = requester.agencyId === agencyId;
    const isPrivileged = requester.role === "admin" || requester.role === "superadmin";
    if (!isOwner && !isPrivileged) {
      throw new ForbiddenError("Vous ne pouvez modifier que les documents de votre agence.");
    }

    const agency = await prisma.agency.findUnique({ where: { id: agencyId } });
    if (!agency) throw new NotFoundError("Agence introuvable.");

    return prisma.agency.update({
      where: { id: agencyId },
      data: {
        ...(input.registreCommerce !== undefined ? { registreCommerce: input.registreCommerce } : {}),
        ...(input.taxId !== undefined ? { taxId: input.taxId } : {}),
        ...(input.rcDocUrl !== undefined ? { rcDocUrl: input.rcDocUrl } : {}),
        ...(input.taxDocUrl !== undefined ? { taxDocUrl: input.taxDocUrl } : {}),
        ...(input.insuranceDocUrl !== undefined ? { insuranceDocUrl: input.insuranceDocUrl } : {}),
        docStatus: "pending",
        rejectionReason: null,
      },
    });
  },
};

/**
 * Which capabilities an account currently has.
 *
 * Centralised here so the API, the web app and the native app all agree on
 * what "not verified yet" actually blocks, instead of each re-deriving it.
 */
export interface Capabilities {
  canBrowse: boolean;
  canNegotiate: boolean;
  canBook: boolean;
  canListCars: boolean;
  blockedReason?: string;
}

export function capabilitiesFor(user: {
  role: string;
  status: string;
  docStatus: string;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
}): Capabilities {
  if (user.status === "suspended") {
    return {
      canBrowse: true,
      canNegotiate: false,
      canBook: false,
      canListCars: false,
      blockedReason: "Votre compte est suspendu.",
    };
  }

  const contactConfirmed = user.emailVerifiedAt !== null || user.phoneVerifiedAt !== null;
  if (!contactConfirmed) {
    return {
      canBrowse: true,
      canNegotiate: false,
      canBook: false,
      canListCars: false,
      blockedReason: "Confirmez votre e-mail ou votre téléphone pour continuer.",
    };
  }

  const documentsApproved = user.docStatus === "verified";
  if (user.role === "agency") {
    return {
      canBrowse: true,
      canNegotiate: true,
      canBook: false,
      canListCars: documentsApproved,
      ...(documentsApproved
        ? {}
        : { blockedReason: "Vos documents d'entreprise doivent être validés avant de publier." }),
    };
  }

  if (user.role === "admin" || user.role === "superadmin") {
    return { canBrowse: true, canNegotiate: true, canBook: true, canListCars: true };
  }

  return {
    canBrowse: true,
    canNegotiate: true,
    canBook: documentsApproved,
    canListCars: false,
    ...(documentsApproved
      ? {}
      : { blockedReason: "Vos documents doivent être validés avant de réserver." }),
  };
}
