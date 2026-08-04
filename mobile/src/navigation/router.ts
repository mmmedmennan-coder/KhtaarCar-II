/**
 * A tiny typed stack router.
 *
 * We deliberately don't pull in `@react-navigation/*`: the app has a small,
 * well-known set of screens, and a hand-rolled stack keeps navigation state
 * as plain data that can be unit-tested in Node without a native runtime.
 * The reducer below is the whole navigation model.
 */

export type ScreenName =
  | "browse"
  | "carDetails"
  | "login"
  | "register"
  | "verifyIdentity"
  | "checkout"
  | "bookings"
  | "bookingDetails"
  | "negotiations"
  | "chat"
  | "notifications"
  | "profile"
  | "agencyFleet"
  | "agencyCarForm"
  | "agencyProfile"
  | "feed"
  | "reviews"
  | "admin";

/** Params each screen accepts. `never` means the screen takes none. */
export interface ScreenParams {
  browse: undefined;
  carDetails: { carId: string };
  login: { redirectTo?: ScreenName } | undefined;
  register: { role?: "renter" | "agency" } | undefined;
  verifyIdentity: undefined;
  checkout: { carId: string; startDate: string; endDate: string; negotiationId?: string };
  bookings: undefined;
  bookingDetails: { bookingId: string };
  negotiations: undefined;
  chat: { negotiationId: string };
  notifications: undefined;
  profile: undefined;
  agencyFleet: undefined;
  agencyCarForm: { carId?: string } | undefined;
  agencyProfile: { agencyId: string };
  feed: { agencyId?: string } | undefined;
  reviews: { carId: string };
  admin: undefined;
}

export interface Route<N extends ScreenName = ScreenName> {
  name: N;
  params: ScreenParams[N];
}

export interface NavState {
  /** Bottom of the array is the root screen, top is what the user sees. */
  stack: Route[];
}

export type NavAction =
  | { type: "push"; route: Route }
  | { type: "replace"; route: Route }
  | { type: "pop" }
  | { type: "popTo"; name: ScreenName }
  | { type: "reset"; route: Route };

export const initialNavState: NavState = {
  stack: [{ name: "browse", params: undefined }],
};

export function navReducer(state: NavState, action: NavAction): NavState {
  switch (action.type) {
    case "push":
      return { stack: [...state.stack, action.route] };

    case "replace":
      return { stack: [...state.stack.slice(0, -1), action.route] };

    case "pop":
      // Never pop the root: an empty stack would leave nothing to render.
      return state.stack.length <= 1 ? state : { stack: state.stack.slice(0, -1) };

    case "popTo": {
      const index = state.stack.findIndex((r) => r.name === action.name);
      if (index === -1) return state;
      return { stack: state.stack.slice(0, index + 1) };
    }

    case "reset":
      return { stack: [action.route] };

    default: {
      // Exhaustiveness guard: adding a NavAction without handling it here
      // becomes a compile error rather than a silent no-op.
      const never: never = action;
      return never;
    }
  }
}

export function currentRoute(state: NavState): Route {
  return state.stack[state.stack.length - 1]!;
}

export function canGoBack(state: NavState): boolean {
  return state.stack.length > 1;
}

export function route<N extends ScreenName>(name: N, params: ScreenParams[N]): Route<N> {
  return { name, params };
}
