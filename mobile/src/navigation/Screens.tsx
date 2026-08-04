import React from "react";
import { ScrollView, View } from "react-native";
import { Body, Button, EmptyState, Heading } from "../components/ui";
import { useTheme } from "../theme/ThemeContext";
import { useNavigation } from "./NavigationContext";
import type { ScreenName } from "./router";
import { LoginScreen } from "../features/auth/LoginScreen";
import { RegisterScreen } from "../features/auth/RegisterScreen";
import { VerifyIdentityScreen } from "../features/auth/VerifyIdentityScreen";
import { useAuth } from "../features/auth/AuthContext";
import { FleetScreen } from "../features/fleet/FleetScreen";
import { BookingsScreen } from "../features/booking/BookingsScreen";
import { ChatScreen } from "../features/chat/ChatScreen";
import { ReviewsScreen } from "../features/reviews/ReviewsScreen";
import { NotificationsScreen } from "../features/notifications/NotificationsScreen";
import { FeedScreen } from "../features/feed/FeedScreen";
import { AdminScreen } from "../features/admin/AdminScreen";

/**
 * Screen registry.
 *
 * Partial by design: each feature module registers its screens here as it
 * lands, and anything not yet built falls through to a clearly-labelled
 * placeholder instead of crashing the app or silently rendering nothing.
 */
type ScreenComponent = () => React.JSX.Element;

const SCREENS: Partial<Record<ScreenName, ScreenComponent>> = {
  browse: BrowsePlaceholder,
  login: LoginScreen,
  register: RegisterScreen,
  verifyIdentity: VerifyIdentityScreen,
  profile: ProfileScreen,
  agencyFleet: FleetScreen,
  bookings: BookingsScreen,
  chat: ChatScreen,
  reviews: ReviewsScreen,
  notifications: NotificationsScreen,
  feed: FeedScreen,
  admin: AdminScreen,
};

export function registerScreen(name: ScreenName, component: ScreenComponent): void {
  SCREENS[name] = component;
}

export function ScreenRenderer() {
  const { route } = useNavigation();
  const Screen = SCREENS[route.name];

  if (!Screen) return <ComingSoon name={route.name} />;
  return <Screen />;
}

function ComingSoon({ name }: { name: ScreenName }) {
  return (
    <EmptyState
      title="Bientôt disponible"
      description={`L'écran « ${name} » fait partie d'un module en cours de développement.`}
    />
  );
}

function BrowsePlaceholder() {
  const theme = useTheme();
  const { navigate } = useNavigation();
  const { isLoggedIn, user, capabilities } = useAuth();

  return (
    <ScrollView contentContainerStyle={{ padding: theme.spacing.xl, gap: theme.spacing.lg }}>
      <Heading>KhtaarCar</Heading>
      <Body muted>
        Location et vente de véhicules au Maroc, avec négociation directe entre locataires et
        agences.
      </Body>

      {isLoggedIn ? (
        <View style={{ gap: theme.spacing.md }}>
          <Body>Bonjour {user?.name}.</Body>
          {capabilities.blockedReason ? (
            <Body style={{ color: theme.colors.warning }}>{capabilities.blockedReason}</Body>
          ) : null}
          <Button label="Mes réservations" onPress={() => navigate("bookings", undefined)} fullWidth />
          <Button
            label="Notifications"
            variant="secondary"
            onPress={() => navigate("notifications", undefined)}
            fullWidth
          />
          <Button
            label="Mon profil"
            variant="secondary"
            onPress={() => navigate("profile", undefined)}
            fullWidth
          />
        </View>
      ) : (
        <View style={{ gap: theme.spacing.md }}>
          <Button label="Se connecter" onPress={() => navigate("login", undefined)} fullWidth />
          <Button
            label="Créer un compte"
            variant="secondary"
            onPress={() => navigate("register", undefined)}
            fullWidth
          />
        </View>
      )}
    </ScrollView>
  );
}

function ProfileScreen() {
  const theme = useTheme();
  const { user, logout } = useAuth();
  const { navigate, reset } = useNavigation();

  if (!user) {
    return <EmptyState title="Non connecté" description="Connectez-vous pour voir votre profil." />;
  }

  return (
    <ScrollView contentContainerStyle={{ padding: theme.spacing.xl, gap: theme.spacing.lg }}>
      <Heading>{user.name}</Heading>
      <Body muted>{user.email}</Body>
      <Body muted>{user.phone}</Body>

      <Button
        label="Vérification d'identité"
        variant="secondary"
        onPress={() => navigate("verifyIdentity", undefined)}
        fullWidth
      />
      {user.role === "agency" ? (
        <Button
          label="Ma flotte"
          variant="secondary"
          onPress={() => navigate("agencyFleet", undefined)}
          fullWidth
        />
      ) : null}
      {user.role === "admin" || user.role === "superadmin" ? (
        <Button
          label="Administration"
          variant="secondary"
          onPress={() => navigate("admin", undefined)}
          fullWidth
        />
      ) : null}
      <Button
        label="Se déconnecter"
        variant="danger"
        onPress={async () => {
          await logout();
          reset("browse", undefined);
        }}
        fullWidth
      />
    </ScrollView>
  );
}
