// Reset a team member's password from the server itself (e.g. the Admin forgot it).
//   1. Stop the app (Ctrl+C) — the built-in database can only be open in one program at a time.
//   2. npm run reset-password
// The new password is typed here and never shown; all of that user's sessions are signed out.
import { randomBytes, scrypt } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt);
const N = 32768, R = 8, P = 1, LEN = 64; // same as lib/crypto.ts

// Read DATABASE_URL / DATA_DIR from .env.local like the app does.
for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(DATABASE_URL|DATA_DIR)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]] && m[2]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

async function open() {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
    return { query: (q, p) => pool.query(q, p), close: () => pool.end() };
  }
  const dir = path.join(process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(process.cwd(), "data"), "pgdata");
  if (!existsSync(dir)) throw new Error(`ডাটাবেস পাওয়া যায়নি (${dir}) — অ্যাপ কি অন্তত একবার চালানো হয়েছে?`);
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite(dir);
  return { query: (q, p) => db.query(q, p), close: () => db.close() };
}

/** Line reader: in a terminal it reads key by key (so passwords aren't shown); piped input is read line by line. */
async function makeReader() {
  if (!process.stdin.isTTY) {
    const chunks = [];
    for await (const c of process.stdin) chunks.push(c);
    const lines = Buffer.concat(chunks).toString("utf8").replace(/^﻿/, "").split(/\r?\n/);
    return (q) => {
      process.stdout.write(q + "\n");
      return Promise.resolve(lines.shift() ?? "");
    };
  }
  return (q, hidden = false) =>
    new Promise((resolve) => {
      const stdin = process.stdin;
      process.stdout.write(q);
      stdin.setRawMode(true);
      stdin.setEncoding("utf8");
      stdin.resume();
      let buf = "";
      const onData = (s) => {
        for (const ch of s) {
          if (ch === "\r" || ch === "\n") {
            stdin.off("data", onData);
            stdin.setRawMode(false);
            stdin.pause();
            process.stdout.write("\n");
            return resolve(buf);
          }
          if (ch === "\u0003") {
            process.stdout.write("\n");
            process.exit(130); // Ctrl+C
          }
          if (ch === "\u007f" || ch === "\b") {
            if (buf) {
              buf = [...buf].slice(0, -1).join("");
              if (!hidden) process.stdout.write("\b \b");
            }
            continue;
          }
          buf += ch;
          if (!hidden) process.stdout.write(ch);
        }
      };
      stdin.on("data", onData);
    });
}
const read = await makeReader();
const ask = (q) => read(q);
const askHidden = (q) => read(q, true);

const db = await open().catch((e) => {
  console.error("✗", e.message);
  process.exit(1);
});
try {
  const { rows } = await db.query("SELECT email, name, role, is_active FROM users ORDER BY created_at");
  console.log("\nসদস্যরা:");
  if (!rows.length) console.log("  (কেউ নেই)");
  for (const u of rows) console.log(`  • ${u.email}  (${u.name}, ${u.role}${u.is_active ? "" : ", নিষ্ক্রিয়"})`);
  const email = (await ask("\nকার পাসওয়ার্ড বদলাবেন (বা নতুন Admin-এর ইমেইল)? ইমেইল লিখুন: ")).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new Error("সঠিক ইমেইল দিন");
  let newName = null;
  if (!rows.some((u) => u.email === email)) {
    const yes = (await ask("এই ইমেইলের কেউ নেই। এই ইমেইলে নতুন Admin বানাবো? (y/n): ")).trim().toLowerCase();
    if (yes !== "y" && yes !== "yes") throw new Error("কিছু বদলানো হয়নি");
    newName = (await ask("নতুন Admin-এর নাম: ")).trim().replace(/\s+/g, " ");
    if (newName.length < 2 || newName.length > 80) throw new Error("নাম ২ থেকে ৮০ অক্ষরের হতে হবে");
  }
  const pw = await askHidden("নতুন পাসওয়ার্ড (কমপক্ষে ১০ অক্ষর, লেখা দেখা যাবে না): ");
  if (pw.length < 10 || pw.length > 200) throw new Error("পাসওয়ার্ড ১০ থেকে ২০০ অক্ষরের হতে হবে");
  const again = await askHidden("আবার লিখুন: ");
  if (pw !== again) throw new Error("দুটো পাসওয়ার্ড মেলেনি");

  const salt = randomBytes(16);
  const hash = await scryptAsync(pw, salt, LEN, { N, r: R, p: P, maxmem: 128 * N * R * 2 });
  const stored = `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
  if (newName) {
    await db.query("INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, 'admin')", [email, newName, stored]);
    console.log(`\n✓ নতুন Admin ${email} তৈরি হয়েছে। এখন অ্যাপ চালিয়ে লগইন করুন।`);
  } else {
    await db.query("UPDATE users SET password_hash = $1, is_active = true WHERE email = $2", [stored, email]);
    await db.query("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);
    console.log(`\n✓ ${email}-এর পাসওয়ার্ড বদলানো হয়েছে। এখন অ্যাপ চালিয়ে নতুন পাসওয়ার্ড দিয়ে লগইন করুন।`);
  }
} catch (e) {
  console.error("\n✗", e.message);
  process.exitCode = 1;
} finally {
  await db.close();
}
