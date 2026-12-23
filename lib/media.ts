import { randomBytes } from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { dataDir } from "./paths";
import type { LoadedMedia, MediaFile } from "./types";

const DATA = dataDir();
const UPLOAD_DIR = path.join(DATA, "uploads");
const LIBRARY_DIR = path.join(DATA, "library");

const SAFE_ID = /^[a-zA-Z0-9_-]+$/;

/** Largest file accepted from the browser. */
export const MAX_UPLOAD = 500 * 1024 * 1024;
const ALLOWED = /^(image\/(jpeg|png|gif|webp)|video\/(mp4|quicktime|webm))$/;

export function isImage(m: { mime: string }) {
  return m.mime.startsWith("image/");
}
export function isVideo(m: { mime: string }) {
  return m.mime.startsWith("video/");
}

/** Only real images and videos, so nothing else can be served from the app's address. */
export function checkUpload(f: File): string | null {
  if (!ALLOWED.test(f.type)) return `"${f.name}": শুধু JPG, PNG, GIF, WebP ছবি আর MP4, MOV, WebM ভিডিও দেওয়া যায়`;
  if (f.size > MAX_UPLOAD) return `"${f.name}" অনেক বড় (সর্বোচ্চ ৫০০ MB)`;
  return null;
}

function safeName(name: string) {
  const ext = path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, "");
  const base =
    path
      .basename(name, path.extname(name))
      .replace(/[^a-zA-Z0-9_-]+/g, "-")
      .slice(0, 40) || "file";
  return `${randomBytes(3).toString("hex")}-${base}${ext}`;
}

export async function saveUploads(postId: string, files: File[]): Promise<MediaFile[]> {
  const dir = path.join(UPLOAD_DIR, postId);
  await fs.mkdir(dir, { recursive: true });
  const out: MediaFile[] = [];
  for (const f of files) {
    const file = safeName(f.name);
    await fs.writeFile(path.join(dir, file), Buffer.from(await f.arrayBuffer()));
    out.push({ file, originalName: f.name, mime: f.type || "application/octet-stream", size: f.size });
  }
  return out;
}

export function mediaPath(postId: string, file: string): string | null {
  if (!SAFE_ID.test(postId)) return null;
  if (file !== path.basename(file) || file.startsWith(".")) return null;
  return path.join(UPLOAD_DIR, postId, file);
}

export async function loadMedia(postId: string, media: MediaFile[]): Promise<LoadedMedia[]> {
  return Promise.all(
    media.map(async (m) => {
      const p = mediaPath(postId, m.file);
      if (!p) throw new Error(`Invalid media path: ${m.file}`);
      return { ...m, data: await fs.readFile(/*turbopackIgnore: true*/ p) };
    }),
  );
}

export async function removePostFiles(postId: string, files: string[]) {
  for (const f of files) {
    const p = mediaPath(postId, f);
    if (p) await fs.rm(/*turbopackIgnore: true*/ p, { force: true });
  }
}

/** Public URL for a media file, only if the app is reachable from the internet. */
export function publicMediaUrl(postId: string, file: string): string | null {
  const base = process.env.PUBLIC_BASE_URL?.replace(/\/+$/, "");
  if (!base) return null;
  return `${base}/api/media/${postId}/${encodeURIComponent(file)}`;
}

export function toBlob(m: LoadedMedia): Blob {
  return new Blob([new Uint8Array(m.data)], { type: m.mime });
}

// ---------- media library ----------

export function libraryPath(file: string): string | null {
  if (file !== path.basename(file) || file.startsWith(".")) return null;
  return path.join(LIBRARY_DIR, file);
}

export async function saveToLibrary(data: Buffer, originalName: string): Promise<string> {
  await fs.mkdir(LIBRARY_DIR, { recursive: true });
  const file = safeName(originalName);
  await fs.writeFile(path.join(LIBRARY_DIR, file), data);
  return file;
}

export async function deleteFromLibrary(file: string) {
  const p = libraryPath(file);
  if (p) await fs.rm(/*turbopackIgnore: true*/ p, { force: true });
}

/** Copy a library file into a post, so later library changes never alter a sent post. */
export async function copyLibraryToPost(postId: string, asset: { file: string; originalName: string; mime: string; size: number }): Promise<MediaFile> {
  const src = libraryPath(asset.file);
  if (!src) throw new Error("Invalid library file");
  const dir = path.join(UPLOAD_DIR, postId);
  await fs.mkdir(dir, { recursive: true });
  const file = safeName(asset.originalName);
  await fs.copyFile(/*turbopackIgnore: true*/ src, path.join(dir, file));
  return { file, originalName: asset.originalName, mime: asset.mime, size: asset.size };
}
