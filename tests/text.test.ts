import assert from "node:assert/strict";
import { test } from "node:test";
import { csvObjects, parseCsv, parseLocalDateTime } from "../lib/csv.ts";
import { translate } from "../lib/i18n.ts";
import { addUtm } from "../lib/utm.ts";

test("parseCsv handles quotes, commas, newlines and BOM", () => {
  const rows = parseCsv('﻿caption,date\n"Hello, ""world""\nline 2",2026-12-20 19:30\r\nplain,\n');
  assert.deepEqual(rows, [
    ["caption", "date"],
    ['Hello, "world"\nline 2', "2026-12-20 19:30"],
    ["plain", ""],
  ]);
});

test("parseCsv detects ; as separator (Excel in some locales)", () => {
  assert.deepEqual(parseCsv("a;b\n1;2"), [
    ["a", "b"],
    ["1", "2"],
  ]);
});

test("csvObjects keys by lower-cased header", () => {
  assert.deepEqual(csvObjects("Caption,First Comment\nhi,yo"), [{ caption: "hi", first_comment: "yo" }]);
});

test("parseLocalDateTime reads common formats", () => {
  const a = parseLocalDateTime("2026-12-20 19:30")!;
  assert.equal(a.getFullYear(), 2026);
  assert.equal(a.getMonth(), 11);
  assert.equal(a.getHours(), 19);
  const b = parseLocalDateTime("20/12/2026 07:05")!;
  assert.equal(b.getDate(), 20);
  assert.equal(b.getMinutes(), 5);
  assert.equal(parseLocalDateTime(""), null);
  assert.equal(parseLocalDateTime("tomorrow-ish"), undefined);
});

test("addUtm tags links once and keeps punctuation outside", () => {
  const out = addUtm("দেখুন https://example.com/offer?x=1. আর https://a.io/p?utm_source=mine", { source: "facebook", campaign: "eid" });
  assert.match(out, /https:\/\/example\.com\/offer\?x=1&utm_source=facebook&utm_medium=social&utm_campaign=eid\./);
  assert.match(out, /utm_source=mine$/);
});

test("addUtm leaves text without links alone", () => {
  assert.equal(addUtm("শুধু লেখা", { source: "x", campaign: "y" }), "শুধু লেখা");
});

test("translate falls back to Bengali and fills placeholders", () => {
  assert.equal(translate("ড্যাশবোর্ড", "en"), "Dashboard");
  assert.equal(translate("ড্যাশবোর্ড", "bn"), "ড্যাশবোর্ড");
  assert.equal(translate("অজানা লেখা", "en"), "অজানা লেখা");
  assert.equal(translate("স্বাগতম, {name}", "en", { name: "Rina" }), "Welcome, Rina");
});
