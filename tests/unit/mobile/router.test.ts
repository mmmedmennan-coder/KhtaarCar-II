import { describe, expect, it } from "vitest";
import {
  canGoBack,
  currentRoute,
  initialNavState,
  navReducer,
  route,
  type NavState,
} from "../../../mobile/src/navigation/router";

describe("navReducer", () => {
  it("starts on browse with nothing to go back to", () => {
    expect(currentRoute(initialNavState).name).toBe("browse");
    expect(canGoBack(initialNavState)).toBe(false);
  });

  it("pushes a screen and can go back", () => {
    const next = navReducer(initialNavState, {
      type: "push",
      route: route("carDetails", { carId: "car-1" }),
    });
    expect(currentRoute(next)).toEqual({ name: "carDetails", params: { carId: "car-1" } });
    expect(canGoBack(next)).toBe(true);
    expect(next.stack).toHaveLength(2);
  });

  it("replace swaps the top without growing the stack", () => {
    const pushed = navReducer(initialNavState, { type: "push", route: route("login", undefined) });
    const replaced = navReducer(pushed, { type: "replace", route: route("register", undefined) });
    expect(replaced.stack).toHaveLength(2);
    expect(currentRoute(replaced).name).toBe("register");
  });

  it("never pops the root screen", () => {
    const popped = navReducer(initialNavState, { type: "pop" });
    expect(popped).toBe(initialNavState);
    expect(popped.stack).toHaveLength(1);
  });

  it("pops back to a named screen, dropping everything above it", () => {
    let state: NavState = initialNavState;
    state = navReducer(state, { type: "push", route: route("carDetails", { carId: "c1" }) });
    state = navReducer(state, {
      type: "push",
      route: route("checkout", { carId: "c1", startDate: "2026-08-05", endDate: "2026-08-08" }),
    });
    state = navReducer(state, { type: "push", route: route("bookings", undefined) });
    expect(state.stack).toHaveLength(4);

    const back = navReducer(state, { type: "popTo", name: "carDetails" });
    expect(back.stack.map((r) => r.name)).toEqual(["browse", "carDetails"]);
  });

  it("popTo is a no-op for a screen that isn't on the stack", () => {
    const state = navReducer(initialNavState, { type: "popTo", name: "admin" });
    expect(state).toBe(initialNavState);
  });

  it("reset collapses the stack to a single screen", () => {
    let state = navReducer(initialNavState, { type: "push", route: route("login", undefined) });
    state = navReducer(state, { type: "push", route: route("profile", undefined) });
    const reset = navReducer(state, { type: "reset", route: route("browse", undefined) });
    expect(reset.stack).toEqual([{ name: "browse", params: undefined }]);
    expect(canGoBack(reset)).toBe(false);
  });

  it("does not mutate the previous state", () => {
    const before = initialNavState;
    const after = navReducer(before, { type: "push", route: route("profile", undefined) });
    expect(before.stack).toHaveLength(1);
    expect(after).not.toBe(before);
  });
});
