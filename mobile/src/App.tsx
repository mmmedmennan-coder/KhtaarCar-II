import { useMemo, useRef } from "react";
import { Pressable, SafeAreaView, StatusBar, Text, View } from "react-native";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Loading } from "./components/ui";
import { ApiProvider, createAppApiClient } from "./api";
import { createAuthApi } from "./api/auth";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { NavigationProvider, useNavigation } from "./navigation/NavigationContext";
import { ScreenRenderer } from "./navigation/Screens";
import { ThemeProvider, useTheme } from "./theme/ThemeContext";
import { createMemoryStorage, createPersistentTokenStore, type SecureStorage } from "./lib/storage";

/**
 * Root component.
 *
 * Storage is a prop rather than a hard import so the app can be mounted in a
 * test (or a Storybook-style harness) with an in-memory backend, and so the
 * native keystore module can be swapped without touching feature code.
 */
export default function App({ storage }: { storage?: SecureStorage } = {}) {
  // Created once: re-creating the token store would drop the in-memory
  // access-token cache on every render and thrash the native bridge.
  const stableStorage = useRef(storage ?? createMemoryStorage()).current;

  const { client, authApi } = useMemo(() => {
    const tokens = createPersistentTokenStore(stableStorage);
    const apiClient = createAppApiClient(tokens);
    return { client: apiClient, authApi: createAuthApi(apiClient, tokens) };
  }, [stableStorage]);

  return (
    <ErrorBoundary>
      <ThemeProvider storage={stableStorage}>
        <ApiProvider client={client}>
          <AuthProvider authApi={authApi}>
            <NavigationProvider>
              <AppShell />
            </NavigationProvider>
          </AuthProvider>
        </ApiProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

function AppShell() {
  const theme = useTheme();
  const { isRestoring } = useAuth();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.surfaceSunken }}>
      <StatusBar barStyle={theme.name === "dark" ? "light-content" : "dark-content"} />
      <NavBar />
      <View style={{ flex: 1 }}>{isRestoring ? <Loading label="Chargement de votre session…" /> : <ScreenRenderer />}</View>
    </SafeAreaView>
  );
}

function NavBar() {
  const theme = useTheme();
  const { canGoBack, goBack } = useNavigation();

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: theme.spacing.md,
        paddingHorizontal: theme.spacing.lg,
        paddingVertical: theme.spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
        backgroundColor: theme.colors.surface,
      }}
    >
      {canGoBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retour"
          onPress={goBack}
          hitSlop={12}
        >
          <Text style={{ color: theme.colors.primary, fontSize: theme.fontSize.md }}>‹ Retour</Text>
        </Pressable>
      ) : null}
      <Text style={{ color: theme.colors.text, fontSize: theme.fontSize.md, fontWeight: "700" }}>
        KhtaarCar
      </Text>
    </View>
  );
}
