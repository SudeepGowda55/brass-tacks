"use client";

import Link from "next/link";
import { useRef, type MouseEvent, type ReactNode } from "react";

type Props = { children: ReactNode; variant?: "ink" | "gold" | "ghost"; href?: string; onClick?: () => void; disabled?: boolean; type?: "button" | "submit"; className?: string; ariaLabel?: string };

/** Slab button: magnetic toward the pointer, compresses on press and sends load lines out from the press point. */
export function Slab({ children, variant = "ink", href, onClick, disabled, type = "button", className = "", ariaLabel }: Props) {
  const ref = useRef<HTMLElement>(null);
  const cls = `slab ${variant === "ink" ? "" : variant} ${className}`;
  const onMove = (e: MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const dx = (e.clientX - r.left - r.width / 2) / r.width, dy = (e.clientY - r.top - r.height / 2) / r.height;
    ref.current!.style.translate = `${dx * 8}px ${dy * 6}px`;
  };
  const onLeave = () => { if (ref.current) ref.current.style.translate = ""; };
  const onDown = (e: MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const s = document.createElement("span");
    s.className = "load";
    s.style.setProperty("--x", `${e.clientX - r.left}px`);
    s.style.setProperty("--y", `${e.clientY - r.top}px`);
    ref.current!.appendChild(s);
    setTimeout(() => s.remove(), 650);
  };
  const common = { className: cls, onMouseMove: onMove, onMouseLeave: onLeave, onMouseDown: onDown, "aria-label": ariaLabel };
  if (href) {
    const external = href.startsWith("http");
    return external
      ? <a ref={ref as React.RefObject<HTMLAnchorElement>} href={href} target="_blank" rel="noreferrer" {...common}>{children}</a>
      : <Link ref={ref as React.RefObject<HTMLAnchorElement>} href={href} {...common}>{children}</Link>;
  }
  return <button ref={ref as React.RefObject<HTMLButtonElement>} type={type} onClick={onClick} disabled={disabled} {...common}>{children}</button>;
}
