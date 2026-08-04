import { describe, expect, it } from "vitest";
import {
  agencyDocumentsSchema,
  changePasswordSchema,
  confirmCodeSchema,
  loginSchema,
  moroccanPhone,
  registerSchema,
  renterDocumentsSchema,
  strongPassword,
  updateProfileSchema,
} from "../../../server/src/domain/schemas/auth.schema";

describe("moroccanPhone", () => {
  it("normalises the national form to international", () => {
    expect(moroccanPhone.parse("0612345678")).toBe("+212612345678");
    expect(moroccanPhone.parse("06 12 34 56 78")).toBe("+212612345678");
    expect(moroccanPhone.parse("06-12-34-56-78")).toBe("+212612345678");
  });

  it("leaves an already-international number alone", () => {
    expect(moroccanPhone.parse("+212612345678")).toBe("+212612345678");
  });

  it("rejects non-Moroccan and malformed numbers", () => {
    for (const bad of ["+33612345678", "0412345678", "061234567", "abc", ""]) {
      expect(moroccanPhone.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe("strongPassword", () => {
  it("accepts a compliant password", () => {
    expect(strongPassword.safeParse("Passw0rd!").success).toBe(true);
  });

  it("requires length, an uppercase letter and a digit", () => {
    expect(strongPassword.safeParse("short1A").success).toBe(false);
    expect(strongPassword.safeParse("alllowercase1").success).toBe(false);
    expect(strongPassword.safeParse("NoDigitsHere").success).toBe(false);
  });

  it("rejects anything past bcrypt's 72-byte ceiling rather than truncating", () => {
    expect(strongPassword.safeParse(`A1${"x".repeat(71)}`).success).toBe(false);
  });
});

describe("loginSchema", () => {
  it("lower-cases and trims the e-mail so lookups are stable", () => {
    const parsed = loginSchema.parse({ email: "  Yasmine@KhtaarCar.MA ", password: "x" });
    expect(parsed.email).toBe("yasmine@khtaarcar.ma");
  });

  it("does not apply password rules on login — old passwords must still work", () => {
    expect(loginSchema.safeParse({ email: "a@b.ma", password: "weak" }).success).toBe(true);
  });
});

describe("registerSchema", () => {
  const base = {
    email: "yasmine@khtaarcar.ma",
    password: "Passw0rd!",
    name: "Yasmine Bennani",
    phone: "0612345678",
  };

  it("defaults the role to renter", () => {
    expect(registerSchema.parse(base).role).toBe("renter");
  });

  it("refuses to let anyone self-register as an admin", () => {
    expect(registerSchema.safeParse({ ...base, role: "admin" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, role: "superadmin" }).success).toBe(false);
  });

  it("requires company details when registering as an agency", () => {
    const result = registerSchema.safeParse({ ...base, role: "agency" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const fields = result.error.flatten().fieldErrors;
      expect(fields.agencyName).toBeDefined();
      expect(fields.agencyCity).toBeDefined();
    }
  });

  it("accepts an agency signup that carries company details", () => {
    const result = registerSchema.safeParse({
      ...base,
      role: "agency",
      agencyName: "Atlas Cars",
      agencyCity: "Marrakech",
    });
    expect(result.success).toBe(true);
  });

  it("does not require company details for a renter", () => {
    expect(registerSchema.safeParse({ ...base, role: "renter" }).success).toBe(true);
  });
});

describe("confirmCodeSchema", () => {
  it("accepts exactly six digits", () => {
    expect(confirmCodeSchema.parse({ channel: "email", code: " 123456 " }).code).toBe("123456");
  });

  it("rejects the wrong length or non-digits", () => {
    for (const bad of ["12345", "1234567", "12345a", ""]) {
      expect(confirmCodeSchema.safeParse({ channel: "sms", code: bad }).success, bad).toBe(false);
    }
  });

  it("rejects an unknown channel", () => {
    expect(confirmCodeSchema.safeParse({ channel: "carrier-pigeon", code: "123456" }).success).toBe(
      false
    );
  });
});

describe("changePasswordSchema", () => {
  it("holds the new password to the full policy", () => {
    expect(
      changePasswordSchema.safeParse({ currentPassword: "old", newPassword: "weak" }).success
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({ currentPassword: "old", newPassword: "Passw0rd!" }).success
    ).toBe(true);
  });
});

describe("document schemas", () => {
  it("requires at least one document rather than accepting an empty submission", () => {
    expect(renterDocumentsSchema.safeParse({}).success).toBe(false);
    expect(agencyDocumentsSchema.safeParse({}).success).toBe(false);
  });

  it("insists documents are served over HTTPS", () => {
    expect(
      renterDocumentsSchema.safeParse({ cinFront: "http://cdn.khtaarcar.ma/a.jpg" }).success
    ).toBe(false);
    expect(
      renterDocumentsSchema.safeParse({ cinFront: "https://cdn.khtaarcar.ma/a.jpg" }).success
    ).toBe(true);
  });

  it("accepts a partial renter submission — documents arrive one at a time", () => {
    expect(
      renterDocumentsSchema.safeParse({ licenseFront: "https://cdn.khtaarcar.ma/l.jpg" }).success
    ).toBe(true);
  });
});

describe("updateProfileSchema", () => {
  it("rejects an empty patch", () => {
    expect(updateProfileSchema.safeParse({}).success).toBe(false);
  });

  it("normalises a phone number on update", () => {
    expect(updateProfileSchema.parse({ phone: "0612345678" }).phone).toBe("+212612345678");
  });
});
