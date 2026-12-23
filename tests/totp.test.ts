import assert from "node:assert/strict";
import { test } from "node:test";
import { base32Decode, base32Encode, hotp, newTotpSecret, otpauthUrl, verifyTotp } from "../lib/auth/totp.ts";

// RFC 6238 test secret "12345678901234567890"
const SECRET = base32Encode(Buffer.from("12345678901234567890"));

test("base32 round-trip", () => {
  assert.equal(SECRET, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  assert.equal(base32Decode(SECRET).toString(), "12345678901234567890");
});

test("RFC 6238 vectors (last 6 digits)", () => {
  assert.equal(hotp(SECRET, Math.floor(59 / 30)), "287082");
  assert.equal(hotp(SECRET, Math.floor(1111111109 / 30)), "081804");
  assert.equal(hotp(SECRET, Math.floor(1234567890 / 30)), "005924");
});

test("verifyTotp accepts current and neighbour steps only", () => {
  const now = 1_700_000_000_000;
  const step = Math.floor(now / 30_000);
  assert.ok(verifyTotp(SECRET, hotp(SECRET, step), now));
  assert.ok(verifyTotp(SECRET, hotp(SECRET, step - 1), now));
  assert.ok(!verifyTotp(SECRET, hotp(SECRET, step + 3), now));
  assert.ok(!verifyTotp(SECRET, "12345", now));
  // spaces are fine ("123 456")
  const c = hotp(SECRET, step);
  assert.ok(verifyTotp(SECRET, `${c.slice(0, 3)} ${c.slice(3)}`, now));
});

test("new secrets are 32 base32 chars and the URL names the issuer", () => {
  const s = newTotpSecret();
  assert.match(s, /^[A-Z2-7]{32}$/);
  assert.match(otpauthUrl(s, "a@b.test"), /^otpauth:\/\/totp\/Social%20Hub%3Aa%40b\.test\?secret=/);
});
