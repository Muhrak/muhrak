"use client";

import { GCC_COUNTRY_NAMES, SELLER_COVER, type SellerAccount } from "@/schemas";
import { CircleCheck, ImagePlus, Minus, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent, type PointerEvent } from "react";
import { useToast } from "@/components/ui/toast";
import { SellerCardFace, softCard } from "@/features/storefront/soft";
import { uploadFile } from "@/features/upload/upload-file";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useSetCover } from "./api";
import { focusRing, StatusChip } from "./parts";

/**
 * Store cover photo (developer request, 6 Dec 2026), on the Company profile
 * page with the logo (moved from Verification the same day): needed at
 * verification and required to submit. It fills the seller's card in the
 * Sellers directory, with the logo on a white tab at the bottom left.
 *
 * The seller frames the photo INSIDE a live copy of their card (drag to
 * move, slider or +/- to zoom), so they see exactly what buyers will see.
 * The browser then draws exactly that part at SELLER_COVER size (3:2,
 * 1200 × 800) and uploads it; the API checks the shape and size again and
 * re-encodes it. A photo too small to fill the card sharply is refused here
 * already, and zooming stops before the framed part gets too small.
 */

const TARGET = SELLER_COVER.width / SELLER_COVER.height;
const ACCEPT = "image/jpeg,image/png,image/webp";
/** The original photo is never uploaded (only the framed copy), but a huge file is not worth decoding. */
const MAX_SOURCE_BYTES = 30 * 1024 * 1024;
const MAX_ZOOM = 4;

interface Picked {
  url: string;
  image: HTMLImageElement;
  width: number;
  height: number;
  /** The largest 3:2 part of the photo (zoom 1). */
  baseWidth: number;
  baseHeight: number;
  maxZoom: number;
}

interface Frame {
  x: number;
  y: number;
  zoom: number;
}

function cropSize(picked: Picked, zoom: number) {
  return { cw: picked.baseWidth / zoom, ch: picked.baseHeight / zoom };
}

function clampFrame(picked: Picked, frame: Frame): Frame {
  const zoom = Math.min(Math.max(frame.zoom, 1), picked.maxZoom);
  const { cw, ch } = cropSize(picked, zoom);
  return {
    zoom,
    x: Math.min(Math.max(frame.x, 0), picked.width - cw),
    y: Math.min(Math.max(frame.y, 0), picked.height - ch),
  };
}

async function loadPhoto(file: File): Promise<Picked> {
  if (!ACCEPT.split(",").includes(file.type === "image/jpg" ? "image/jpeg" : file.type)) {
    throw new Error("Choose a JPG, PNG or WebP photo.");
  }
  if (file.size === 0) throw new Error("This file is empty.");
  if (file.size > MAX_SOURCE_BYTES) throw new Error("This photo is too large. Use one under 30 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // naturalWidth/Height already follow the photo's EXIF rotation.
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    const wide = width / height > TARGET;
    const baseWidth = wide ? height * TARGET : width;
    const baseHeight = wide ? height : width / TARGET;
    if (baseWidth < SELLER_COVER.minWidth || baseHeight < SELLER_COVER.minHeight) {
      throw new Error(
        `This photo is too small for the card (${width} × ${height}). Use one at least ${SELLER_COVER.minWidth} × ${SELLER_COVER.minHeight} pixels.`,
      );
    }
    return { url, image, width, height, baseWidth, baseHeight, maxZoom: Math.max(1, Math.min(MAX_ZOOM, baseWidth / SELLER_COVER.minWidth)) };
  } catch (error) {
    URL.revokeObjectURL(url);
    if (error instanceof Error && !(error instanceof DOMException) && error.message) throw error;
    throw new Error("This photo could not be read. Please choose another one.");
  }
}

/** Draw exactly the framed part at the card size. White under any transparency. */
async function renderCover(picked: Picked, frame: Frame): Promise<File> {
  const { cw, ch } = cropSize(picked, frame.zoom);
  const canvas = document.createElement("canvas");
  canvas.width = SELLER_COVER.width;
  canvas.height = SELLER_COVER.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser could not prepare the photo. Please try another browser.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(picked.image, frame.x, frame.y, cw, ch, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!blob) throw new Error("Your browser could not prepare the photo. Please try another browser.");
  return new File([blob], "cover.jpg", { type: "image/jpeg" });
}

/** Where the Verification page links to when the cover is missing. */
export const COVER_SECTION_ID = "store-cover";

