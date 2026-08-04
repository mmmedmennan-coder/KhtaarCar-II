import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { Body, Button, Field, Heading } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useNavigation } from "../../navigation/NavigationContext";
import { useAuth } from "./AuthContext";
import { useAuthForm, validateRegister, type RegisterValues } from "./useAuthForm";

const INITIAL: RegisterValues = {
  email: "",
  password: "",
  name: "",
  phone: "",
  role: "renter",
  agencyName: "",
  agencyCity: "",
};

export function RegisterScreen() {
  const theme = useTheme();
  const { register } = useAuth();
  const { replace, goBack } = useNavigation();
  const form = useAuthForm<RegisterValues>(INITIAL, validateRegister);
  const [step, setStep] = useState<"role" | "details">("role");

  async function handleSubmit() {
    await form.submit(async (values) => {
      await register({
        email: values.email,
        password: values.password,
        name: values.name,
        phone: values.phone,
        role: values.role,
        ...(values.role === "agency"
          ? { agencyName: values.agencyName, agencyCity: values.agencyCity }
          : {}),
      });
      // Signup already dispatched a code; go straight to confirming it.
      replace("verifyIdentity", undefined);
    });
  }

  if (step === "role") {
    return (
      <ScrollView contentContainerStyle={{ padding: theme.spacing.xl }}>
        <Heading>Créer un compte</Heading>
        <Body muted style={{ marginBottom: theme.spacing.xl }}>
          Comment comptez-vous utiliser KhtaarCar ?
        </Body>

        <RoleOption
          title="Je loue un véhicule"
          description="Recherchez, négociez et réservez auprès d'agences vérifiées."
          selected={form.values.role === "renter"}
          onPress={() => form.setField("role", "renter")}
        />
        <RoleOption
          title="Je suis une société de location"
          description="Publiez votre flotte et gérez vos demandes."
          selected={form.values.role === "agency"}
          onPress={() => form.setField("role", "agency")}
        />

        <View style={{ marginTop: theme.spacing.xl }}>
          <Button label="Continuer" onPress={() => setStep("details")} fullWidth />
        </View>
        <View style={{ marginTop: theme.spacing.md, alignItems: "center" }}>
          <Button label="J'ai déjà un compte" variant="ghost" onPress={goBack} />
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: theme.spacing.xl }}
      keyboardShouldPersistTaps="handled"
    >
      <Heading>Vos informations</Heading>

      {form.formError ? (
        <Body style={{ color: theme.colors.danger, marginBottom: theme.spacing.lg }}>
          {form.formError}
        </Body>
      ) : null}

      <Field
        label="Nom complet"
        testID="register-name"
        value={form.values.name}
        onChangeText={(v) => form.setField("name", v)}
        error={form.errors.name}
        autoCapitalize="words"
      />
      <Field
        label="Adresse e-mail"
        testID="register-email"
        value={form.values.email}
        onChangeText={(v) => form.setField("email", v)}
        error={form.errors.email}
        keyboardType="email-address"
        autoCapitalize="none"
      />
      <Field
        label="Téléphone"
        testID="register-phone"
        value={form.values.phone}
        onChangeText={(v) => form.setField("phone", v)}
        error={form.errors.phone}
        keyboardType="phone-pad"
        placeholder="06 12 34 56 78"
      />
      <Field
        label="Mot de passe"
        testID="register-password"
        value={form.values.password}
        onChangeText={(v) => form.setField("password", v)}
        error={form.errors.password}
        secureTextEntry
        autoCapitalize="none"
      />

      {form.values.role === "agency" ? (
        <>
          <Field
            label="Nom de l'agence"
            testID="register-agency-name"
            value={form.values.agencyName}
            onChangeText={(v) => form.setField("agencyName", v)}
            error={form.errors.agencyName}
          />
          <Field
            label="Ville"
            testID="register-agency-city"
            value={form.values.agencyCity}
            onChangeText={(v) => form.setField("agencyCity", v)}
            error={form.errors.agencyCity}
          />
        </>
      ) : null}

      <Button
        label="Créer mon compte"
        testID="register-submit"
        onPress={handleSubmit}
        loading={form.isSubmitting}
        fullWidth
      />
      <View style={{ marginTop: theme.spacing.md, alignItems: "center" }}>
        <Button label="Retour" variant="ghost" onPress={() => setStep("role")} />
      </View>
    </ScrollView>
  );
}

function RoleOption({
  title,
  description,
  selected,
  onPress,
}: {
  title: string;
  description: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        borderWidth: 1,
        borderColor: selected ? theme.colors.primary : theme.colors.border,
        backgroundColor: selected ? `${theme.colors.primary}12` : theme.colors.surface,
        borderRadius: theme.radius.lg,
        padding: theme.spacing.lg,
        marginBottom: theme.spacing.md,
      }}
    >
      <Text style={{ color: theme.colors.text, fontSize: theme.fontSize.md, fontWeight: "600" }}>
        {title}
      </Text>
      <Text style={{ color: theme.colors.textMuted, fontSize: theme.fontSize.sm, marginTop: 4 }}>
        {description}
      </Text>
    </Pressable>
  );
}
