"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE } from "@/lib/site";

const LINKS = [
  { href: "/", label: "Story" },
  { href: "/call", label: "Call Noor" },
  { href: "/board", label: "Broker board" },
  { href: "/rules", label: "Rules" },
];

export function Nav() {
  const path = usePathname();
  return (
    <header className="nav">
      <Link href="/" className="brand" aria-label="Brass Tacks home">
        <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
        <span>Brass Tacks</span>
      </Link>
      <nav className="nav-links" aria-label="Main">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="nav-link" aria-current={path === l.href ? "page" : undefined}>{l.label}</Link>
        ))}
      </nav>
      <span className="nav-note">Independent demo · not affiliated with Huspy</span>
      <a className="gh" href={SITE.repo} target="_blank" rel="noreferrer" aria-label="GitHub repository">
        <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" /></svg>
      </a>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="wrap">
        <span>Brass Tacks · independent prototype by Sudeep B D. Not affiliated with Huspy. Rates, Huspy's calculator figures and projects are read live from huspy.com; leads come from calls made on this site, including demo calls.</span>
        <span className="mono">Indication only, not an approval or financial advice. Rules: CBUAE C 31/2013.</span>
      </div>
    </footer>
  );
}