export function CoverPhotoSection({ account, logoUrl }: { account: SellerAccount; /** The logo shown on the preview (a just-picked, unsaved one included). */ logoUrl: string | null }) {
  const { profile, verification } = account;
  const toast = useToast();
  const setCover = useSetCover();
  const fileInput = useRef<HTMLInputElement>(null);
  const zoomId = useId();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [frame, setFrame] = useState<Frame>({ x: 0, y: 0, zoom: 1 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ pointerId: number; startX: number; startY: number; x: number; y: number; scale: number } | null>(null);

  // Free the local photo when it is replaced or the page closes.
  useEffect(() => () => void (picked && URL.revokeObjectURL(picked.url)), [picked]);

  // Opened from Verification's "Add your store cover photo": the page loaded its data first, so scroll here now.
  useEffect(() => {
    if (window.location.hash === `#${COVER_SECTION_ID}`) document.getElementById(COVER_SECTION_ID)?.scrollIntoView({ block: "start" });
  }, []);

  if (!profile) {
    return (
      <section id={COVER_SECTION_ID} aria-label="Store cover photo" className="flex scroll-mt-6 flex-col gap-2 rounded-[24px] bg-panel px-5 py-[22px] shadow-raised sm:px-6">
        <h2 className="text-lg leading-[normal] font-medium text-text-strong">Store cover photo</h2>
        <p className="text-sm leading-normal text-text-muted">Save your company details first, then add the cover photo for your store card.</p>
      </section>
    );
  }

  async function choose(file: File) {
    setError(undefined);
    try {
      const next = await loadPhoto(file);
      setPicked(next);
      setFrame({ x: (next.width - next.baseWidth) / 2, y: (next.height - next.baseHeight) / 2, zoom: 1 });
    } catch (err) {
      setError(err instanceof Error ? err.message : "This photo could not be read. Please choose another one.");
    }
  }

  function onChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void choose(file);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) return;
    const file = event.dataTransfer.files[0];
    if (file) void choose(file);
  }

  function zoomTo(zoom: number) {
    if (!picked) return;
    setFrame((current) => {
      // Keep the middle of the framed part where it is.
      const before = cropSize(picked, current.zoom);
      const after = cropSize(picked, Math.min(Math.max(zoom, 1), picked.maxZoom));
      return clampFrame(picked, { zoom, x: current.x + (before.cw - after.cw) / 2, y: current.y + (before.ch - after.ch) / 2 });
    });
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!picked || busy) return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      x: frame.x,
      y: frame.y,
      // Photo pixels per screen pixel.
      scale: cropSize(picked, frame.zoom).cw / rect.width,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!picked || !start || start.pointerId !== event.pointerId) return;
    setFrame((current) =>
      clampFrame(picked, {
        zoom: current.zoom,
        x: start.x - (event.clientX - start.startX) * start.scale,
        y: start.y - (event.clientY - start.startY) * start.scale,
      }),
    );
  }

  function onPointerUp(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId === event.pointerId) drag.current = null;
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!picked || busy) return;
    const { cw, ch } = cropSize(picked, frame.zoom);
    const step = event.shiftKey ? 0.1 : 0.03;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-cw * step, 0],
      ArrowRight: [cw * step, 0],
      ArrowUp: [0, -ch * step],
      ArrowDown: [0, ch * step],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      setFrame((current) => clampFrame(picked, { ...current, x: current.x + move[0], y: current.y + move[1] }));
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      zoomTo(frame.zoom + 0.1);
    } else if (event.key === "-") {
      event.preventDefault();
      zoomTo(frame.zoom - 0.1);
    }
  }

  function cancel() {
    setPicked(null);
    setError(undefined);
  }

  async function save() {
    if (!picked) return;
    setBusy(true);
    setError(undefined);
    try {
      const file = await renderCover(picked, frame);
      const uploadId = await uploadFile("seller", "seller_cover", file);
      await setCover.mutateAsync(uploadId);
      setPicked(null);
      toast.success("Cover photo saved.", "This is how your card looks in the Sellers directory.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error && err.message ? err.message : "The upload did not finish. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const { cw, ch } = picked ? cropSize(picked, frame.zoom) : { cw: 1, ch: 1 };
  const photo = picked ? (
    <div
      role="group"
      aria-label="Frame the cover photo. Drag, or use the arrow keys to move it; plus and minus to zoom."
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      className={cn("absolute inset-0 cursor-grab touch-none select-none active:cursor-grabbing", focusRing, "focus-visible:ring-inset")}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the seller's own photo */}
      <img
        src={picked.url}
        alt=""
        draggable={false}
        className="pointer-events-none absolute"
        style={{ maxWidth: "none", width: `${(picked.width / cw) * 100}%`, left: `${(-frame.x / cw) * 100}%`, top: `${(-frame.y / ch) * 100}%` }}
      />
    </div>
  ) : undefined;

  const place = [profile.city, GCC_COUNTRY_NAMES[profile.country]].filter(Boolean).join(", ");
  const hasCover = Boolean(profile.cover);

  return (
    <section
      id={COVER_SECTION_ID}
      aria-label="Store cover photo"
      onDragOver={(event) => {
        event.preventDefault();
        if (!busy) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        "flex scroll-mt-6 flex-col gap-6 rounded-[24px] bg-panel px-5 py-[22px] shadow-raised sm:px-6 lg:flex-row lg:items-center",
        dragging && "ring-2 ring-side-accent/60",
      )}
    >
      <div className="w-full max-w-[340px] shrink-0 self-center">
        <div className={cn("flex flex-col overflow-hidden", softCard)}>
          <SellerCardFace
            name={profile.companyName}
            logoUrl={logoUrl}
            coverUrl={profile.cover?.url ?? null}
            photo={photo}
            summary={profile.about.replace(/\s+/g, " ").trim()}
            place={place}
            productCount={null}
          />
        </div>
        <p className="mt-2 text-center text-xs text-text-subtle">{picked ? "Drag the photo to frame it" : "Your card in the Sellers directory"}</p>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3 leading-[normal]">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-lg font-medium text-text-strong">Store cover photo</h2>
          {/* Icon only (developer rule, 6 Dec 2026): the words show on hover and to screen readers. */}
          {verification.coverMissing ? (
            <StatusChip compact tip="right" tone="warning" icon={ImagePlus}>Required for verification</StatusChip>
          ) : (
            <StatusChip compact tip="right" tone="success" icon={CircleCheck}>Added</StatusChip>
          )}
        </div>
        <p className="text-sm leading-normal text-text-muted">
          Buyers see it on your card in the Sellers directory, behind your logo. Use a photo of your shop, warehouse or parts: landscape, at
          least {SELLER_COVER.minWidth} × {SELLER_COVER.minHeight} pixels. You frame it to the card before it is saved.
        </p>

        {picked ? (
          <>
            <div className="flex items-center gap-3 pt-1">
              <label htmlFor={zoomId} className="text-sm font-medium text-text-strong">
                Zoom
              </label>
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => zoomTo(frame.zoom - 0.1)}
                disabled={busy || frame.zoom <= 1}
                className={cn("flex size-8 items-center justify-center rounded-full border border-black/20 text-text-strong hover:bg-black/4 disabled:opacity-40", focusRing)}
              >
                <Minus aria-hidden className="size-4" />
              </button>
              <input
                id={zoomId}
                type="range"
                min={1}
                max={picked.maxZoom}
                step={0.01}
                value={frame.zoom}
                disabled={busy || picked.maxZoom <= 1}
                onChange={(event) => zoomTo(Number(event.target.value))}
                className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[var(--color-side-accent)] disabled:cursor-not-allowed"
              />
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => zoomTo(frame.zoom + 0.1)}
                disabled={busy || frame.zoom >= picked.maxZoom}
                className={cn("flex size-8 items-center justify-center rounded-full border border-black/20 text-text-strong hover:bg-black/4 disabled:opacity-40", focusRing)}
              >
                <Plus aria-hidden className="size-4" />
              </button>
            </div>
            <p className="text-xs leading-normal text-text-subtle">
              Keep the important part away from the bottom left: your logo sits there.
              {picked.maxZoom <= 1 ? " This photo cannot be zoomed: it is just big enough." : ""}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={save}
                disabled={busy}
                className={cn("flex h-11 items-center justify-center rounded-full bg-side-accent px-6 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
              >
                {busy ? "Saving…" : "Save cover photo"}
              </button>
              <button
                type="button"
                onClick={cancel}
                disabled={busy}
                className={cn("flex h-11 items-center justify-center rounded-full border border-black/30 px-5 text-sm font-medium text-text-strong hover:bg-black/4 disabled:opacity-60", focusRing)}
              >
                Cancel
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className={cn("flex h-11 items-center justify-center rounded-full bg-sidebar-bg px-5 text-sm font-medium text-white hover:opacity-90", focusRing)}
            >
              {hasCover ? "Change cover photo" : "Choose a photo"}
            </button>
            <span className="text-xs text-text-subtle">JPG, PNG or WebP, or drop it here</span>
          </div>
        )}
        <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" onChange={onChange} />

        {error ? (
          <p role="alert" className="text-[13px] leading-normal text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
