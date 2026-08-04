import React, { createContext, useCallback, useContext, useMemo, useReducer } from "react";
import {
  canGoBack as canGoBackFn,
  currentRoute,
  initialNavState,
  navReducer,
  route as makeRoute,
  type NavState,
  type Route,
  type ScreenName,
  type ScreenParams,
} from "./router";

interface NavigationContextValue {
  state: NavState;
  route: Route;
  canGoBack: boolean;
  navigate: <N extends ScreenName>(name: N, params: ScreenParams[N]) => void;
  replace: <N extends ScreenName>(name: N, params: ScreenParams[N]) => void;
  reset: <N extends ScreenName>(name: N, params: ScreenParams[N]) => void;
  goBack: () => void;
  popTo: (name: ScreenName) => void;
}

const NavigationContext = createContext<NavigationContextValue | null>(null);

export function NavigationProvider({
  children,
  initialState = initialNavState,
}: {
  children: React.ReactNode;
  initialState?: NavState;
}) {
  const [state, dispatch] = useReducer(navReducer, initialState);

  const navigate = useCallback(<N extends ScreenName>(name: N, params: ScreenParams[N]) => {
    dispatch({ type: "push", route: makeRoute(name, params) });
  }, []);

  const replace = useCallback(<N extends ScreenName>(name: N, params: ScreenParams[N]) => {
    dispatch({ type: "replace", route: makeRoute(name, params) });
  }, []);

  const reset = useCallback(<N extends ScreenName>(name: N, params: ScreenParams[N]) => {
    dispatch({ type: "reset", route: makeRoute(name, params) });
  }, []);

  const goBack = useCallback(() => dispatch({ type: "pop" }), []);
  const popTo = useCallback((name: ScreenName) => dispatch({ type: "popTo", name }), []);

  const value = useMemo<NavigationContextValue>(
    () => ({
      state,
      route: currentRoute(state),
      canGoBack: canGoBackFn(state),
      navigate,
      replace,
      reset,
      goBack,
      popTo,
    }),
    [state, navigate, replace, reset, goBack, popTo]
  );

  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>;
}

export function useNavigation(): NavigationContextValue {
  const ctx = useContext(NavigationContext);
  if (!ctx) throw new Error("useNavigation must be used within a NavigationProvider");
  return ctx;
}

/**
 * Reads the params of the screen currently on top of the stack.
 * The generic is an assertion by the caller — a screen always knows its own
 * name, and the router guarantees it only renders under that name.
 */
export function useRouteParams<N extends ScreenName>(): ScreenParams[N] {
  const { route } = useNavigation();
  return route.params as ScreenParams[N];
}
