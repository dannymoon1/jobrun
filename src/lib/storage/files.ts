import { fileTypeFromBuffer } from "file-type";
import { UserError } from "@/lib/errors";

/** Hosting cap, e.g. 4 on Vercel (4.5 MB request limit). Defaults to 10. */
const HOST_CAP_MB = Math.max(1, Math.min(10, Number(process.env.UPLOAD_MAX_MB ?? 10)));

/** What each upload slot accepts. Sizes in MB. */
export const UPLOAD_RULES = {
  verification: { maxMb: Math.min(5, HOST_CAP_MB), types: ["application/pdf", "image/png", "image/jpeg"] },
  resource: {
    maxMb: HOST_CAP_MB,
    types: [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "text/csv",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ],
  },
} as const;

export type UploadKind = keyof typeof UPLOAD_RULES;

export const MIME_LABELS: Record<string, string> = {
  "application/pdf": "PDF",
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "text/csv": "CSV",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word (.docx)",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel (.xlsx)",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint (.pptx)",
};

export const EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "text/csv": "csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
};

export type CheckedFile = { bytes: Buffer; mimeType: string; ext: string; sizeBytes: number; originalName: string };

function looksLikeText(buf: Buffer) {
  const sample = buf.subarray(0, 4096);
  for (const b of sample) if (b === 0) return false;
  return true;
}

/**
 * Validates an uploaded file by size and by its actual contents (magic bytes),
 * never by the name or the browser-supplied type alone.
 */
export async function checkUpload(file: File | null | undefined, kind: UploadKind): Promise<CheckedFile> {
  const rule = UPLOAD_RULES[kind];
  if (!file || typeof file === "string" || file.size === 0) throw new UserError("Choose a file to upload.");
  if (file.size > rule.maxMb * 1024 * 1024) throw new UserError(`That file is too big. The limit is ${rule.maxMb} MB.`);

  const bytes = Buffer.from(await file.arrayBuffer());
  const detected = await fileTypeFromBuffer(bytes);
  let mimeType = detected?.mime as string | undefined;

  // CSV has no signature: accept plain text with a .csv name.
  if (!detected && file.name.toLowerCase().endsWith(".csv") && looksLikeText(bytes)) mimeType = "text/csv";

  const allowed = rule.types as readonly string[];
  if (!mimeType || !allowed.includes(mimeType)) {
    const list = allowed.map((t) => MIME_LABELS[t] ?? t).join(", ");
    throw new UserError(`That file type isn't allowed here. Use: ${list}.`);
  }
  const originalName = file.name.replace(/[^\p{L}\p{N} ._()-]/gu, "_").slice(0, 120) || `file.${EXTENSIONS[mimeType]}`;
  return { bytes, mimeType, ext: EXTENSIONS[mimeType], sizeBytes: file.size, originalName };
}
