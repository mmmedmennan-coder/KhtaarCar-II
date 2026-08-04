import { negotiationRepository, messageRepository } from "../repositories/negotiation.repository";
import { carRepository } from "../repositories/car.repository";
import { userRepository } from "../repositories/user.repository";
import { notificationService } from "./notification.service";
import { getGeminiClient } from "../lib/gemini";
import { NotFoundError } from "../lib/errors";
import type { OpenNegotiationInput, CounterOfferInput } from "../domain/schemas/negotiation.schema";

type HistoryEntry = {
  price: number;
  offeredBy: "renter" | "agency";
  timestamp: string;
  message?: string;
};

type Decision = "accept" | "counter" | "decline";

/** Deterministic negotiation policy: where the AI voice can't run (no API
 *  key, or it errors), the negotiation still functions correctly — only the
 *  wording of the reply is templated instead of generated. */
function decide(offeredPrice: number, basePrice: number, minPrice: number): { decision: Decision; counterPrice: number } {
  if (offeredPrice >= minPrice) {
    if (offeredPrice >= basePrice * 0.9) {
      return { decision: "accept", counterPrice: offeredPrice };
    }
    const acceptThreshold = minPrice + (basePrice - minPrice) * 0.4;
    if (offeredPrice >= acceptThreshold && Math.random() > 0.5) {
      return { decision: "accept", counterPrice: offeredPrice };
    }
    return { decision: "counter", counterPrice: Math.round(offeredPrice + (basePrice - offeredPrice) * 0.5) };
  }
  const decision: Decision = offeredPrice < minPrice * 0.85 ? "decline" : "counter";
  return { decision, counterPrice: Math.round(minPrice + (basePrice - minPrice) * 0.2) };
}

async function generateAgencyReply(params: {
  car: { make: string; model: string; city: string; basePrice: number; minPrice: number };
  history: HistoryEntry[];
  offeredPrice: number;
  message?: string;
  decision: Decision;
  counterPrice: number;
  renterName: string;
}): Promise<string> {
  const { car, offeredPrice, message, decision, counterPrice, renterName } = params;
  const client = getGeminiClient();

  if (client) {
    try {
      const statusLine =
        decision === "accept"
          ? "The offer is good. We accepted it."
          : decision === "decline"
            ? "The price is absolutely insultingly low. Let's decline politely."
            : `We counter-offer with ${counterPrice} MAD.`;

      const systemPrompt = `You are a professional, smart Moroccan car rental agency owner named "Khalid". Your goal is to maximize dealership profits while remaining extremely friendly, polite, and welcoming (hospitality of Morocco!).
The car is ${car.make} ${car.model} in ${car.city}. Catalog standard daily price is ${car.basePrice} MAD. Strictly confidential: Your absolute lowest price (bottom line) is ${car.minPrice} MAD.
Currently:
Renter offered: ${offeredPrice} MAD.
Renter written message: "${message || "Propose custom rate"}"
Negotiation status: ${statusLine}

Generate an elegant reply to send to the renter.
- Use a blend of warm professional Moroccan French, Arabic/Darija greeting (like Salam, Marhaban, Bikhir) and English context if suitable.
- Must be concise, natural, and business-focused. No tech jargon.
- Format strictly as a raw JSON block with this schema:
{ "message": "Write the Moroccan agency response here..." }`;

      const aiResponse = await client.models.generateContent({
        model: "gemini-3.5-flash",
        contents: `Salam agency owner. Please respond to ${renterName}'s offer.`,
        config: { systemInstruction: systemPrompt, responseMimeType: "application/json", temperature: 0.8 },
      });

      const parsed = JSON.parse(aiResponse.text || "{}");
      if (parsed.message) return parsed.message as string;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("Gemini counter-offer failed, using deterministic fallback:", err);
    }
  }

  if (decision === "accept") {
    return `Salam Alaykoum ${renterName}! C'est parfait pour ${offeredPrice} MAD/jour. Marhababik à notre agence de ${car.city}, nous préparons le contrat pour votre réservation. Tarifs validés !`;
  }
  if (decision === "decline") {
    return `Salam. Désolé, l'offre de ${offeredPrice} MAD/jour est bien au-dessous de nos frais opératoires pour la ${car.make}. Le prix catalogue est de ${car.basePrice} MAD, nous ne pouvons pas louer à perte. Merci pour votre compréhension.`;
  }
  return `Salam Alaykoum! Merci pour votre proposition de ${offeredPrice} MAD. Vu la haute saison et la qualité de la ${car.make} ${car.model}, notre meilleur effort serait de ${counterPrice} MAD/jour. Qu'en dites-vous? 😊`;
}

