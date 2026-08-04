import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { useTheme } from "../theme/ThemeContext";

/* ------------------------------------------------------------------ Button */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  fullWidth = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const isDisabled = disabled || loading;

  const background =
    variant === "primary"
      ? theme.colors.primary
      : variant === "danger"
        ? theme.colors.danger
        : variant === "secondary"
          ? theme.colors.surfaceRaised
          : "transparent";

  const color =
    variant === "primary" || variant === "danger" ? theme.colors.primaryText : theme.colors.text;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      accessibilityLabel={label}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          backgroundColor: background,
          borderRadius: theme.radius.md,
          paddingVertical: theme.spacing.md,
          paddingHorizontal: theme.spacing.lg,
          alignItems: "center",
          justifyContent: "center",
          opacity: isDisabled ? 0.5 : pressed ? 0.85 : 1,
          borderWidth: variant === "secondary" || variant === "ghost" ? 1 : 0,
          borderColor: theme.colors.border,
          alignSelf: fullWidth ? "stretch" : "flex-start",
          minHeight: 48, // keeps every button at/above the 44pt touch target
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text style={{ color, fontSize: theme.fontSize.md, fontWeight: "600" }}>{label}</Text>
      )}
    </Pressable>
  );
}

/* ------------------------------------------------------------------- Field */

export function Field({
  label,
  value,
  onChangeText,
  error,
  placeholder,
  secureTextEntry = false,
  keyboardType = "default",
  autoCapitalize = "sentences",
  testID,
  multiline = false,
  maxLength,
}: {
  label: string;
  value: string;
  onChangeText: (next: string) => void;
  error?: string;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "email-address" | "numeric" | "phone-pad";
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  testID?: string;
  multiline?: boolean;
  /** Mirrors the server's bound so the field cannot be over-filled. */
  maxLength?: number;
}) {
  const theme = useTheme();
  return (
    <View style={{ marginBottom: theme.spacing.lg }}>
      <Text
        style={{
          color: theme.colors.textMuted,
          fontSize: theme.fontSize.sm,
          marginBottom: theme.spacing.xs,
        }}
      >
        {label}
      </Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.colors.textMuted}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        multiline={multiline}
        maxLength={maxLength}
        style={{
          backgroundColor: theme.colors.surface,
          borderWidth: 1,
          borderColor: error ? theme.colors.danger : theme.colors.border,
          borderRadius: theme.radius.md,
          paddingHorizontal: theme.spacing.md,
          paddingVertical: theme.spacing.md,
          color: theme.colors.text,
          fontSize: theme.fontSize.md,
          minHeight: multiline ? 96 : 48,
          textAlignVertical: multiline ? "top" : "center",
        }}
      />
      {error ? (
        <Text
          accessibilityRole="alert"
          style={{ color: theme.colors.danger, fontSize: theme.fontSize.xs, marginTop: theme.spacing.xs }}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

/* -------------------------------------------------------------------- Card */

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: theme.colors.surfaceRaised,
          borderRadius: theme.radius.lg,
          borderWidth: 1,
          borderColor: theme.colors.border,
          padding: theme.spacing.lg,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/* ------------------------------------------------------------------- Badge */

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

export function Badge({ label, tone = "neutral" }: { label: string; tone?: BadgeTone }) {
  const theme = useTheme();
  const color =
    tone === "success"
      ? theme.colors.success
      : tone === "warning"
        ? theme.colors.warning
        : tone === "danger"
          ? theme.colors.danger
          : tone === "info"
            ? theme.colors.info
            : theme.colors.textMuted;

  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: theme.radius.pill,
        borderWidth: 1,
        borderColor: color,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 2,
      }}
    >
      <Text style={{ color, fontSize: theme.fontSize.xs, fontWeight: "600" }}>{label}</Text>
    </View>
  );
}

/* ------------------------------------------------------- Typography + state */

export function Heading({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={[
        { color: theme.colors.text, fontSize: theme.fontSize.xl, fontWeight: "700", marginBottom: theme.spacing.sm },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Body({ children, muted = false, style }: { children: React.ReactNode; muted?: boolean; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  return (
    <Text style={[{ color: muted ? theme.colors.textMuted : theme.colors.text, fontSize: theme.fontSize.md }, style]}>
      {children}
    </Text>
  );
}

export function Loading({ label = "Chargement…" }: { label?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.centered, { padding: theme.spacing.xxl }]}>
      <ActivityIndicator color={theme.colors.primary} />
      <Body muted style={{ marginTop: theme.spacing.md }}>
        {label}
      </Body>
    </View>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.centered, { padding: theme.spacing.xxl }]}>
      <Text style={{ color: theme.colors.text, fontSize: theme.fontSize.lg, fontWeight: "600", textAlign: "center" }}>
        {title}
      </Text>
      {description ? (
        <Body muted style={{ marginTop: theme.spacing.sm, textAlign: "center" }}>
          {description}
        </Body>
      ) : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.centered, { padding: theme.spacing.xxl }]}>
      <Text
        accessibilityRole="alert"
        style={{ color: theme.colors.danger, fontSize: theme.fontSize.md, textAlign: "center" }}
      >
        {message}
      </Text>
      {onRetry ? (
        <View style={{ marginTop: theme.spacing.lg }}>
          <Button label="Réessayer" onPress={onRetry} variant="secondary" />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { alignItems: "center", justifyContent: "center" },
});
