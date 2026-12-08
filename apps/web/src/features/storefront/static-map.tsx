"use client";

import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import type { MapPin } from "@/schemas";
import { cn } from "@/lib/utils";
import { softFocus } from "./soft";

/**
 * A small map of a seller's pin (developer decision, 8 Dec 2026: a map
 * without cookies). Plain OpenStreetMap map images (tiles) laid around the
 * pin: no frame, no map script, no package, no cookies. Zoom with + and -;
 * "Open in Google Maps" (next to it) is for directions.
 *
 * OpenStreetMap's tile rules: the credit is always shown, and the images
 * load from tile.openstreetmap.org (allowed in the CSP's img-src).
 */

const TILE = 256;
const MIN_ZOOM = 5;
const MAX_ZOOM = 18;
const COLS = [-2, -1, 0, 1, 2];
const ROWS = [-1, 0, 1];

/** The pin in world pixels at this zoom (Web Mercator, like every web map). */
function worldPixel(pin: MapPin, zoom: number) {
  const size = TILE * 2 ** zoom;
  const lat = Math.max(-85.0511, Math.min(85.0511, pin.lat));
  const sin = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((pin.lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size,
  };
}

export function StaticMap({ pin, label }: { pin: MapPin; label: string }) {
  const [zoom, setZoom] = useState(15);
  const { x, y } = worldPixel(pin, zoom);
  const tileX = Math.floor(x / TILE);
  const tileY = Math.floor(y / TILE);
  const count = 2 ** zoom;

  return (
    <div role="img" aria-label={`Map of ${label}`} className="relative h-[260px] overflow-hidden rounded-[18px] bg-[#e8eef4] sm:h-[300px]">
      {ROWS.flatMap((row) =>
        COLS.map((col) => {
          const tx = (((tileX + col) % count) + count) % count;
          const ty = tileY + row;
          if (ty < 0 || ty >= count) return null;
          return (
            // eslint-disable-next-line @next/next/no-img-element -- map tiles from OpenStreetMap, placed by hand
            <img
              key={`${zoom}-${col}-${row}`}
              src={`https://tile.openstreetmap.org/${zoom}/${tx}/${ty}.png`}
              alt=""
              width={TILE}
              height={TILE}
              loading="lazy"
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{ left: `calc(50% + ${(tileX + col) * TILE - x}px)`, top: `calc(50% + ${ty * TILE - y}px)` }}
            />
          );
        }),
      )}
      {/* The pin: its point sits exactly on the place. */}
      <svg aria-hidden viewBox="0 0 32 42" className="absolute top-1/2 left-1/2 h-[42px] w-8 -translate-x-1/2 -translate-y-full drop-shadow-md">
        <path d="M16 0C7.2 0 0 7 0 15.7 0 27.5 16 42 16 42s16-14.5 16-26.3C32 7 24.8 0 16 0Z" fill="#ff5a1f" />
        <circle cx="16" cy="15.5" r="6" fill="#fff" />
      </svg>
      <div className="absolute top-3 right-3 flex flex-col overflow-hidden rounded-[12px] bg-white shadow-md">
        <button
          type="button"
          aria-label="Zoom in"
          disabled={zoom >= MAX_ZOOM}
          onClick={() => setZoom((value) => Math.min(MAX_ZOOM, value + 1))}
          className={cn("flex size-9 items-center justify-center text-ink hover:bg-black/5 disabled:opacity-35", softFocus)}
        >
          <Plus aria-hidden className="size-4" />
        </button>
        <span className="h-px bg-black/10" />
        <button
          type="button"
          aria-label="Zoom out"
          disabled={zoom <= MIN_ZOOM}
          onClick={() => setZoom((value) => Math.max(MIN_ZOOM, value - 1))}
          className={cn("flex size-9 items-center justify-center text-ink hover:bg-black/5 disabled:opacity-35", softFocus)}
        >
          <Minus aria-hidden className="size-4" />
        </button>
      </div>
      <p className="absolute right-0 bottom-0 rounded-tl-[8px] bg-white/85 px-2 py-0.5 text-[11px] text-ink-tertiary">
        ©{" "}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline hover:text-ink">
          OpenStreetMap
        </a>{" "}
        contributors
      </p>
    </div>
  );
}
