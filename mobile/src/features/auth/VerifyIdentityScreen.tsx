import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { Badge, Body, Button, Card, Field, Heading, type BadgeTone } from "../../components/ui";
import { useTheme } from "../../theme/ThemeContext";
import { useNavigation } from "../../navigation/NavigationContext";
import { useApi } from "../../api";
import { createAuthApi } from "../../api/auth";
import { useAuth } from "./AuthContext";
import { useAuthForm, validateCode } from "./useAuthForm";
import { createMemoryTokenStore } from "../../api/client";
import type { DocumentStatus } from "../../../../shared/types";

const STATUS_META: Record<DocumentStatus, { label: string; tone: BadgeTone }> = {
  unuploaded: { label: "Non transmis", tone: "neutral" },
  pending: { label: "En cours de vérification", tone: "warning" },
  verified: { label: "Vérifié", tone: "success" },
  rejected: { label: "Refusé", tone: "danger" },
};

const RENTER_FIELDS = [
  { key: "cinFront", label: "CIN — recto" },
  { key: "cinBack", label: "CIN — verso" },
  { key: "licenseFront", label: "Permis — recto" },
  { key: "licenseBack", label: "Permis — verso" },
] as const;

const AGENCY_FIELDS = [
  { key: "registreCommerce", label: "N° Registre de Commerce" },
  { key: "taxId", label: "Identifiant fiscal" },
  { key: "rcDocUrl", label: "Certificat d'immatriculation (lien HTTPS)" },
  { key: "taxDocUrl", label: "Attestation fiscale (lien HTTPS)" },
  { key: "insuranceDocUrl", label: "Attestation d'assurance (lien HTTPS)" },
] as const;

/**
 * Two-step verification and KYC in one screen: confirming the e-mail code
 * and submitting documents are the two things standing between a fresh
 * signup and a usable account, so the user should see both at once rather
 * than discovering the second one later.
 */
export function VerifyIdentityScreen() {
  const theme = useTheme();
  const client = useApi();
  const { user, refreshUser } = useAuth();
  const { replace } = useNavigation();

  // The screen only calls endpoints that use the access token, so a throwaway
  // in-memory store is enough here — the real one lives in the app shell.
  const authApi = React.useMemo(() => createAuthApi(client, createMemoryTokenStore()), [client]);

  const codeForm = useAuthForm({ code: "" }, (v) => validateCode(v.code));
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [documents, setDocuments] = useState<Record<string, string>>({});
  const [docError, setDocError] = useState<string | null>(null);
  const [isSubmittingDocs, setIsSubmittingDocs] = useState(false);

  const sendCode = useCallback(async () => {
    try {
      const result = await authApi.requestVerificationCode("email");
      setSentTo(result.sentTo);
    } catch {
      setSentTo(null);
    }
  }, [authApi]);

  useEffect(() => {
    // A code was already sent at signup; only ask for another if the user
    // arrived here later with the e-mail still unconfirmed.
    if (user && !user.emailVerified && sentTo === null) void sendCode();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.emailVerified]);

  if (!user) {
    return (
      <View style={{ padding: theme.spacing.xl }}>
        <Body muted>Connectez-vous pour vérifier votre identité.</Body>
      </View>
    );
  }

  const isAgency = user.role === "agency";
  const status = user.documents?.status ?? "unuploaded";
  const meta = STATUS_META[status];
  const fields = isAgency ? AGENCY_FIELDS : RENTER_FIELDS;
  const filled = Object.entries(documents).filter(([, v]) => v.trim().length > 0);

  async function confirmCode() {
    await codeForm.submit(async (values) => {
      await authApi.confirmVerificationCode("email", values.code.trim());
      await refreshUser();
    });
  }

  async function submitDocuments() {
    setDocError(null);
    setIsSubmittingDocs(true);
    try {
      const payload = Object.fromEntries(filled.map(([k, v]) => [k, v.trim()]));
      if (isAgency) {
        if (!user!.agencyId) throw new Error("Aucune agence rattachée à ce compte.");
        await authApi.submitAgencyDocuments(user!.agencyId, payload);
      } else {
        await authApi.submitRenterDocuments(payload);
      }
      setDocuments({});
      await refreshUser();
    } catch (err) {
      setDocError(err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setIsSubmittingDocs(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: theme.spacing.xl, gap: theme.spacing.xl }}
      keyboardShouldPersistTaps="handled"
    >
      <View>
        <Heading>Vérification</Heading>
        <Body muted>Confirmez votre e-mail, puis transmettez vos documents.</Body>
      </View>

      {!user.emailVerified ? (
        <Card>
          <Body style={{ marginBottom: theme.spacing.md }}>
            Saisissez le code à 6 chiffres envoyé à {sentTo ?? user.email}.
          </Body>

          {codeForm.formError ? (
            <Body style={{ color: theme.colors.danger, marginBottom: theme.spacing.md }}>
              {codeForm.formError}
            </Body>
          ) : null}

          <Field
            label="Code de vérification"
            testID="verify-code"
            value={codeForm.values.code}
            onChangeText={(v) => codeForm.setField("code", v.replace(/\D/g, "").slice(0, 6))}
            error={codeForm.errors.code}
            keyboardType="numeric"
            placeholder="123456"
          />
          <Button
            label="Vérifier"
            testID="verify-submit"
            onPress={confirmCode}
            loading={codeForm.isSubmitting}
            fullWidth
          />
          <View style={{ marginTop: theme.spacing.md, alignItems: "center" }}>
            <Button label="Renvoyer le code" variant="ghost" onPress={sendCode} />
          </View>
        </Card>
      ) : (
        <Card>
          <Badge label="E-mail vérifié" tone="success" />
        </Card>
      )}

      <Card>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: theme.spacing.md,
          }}
        >
          <Body>{isAgency ? "Documents de l'entreprise" : "Pièces d'identité"}</Body>
          <Badge label={meta.label} tone={meta.tone} />
        </View>

        {status === "rejected" && user.documents?.rejectionReason ? (
          <Body style={{ color: theme.colors.danger, marginBottom: theme.spacing.md }}>
            Motif du refus : {user.documents.rejectionReason}
          </Body>
        ) : null}

        {status === "verified" ? (
          <Body muted>Vos documents ont été validés. Aucune action n'est requise.</Body>
        ) : (
          <>
            {docError ? (
              <Body style={{ color: theme.colors.danger, marginBottom: theme.spacing.md }}>
                {docError}
              </Body>
            ) : null}

            {fields.map((field) => (
              <Field
                key={field.key}
                label={field.label}
                testID={`doc-${field.key}`}
                value={documents[field.key] ?? ""}
                onChangeText={(v) => setDocuments((d) => ({ ...d, [field.key]: v }))}
                autoCapitalize="none"
              />
            ))}

            <Button
              label={status === "rejected" ? "Renvoyer les documents" : "Envoyer pour vérification"}
              testID="documents-submit"
              onPress={submitDocuments}
              loading={isSubmittingDocs}
              disabled={filled.length === 0}
              fullWidth
            />
          </>
        )}
      </Card>

      <Button label="Continuer vers l'accueil" variant="secondary" onPress={() => replace("browse", undefined)} fullWidth />
    </ScrollView>
  );
}
