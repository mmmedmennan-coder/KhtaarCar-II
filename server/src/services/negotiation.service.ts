import type { Message, NegotiationStatus, Prisma } from "@prisma/client";
import {
  messageRepository,
  moderationRepository,
  negotiationRepository,
  type NegotiationWithRelations,
} from "../repositories/negotiation.repository";
import { carRepository } from "../repositories/car.repository";
import { userRepository } from "../repositories/user.repository";
import { notificationService } from "./notification.service";
import { capabilitiesFor } from "./identity.service";
import {
  decideNegotiation,
  isExpired,
  MAX_ROUNDS,
  negotiationExpiry,
  validateOffer,
  type NegotiationDecision,
} from "./negotiation-policy";
import { composeAgencyReply } from "./negotiation-voice";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from "../lib/errors";
import type {
  BlockUserInput,
  CounterOfferInput,
  NegotiationQuery,
  OpenNegotiationInput,
  ReportInput,
  RespondInput,
  SendMessageInput,
} from "../domain/schemas/negotiation.schema";

export interface Requester {
  id: string;
  role: string;
  agencyId?: string | null;
}

export interface HistoryEntry {
  price: number;
  offeredBy: "renter" | "agency";
  timestamp: string;
  message?: string;
}

const SYSTEM_SENDER = "system";

function isPrivileged(requester: Requester): boolean {
  return requester.role === "admin" || requester.role === "superadmin";
}

/** Who is allowed to see and act on a negotiation. */
type Party = "renter" | "agency" | "admin";

function partyFor(negotiation: NegotiationWithRelations, requester: Requester): Party | null {
  if (negotiation.renterId === requester.id) return "renter";
  if (requester.role === "agency" && requester.agencyId === negotiation.agencyId) return "agency";
  if (isPrivileged(requester)) return "admin";
  return null;
}

/**
 * The renter's view never contains `minPrice`.
 *
 * The floor is the agency's whole bargaining position; leaking it through a
 * DTO — or through a validation message — would end the negotiation before
 * it started.
 */
export function toNegotiationDto(negotiation: NegotiationWithRelations, party: Party) {
  const dto = {
    id: negotiation.id,
    carId: negotiation.carId,
    carMake: negotiation.car.make,
    carModel: negotiation.car.model,
    carImage: negotiation.car.imageUrl,
    agencyId: negotiation.agencyId,
    agencyName: negotiation.car.agency.name,
    renterId: negotiation.renterId,
    renterName: negotiation.renter.name,
    initialPrice: negotiation.initialPrice,
    offeredPrice: negotiation.offeredPrice,
    currentOfferBy: negotiation.currentOfferBy,
    status: negotiation.status,
    roundCount: negotiation.roundCount,
    roundsRemaining: Math.max(0, MAX_ROUNDS - negotiation.roundCount),
    expiresAt: negotiation.expiresAt?.toISOString(),
    history: (negotiation.history as unknown as HistoryEntry[]) ?? [],
    createdAt: negotiation.createdAt.toISOString(),
    updatedAt: negotiation.updatedAt.toISOString(),
  };

  if (party === "renter") return dto;
  return { ...dto, minPrice: negotiation.car.minPrice };
}

export type NegotiationDto = ReturnType<typeof toNegotiationDto>;

export function toMessageDto(message: Message) {
  return {
    id: message.id,
    negotiationId: message.negotiationId,
    senderId: message.senderId,
    senderName: message.senderName,
    text: message.text,
    attachmentUrl: message.attachmentUrl ?? undefined,
    isSystem: message.isSystem,
    readAt: message.readAt?.toISOString(),
    createdAt: message.createdAt.toISOString(),
  };
}

