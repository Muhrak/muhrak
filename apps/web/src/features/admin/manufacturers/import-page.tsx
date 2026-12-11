"use client";

import { ArrowLeft, FolderOpen, Square } from "lucide-react";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { z } from "zod";
import { createManagedManufacturerSchema, importKeySchema, productInputSchema } from "@/schemas";
import { useCategories } from "@/features/catalog/api";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { AdminPageHeader } from "../page-header";
import { focusRing, Panel } from "../sellers/parts";
import { createManufacturer, createProduct, uploadImage } from "./api";
import { useImportGuard } from "./import-guard";
import { primaryButton, secondaryButton } from "./manufacturers-page";

/**
 * Import a batch of manufacturers (11 Dec 2026): pick the folder made from
 * the old muhrak.com data (manifest.json + images). The browser reads it and
 * sends each manufacturer, image and product to the API one by one, through
 * the same checks as everything else (each image is checked and re-encoded
 * by the server, each product validated by the catalog). Safe to run again:
 * what was already imported is skipped, so a stopped or failed run can
 * simply be started again.
 */

const MAX_PHOTOS = 6;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

const manifestProductSchema = z.object({
  importKey: importKeySchema,
  /** Our category, by slug (engine, hydraulics, …); an unknown one becomes Other. */
  categorySlug: z.string().max(60),
  /** Product fields as the product form sends them, without category and photos. */
  product: z.record(z.string(), z.unknown()),
  /** Image paths inside the folder, the cover first. */
  photos: z.array(z.string().max(300)).max(20),
});

const manifestSchema = z.object({
  source: z.string().max(60),
  manufacturers: z
    .array(
      z.object({
        importKey: importKeySchema,
        companyName: z.string(),
        about: z.string().default(""),
        website: z.string().nullable().default(null),
        phone: z.string().nullable().default(null),
        country: z.string().nullable().default(null),
        city: z.string().nullable().default(null),
        brands: z.array(z.string()).default([]),
        logo: z.string().max(300).nullable().default(null),
        products: z.array(manifestProductSchema).max(5000),
      }),
    )
    .min(1)
    .max(100),
});
type Manifest = z.infer<typeof manifestSchema>;

interface LogLine {
  tone: "info" | "ok" | "skip" | "error";
  text: string;
}

/** The folder's files by their path inside the folder ("images/48/logo.png") and by bare name. */
function indexFiles(files: File[]): Map<string, File> {
  const byPath = new Map<string, File>();
  for (const file of files) {
    const relative = (file.webkitRelativePath || file.name).split("/").slice(file.webkitRelativePath ? 1 : 0).join("/");
    byPath.set(relative, file);
    if (!byPath.has(file.name)) byPath.set(file.name, file);
  }
  return byPath;
}

