import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Badge, Body, Card, EmptyState, ErrorState, Heading, Loading } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useApi } from "../../api";
import { ApiError } from "../../api/client";
import { useRouteParams } from "../../navigation/NavigationContext";
import { useAuth } from "../auth/AuthContext";
import { applyLikeToList, createFeedApi, type FeedPost } from "../../api/feed";
import { formatRelative } from "../../../../shared/format";

export function FeedScreen() {
  const theme = useTheme();
  const client = useApi();
  const { isLoggedIn } = useAuth();
  const params = useRouteParams<"feed">();
  const api = useMemo(() => createFeedApi(client), [client]);

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.list(params?.agencyId ? { agencyId: params.agencyId } : {});
      setPosts(data.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Impossible de charger le fil.");
    } finally {
      setLoading(false);
    }
  }, [api, params?.agencyId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleLike(post: FeedPost) {
    if (!isLoggedIn) {
      setError("Connectez-vous pour aimer cette publication.");
      return;
    }

    const next = !post.likedByViewer;
    const previous = posts;
    setPosts((prev) => applyLikeToList(prev, post.id, next));

    try {
      const result = await api.setLike(post.id, next);
      // Reconcile against the server's authoritative count.
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, likeCount: result.likeCount, likedByViewer: result.likedByViewer }
            : p
        )
      );
    } catch {
      setPosts(previous);
    }
  }

  if (isLoading && posts.length === 0) return <Loading label="Chargement du fil…" />;
  if (error && posts.length === 0) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <ScrollView
      contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.lg }}
      refreshControl={<RefreshControl refreshing={isLoading} onRefresh={() => void load()} />}
    >
      <Heading>Actualités</Heading>

      {error ? <Body style={{ color: theme.colors.danger }}>{error}</Body> : null}

      {posts.length === 0 ? (
        <EmptyState
          title="Aucune publication"
          description="Les agences publient ici leurs véhicules en photo et en vidéo."
        />
      ) : (
        posts.map((post) => (
          <Card key={post.id} style={{ gap: theme.spacing.sm, padding: 0, overflow: "hidden" }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: theme.spacing.sm,
                padding: theme.spacing.md,
              }}
            >
              <Body style={{ flex: 1 }}>{post.agencyName}</Body>
              {post.pinned ? <Badge label="Épinglé" tone="info" /> : null}
              <Body muted style={{ fontSize: theme.fontSize.xs }}>
                {formatRelative(post.createdAt)}
              </Body>
            </View>

            <Image
              source={{ uri: post.imageUrl }}
              style={{ width: "100%", aspectRatio: 1 }}
              resizeMode="cover"
              accessibilityLabel={post.title}
            />

            <View style={{ padding: theme.spacing.md, gap: theme.spacing.xs }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: theme.spacing.lg }}>
                <Pressable
                  onPress={() => void toggleLike(post)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: post.likedByViewer }}
                  accessibilityLabel={post.likedByViewer ? "Ne plus aimer" : "Aimer"}
                  hitSlop={8}
                >
                  <Body style={{ color: post.likedByViewer ? theme.colors.danger : theme.colors.text }}>
                    {post.likedByViewer ? "♥" : "♡"} {post.likeCount}
                  </Body>
                </Pressable>
                <Body muted>💬 {post.commentCount}</Body>
                <Body muted style={{ marginLeft: "auto" }}>
                  {post.views} vue(s)
                </Body>
              </View>

              <Body>{post.title}</Body>
              {post.caption ? <Body muted>{post.caption}</Body> : null}
            </View>
          </Card>
        ))
      )}
    </ScrollView>
  );
}
