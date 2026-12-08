// Clerk auth middleware. Protects the collection API + Pro-only routes.
// Public routes: home, scan, search, fragrance detail, sign-in, sign-up,
// pricing, all webhooks (Clerk verifies via secret), all public API.

import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// The /collection PAGE is deliberately not gated here (2026-12-07). It is a
// client page with its own signed-out screen, and its data comes from
// /api/collection, which is still protected below. Gating the page too
// meant that whenever the server briefly disagreed with the app about the
// session (seen for ~30 s after a native launch), every Shelf tap was
// redirected to /sign-in, which for a signed-in person is a blank screen.
const isProtected = createRouteMatcher([
  "/api/collection(.*)",
  "/api/wear(.*)",
  "/api/stripe/checkout",
]);

export default clerkMiddleware((auth, req) => {
  if (isProtected(req)) auth().protect();
});

export const config = {
  matcher: [
    // Skip Next internals + static files unless found in search params.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