export function ImportPage() {
  const categories = useCategories();
  const [files, setFiles] = useState<Map<string, File> | null>(null);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [totals, setTotals] = useState({ created: 0, skipped: 0, failed: 0 });
  const stop = useRef(false);
  const guard = useImportGuard(
    running,
    manifest ? `${manifest.manufacturers.length} manufacturers from ${manifest.source}` : null,
    () => (stop.current = true),
  );

  const missing = useMemo(() => {
    if (!manifest || !files) return [];
    const paths = manifest.manufacturers.flatMap((m) => [...(m.logo ? [m.logo] : []), ...m.products.flatMap((p) => p.photos.slice(0, MAX_PHOTOS))]);
    return paths.filter((path) => !files.has(path));
  }, [manifest, files]);

  async function pick(list: FileList | null) {
    setReadError(null);
    setManifest(null);
    setLog([]);
    if (!list || list.length === 0) return;
    const index = indexFiles([...list]);
    const file = index.get("manifest.json");
    if (!file) {
      setReadError("The folder has no manifest.json. Choose the batch folder itself.");
      return;
    }
    try {
      const parsed = manifestSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) {
        setReadError(`manifest.json is not in the expected format (${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}).`);
        return;
      }
      setFiles(index);
      setManifest(parsed.data);
    } catch {
      setReadError("manifest.json could not be read.");
    }
  }

  async function run() {
    if (!manifest || !files || !categories.data) return;
    const slugToId = new Map(categories.data.map((category) => [category.slug, category.id]));
    const other = slugToId.get("other");
    stop.current = false;
    setRunning(true);
    setLog([]);
    const counts = { created: 0, skipped: 0, failed: 0 };
    const total = manifest.manufacturers.reduce((sum, m) => sum + 1 + m.products.length, 0);
    let done = 0;
    const write = (line: LogLine) => setLog((lines) => [...lines, line]);
    const step = () => {
      done += 1;
      setProgress({ done, total });
      setTotals({ ...counts });
    };
    const message = (error: unknown) => (error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Unknown error");

    async function upload(id: string, purpose: "seller_logo" | "product_photo", path: string): Promise<string | null> {
      const file = files!.get(path);
      if (!file) return null;
      if (file.size > MAX_IMAGE_BYTES) throw new Error(`${path} is larger than 10 MB`);
      return (await uploadImage(id, purpose, file)).uploadId;
    }

    for (const m of manifest.manufacturers) {
      if (stop.current) break;
      let id: string;
      let imported: Set<string>;
      try {
        const input = createManagedManufacturerSchema.parse({ ...m, website: m.website ?? "", phone: m.phone ?? "", country: m.country ?? "", city: m.city ?? "" });
        const result = await createManufacturer(input);
        id = result.manufacturer.id;
        imported = new Set(result.importedProductKeys);
        if (result.existed) {
          counts.skipped += 1;
          write({ tone: "skip", text: `${m.companyName}: already imported` });
        } else {
          counts.created += 1;
          write({ tone: "ok", text: `${m.companyName}: added` });
        }
        if (m.logo && !result.manufacturer.logoUrl) {
          try {
            if (await upload(id, "seller_logo", m.logo)) write({ tone: "ok", text: `${m.companyName}: logo` });
          } catch (error) {
            write({ tone: "error", text: `${m.companyName}: logo not saved (${message(error)})` });
          }
        }
      } catch (error) {
        counts.failed += 1 + m.products.length;
        write({ tone: "error", text: `${m.companyName}: not added (${message(error)}); its products were skipped` });
        done += m.products.length;
        step();
        continue;
      }
      step();

      for (const p of m.products) {
        if (stop.current) break;
        const name = typeof p.product.name === "string" ? p.product.name : p.importKey;
        if (imported.has(p.importKey)) {
          counts.skipped += 1;
          step();
          continue;
        }
        try {
          const photoUploadIds: string[] = [];
          for (const path of p.photos.slice(0, MAX_PHOTOS)) {
            try {
              const uploadId = await upload(id, "product_photo", path);
              if (uploadId) photoUploadIds.push(uploadId);
            } catch (error) {
              write({ tone: "error", text: `${name}: a photo was not accepted (${message(error)})` });
            }
          }
          const product = productInputSchema.parse({ ...p.product, categoryId: slugToId.get(p.categorySlug) ?? other, photoUploadIds });
          const result = await createProduct(id, { importKey: p.importKey, product, publish: true });
          if (result.existed) counts.skipped += 1;
          else counts.created += 1;
          if (!result.existed && result.status !== "published") write({ tone: "skip", text: `${name}: saved as a draft (no photo)` });
        } catch (error) {
          counts.failed += 1;
          write({ tone: "error", text: `${name}: not added (${error instanceof z.ZodError ? error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ") : message(error)})` });
        }
        step();
      }
    }
    setTotals({ ...counts });
    write({ tone: "info", text: stop.current ? "Stopped. Start again to continue where it stopped." : "Finished." });
    setRunning(false);
  }

  const productCount = manifest?.manufacturers.reduce((sum, m) => sum + m.products.length, 0) ?? 0;
  const photoCount = manifest?.manufacturers.reduce((sum, m) => sum + m.products.reduce((n, p) => n + Math.min(p.photos.length, MAX_PHOTOS), 0), 0) ?? 0;

  return (
    <>
      <Link href="/admin/manufacturers" className={cn("inline-flex items-center gap-1.5 self-start rounded-sm text-sm text-text-muted hover:text-text-strong", focusRing)}>
        <ArrowLeft aria-hidden className="size-4" /> Manufacturers
      </Link>
      <AdminPageHeader
        title="Import manufacturers"
        description="Choose a batch folder (manifest.json and its images). Each image is checked by Muhrak; what was imported before is skipped."
      />
      {guard.dialog}
      {guard.interrupted && !running ? (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-[16px] border border-line bg-panel px-4 py-3 text-sm text-text-body">
          <span className="flex-1">
            An import ({guard.interrupted}) was cut off before it finished. Choose the same folder and start again: what is already in is skipped.
          </span>
          <button type="button" onClick={guard.dismissInterrupted} className={cn("rounded-sm text-text-muted hover:text-text-strong", focusRing)}>
            Dismiss
          </button>
        </div>
      ) : null}
      <Panel label="Batch" className="gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <label className={cn(secondaryButton, "cursor-pointer", running && "pointer-events-none opacity-60")}>
            <FolderOpen aria-hidden className="size-4" />
            Choose folder
            <input
              type="file"
              multiple
              // Folder picking (all browsers we support); the files keep their paths inside the folder.
              {...({ webkitdirectory: "" } as Record<string, string>)}
              disabled={running}
              className="sr-only"
              onChange={(event) => void pick(event.target.files)}
            />
          </label>
          {manifest ? (
            <p className="text-sm text-text-body">
              {manifest.manufacturers.length} manufacturers · {productCount} products · {photoCount} photos
              <span className="text-text-subtle"> · source {manifest.source}</span>
            </p>
          ) : (
            <p className="text-sm text-text-subtle">No folder chosen.</p>
          )}
        </div>
        {readError ? (
          <p role="alert" className="text-sm text-destructive">
            {readError}
          </p>
        ) : null}
        {missing.length > 0 ? (
          <p className="text-sm text-text-muted">
            {missing.length} image{missing.length === 1 ? " is" : "s are"} not in the folder; those are skipped.
          </p>
        ) : null}
        {manifest ? (
          <ul className="flex flex-col divide-y divide-line rounded-[16px] border border-line text-sm">
            {manifest.manufacturers.map((m) => (
              <li key={m.importKey} className="flex items-center gap-3 px-4 py-2.5">
                <span className="flex-1 font-medium text-text-strong">{m.companyName}</span>
                <span className="text-text-muted">{m.products.length} products</span>
                <span className="w-28 truncate text-right text-text-subtle">{m.website ? "website" : "no website"}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={!manifest || running || !categories.data} onClick={() => void run()} className={cn(primaryButton, focusRing)}>
            {running ? "Importing…" : "Start import"}
          </button>
          {running ? (
            <button type="button" onClick={() => (stop.current = true)} className={cn(secondaryButton, focusRing)}>
              <Square aria-hidden className="size-3.5" /> Stop
            </button>
          ) : null}
          {progress.total > 0 ? (
            <p className="text-sm text-text-body" role="status">
              {progress.done} of {progress.total} · {totals.created} added · {totals.skipped} already there · {totals.failed} failed
            </p>
          ) : null}
        </div>
        {progress.total > 0 ? (
          <div className="h-2 overflow-hidden rounded-full bg-surface" aria-hidden>
            <div className="h-full rounded-full bg-sidebar-bg transition-[width]" style={{ width: `${Math.round((progress.done / progress.total) * 100)}%` }} />
          </div>
        ) : null}
        {log.length > 0 ? (
          <ol className="max-h-[420px] overflow-y-auto rounded-[16px] border border-line bg-surface/40 p-3 font-mono text-[12.5px] leading-relaxed">
            {log.map((line, index) => (
              <li key={index} className={cn(line.tone === "error" ? "text-destructive" : line.tone === "skip" ? "text-text-muted" : line.tone === "ok" ? "text-text-strong" : "text-text-body")}>
                {line.text}
              </li>
            ))}
          </ol>
        ) : null}
      </Panel>
    </>
  );
}