export const negotiationService = {
  async list(query: NegotiationQuery, requester: Requester) {
    const isAgency = requester.role === "agency" && requester.agencyId;
    const { items, total } = isAgency
      ? await negotiationRepository.findForAgency(requester.agencyId!, query)
      : await negotiationRepository.findForRenter(requester.id, query);

    return {
      items: items.map((n) => toNegotiationDto(n, isAgency ? "agency" : "renter")),
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
    };
  },

  async getById(id: string, requester: Requester): Promise<NegotiationDto> {
    const { negotiation, party } = await this.loadAsParty(id, requester);
    return toNegotiationDto(negotiation, party);
  },

  /** Loads a negotiation, or 404s if the caller is not party to it. */
  async loadAsParty(
    id: string,
    requester: Requester
  ): Promise<{ negotiation: NegotiationWithRelations; party: Party }> {
    const negotiation = await negotiationRepository.findById(id);
    if (!negotiation) throw new NotFoundError("Négociation introuvable.");

    const party = partyFor(negotiation, requester);
    // 404 rather than 403 — a stranger should not learn the thread exists.
    if (!party) throw new NotFoundError("Négociation introuvable.");

    return { negotiation, party };
  },

  async open(input: OpenNegotiationInput, requester: Requester): Promise<NegotiationDto> {
    const car = await carRepository.findById(input.carId);
    if (!car || car.status !== "published") throw new NotFoundError("Véhicule non trouvé.");

    const renter = await userRepository.findById(requester.id);
    if (!renter) throw new UnauthorizedError();

    if (requester.agencyId && requester.agencyId === car.agencyId) {
      throw new ForbiddenError("Vous ne pouvez pas négocier sur un véhicule de votre agence.");
    }

    const capabilities = capabilitiesFor(renter);
    if (!capabilities.canNegotiate) {
      throw new ForbiddenError(capabilities.blockedReason ?? "Votre compte ne peut pas négocier.");
    }

    const check = validateOffer({ offeredPrice: input.offeredPrice, basePrice: car.basePrice });
    if (!check.valid) {
      throw new ValidationError("Certains champs sont invalides.", {
        offeredPrice: [check.reason!],
      });
    }

    // One open thread per renter per car, or the same person could open a
    // hundred and brute-force the floor by watching which ones get accepted.
    const existing = await negotiationRepository.findOpenForRenterAndCar(renter.id, car.id);
    if (existing) {
      throw new ConflictError("Une négociation est déjà ouverte pour ce véhicule.");
    }

    const now = new Date();
    const history: HistoryEntry[] = [
      {
        price: input.offeredPrice,
        offeredBy: "renter",
        timestamp: now.toISOString(),
        message: input.message ?? `Je propose ${input.offeredPrice} MAD/jour.`,
      },
    ];

    const negotiation = await negotiationRepository.create({
      car: { connect: { id: car.id } },
      renter: { connect: { id: renter.id } },
      agencyId: car.agencyId,
      initialPrice: car.basePrice,
      offeredPrice: input.offeredPrice,
      currentOfferBy: "renter",
      status: "open",
      roundCount: 1,
      expiresAt: negotiationExpiry(now),
      history: history as unknown as Prisma.InputJsonValue,
    });

    await messageRepository.create({
      negotiationId: negotiation.id,
      senderId: SYSTEM_SENDER,
      senderName: "KhtaarCar",
      text: `Négociation ouverte pour ${car.make} ${car.model}. Prix catalogue : ${car.basePrice} MAD/jour. Offre : ${input.offeredPrice} MAD/jour.`,
      isSystem: true,
    });

    if (input.message) {
      await messageRepository.create({
        negotiationId: negotiation.id,
        senderId: renter.id,
        senderName: renter.name,
        text: input.message,
      });
    }

    await notificationService.notifyAgency(
      car.agencyId,
      "Nouvelle négociation",
      `${renter.name} propose ${input.offeredPrice} MAD/jour pour ${car.make} ${car.model}.`,
      "negotiation"
    );

    return toNegotiationDto(negotiation, "renter");
  },

  /** The renter improves their offer; the policy replies on the agency's behalf. */
  async counter(
    id: string,
    input: CounterOfferInput,
    requester: Requester
  ): Promise<NegotiationDto> {
    const { negotiation, party } = await this.loadAsParty(id, requester);
    if (party !== "renter") {
      throw new ForbiddenError("Seul le locataire peut faire une contre-offre ici.");
    }

    this.assertActionable(negotiation);

    const blocked = await moderationRepository.isBlockedBetween(
      negotiation.renterId,
      negotiation.agencyId
    );
    if (blocked) throw new ForbiddenError("Cette conversation est bloquée.");

    const car = negotiation.car;
    const check = validateOffer({ offeredPrice: input.offeredPrice, basePrice: car.basePrice });
    if (!check.valid) {
      throw new ValidationError("Certains champs sont invalides.", {
        offeredPrice: [check.reason!],
      });
    }

    if (negotiation.roundCount >= MAX_ROUNDS) {
      throw new ConflictError("Le nombre maximum d'échanges a été atteint pour cette négociation.");
    }

    const now = new Date();
    const history = ((negotiation.history as unknown as HistoryEntry[]) ?? []).slice();
    history.push({
      price: input.offeredPrice,
      offeredBy: "renter",
      timestamp: now.toISOString(),
      message: input.message ?? `Nouvelle offre : ${input.offeredPrice} MAD/jour.`,
    });

    await messageRepository.create({
      negotiationId: negotiation.id,
      senderId: negotiation.renterId,
      senderName: negotiation.renter.name,
      text: input.message ?? `Je propose ${input.offeredPrice} MAD/jour.`,
    });

    const nextRound = negotiation.roundCount + 1;
    const policy = decideNegotiation({
      offeredPrice: input.offeredPrice,
      basePrice: car.basePrice,
      minPrice: car.minPrice,
      roundCount: nextRound,
    });

    const replyText = await composeAgencyReply({
      car: {
        make: car.make,
        model: car.model,
        city: car.city,
        basePrice: car.basePrice,
        minPrice: car.minPrice,
      },
      renterName: negotiation.renter.name,
      offeredPrice: input.offeredPrice,
      renterMessage: input.message,
      decision: policy.decision,
      counterPrice: policy.counterPrice,
    });

    const { status, currentOfferBy, settledPrice } = applyDecision(
      policy.decision,
      input.offeredPrice,
      policy.counterPrice
    );

    if (policy.decision === "counter") {
      history.push({
        price: policy.counterPrice,
        offeredBy: "agency",
        timestamp: now.toISOString(),
        message: replyText,
      });
    }

    const updated = await negotiationRepository.update(id, {
      offeredPrice: settledPrice,
      currentOfferBy,
      status,
      roundCount: nextRound,
      history: history as unknown as Prisma.InputJsonValue,
    });

    await messageRepository.create({
      negotiationId: negotiation.id,
      senderId: negotiation.agencyId,
      senderName: car.agency.name,
      text: replyText,
    });

    await notificationService.notifyUser(
      negotiation.renterId,
      "Réponse à votre offre",
      describeOutcome(policy.decision, settledPrice, car.make, car.model),
      "negotiation"
    );

    return toNegotiationDto(updated, "renter");
  },

  /** The agency answers by hand, overriding the automatic policy. */
  async respond(id: string, input: RespondInput, requester: Requester): Promise<NegotiationDto> {
    const { negotiation, party } = await this.loadAsParty(id, requester);
    if (party !== "agency" && party !== "admin") {
      throw new ForbiddenError("Seule l'agence peut répondre à cette offre.");
    }

    this.assertActionable(negotiation);

    const car = negotiation.car;
    if (input.action === "counter") {
      if (input.counterPrice! > car.basePrice) {
        throw new ValidationError("Certains champs sont invalides.", {
          counterPrice: ["Une contre-offre ne peut pas dépasser le prix catalogue."],
        });
      }
      if (input.counterPrice! < car.minPrice) {
        throw new ValidationError("Certains champs sont invalides.", {
          counterPrice: ["Cette contre-offre est inférieure à votre prix plancher."],
        });
      }
    }

    if (input.action === "accept" && negotiation.offeredPrice < car.minPrice) {
      throw new ConflictError("Cette offre est inférieure à votre prix plancher.");
    }

    const now = new Date();
    const history = ((negotiation.history as unknown as HistoryEntry[]) ?? []).slice();
    const { status, currentOfferBy, settledPrice } = applyDecision(
      input.action,
      negotiation.offeredPrice,
      input.counterPrice ?? negotiation.offeredPrice
    );

    if (input.action === "counter") {
      history.push({
        price: input.counterPrice!,
        offeredBy: "agency",
        timestamp: now.toISOString(),
        message: input.message,
      });
    }

    const updated = await negotiationRepository.update(id, {
      offeredPrice: settledPrice,
      currentOfferBy,
      status,
      roundCount: negotiation.roundCount + 1,
      history: history as unknown as Prisma.InputJsonValue,
      ...(input.action === "accept" ? { expiresAt: negotiationExpiry(now) } : {}),
    });

    await messageRepository.create({
      negotiationId: id,
      senderId: negotiation.agencyId,
      senderName: car.agency.name,
      text: input.message ?? describeOutcome(input.action, settledPrice, car.make, car.model),
    });

    await notificationService.notifyUser(
      negotiation.renterId,
      "Réponse de l'agence",
      describeOutcome(input.action, settledPrice, car.make, car.model),
      "negotiation"
    );

    return toNegotiationDto(updated, party);
  },

  /** Either party walks away. */
  async withdraw(id: string, requester: Requester): Promise<NegotiationDto> {
    const { negotiation, party } = await this.loadAsParty(id, requester);
    if (negotiation.status === "converted") {
      throw new ConflictError("Cette négociation a déjà donné lieu à une réservation.");
    }
    if (negotiation.status === "declined") {
      throw new ConflictError("Cette négociation est déjà close.");
    }

    const updated = await negotiationRepository.update(id, { status: "declined" });
    await messageRepository.create({
      negotiationId: id,
      senderId: SYSTEM_SENDER,
      senderName: "KhtaarCar",
      text:
        party === "renter"
          ? "Le locataire a mis fin à la négociation."
          : "L'agence a mis fin à la négociation.",
      isSystem: true,
    });

    return toNegotiationDto(updated, party);
  },

  /* ------------------------------------------------------------ messaging */

  async listMessages(negotiationId: string, requester: Requester) {
    const { negotiation, party } = await this.loadAsParty(negotiationId, requester);

    // Opening the thread is what marks the *other* side's messages read.
    const myIdentities =
      party === "renter" ? [negotiation.renterId] : [negotiation.agencyId, requester.id];
    await messageRepository.markReadFor(negotiationId, myIdentities);

    const messages = await messageRepository.findByNegotiation(negotiationId);
    return messages.map(toMessageDto);
  },

  async sendMessage(negotiationId: string, input: SendMessageInput, requester: Requester) {
    const { negotiation, party } = await this.loadAsParty(negotiationId, requester);

    if (negotiation.status === "declined" || negotiation.status === "converted") {
      throw new ConflictError("Cette conversation est close.");
    }

    const blocked = await moderationRepository.isBlockedBetween(
      negotiation.renterId,
      negotiation.agencyId
    );
    if (blocked) throw new ForbiddenError("Cette conversation est bloquée.");

    const sender = await userRepository.findById(requester.id);
    if (!sender) throw new UnauthorizedError();

    const message = await messageRepository.create({
      negotiationId,
      // Agency staff post as the agency, so a renter sees one counterpart
      // rather than a rotating cast of employee names.
      senderId: party === "agency" ? negotiation.agencyId : requester.id,
      senderName: party === "agency" ? negotiation.car.agency.name : sender.name,
      text: input.text ?? "",
      attachmentUrl: input.attachmentUrl ?? null,
    });

    if (party === "renter") {
      await notificationService.notifyAgency(
        negotiation.agencyId,
        "Nouveau message",
        `${sender.name} vous a écrit au sujet de ${negotiation.car.make} ${negotiation.car.model}.`,
        "negotiation"
      );
    } else {
      await notificationService.notifyUser(
        negotiation.renterId,
        "Nouveau message",
        `${negotiation.car.agency.name} vous a répondu.`,
        "negotiation"
      );
    }

    return toMessageDto(message);
  },

  async unreadCount(negotiationId: string, requester: Requester): Promise<number> {
    const { negotiation, party } = await this.loadAsParty(negotiationId, requester);
    const myIdentities =
      party === "renter" ? [negotiation.renterId] : [negotiation.agencyId, requester.id];
    return messageRepository.countUnreadFor(negotiationId, myIdentities);
  },

  /* ----------------------------------------------------------- moderation */

  async block(input: BlockUserInput, requester: Requester) {
    if (input.userId === requester.id) {
      throw new ValidationError("Vous ne pouvez pas vous bloquer vous-même.");
    }
    const target = await userRepository.findById(input.userId);
    if (!target) throw new NotFoundError("Utilisateur introuvable.");

    await moderationRepository.block(requester.id, input.userId, input.reason);
    return { blocked: true, userId: input.userId };
  },

  async unblock(userId: string, requester: Requester) {
    const removed = await moderationRepository.unblock(requester.id, userId);
    if (!removed) throw new NotFoundError("Ce blocage n'existe pas.");
    return { blocked: false, userId };
  },

  async listBlocked(requester: Requester) {
    const blocks = await moderationRepository.listBlocked(requester.id);
    return blocks.map((b) => ({
      userId: b.blockedId,
      reason: b.reason ?? undefined,
      createdAt: b.createdAt.toISOString(),
    }));
  },

  async report(input: ReportInput, requester: Requester) {
    const oneHourAgo = new Date(Date.now() - 3_600_000);
    const recent = await moderationRepository.countRecentReportsBy(requester.id, oneHourAgo);
    if (recent >= 10) {
      throw new ConflictError("Trop de signalements. Réessayez plus tard.");
    }

    if (input.reportedUserId === requester.id) {
      throw new ValidationError("Vous ne pouvez pas vous signaler vous-même.");
    }

    const report = await moderationRepository.createReport({
      reporterId: requester.id,
      reportedUserId: input.reportedUserId ?? null,
      carId: input.carId ?? null,
      negotiationId: input.negotiationId ?? null,
      reason: input.reason,
      details: input.details ?? null,
    });

    return { id: report.id, status: report.status, createdAt: report.createdAt.toISOString() };
  },

  /* ------------------------------------------------------------- internal */

  assertActionable(negotiation: NegotiationWithRelations): void {
    if (negotiation.status === "converted") {
      throw new ConflictError("Cette négociation a déjà donné lieu à une réservation.");
    }
    if (negotiation.status === "declined") {
      throw new ConflictError("Cette négociation est close.");
    }
    if (isExpired(negotiation.expiresAt)) {
      throw new ConflictError("Cette négociation a expiré.");
    }
  },
};

function applyDecision(
  decision: NegotiationDecision,
  offeredPrice: number,
  counterPrice: number
): { status: NegotiationStatus; currentOfferBy: "renter" | "agency"; settledPrice: number } {
  switch (decision) {
    case "accept":
      return { status: "accepted", currentOfferBy: "agency", settledPrice: offeredPrice };
    case "decline":
      return { status: "declined", currentOfferBy: "agency", settledPrice: offeredPrice };
    case "counter":
      return { status: "open", currentOfferBy: "agency", settledPrice: counterPrice };
    default: {
      const never: never = decision;
      return never;
    }
  }
}

function describeOutcome(
  decision: NegotiationDecision,
  price: number,
  make: string,
  model: string
): string {
  switch (decision) {
    case "accept":
      return `Offre acceptée à ${price} MAD/jour pour ${make} ${model}. Vous pouvez réserver.`;
    case "decline":
      return `L'agence a décliné votre offre pour ${make} ${model}.`;
    case "counter":
      return `Contre-proposition : ${price} MAD/jour pour ${make} ${model}.`;
    default: {
      const never: never = decision;
      return never;
    }
  }
}
