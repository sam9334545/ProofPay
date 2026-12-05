"use client";

import type { AnchorHTMLAttributes, MouseEvent } from "react";

/** The stage (dive or flat) listens for this and moves to the room with that id. */
export function gotoRoom(id: string) {
  window.dispatchEvent(new CustomEvent("dive:goto", { detail: id }));
}

/** An in-page link to a room. In dive mode there is no page position to jump to, so anchors can't do the job. */
export function DiveLink({
  to,
  onClick,
  children,
  ...rest
}: { to: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <a
      {...rest}
      href={`#${to}`}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        e.preventDefault();
        gotoRoom(to);
      }}
    >
      {children}
    </a>
  );
}
