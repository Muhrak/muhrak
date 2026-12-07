"use client";

import { SELLER_COVER } from "@/schemas";
import { Minus, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useToast } from "@/components/ui/toast";
import { SellerCover } from "@/features/storefront/soft";
import { uploadFile } from "@/features/upload/upload-file";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useSetCover } from "./api";
import { focusRing } from "./parts";

/**
 * Store cover photo (developer request, 6 Dec 2026), in the Company profile
 * store preview card with the logo (moved from Verification the same day): needed at
 * verification and required to submit. It fills the seller's card in the
 * Sellers directory, with the logo on a white tab at the bottom left.
 *
 * The seller frames the photo INSIDE the cover area of the preview (drag to
 * move, slider or +/- to zoom), so they see exactly what buyers will see.
 * The browser then draws exactly that part at SELLER_COVER size (3:2,
 * 1200 × 800) and uploads it; the API checks the shape and size again and
 * re-encodes it. Any photo size works (developer request, 7 Dec 2026): a
 * smaller photo is scaled up to the card size automatically, with a note
 * that it may look a little soft; only a tiny one (under MIN_SOURCE) is
 * refused. Zooming stops before the framed part gets too small.
 *
 * Before the company profile is first saved (no profile row yet), the
 * framed cover is kept here and saved together with "Save changes"
 * (developer report, 7 Dec 2026: logo and cover could not be added together).
 */

const TARGET = SELLER_COVER.width / SELLER_COVER.height;
const ACCEPT = "image/jpeg,image/png,image/webp";
/** The original photo is never uploaded (only the framed copy), but a huge file is not worth decoding. */
const MAX_SOURCE_BYTES = 30 * 1024 * 1024;
const MAX_ZOOM = 4;
/** Below this the photo has too little detail to fill the card at all. */
const MIN_SOURCE = { width: 300, height: 200 } as const;
/** Zooming stops when the framed part would be narrower than this. */
const MIN_CROP_WIDTH = 600;

interface Picked {
  url: string;
  image: HTMLImageElement;
  width: number;
  height: number;
  /** The largest 3:2 part of the photo (zoom 1). */
  baseWidth: number;
  baseHeight: number;
  maxZoom: number;
  /** Smaller than the card: it is scaled up and may look a little soft. */
  small: boolean;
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
    if (baseWidth < MIN_SOURCE.width || baseHeight < MIN_SOURCE.height) {
      throw new Error(`This photo is too small to use (${width} × ${height}). Choose a larger photo.`);
    }
    return {
      url,
      image,
      width,
      height,
      baseWidth,
      baseHeight,
      maxZoom: Math.max(1, Math.min(MAX_ZOOM, baseWidth / MIN_CROP_WIDTH)),
      small: baseWidth < SELLER_COVER.minWidth || baseHeight < SELLER_COVER.minHeight,
    };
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

/**
 * The top of the Company profile's store preview card (developer request,
 * 6 Dec 2026: no separate section; the cover sits with the logo): the cover
 * photo full width with the logo on its white tab, exactly like the
 * directory card, then the logo and cover buttons. Choosing a photo turns
 * the cover into the framing area (drag, arrow keys, zoom) with Save /
 * Cancel underneath. The cover is saved on its own (PUT /v1/seller/cover),
 * not with the form's "Save changes".
 */
export function StoreCoverEditor({
  hasProfile,
  name,
  coverUrl,
  coverMissing,
  logoUrl,
  logoAction,
  pending,
  onPending,
}: {
  /** The company profile is saved. Without one the framed cover waits in `pending` for "Save changes". */
  hasProfile: boolean;
  /** A cover framed before the profile was first saved: saved with the profile. */
  pending: { file: File; previewUrl: string } | null;
  onPending: (cover: { file: File; previewUrl: string } | null) => void;
  name: string;
  coverUrl: string | null;
  coverMissing: boolean;
  /** The logo shown on the cover (a just-picked, unsaved one included). */
  logoUrl: string | null;
  /** The "Add logo / Change logo" button, from the profile form. */
  logoAction: ReactNode;
}) {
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
      if (!hasProfile) {
        // No profile yet: keep it for "Save changes", which saves the profile first and then this cover.
        onPending({ file, previewUrl: URL.createObjectURL(file) });
        setPicked(null);
        return;
      }
      const uploadId = await uploadFile("seller", "seller_cover", file);
      await setCover.mutateAsync(uploadId);
      setPicked(null);
      toast.success("Cover photo saved.", "Buyers see it on your card in the Sellers directory.");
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

  const smallButton = cn(
    "inline-flex h-[34px] items-center justify-center rounded-full border border-black/25 px-3.5 text-[13px] leading-[normal] font-medium text-text-strong hover:bg-black/4 disabled:cursor-not-allowed disabled:opacity-50",
    focusRing,
  );

  return (
    <div
      id={COVER_SECTION_ID}
      className="flex scroll-mt-6 flex-col"
      onDragOver={(event) => {
        event.preventDefault();
        if (!busy) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      <SellerCover name={name} logoUrl={logoUrl} coverUrl={pending?.previewUrl ?? coverUrl} photo={photo} className={cn(dragging && "ring-2 ring-inset ring-side-accent/70")} />

      <div className="flex flex-col gap-2.5 px-7 pt-4">
        {picked ? (
          <>
            <div className="flex items-center gap-2.5">
              <label htmlFor={zoomId} className="text-[13px] font-medium text-text-strong">
                Zoom
              </label>
              <button type="button" aria-label="Zoom out" onClick={() => zoomTo(frame.zoom - 0.1)} disabled={busy || frame.zoom <= 1} className={cn(smallButton, "size-[30px] px-0")}>
                <Minus aria-hidden className="size-3.5" />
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
              <button type="button" aria-label="Zoom in" onClick={() => zoomTo(frame.zoom + 0.1)} disabled={busy || frame.zoom >= picked.maxZoom} className={cn(smallButton, "size-[30px] px-0")}>
                <Plus aria-hidden className="size-3.5" />
              </button>
            </div>
            {picked.small ? (
              <p className="text-xs leading-normal text-text-subtle">
                This photo is smaller than the card ({picked.width} × {picked.height}), so it is scaled up and may look a little soft. A larger photo looks sharper.
              </p>
            ) : null}
            <p className="text-xs leading-normal text-text-subtle">
              Drag the photo to frame it. Keep the important part away from the bottom left: your logo sits there.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={save}
                disabled={busy}
                className={cn("inline-flex h-[34px] items-center justify-center rounded-full bg-side-accent px-4 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-60", focusRing)}
              >
                {busy ? "Saving…" : hasProfile ? "Save cover" : "Use this cover"}
              </button>
              <button type="button" onClick={cancel} disabled={busy} className={smallButton}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {logoAction}
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              title={`A landscape photo; it is fitted to the card (${SELLER_COVER.width} × ${SELLER_COVER.height}). JPG, PNG or WebP.`}
              className={smallButton}
            >
              {coverUrl || pending ? "Change cover" : "Add cover photo"}
            </button>
          </div>
        )}
        {!picked && pending ? (
          <p className="text-xs leading-normal text-text-subtle">The cover is saved with your company details when you press Save changes.</p>
        ) : !picked && coverMissing ? (
          <p className="text-xs leading-normal text-text-subtle">
            Needed for verification. Add a landscape photo of your shop, warehouse or parts. It is fitted to your card in the Sellers directory.
          </p>
        ) : null}
        <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" onChange={onChange} />
        {error ? (
          <p role="alert" className="text-[13px] leading-normal text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
