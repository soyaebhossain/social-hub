import path from "node:path";

/** Where the database, uploads and the local encryption key live. DATA_DIR overrides ./data. */
export function dataDir() {
  const custom = process.env.DATA_DIR?.trim();
  return custom ? path.resolve(/*turbopackIgnore: true*/ custom) : path.join(/*turbopackIgnore: true*/ process.cwd(), "data");
}
