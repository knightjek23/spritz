// app/robots.ts — Next 14 native robots.txt.
//
// Open the marketing + library surfaces. Block the user-specific and
// payment surfaces so they don't end up indexed (they require auth and
// would just produce sign-in walls in Google's index).

import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

const DISALLOW = [
  "/api/",          // never serve API endpoints to crawlers
  "/collection",    // user-specific
  "/account",       // user-specific
  "/welcome",       // post-signup onboarding
  "/sign-in",       // auth flow
  "/sign-up",       // auth flow
];

// AI crawlers stay welcome (being cited in AI answers is worth having) but
// are slowed down. On 2026-12-12 ClaudeBot crawled thousands of distinct
// /fragrance/[id] pages in ~25 minutes: every uncached page is a function
// render, so that was 11K invocations, a third of a normal day. A bot named
// in its own group ignores the "*" group, so each one repeats DISALLOW.
// Crawl-delay is in seconds between requests and is honoured by ClaudeBot,
// Bingbot and most AI crawlers (Googlebot ignores it and paces itself).
const AI_CRAWLERS = [
  "ClaudeBot",
  "Claude-SearchBot",
  "GPTBot",
  "OAI-SearchBot",
  "PerplexityBot",
  "CCBot",
  "Applebot-Extended",
  "Bytespider",
  "meta-externalagent",
  "Amazonbot",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      ...AI_CRAWLERS.map((userAgent) => ({
        userAgent,
        allow: "/",
        disallow: DISALLOW,
        crawlDelay: 10,
      })),
      {
        userAgent: "*",
        allow: "/",
        disallow: DISALLOW,
      },
    ],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
