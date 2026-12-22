"use client";

import gsap from "gsap";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const FLOORS: Record<string, { name: string; level: number }> = {
  "/": { name: "Story", level: 0 },
  "/call": { name: "Call", level: 1 },
  "/board": { name: "Broker board", level: 2 },
  "/rules": { name: "Rules", level: 3 },
};

const LiftContext = createContext<(href: string) => void>(() => {});
export const useLift = () => useContext(LiftContext);

/** Page transition: elevator doors close, the floor indicator shows the destination, the doors open on arrival. */
export function LiftProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const root = useRef<HTMLDivElement>(null);
  const moving = useRef(false);
  const [dest, setDest] = useState({ name: "", up: true });

  const go = useCallback((href: string) => {
    if (moving.current || href === pathname) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return router.push(href);
    const target = FLOORS[href] ?? { name: href, level: 9 };
    const from = FLOORS[pathname]?.level ?? 0;
    setDest({ name: target.name, up: target.level >= from });
    moving.current = true;
    const el = root.current!;
    gsap.timeline({ onComplete: () => router.push(href) })
      .set(el, { pointerEvents: "auto" })
      .to(el.querySelector(".lift-door.l"), { xPercent: 0, x: 0, duration: 0.5, ease: "power3.inOut" }, 0)
      .to(el.querySelector(".lift-door.r"), { xPercent: 0, x: 0, duration: 0.5, ease: "power3.inOut" }, 0)
      .to(el.querySelector(".lift-panel"), { opacity: 1, duration: 0.2 }, 0.42)
      .fromTo(el.querySelector(".lift-dest"), { y: 18, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: "power2.out" }, 0.45);
  }, [pathname, router]);

  // Once only: after a navigation the doors must open by animation, not jump.
  useEffect(() => {
    gsap.set(root.current!.querySelector(".lift-door.l"), { xPercent: -101 });
    gsap.set(root.current!.querySelector(".lift-door.r"), { xPercent: 101 });
  }, []);

  useEffect(() => {
    if (!moving.current) return;
    const el = root.current!;
    gsap.timeline({ delay: 0.25, onComplete: () => { moving.current = false; gsap.set(el, { pointerEvents: "none" }); } })
      .to(el.querySelector(".lift-panel"), { opacity: 0, duration: 0.15 })
      .to(el.querySelector(".lift-door.l"), { xPercent: -101, duration: 0.6, ease: "power3.inOut" }, 0.1)
      .to(el.querySelector(".lift-door.r"), { xPercent: 101, duration: 0.6, ease: "power3.inOut" }, 0.1);
  }, [pathname]);

  useEffect(() => {
    // Intercept plain same-origin links so every navigation rides the lift. Capture phase, so this runs before
    // Next's <Link> handler (delegated at the React root) navigates on its own.
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest("a");
      if (!a || a.target || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || !(url.pathname in FLOORS) || url.hash) return;
      e.preventDefault();
      e.stopPropagation();
      go(url.pathname);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [go]);

  return (
    <LiftContext.Provider value={go}>
      {children}
      <div ref={root} className="lift" aria-hidden="true">
        <div className="lift-door l" />
        <div className="lift-door r" />
        <div className="lift-panel">
          <div className="lift-dial"><span className={`lift-arrow ${dest.up ? "" : "down"}`} />{dest.up ? "Going up" : "Going down"}</div>
          <div className="lift-dest">{dest.name}</div>
        </div>
      </div>
    </LiftContext.Provider>
  );
}
