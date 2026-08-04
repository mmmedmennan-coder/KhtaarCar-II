import { Component, type ErrorInfo, type ReactNode } from "react";
import { View } from "react-native";
import { Body, Button, Heading } from "./ui";

interface Props {
  children: ReactNode;
  /** Reported to the crash pipeline by the app shell. */
  onError?: (error: Error, info: ErrorInfo) => void;
}

interface State {
  error: Error | null;
}

/**
 * Last line of defence for render-time crashes.
 *
 * Without this a thrown error unmounts the whole React tree and the user is
 * left staring at a blank screen with no way out; here they at least get an
 * explanation and a reset button.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    this.props.onError?.(error, info);
    // eslint-disable-next-line no-console
    console.error("Unhandled UI error:", error, info.componentStack);
  }

  override render() {
    if (this.state.error) {
      return (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
          <Heading>Une erreur est survenue</Heading>
          <Body muted style={{ textAlign: "center", marginBottom: 24 }}>
            L'application a rencontré un problème inattendu. Vous pouvez réessayer.
          </Body>
          <Button label="Réessayer" onPress={() => this.setState({ error: null })} />
        </View>
      );
    }
    return this.props.children;
  }
}
