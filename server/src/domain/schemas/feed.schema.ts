import { z } from "zod";

const httpsUrl = z
  .string()
  .trim()
  .url("Lien invalide.")
  .refine((v) => v.startsWith("https://"), "Les médias doivent être servis en HTTPS.");

/**
 * Note what is absent from the comment schema: an author name.
 *
 * The previous version took `user` from the request body, so anyone could
 * post a comment under anyone's name. The author is now resolved from the
 * access token, server-side, and cannot be influenced by the client.
 */
export const createPostSchema = z
  .object({
    imageUrl: httpsUrl.optional(),
    videoUrl: httpsUrl.optional(),
    title: z.string().trim().min(2, "Un titre est requis.").max(120),
    caption: z.string().trim().max(1000).optional(),
    carId: z.string().min(1).optional(),
    pinned: z.coerce.boolean().default(false),
  })
  .refine((v) => Boolean(v.imageUrl || v.videoUrl), {
    path: ["imageUrl"],
    message: "Une photo ou une vidéo est requise.",
  });
export type CreatePostInput = z.infer<typeof createPostSchema>;

export const updatePostSchema = z
  .object({
    title: z.string().trim().min(2).max(120).optional(),
    caption: z.string().trim().max(1000).optional(),
    carId: z.string().min(1).nullable().optional(),
    pinned: z.coerce.boolean().optional(),
    published: z.coerce.boolean().optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), "Aucune modification fournie.");
export type UpdatePostInput = z.infer<typeof updatePostSchema>;

export const feedQuerySchema = z.object({
  agencyId: z.string().optional(),
  carId: z.string().optional(),
  sort: z.enum(["recent", "popular"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export type FeedQuery = z.infer<typeof feedQuerySchema>;

export const feedCommentSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Votre commentaire est vide.")
    .max(500, "Votre commentaire est trop long."),
});
export type FeedCommentInput = z.infer<typeof feedCommentSchema>;
