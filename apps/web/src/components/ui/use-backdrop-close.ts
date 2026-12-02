"use client";

import { useEffect, useRef, type MouseEvent, type PointerEvent, type RefObject } from "react";

/**
 * Close a modal <dialog> when the dark backdrop around it is clicked, safely
 * (bug fixed 2 Dec 2026, developer report: on some machines a click on a
 * Muhrak AI result "went back to the search").
 *
 * A plain `onClick` that checks `event.target === dialog` also fires when
 * the press starts INSIDE the card and the release ends outside it (selecting
 * text in a field, a small drag with a mouse or touchpad), when the click is
 * on the dialog's own scrollbar, and for the second click of a double click
 * that opened it. Each of those closed the dialog by surprise.
 *
 * Here it closes only when the press AND the release are both outside the
 * card's box, and never in the first 300 ms after the dialog opened.
 */
export function useBackdropClose(ref: RefObject<HTMLDialogElement | null>) {
  const pressedOutside = useRef(false);
  const openedAt = useRef(0);

  useEffect(() => {
    openedAt.current = performance.now();
  }, []);

  function outside(event: { clientX: number; clientY: number; target: EventTarget | null }): boolean {
    const dialog = ref.current;
    if (!dialog || event.target !== dialog) return false;
    const box = dialog.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  }

  return {
    onPointerDown(event: PointerEvent<HTMLDialogElement>) {
      pressedOutside.current = outside(event);
    },
    onClick(event: MouseEvent<HTMLDialogElement>) {
      const close = pressedOutside.current && outside(event) && performance.now() - openedAt.current > 300;
      pressedOutside.current = false;
      if (close) ref.current?.close();
    },
  };
}
