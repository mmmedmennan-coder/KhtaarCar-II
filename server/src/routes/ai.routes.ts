import { Router } from "express";
import { z } from "zod";
import { getGeminiClient } from "../lib/gemini";
import { validate } from "../middleware/validate";
import { asyncHandler } from "../middleware/errorHandler";

export const aiRouter = Router();

const suggestPriceSchema = z.object({
  city: z.string().trim().optional(),
  category: z.string().trim().optional(),
  year: z.coerce.number().optional(),
  condition: z.string().trim().optional(),
  make: z.string().trim().optional(),
  model: z.string().trim().optional(),
});

const CATEGORY_BASELINES: Record<string, number> = {
  SUV: 850,
  Luxury: 1200,
  Electric: 900,
  Sedan: 500,
  Economy: 350,
};

function fallbackEstimate(input: z.infer<typeof suggestPriceSchema>): string {
  const baseEstimate = CATEGORY_BASELINES[input.category ?? ""] ?? 350;
  return `### 🇲🇦 KhtaarCar IA - Analyse du Marché Marocain

Voici notre estimation automatique pré-saisie pour votre **${input.make} ${input.model} (${input.year})** à **${input.city}** :

* **Tarif Journalier Conseillé** : **${baseEstimate} MAD / jour**
* **Fourchette de Négociation** : **${Math.round(baseEstimate * 0.8)} MAD** (Min pour séjours longs) à **${Math.round(baseEstimate * 1.35)} MAD** (Haute saison estivale/fêtes)

#### 📈 Conseils Stratégiques de l'Atlas :
1. **Forte Saisonnalité** : Les villes côtières comme Casablanca, Tanger et Agadir connaissent une hausse de trafic de 40% de Juin à Septembre.
2. **La Règle d'Or de la Négociation Directe** : Prévoyez 15% de marge dans votre prix d'affichage pour permettre aux locataires de négocier.
3. **Assurance Tous Risques** : Au Maroc, les locataires préfèrent louer l'esprit tranquille. Mentionnez l'assurance dans vos annonces !`;
}

aiRouter.post(
  "/suggest-price",
  validate(suggestPriceSchema),
  asyncHandler(async (req, res) => {
    const client = getGeminiClient();
    if (client) {
      try {
        const { city, category, year, condition, make, model } = req.body;
        const prompt = `L'utilisateur souhaite louer ou lister sa voiture en location au Maroc.
Marque: ${make || "Dacia"}, Modèle: ${model || "Sandero"}, Année: ${year || 2022}, Catégorie: ${category || "Economy"}, Ville: ${city || "Casablanca"}, État: ${condition || "Excellent"}.
Fournit une estimation experte du tarif optimal de location par jour en MAD, une fourchette min/max, et 3 conseils stratégiques adaptés au marché marocain. Format markdown avec emojis, en français.`;

        const response = await client.models.generateContent({
          model: "gemini-3.5-flash",
          contents: prompt,
          config: { temperature: 0.7 },
        });

        if (response.text) {
          res.json({ result: response.text });
          return;
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error("Gemini suggest-price failed, using fallback:", err);
      }
    }

    res.json({ result: fallbackEstimate(req.body) });
  })
);
