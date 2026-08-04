import { describe, expect, it } from "vitest";
import {
  flattenApiDetails,
  validateCode,
  validateLogin,
  validateRegister,
  type RegisterValues,
} from "../../../mobile/src/features/auth/useAuthForm";

const validRegister: RegisterValues = {
  email: "yasmine@khtaarcar.ma",
  password: "Passw0rd!",
  name: "Yasmine Bennani",
  phone: "0612345678",
  role: "renter",
  agencyName: "",
  agencyCity: "",
};

describe("flattenApiDetails", () => {
  it("takes the first message per field", () => {
    expect(flattenApiDetails({ email: ["invalide", "trop long"], phone: ["requis"] })).toEqual({
      email: "invalide",
      phone: "requis",
    });
  });

  it("accepts a bare string as well as an array", () => {
    expect(flattenApiDetails({ email: "invalide" })).toEqual({ email: "invalide" });
  });

  it("ignores empty arrays and non-object payloads", () => {
    expect(flattenApiDetails({ email: [] })).toEqual({});
    expect(flattenApiDetails(null)).toEqual({});
    expect(flattenApiDetails("boom")).toEqual({});
    expect(flattenApiDetails(undefined)).toEqual({});
  });
});

describe("validateLogin", () => {
  it("passes a well-formed login", () => {
    expect(validateLogin({ email: "a@b.ma", password: "anything" })).toEqual({});
  });

  it("flags a bad e-mail and a missing password", () => {
    const errors = validateLogin({ email: "nope", password: "" });
    expect(errors.email).toBeDefined();
    expect(errors.password).toBeDefined();
  });

  it("does not apply password strength rules on login", () => {
    expect(validateLogin({ email: "a@b.ma", password: "x" })).toEqual({});
  });
});

describe("validateRegister", () => {
  it("passes a complete renter signup", () => {
    expect(validateRegister(validRegister)).toEqual({});
  });

  it("reports each invalid field independently", () => {
    const errors = validateRegister({
      ...validRegister,
      email: "nope",
      name: "A",
      phone: "123",
      password: "weak",
    });
    expect(Object.keys(errors).sort()).toEqual(["email", "name", "password", "phone"]);
  });

  it("surfaces the most important password problem first", () => {
    expect(validateRegister({ ...validRegister, password: "short" }).password).toBe(
      "Au moins 8 caractères."
    );
  });

  it("requires company details only for an agency signup", () => {
    expect(validateRegister({ ...validRegister, role: "renter" })).toEqual({});

    const agency = validateRegister({ ...validRegister, role: "agency" });
    expect(agency.agencyName).toBeDefined();
    expect(agency.agencyCity).toBeDefined();
  });

  it("passes an agency signup carrying company details", () => {
    expect(
      validateRegister({
        ...validRegister,
        role: "agency",
        agencyName: "Atlas Cars",
        agencyCity: "Marrakech",
      })
    ).toEqual({});
  });

  it("accepts both Moroccan phone formats", () => {
    expect(validateRegister({ ...validRegister, phone: "+212612345678" }).phone).toBeUndefined();
    expect(validateRegister({ ...validRegister, phone: "06 12 34 56 78" }).phone).toBeUndefined();
  });
});

describe("validateCode", () => {
  it("accepts exactly six digits, ignoring surrounding space", () => {
    expect(validateCode("123456")).toEqual({});
    expect(validateCode(" 123456 ")).toEqual({});
  });

  it("rejects anything else", () => {
    for (const bad of ["", "12345", "1234567", "12a456"]) {
      expect(validateCode(bad).code, bad).toBeDefined();
    }
  });
});
