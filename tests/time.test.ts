import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanSlots, freeSlots, nextAt, nextRun } from "../lib/time.ts";

test("cleanSlots keeps valid HH:MM, sorted, no repeats", () => {
  assert.deepEqual(cleanSlots(["19:00", "09:00", "9:00", "25:00", "09:00", "13:30"]), ["09:00", "13:30", "19:00"]);
  assert.equal(cleanSlots("09:00"), null);
  assert.equal(cleanSlots(Array.from({ length: 20 }, (_, i) => `${String(i).padStart(2, "0")}:00`))?.length, 12);
});

test("freeSlots skips past times and taken times", () => {
  const now = new Date(2026, 11, 15, 10, 0).getTime(); // 15 Dec, 10:00
  const taken = [new Date(2026, 11, 15, 13, 5).getTime()]; // a post at 13:05 blocks the 13:00 slot
  const got = freeSlots(["09:00", "13:00", "19:00"], taken, 3, now).map((d) => [d.getDate(), d.getHours()]);
  assert.deepEqual(got, [
    [15, 19],
    [16, 9],
    [16, 13],
  ]);
});

test("freeSlots with no slots gives nothing", () => {
  assert.deepEqual(freeSlots([], [], 5), []);
});

test("nextAt finds the next weekday and hour", () => {
  const mon10 = new Date(2026, 11, 14, 10, 0); // Monday
  const wed20 = nextAt(3, 20, mon10);
  assert.equal(wed20.getDay(), 3);
  assert.equal(wed20.getHours(), 20);
  assert.equal(wed20.getDate(), 16);
  // same day but the hour has passed → next week
  const mon9 = nextAt(1, 9, mon10);
  assert.equal(mon9.getDate(), 21);
});

test("nextRun is always in the future", () => {
  const now = new Date(2026, 11, 15, 12, 0).getTime();
  const last = new Date(2026, 11, 1, 9, 0);
  const n = nextRun(last, 7, now);
  assert.ok(n.getTime() > now);
  assert.equal(n.getDate(), 22); // 1 → 8 → 15 (9:00, already past at 12:00) → 22
});
