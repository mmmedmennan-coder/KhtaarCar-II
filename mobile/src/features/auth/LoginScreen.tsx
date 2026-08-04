import { ScrollView, View } from "react-native";
import { Body, Button, Field, Heading } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useNavigation, useRouteParams } from "../../navigation/NavigationContext";
import { useAuth } from "./AuthContext";
import { useAuthForm, validateLogin, type LoginValues } from "./useAuthForm";

const INITIAL: LoginValues = { email: "", password: "" };

export function LoginScreen() {
  const theme = useTheme();
  const { login } = useAuth();
  const { replace, navigate, popTo } = useNavigation();
  const params = useRouteParams<"login">();
  const form = useAuthForm<LoginValues>(INITIAL, validateLogin);

  async function handleSubmit() {
    await form.submit(async (values) => {
      await login(values.email, values.password);
      // Send the user where they were headed, or to browse if they opened
      // the login screen directly.
      if (params?.redirectTo) popTo(params.redirectTo);
      else replace("browse", undefined);
    });
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: theme.spacing.xl }}
      keyboardShouldPersistTaps="handled"
    >
      <Heading>Connexion</Heading>
      <Body muted style={{ marginBottom: theme.spacing.xl }}>
        Accédez à vos réservations et à vos négociations.
      </Body>

      {form.formError ? (
        <Body style={{ color: theme.colors.danger, marginBottom: theme.spacing.lg }}>
          {form.formError}
        </Body>
      ) : null}

      <Field
        label="Adresse e-mail"
        testID="login-email"
        value={form.values.email}
        onChangeText={(v) => form.setField("email", v)}
        error={form.errors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        placeholder="vous@exemple.ma"
      />

      <Field
        label="Mot de passe"
        testID="login-password"
        value={form.values.password}
        onChangeText={(v) => form.setField("password", v)}
        error={form.errors.password}
        secureTextEntry
        autoCapitalize="none"
      />

      <Button
        label="Se connecter"
        testID="login-submit"
        onPress={handleSubmit}
        loading={form.isSubmitting}
        fullWidth
      />

      <View style={{ marginTop: theme.spacing.xl, alignItems: "center" }}>
        <Button
          label="Créer un compte"
          variant="ghost"
          onPress={() => navigate("register", undefined)}
        />
      </View>
    </ScrollView>
  );
}
