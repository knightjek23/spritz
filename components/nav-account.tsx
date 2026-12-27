"use client";

// The account corner of the top bar: "Sign in", or the profile button.
//
// Reads the session live in the browser on purpose. The bar sits in the
// root layout, which the server renders once and does not redraw when you
// move between pages. While this was decided on the server, someone who had
// just created an account in the app kept seeing "Sign in"; tapping it
// opened the sign-in page, which sent them straight back Home, over and
// over (seen 2026-12-27, D51).

import Link from "next/link";
import { UserButton, useAuth } from "@clerk/nextjs";

export function NavAccount() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return null;
  if (isSignedIn) {
    // Clerk's button stays for quick sign-out + identity (email, password),
    // which live in Clerk's own surface, not on our /account page.
    return <UserButton afterSignOutUrl="/" />;
  }
  return (
    <Link
      href="/sign-in"
      className="text-emerald font-medium whitespace-nowrap hover:underline underline-offset-4"
    >
      Sign in
    </Link>
  );
}
