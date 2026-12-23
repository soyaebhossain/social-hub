// Lists every Bengali text in the app's source, so each one can get an English translation.
//   node scripts/i18n-extract.mjs            → prints the ones still missing from lib/i18n-en.json
//   node scripts/i18n-extract.mjs --all      → all of them
// Keys are what appears on screen: a JSX text piece, a string, or a template with {0}, {1}… for the
// variable parts (the page translator matches those as patterns).
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from "fs";
import path from "path";
import ts from "typescript";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..");
const BN = /[ঀ-৿]/;
const keys = new Map(); // key -> first file

function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = path.join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|mts)$/.test(f)) scan(p);
  }
}
const norm = (s) => s.replace(/\s+/g, " ").trim();
const add = (k, file) => {
  k = norm(k);
  if (k && BN.test(k) && !keys.has(k)) keys.set(k, path.relative(root, file));
};

function scan(file) {
  const src = readFileSync(file, "utf8");
  if (!BN.test(src)) return;
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (n) => {
    if (ts.isJsxText(n)) add(n.text, file);
    else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
      // skip the dictionary itself and import paths
      if (!ts.isImportDeclaration(n.parent)) add(n.text, file);
    } else if (ts.isTemplateExpression(n)) {
      let k = n.head.text;
      n.templateSpans.forEach((s, i) => (k += `{${i}}` + s.literal.text));
      add(k, file);
    } else if (ts.isJsxElement(n) || ts.isJsxFragment(n)) {
      // also the whole text of an element whose children mix text and {expressions}: "{0} টি পোস্ট"
      const kids = n.children.filter((c) => !(ts.isJsxText(c) && !c.text.trim()));
      if (kids.length > 1 && kids.every((c) => ts.isJsxText(c) || ts.isJsxExpression(c))) {
        let i = 0;
        const k = kids.map((c) => (ts.isJsxText(c) ? c.text : `{${i++}}`)).join("");
        if (BN.test(k)) add(k, file);
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
}

for (const d of ["app", "components", "lib", "proxy.ts"]) {
  const p = path.join(root, d);
  if (!existsSync(p)) continue;
  statSync(p).isDirectory() ? walk(p) : scan(p);
}
for (const f of ["lib/i18n.ts", "lib/i18n-en.json"]) for (const [k, v] of keys) if (v === f.replace(/\//g, path.sep)) keys.delete(k);

const have = existsSync(path.join(root, "lib/i18n-en.json")) ? JSON.parse(readFileSync(path.join(root, "lib/i18n-en.json"), "utf8")) : {};
const all = process.argv.includes("--all");
const out = {};
for (const [k, f] of keys) if (all || !(k in have)) (out[f] ??= []).push(k);
const n = Object.values(out).reduce((s, a) => s + a.length, 0);
const outFile = process.argv[process.argv.indexOf("--out") + 1];
if (process.argv.includes("--out")) writeFileSync(outFile, JSON.stringify(out, null, 1));
else console.log(JSON.stringify(out, null, 1));
console.error(`${n} ${all ? "total" : "missing"} (of ${keys.size})`);
