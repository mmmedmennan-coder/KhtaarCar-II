import { z } from "zod";

export const feedCommentSchema = z.object({
  user: z.string().trim().min(1).max(80).default("Client Volant"),
  text: z.string().trim().min(1).max(500),
});
