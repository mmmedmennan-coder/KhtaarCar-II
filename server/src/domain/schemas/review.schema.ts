import { z } from "zod";

export const createReviewSchema = z.object({
  carId: z.string().min(1),
  rating: z.coerce.number().int().min(1).max(5),
  text: z.string().trim().min(1).max(1000),
});
