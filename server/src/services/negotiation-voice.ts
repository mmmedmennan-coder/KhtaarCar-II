import { getGeminiClient } from "../lib/gemini";
import type { NegotiationDecision } from "./negotiation-policy";

/**
 * Wording for the agency's automatic reply.
 *
 * The *decision* is made by `negotiation-policy` and is entirely
 * deterministic. This module only phrases it. That split matters: when the
 * AI is unavailable, misconfigured, or returns nonsense, the negotiation
 * still behaves identically — only the prose is templated instead of
 * generated. The model is never allowed to change the price.
 */

export interface VoiceInput {
  car: { make: string; model: string; city: string; basePrice: number; minPrice: number };
  renterName: string;
  offeredPrice: number;
  renterMessage?: string;
  decision: NegotiationDecision;
  counterPrice: number;
}

export async function composeAgencyReply(input: VoiceInput): Promise<string> {
  const generated = await tryGenerate(input);
  return generated ?? templateReply(input);
}

async function tryGenerate(input: VoiceInput): Promise<string | null> {
  const client = getGeminiClient();
  if (!client) return null;

  const { car, renterName, offeredPrice, renterMessage, decision, counterPrice } = input;

  const outcome =
    decision === "accept"
      ? `We are ACCEPTING the offer of ${offeredPrice} MAD/day.`
      : decision === "decline"
        ? "We are DECLINING this offer politely."
        : `We are COUNTER-OFFERING at exactly ${counterPrice} MAD/day.`;

  // The floor is given as context so the tone can be firm near it, but the
  // prompt forbids stating it — and the price is fixed by the caller anyway.
  const systemInstruction = `You are Khalid, a warm and professional Moroccan car rental agency owner.
Vehicle: ${car.make} ${car.model} in ${car.city}. List price: ${car.basePrice} MAD/day.
CONFIDENTIAL, never reveal or hint at this number: your floor is ${car.minPrice} MAD/day.
Renter: ${renterName}. Their offer: ${offeredPrice} MAD/day. Their message: "${renterMessage ?? "(none)"}".
Decision already made by the agency: ${outcome}

Write the agency's reply.
- Warm professional French with a Moroccan greeting; concise, 2-3 sentences.
- State ONLY the price given in the decision above. Never invent a different number.
- Never mention the floor, the word "minimum", or any internal policy.
Respond as raw JSON: { "message": "..." }`;

  try {
    const response = await client.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Reply to ${renterName}.`,
      config: { systemInstruction, responseMimeType: "application/json", temperature: 0.7 },
    });

    const parsed = JSON.parse(response.text || "{}") as { message?: unknown };
    if (typeof parsed.message !== "string" || parsed.message.trim().length === 0) return null;

    const message = parsed.message.trim();

    // Last line of defence: if the model leaked the floor despite the
    // instruction, throw the whole reply away and use the template.
    if (message.includes(String(car.minPrice)) && decision !== "decline") return null;
    // And if it invented a price we never authorised, likewise.
    if (decision === "counter" && !message.includes(String(counterPrice))) return null;

    return message;
  } catch {
    // Any failure — network, quota, malformed JSON — falls back silently.
    // A negotiation must not break because a language model did.
    return null;
  }
}

function templateReply({
  car,
  renterName,
  offeredPrice,
  decision,
  counterPrice,
}: VoiceInput): string {
  switch (decision) {
    case "accept":
      return `Salam ${renterName} ! C'est d'accord pour ${offeredPrice} MAD/jour. Nous préparons le contrat pour la ${car.make} ${car.model} à ${car.city}.`;
    case "decline":
      return `Salam ${renterName}. Merci pour votre proposition, mais ${offeredPrice} MAD/jour ne nous permet pas de couvrir nos frais pour la ${car.make} ${car.model}. Le prix catalogue est de ${car.basePrice} MAD/jour.`;
    case "counter":
      return `Salam ${renterName} ! Merci pour votre offre. Pour la ${car.make} ${car.model}, notre meilleure proposition est de ${counterPrice} MAD/jour. Qu'en pensez-vous ?`;
    default: {
      const never: never = decision;
      return never;
    }
  }
}
