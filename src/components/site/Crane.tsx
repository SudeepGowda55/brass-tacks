"use client";

import { createElement, useEffect, useRef, type CSSProperties } from "react";

/** Headline whose words are lowered in on crane cables when it scrolls into view. */
export function Crane({ text, as = "h1", className = "", style }: { text: string; as?: "h1" | "h2" | "h3"; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = ref.current!;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { node.classList.add("go"); io.disconnect(); }
    }, { threshold: 0.2 });
    io.observe(node);
    return () => io.disconnect();
  }, []);
  const words = text.split(" ");
  return createElement(
    as,
    { ref, className: `crane ${className}`, style, "aria-label": text },
    words.flatMap((w, i) => [
      <span key={i} className="w" aria-hidden="true" style={{ "--i": i } as CSSProperties}>{w}</span>,
      i < words.length - 1 ? " " : null,
    ]),
  );
}
