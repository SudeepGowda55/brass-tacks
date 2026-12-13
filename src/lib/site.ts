export const SITE = {
  name: "Brass Tacks",
  url: (process.env.NEXT_PUBLIC_SITE_URL || "https://brass-tacks-omega.vercel.app").replace(/\/$/, ""),
  repo: "https://github.com/SudeepGowda55/brass-tacks",
  tagline: "Mortgage pre-qualification by voice, with exact maths",
  description:
    "Brass Tacks is a voice agent that pre-qualifies UAE home buyers under the Central Bank rules with an exact calculator, then hands a complete lead to a mortgage broker.",
};

export const OG_IMAGE = { url: "/og.png", width: 1200, height: 627, alt: "Brass Tacks: a glass tower of floors split into down payment, bank loan and the debt-burden limit" };

export function pageMeta(path: string, title: string, description: string) {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title: `${title} · ${SITE.name}`, description, url: path, siteName: SITE.name, type: "website" as const, images: [OG_IMAGE] },
    twitter: { card: "summary_large_image" as const, title: `${title} · ${SITE.name}`, description, images: [OG_IMAGE.url] },
  };
}
