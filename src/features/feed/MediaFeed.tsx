import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Heart, MessageCircle, Pin, Trash2 } from "lucide-react";
import { Badge } from "../../shared/components/ui/Badge";
import { Button } from "../../shared/components/ui/Button";
import { Card } from "../../shared/components/ui/Card";
import { EmptyState } from "../../shared/components/ui/EmptyState";
import { Input } from "../../shared/components/ui/Input";
import { Skeleton } from "../../shared/components/ui/Skeleton";
import { useToast } from "../../shared/components/ui/Toast";
import { useAuth } from "../../shared/hooks/useAuth";
import { applyLike, feedApi, type FeedPost } from "../../shared/api/feed";
import { formatRelative } from "../../../shared/format";
import { cn } from "../../shared/lib/cn";

/**
 * Instagram-style feed for an agency profile.
 *
 * `likedByViewer` comes from the server per request rather than being stored
 * on the post, which is what makes the heart reflect *your* state instead of
 * a global counter — the flaw in the original implementation.
 */
export function MediaFeed({
  agencyId,
  onOpenCar,
}: {
  agencyId?: string;
  onOpenCar?: (carId: string) => void;
}) {
  const { user, isLoggedIn } = useAuth();
  const { toast } = useToast();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<"recent" | "popular">("recent");
  const [commentFor, setCommentFor] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");

  const isOwner = user?.role === "agency" && user.agencyId === agencyId;

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await feedApi.list({ sort, ...(agencyId ? { agencyId } : {}) });
      setPosts(data.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger le fil.");
    } finally {
      setLoading(false);
    }
  }, [agencyId, sort]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleLike(post: FeedPost) {
    if (!isLoggedIn) {
      toast({ title: "Connectez-vous pour aimer cette publication", variant: "info" });
      return;
    }

    const next = !post.likedByViewer;
    const previous = posts;
    setPosts((prev) => prev.map((p) => (p.id === post.id ? applyLike(p, next) : p)));

    try {
      const result = await feedApi.setLike(post.id, next);
      // Reconcile with the server's authoritative count.
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, likeCount: result.likeCount, likedByViewer: result.likedByViewer }
            : p
        )
      );
    } catch {
      setPosts(previous);
      toast({ title: "Action impossible", variant: "error" });
    }
  }

  async function submitComment(post: FeedPost) {
    const text = commentText.trim();
    if (!text) return;

    try {
      await feedApi.comment(post.id, text);
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, commentCount: p.commentCount + 1 } : p))
      );
      setCommentText("");
      setCommentFor(null);
      toast({ title: "Commentaire publié", variant: "success" });
    } catch (err) {
      toast({
        title: "Publication impossible",
        description: err instanceof Error ? err.message : "Réessayez.",
        variant: "error",
      });
    }
  }

  async function togglePin(post: FeedPost) {
    try {
      const updated = await feedApi.update(post.id, { pinned: !post.pinned });
      setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, pinned: updated.pinned } : p)));
      await load();
    } catch {
      toast({ title: "Action impossible", variant: "error" });
    }
  }

  async function remove(post: FeedPost) {
    if (!window.confirm("Supprimer définitivement cette publication ?")) return;
    try {
      await feedApi.remove(post.id);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      toast({ title: "Publication supprimée", variant: "success" });
    } catch {
      toast({ title: "Suppression impossible", variant: "error" });
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-4 px-4 py-6">
      <header className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl font-semibold" style={{ color: "var(--text-primary)" }}>
          Actualités
        </h2>
        <div className="flex gap-1">
          {(["recent", "popular"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={sort === option}
              onClick={() => setSort(option)}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-medium transition-colors",
                sort === option
                  ? "bg-[var(--accent)] text-[var(--accent-contrast)]"
                  : "bg-[var(--surface-hover)] text-[var(--text-secondary)]"
              )}
            >
              {option === "recent" ? "Récent" : "Populaire"}
            </button>
          ))}
        </div>
      </header>

      {error && (
        <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500" role="alert">
          {error}
        </p>
      )}

      {isLoading ? (
        <div className="flex flex-col gap-4">
          {[0, 1].map((i) => (
            <Skeleton key={i} className="h-72" />
          ))}
        </div>
      ) : posts.length === 0 ? (
        <EmptyState
          title="Aucune publication"
          description={
            isOwner
              ? "Publiez vos véhicules en photo ou en vidéo pour attirer des locataires."
              : "Cette agence n'a encore rien publié."
          }
        />
      ) : (
        <ul className="flex flex-col gap-5">
          {posts.map((post) => (
            <li key={post.id}>
              <Card className="overflow-hidden p-0">
                <header className="flex items-center gap-2 p-3">
                  {post.agencyLogo ? (
                    <img src={post.agencyLogo} alt="" className="h-8 w-8 rounded-full object-cover" />
                  ) : (
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold"
                      style={{ background: "var(--surface-hover)", color: "var(--text-secondary)" }}
                    >
                      {post.agencyName.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="flex items-center gap-1 text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                    {post.agencyName}
                    {post.agencyVerified && (
                      <BadgeCheck size={14} className="text-sky-500" aria-label="Agence vérifiée" />
                    )}
                  </span>
                  {post.pinned && <Badge tone="accent">Épinglé</Badge>}
                  {!post.published && <Badge tone="warning">Masqué</Badge>}
                  <span className="ml-auto text-xs" style={{ color: "var(--text-tertiary)" }}>
                    {formatRelative(post.createdAt)}
                  </span>
                </header>

                {post.videoUrl ? (
                  <video
                    src={post.videoUrl}
                    poster={post.imageUrl}
                    controls
                    playsInline
                    className="aspect-square w-full bg-black object-cover"
                  />
                ) : (
                  <img
                    src={post.imageUrl}
                    alt={post.title}
                    className="aspect-square w-full object-cover"
                    loading="lazy"
                  />
                )}

                <div className="flex flex-col gap-2 p-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => toggleLike(post)}
                      aria-pressed={post.likedByViewer}
                      aria-label={post.likedByViewer ? "Ne plus aimer" : "Aimer"}
                      className="inline-flex items-center gap-1 text-sm"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <Heart
                        size={18}
                        className={cn(post.likedByViewer && "fill-red-500 text-red-500")}
                        aria-hidden="true"
                      />
                      {post.likeCount}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setCommentFor(commentFor === post.id ? null : post.id);
                        setCommentText("");
                      }}
                      className="inline-flex items-center gap-1 text-sm"
                      style={{ color: "var(--text-secondary)" }}
                    >
                      <MessageCircle size={18} aria-hidden="true" />
                      {post.commentCount}
                    </button>

                    <span className="ml-auto text-xs" style={{ color: "var(--text-tertiary)" }}>
                      {post.views} vue(s)
                    </span>

                    {isOwner && (
                      <>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => togglePin(post)}
                          aria-label={post.pinned ? "Désépingler" : "Épingler"}
                        >
                          <Pin size={14} aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => remove(post)}
                          aria-label="Supprimer la publication"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </Button>
                      </>
                    )}
                  </div>

                  <p className="text-sm" style={{ color: "var(--text-primary)" }}>
                    <strong>{post.title}</strong>
                    {post.caption && <> — {post.caption}</>}
                  </p>

                  {post.carId && onOpenCar && (
                    <Button size="sm" variant="outline" onClick={() => onOpenCar(post.carId!)}>
                      Voir ce véhicule
                    </Button>
                  )}

                  {commentFor === post.id && (
                    <div className="flex items-end gap-2">
                      <div className="flex-1">
                        <Input
                          label="Votre commentaire"
                          value={commentText}
                          onChange={(e) => setCommentText(e.target.value)}
                          maxLength={500}
                        />
                      </div>
                      <Button
                        size="sm"
                        onClick={() => submitComment(post)}
                        disabled={commentText.trim() === "" || !isLoggedIn}
                      >
                        Envoyer
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
