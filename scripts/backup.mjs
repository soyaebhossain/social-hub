// Back up Social Hub's data: the database (embedded mode), uploaded files and the media library.
//
//   npm run backup                 → backups/social-hub-2026-12-15T09-30-00/
//   npm run backup -- D:\Backups   → that folder instead
//
// Embedded database (no DATABASE_URL): STOP the app first (Ctrl+C), then run this —
// copying the database while the app writes to it can give a broken copy.
// PostgreSQL server (DATABASE_URL set): the database itself is backed up with pg_dump
// (printed below); this script still copies the uploaded files.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from "fs";
import path from "path";

const dataDir = path.resolve(process.env.DATA_DIR || "data");
const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, "-");
const target = path.resolve(process.argv[2] || "backups", `social-hub-${stamp}`);

if (!existsSync(dataDir)) {
  console.error(`ডেটা ফোল্ডার পাওয়া যায়নি: ${dataDir}`);
  process.exit(1);
}

const size = (p) => {
  const s = statSync(p);
  if (!s.isDirectory()) return s.size;
  return readdirSync(p).reduce((sum, f) => sum + size(path.join(p, f)), 0);
};

mkdirSync(target, { recursive: true });
const parts = readdirSync(dataDir).filter((f) => {
  if (process.env.DATABASE_URL && f === "pgdata") return false; // server database: use pg_dump
  return true;
});
for (const f of parts) cpSync(path.join(dataDir, f), path.join(target, f), { recursive: true });

console.log(`✓ ব্যাকআপ হয়েছে: ${target} (${(size(target) / 1024 / 1024).toFixed(1)} MB)`);
console.log(`  রয়েছে: ${parts.join(", ")}`);
if (parts.includes(".encryption-key")) console.log("  ⚠ এতে এনক্রিপশন কী আছে — ব্যাকআপটা নিরাপদ জায়গায় রাখুন।");
if (process.env.DATABASE_URL) {
  console.log("\nডেটাবেস (PostgreSQL) আলাদা করে ব্যাকআপ নিন:");
  console.log(`  pg_dump "$DATABASE_URL" -Fc -f "${path.join(target, "database.dump")}"`);
}
console.log("\nফেরত আনতে: অ্যাপ বন্ধ করে এই ফোল্ডারের সবকিছু ডেটা ফোল্ডারে কপি করুন।");
