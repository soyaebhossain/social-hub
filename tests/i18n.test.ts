import { test } from "node:test";
import assert from "node:assert/strict";
import { translate, translateText } from "../lib/i18n.ts";

test("exact UI strings translate", () => {
  assert.equal(translateText("সব পোস্ট"), "All posts");
  assert.equal(translate("লগইন", "en"), "Sign in");
  assert.equal(translate("লগইন", "bn"), "লগইন");
});

test("patterns fill in values and Latin digits", () => {
  assert.equal(translate("{0}টি অ্যাকাউন্ট · {1}", "en", { 0: "৩", 1: "Facebook" }), "3 accounts · Facebook");
  assert.equal(translateText("৫টি অ্যাকাউন্ট · Facebook"), "৫ accounts · Facebook");
  assert.equal(translateText("সেভ করা যায়নি: এই কাজের অনুমতি আপনার নেই"), "Couldn't save: You don't have permission for this");
});

test("a user's own Bengali text is never half-translated", () => {
  assert.equal(translateText("অফার চলবে ৫ দিন"), null);
  assert.equal(translateText("আমাদের নতুন পণ্য দেখুন"), null);
});
