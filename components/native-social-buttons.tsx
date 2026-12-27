"use client";

// Social sign-in buttons for the native shell.
//
// Renders nothing on the web. Inside the shell, Clerk's own social buttons
// are hidden by CSS (globals.css, .native-app) because they run OAuth in
// the webview, which Google refuses. These replace them and route through
// the system browser instead (lib/native-auth.ts).
//
// Native detection happens in an effect, not during render, so the server
// and first client render agree and there is no hydration mismatch.

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import { isNativeApp } from "@/lib/native";
import { track } from "@/lib/analytics";
import { SpritzLoader } from "@/components/spritz-loader";
import { markTabsStale } from "@/lib/tab-fresh";
import {
  NATIVE_AUTH_EVENT,
  beginNativeOAuth,
  type NativeAuthEventDetail,
  type NativeOAuthStrategy,
} from "@/lib/native-auth";

type Phase = "idle" | "started" | "exchanging" | "error";

// Apple first. Guideline 4.8 requires Sign in with Apple wherever a
// third-party login is offered, and Apple's HIG asks that it not be
// visually subordinate to the alternatives. Both run through the same
// browser round trip; see D15 for why Apple is not a native sheet yet.
const PROVIDERS: { strategy: NativeOAuthStrategy; name: string; icon: string }[] = [
  { strategy: "oauth_apple", name: "Apple", icon: "https://img.clerk.com/static/apple.svg" },
  { strategy: "oauth_google", name: "Google", icon: "https://img.clerk.com/static/google.svg" },
];

/**
 * Where a signed-in person on this page was trying to go: the same-origin
 * ?redirect_url= (Clerk's protect() and our own redirects set it), or Home.
 * Never back to a sign-in / sign-up page.
 */
function returnDestination(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get("redirect_url");
    if (raw) {
      const u = new URL(raw, window.location.origin);
      if (u.origin === window.location.origin && !/^\/sign-(in|up)(\/|$)/.test(u.pathname)) {
        return u.pathname + u.search;
      }
    }
  } catch {
    // malformed param: fall through to Home
  }
  return "/";
}

const BOUNCE_KEY = "spritz.signin.bounce";
/** One hard reload per this window, so a server that keeps refusing the
 *  session can never turn into a reload loop. */
const BOUNCE_COOLDOWN_MS = 20_000;

function hardRedirectAllowed(): boolean {
  try {
    const last = Number(window.sessionStorage.getItem(BOUNCE_KEY) ?? 0);
    if (Date.now() - last < BOUNCE_COOLDOWN_MS) return false;
    window.sessionStorage.setItem(BOUNCE_KEY, String(Date.now()));
  } catch {
    // storage blocked: allow it, the path check below still applies
  }
  return true;
}

export function NativeSocialButtons({ mode }: { mode: "sign-in" | "sign-up" }) {
  const [native, setNative] = useState(false);
  const { isLoaded: authLoaded, isSignedIn } = useAuth();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<NativeOAuthStrategy | null>(null);

  useEffect(() => {
    setNative(isNativeApp());
  }, []);

  useEffect(() => {
    if (!native) return;
    function onEvent(e: Event) {
      const detail = (e as CustomEvent<NativeAuthEventDetail>).detail;
      if (detail.phase === "error") {
        setError(detail.message);
        setPhase("error");
      } else {
        setError(null);
        setPhase(detail.phase === "complete" || detail.phase === "settled" ? "idle" : detail.phase);
      }
    }
    window.addEventListener(NATIVE_AUTH_EVENT, onEvent);
    return () => window.removeEventListener(NATIVE_AUTH_EVENT, onEvent);
  }, [native]);

  // Coming back from the browser without a callback (the user cancelled)
  // has to reset the button, or it stays on "Opening…" forever.
  useEffect(() => {
    if (!native) return;
    function onVisible() {
      if (document.visibilityState === "visible" && phase === "started") {
        // Give a real callback a beat to arrive before assuming a cancel.
        setTimeout(() => setPhase((p) => (p === "started" ? "idle" : p)), 1500);
      }
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [native, phase]);

  // Once the deep link has activated the session, Clerk's <SignIn /> below
  // unmounts itself and this page is just two buttons over blank space.
  // The bridge already routes to Home or Welcome; this is the fallback for
  // the render that lands before that navigation commits.
  //
  // Arriving here ALREADY signed in is a different case (2026-12-07): the
  // server refused the session on some page and redirected, while the app
  // still had it. Nothing routes away then, and on that day the soft
  // replace below did not move the page either: the person sat on a blank
  // "Signed in" screen until they tapped a tab. So that case is counted
  // (signin_bounced, web and native), sent back to where it was heading,
  // and, if the soft navigation has not left this page after a moment,
  // reloaded as a full page load, which also lets Clerk re-sync the
  // session cookie with the server.
  const arrivedSignedIn = useRef<boolean | null>(null);
  useEffect(() => {
    if (!authLoaded || arrivedSignedIn.current !== null) return;
    arrivedSignedIn.current = !!isSignedIn;
    if (!isSignedIn) return;
    track("signin_bounced", {
      page: mode,
      to: returnDestination(),
      seconds_since_load: Math.round(performance.now() / 1000),
      native: isNativeApp(),
    });
  }, [authLoaded, isSignedIn, mode]);

  useEffect(() => {
    if (!(native && authLoaded && isSignedIn)) return;
    const dest = arrivedSignedIn.current ? returnDestination() : "/";
    // Landing here signed in means some page was drawn signed out.
    markTabsStale();
    router.replace(dest);
    if (!arrivedSignedIn.current) return;
    const timer = window.setTimeout(() => {
      const stillHere = /^\/sign-(in|up)(\/|$)/.test(window.location.pathname);
      if (stillHere && hardRedirectAllowed()) window.location.replace(dest);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [native, authLoaded, isSignedIn, router]);

  if (!native) return null;
  if (authLoaded && isSignedIn) {
    return (
      // Signed in and on the way to Home. Moving, so it never reads as stuck.
      <SpritzLoader size={72} label="Signing you in" showLabel />
    );
  }

  const busy = phase === "started" || phase === "exchanging";
  const verb = mode === "sign-in" ? "Continue" : "Sign up";

  function label(p: (typeof PROVIDERS)[number]) {
    if (active !== p.strategy) return `${verb} with ${p.name}`;
    if (phase === "started") return `Opening ${p.name}…`;
    if (phase === "exchanging") return "Signing you in…";
    return `${verb} with ${p.name}`;
  }

  return (
    <div className="w-full max-w-sm mb-6">
      <div className="flex flex-col gap-3">
        {PROVIDERS.map((p) => (
          <button
            key={p.strategy}
            type="button"
            disabled={busy}
            onClick={() => {
              setActive(p.strategy);
              beginNativeOAuth(p.strategy);
            }}
            className="w-full h-11 flex items-center justify-center gap-3 border border-ink/20 bg-cream text-ink text-sm font-normal disabled:opacity-60"
          >
            {/* Clerk serves the provider marks it uses in its own buttons.
                If one ever 404s the button degrades to text only rather
                than showing a broken-image glyph. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={p.icon}
              alt=""
              width={18}
              height={18}
              aria-hidden
              onError={(e) => {
                e.currentTarget.style.display = "none";
              }}
            />
            <span>{label(p)}</span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-burgundy">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3 mt-6 text-xs text-slate" aria-hidden>
        <span className="flex-1 border-t border-ink/10" />
        or
        <span className="flex-1 border-t border-ink/10" />
      </div>
    </div>
  );
}
