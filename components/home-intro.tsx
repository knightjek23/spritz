"use client";

// Home's fade-up intro, played once per account: the first time someone
// lands on Home after signing in. Every later visit (another tab and back,
// the next launch) shows Home already in place.
//
// The .spritz-rise blocks inside only animate while this wrapper carries
// `home-intro` (globals.css). The class is added before the first paint, by
// the inline script when the page arrives as a full load and by the layout
// effect when it arrives inside the app, and comes off once the last block
// has settled, so nothing that appears on Home later can replay it.

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";

const CLASS = "home-intro";
const keyFor = (account: string) => `spritz.home.intro.${account}`;
/** The last block starts at 1040ms and runs 950ms. */
const DONE_MS = 2300;

// React warns about useLayoutEffect during server rendering.
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function HomeIntro({ account, children }: { account: string | null; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useBrowserLayoutEffect(() => {
    const el = ref.current;
    if (!el || !account) return;
    try {
      if (window.localStorage.getItem(keyFor(account))) return;
      window.localStorage.setItem(keyFor(account), "1");
    } catch {
      return; // Can't remember it played, so don't play it every time.
    }
    el.classList.add(CLASS);
    const t = window.setTimeout(() => el.classList.remove(CLASS), DONE_MS);
    return () => {
      window.clearTimeout(t);
      el.classList.remove(CLASS);
    };
  }, [account]);

  return (
    <div ref={ref} suppressHydrationWarning>
      {account && (
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(!localStorage.getItem(${JSON.stringify(keyFor(account))}))document.currentScript.parentElement.classList.add("${CLASS}")}catch(e){}`,
          }}
        />
      )}
      {children}
    </div>
  );
}