export const negotiationService = {
  async open(input: OpenNegotiationInput, renterId: string) {
    const car = await carRepository.findById(input.carId);
    if (!car) throw new NotFoundError("Véhicule non trouvé.");
    const renter = await userRepository.findById(renterId);
    if (!renter) throw new NotFoundError("Utilisateur non trouvé.");

    const history: HistoryEntry[] = [
      {
        price: input.offeredPrice,
        offeredBy: "renter",
        timestamp: new Date().toISOString(),
        message: `Salam! Je propose un tarif de ${input.offeredPrice} MAD/jour au lieu de ${car.basePrice} MAD.`,
      },
    ];

    const negotiation = await negotiationRepository.create({
      car: { connect: { id: car.id } },
      renter: { connect: { id: renter.id } },
      initialPrice: car.basePrice,
      offeredPrice: input.offeredPrice,
      currentOfferBy: "renter",
      status: "open",
      history: history as any,
    });

    await messageRepository.create({
      negotiationId: negotiation.id,
      senderId: "system",
      senderName: "KhtaarCar Bot",
      text: `Négociation lancée pour ${car.make} ${car.model}. Prix catalogue: ${car.basePrice} MAD. Votre offre: ${input.offeredPrice} MAD/jour.`,
      isSystem: true,
    });

    return negotiation;
  },

  async counter(id: string, input: CounterOfferInput, renterId: string, renterName: string) {
    const negotiation = await negotiationRepository.findById(id);
    if (!negotiation) throw new NotFoundError("Négociation non trouvée.");
    const car = negotiation.car;

    const history = (negotiation.history as unknown as HistoryEntry[]) ?? [];
    history.push({
      price: input.offeredPrice,
      offeredBy: "renter",
      timestamp: new Date().toISOString(),
      message: input.message || `Nouvelle offre de ${input.offeredPrice} MAD/jour.`,
    });

    await messageRepository.create({
      negotiationId: negotiation.id,
      senderId: renterId,
      senderName: renterName,
      text: input.message || `Je propose ${input.offeredPrice} MAD/jour.`,
    });

    const { decision, counterPrice } = decide(input.offeredPrice, car.basePrice, car.minPrice);
    const responseText = await generateAgencyReply({
      car,
      history,
      offeredPrice: input.offeredPrice,
      message: input.message,
      decision,
      counterPrice,
      renterName,
    });

    let status: "open" | "accepted" | "declined" = "open";
    let currentOfferBy: "renter" | "agency" = "renter";
    if (decision === "accept") {
      status = "accepted";
    } else if (decision === "decline") {
      status = "declined";
    } else {
      currentOfferBy = "agency";
      history.push({
        price: counterPrice,
        offeredBy: "agency",
        timestamp: new Date().toISOString(),
        message: responseText,
      });
    }

    const updated = await negotiationRepository.update(id, {
      offeredPrice: input.offeredPrice,
      currentOfferBy,
      status,
      history: history as any,
    });

    await messageRepository.create({
      negotiationId: negotiation.id,
      senderId: car.agencyId,
      senderName: car.agency.name,
      text: responseText,
    });

    await notificationService.notifyUser(
      renterId,
      `Négociation KhtaarCar: ${car.model}`,
      `L'agence a répondu pour la ${car.make}: ${decision === "accept" ? "Proposition validée!" : "Contre-proposition envoyée."}`,
      "negotiation"
    );

    return updated;
  },

  async setStatus(id: string, status: "open" | "accepted" | "declined" | "converted") {
    const negotiation = await negotiationRepository.findById(id);
    if (!negotiation) throw new NotFoundError("Négociation non trouvée.");

    const updated = await negotiationRepository.update(id, { status });

    if (status === "accepted") {
      await messageRepository.create({
        negotiationId: id,
        senderId: "system",
        senderName: "KhtaarCar Bot",
        text: `Négociation conclue avec succès à ${negotiation.offeredPrice} MAD/jour! Vous pouvez désormais finaliser votre réservation.`,
        isSystem: true,
      });
    }

    return updated;
  },

  listMessages(negotiationId: string) {
    return messageRepository.findByNegotiation(negotiationId);
  },
};
