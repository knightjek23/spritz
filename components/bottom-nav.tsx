"use client";

// Bottom navigation bar — mobile-first, primary destination switcher.
//
// Matches Figma node 58:12: 5 tabs (Home, Shelf, Scan, Library,
// Profile), Roboto ExtraLight 10px labels, paper bg with subtle white
// top border + backdrop blur, and an iOS-style home-indicator strip at
// the bottom for devices with on-screen home bars.
//
// Mapping app features to the 5 tabs:
//   - Home          → /              (marketing home or For You feed)
//   - Shelf         → /collection    (Own / Tried / Wishlist)
//   - Scan          → /scan          (full-screen camera takeover)
//   - Library  → /library  (hub: trending + by note / house / family)
//   - Profile       → /account       (plan, usage, sign-out)
//
// Active state: the icon + label switch to emerald when the user is on
// (or under) that tab's route. usePathname drives this so the active
// state updates on client navigation without a full reload.
//
// Visibility: hidden on /scan (the camera is a full-bleed surface and a
// nav strip at the bottom would conflict with the shutter tray).
//
// Tabs keep their place (lib/tab-memory.ts, components/tab-memory.tsx):
// tapping another tab returns to the last page you were on inside it, at
// the same scroll. Tapping the tab you are already in pops it back to its
// root, or scrolls to the top if you are already at the root.
//
// Speed: the pill moves on the tap itself, not when the page arrives, and
// inside the app every tab is loaded ahead of time (useWarmTabs) so the
// page is usually already there. On the website only the tab under the
// finger is loaded early, at touch-down.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { isNativeApp } from "@/lib/native";
import { warmShelf } from "@/lib/shelf-cache";
import { REWARM_EVENT, markTabsStale, takeTabsStale } from "@/lib/tab-fresh";
import { LiquidGlass } from "./liquid-glass/LiquidGlass";
import {
  TAB_PREFIXES,
  currentUrl,
  forgetTab,
  lastUrlForTab,
  markTabNavigation,
  rememberScroll,
  rememberUrl,
} from "@/lib/tab-memory";

interface Tab {
  href: string;
  label: string;
  /** Routes considered "under" this tab — any pathname starting with one
   *  of these matches as active. Lets /collection?tab=own light up Shelf,
   *  and /fragrance/[id] or /note/[slug] light up Library. */
  matchPrefixes: string[];
  icon: (active: boolean) => React.ReactNode;
}

const TABS: Tab[] = [
  {
    href: "/",
    label: "Home",
    matchPrefixes: TAB_PREFIXES["/"],
    icon: (active) => <HomeIcon active={active} />,
  },
  {
    href: "/collection",
    label: "Shelf",
    matchPrefixes: TAB_PREFIXES["/collection"],
    icon: (active) => <ShelfIcon active={active} />,
  },
  {
    href: "/scan",
    label: "Scan",
    matchPrefixes: TAB_PREFIXES["/scan"],
    icon: (active) => <ScanIcon active={active} />,
  },
  {
    href: "/library",
    label: "Library",
    matchPrefixes: TAB_PREFIXES["/library"],
    icon: (active) => <LibraryIcon active={active} />,
  },
  {
    href: "/account",
    label: "Profile",
    matchPrefixes: TAB_PREFIXES["/account"],
    icon: (active) => <ProfileIcon active={active} />,
  },
];

/** Fields that raise the on-screen keyboard. Checkboxes, radios, buttons,
 *  ranges and file pickers do not. */
function isTextField(el: Element | null): boolean {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    const nonText = ["checkbox", "radio", "button", "submit", "reset", "range", "color", "file", "image", "hidden"];
    return !nonText.includes(el.type) && !el.readOnly && !el.disabled;
  }
  return (el as HTMLElement).isContentEditable === true;
}

/**
 * True while a text field has focus, i.e. while the on-screen keyboard is
 * up. The nav is position: fixed to the bottom of the visual viewport, so
 * on iOS it rides up and sits on top of the keyboard (the Compare search
 * on a fragrance page, the Shelf "+" search, sign-in fields). Every native
 * app hides its tab bar while typing; this does the same, app-wide.
 * focusout is checked a frame later so tabbing between two fields does
 * not flash the nav back in.
 */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => {
    let frame = 0;
    const sync = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = document.activeElement;
        // isConnected: a field removed from the page while focused (the
        // Shelf "+" search's back arrow unmounts it) can still be reported
        // as activeElement for a moment, and iOS sends no focusout for it.
        setOpen(Boolean(el && el.isConnected && isTextField(el)));
      });
    };
    sync();
    document.addEventListener("focusin", sync);
    document.addEventListener("focusout", sync);
    // Belt and braces for the same iOS gap: re-check on any tap and when
    // the keyboard changes the visible viewport.
    document.addEventListener("pointerdown", sync, { passive: true });
    window.visualViewport?.addEventListener("resize", sync);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("focusin", sync);
      document.removeEventListener("focusout", sync);
      document.removeEventListener("pointerdown", sync);
      window.visualViewport?.removeEventListener("resize", sync);
    };
  }, []);

  // While hidden, poll a few times a second so the nav can never get stuck
  // hidden if focus vanished without any event at all. Costs nothing when
  // the keyboard is closed (no timer runs).
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => {
      const el = document.activeElement;
      if (!(el && el.isConnected && isTextField(el))) setOpen(false);
    }, 300);
    return () => window.clearInterval(id);
  }, [open]);

  // A navigation always starts with the nav visible.
  useEffect(() => {
    const el = document.activeElement;
    if (!(el && el.isConnected && isTextField(el))) setOpen(false);
  }, [pathname]);

  return open;
}

/** Let the page you just opened finish first, then load the others. */
const WARM_DELAY_MS = 600;
/** And once more, because a refresh on arrival drops whatever was loaded. */
const REWARM_DELAY_MS = 3000;

/**
 * App only: keep every tab's page loaded, so a tap shows it straight away
 * instead of waiting on the server. Starts as soon as Clerk is ready, which
 * is normally while the launch screen is still up. router.prefetch() loads
 * the full page and Next reuses it for five minutes; asking again before
 * then costs nothing, so this simply asks after every page change and each
 * time the app comes back to the front.
 */
function useWarmTabs(pathname: string) {
  const router = useRouter();
  const { isLoaded, userId } = useAuth();
  const first = useRef(true);
  useEffect(() => {
    if (!isLoaded || !isNativeApp()) return;
    const warm = () => {
      if (document.visibilityState !== "visible") return;
      for (const tab of TABS) {
        // Signed out, Profile only redirects to sign-in.
        if (tab.href === "/account" && !userId) continue;
        const target = lastUrlForTab(tab.href);
        if (target !== currentUrl()) router.prefetch(target);
      }
      if (userId) void warmShelf(userId);
    };
    const timer = window.setTimeout(warm, first.current ? 0 : WARM_DELAY_MS);
    let again = window.setTimeout(warm, REWARM_DELAY_MS);
    first.current = false;
    const onRewarm = () => {
      window.clearTimeout(again);
      again = window.setTimeout(warm, REWARM_DELAY_MS);
    };
    document.addEventListener("visibilitychange", warm);
    window.addEventListener(REWARM_EVENT, onRewarm);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(again);
      document.removeEventListener("visibilitychange", warm);
      window.removeEventListener(REWARM_EVENT, onRewarm);
    };
  }, [isLoaded, userId, pathname, router]);
}

/**
 * Signed in, signed out or switched account: every page already loaded was
 * made for someone else. Refresh this one now, and mark the rest so the next
 * page does the same. Both are needed: Clerk often moves to another page in
 * the same moment (a new account goes to /welcome), and Next drops a refresh
 * that a navigation overtakes.
 */
function useFreshAfterSignIn() {
  const router = useRouter();
  const { isLoaded, userId } = useAuth();
  const known = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!isLoaded) return;
    const now = userId ?? null;
    const before = known.current;
    known.current = now;
    if (before === undefined || before === now) return;
    markTabsStale();
    router.refresh();
  }, [isLoaded, userId, router]);
}

export function BottomNav() {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const keyboardOpen = useKeyboardOpen();
  useFreshAfterSignIn();
  useWarmTabs(pathname);

  // The tab just tapped, until its page arrives. The pill follows this.
  const [heading, setHeading] = useState<string | null>(null);
  useEffect(() => {
    setHeading(null);
    // A bottle or wear changed since the tabs were loaded: this page opened
    // instantly from the earlier copy, now bring it up to date in place.
    if (takeTabsStale()) router.refresh();
  }, [pathname, router]);
  useEffect(() => {
    if (!heading) return;
    // No page after this long (offline): put the pill back where you are.
    const t = window.setTimeout(() => setHeading(null), 6000);
    return () => window.clearTimeout(t);
  }, [heading]);

  function onTabClick(e: React.MouseEvent<HTMLAnchorElement>, tab: Tab, active: boolean) {
    // Let cmd/ctrl/shift/middle clicks open a new browser tab as usual.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    const here = currentUrl();
    // Pin the exact spot we are leaving, so coming back lands on it even
    // if the last scroll frame had not been recorded yet.
    rememberScroll(here, window.scrollY);
    rememberUrl(here);

    if (active) {
      if (here === tab.href) {
        // Already at this tab's root: scroll to the top.
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      // Deeper inside this tab: pop back to its root, at the top.
      forgetTab(tab.href);
      markTabNavigation(tab.href, "top");
      router.push(tab.href, { scroll: false });
      return;
    }

    // Another tab: go back to wherever it was left, at the same scroll.
    const target = lastUrlForTab(tab.href);
    markTabNavigation(target, "restore");
    setHeading(tab.href);
    router.push(target, { scroll: false });
  }

  // Finger down, a moment before the tap counts: get the page moving.
  function onTabDown(tab: Tab, active: boolean) {
    if (!active) router.prefetch(lastUrlForTab(tab.href));
  }

  // Note: previously hidden on /scan because the camera takeover used
  // `inset-0` and covered the whole viewport. Camera now ends at
  // bottom-28 so the nav stays visible during a scan — users can swap
  // tabs without exiting the camera first. No early-return.

  // Index of the currently active tab. Drives the sliding indicator's
  // transform. Returns -1 when no tab matches the current route (e.g.
  // /sign-in, /pricing) — the indicator fades out in that case.
  const activeIndex = TABS.findIndex((t) =>
    heading ? t.href === heading : isActiveTab(pathname, t),
  );

  return (
    // Floating-pill bottom nav per Figma node 58:12 — Instagram-style
    // fully-rounded bar (64px radius) that hovers above the bottom edge
    // with side margins, not edge-to-edge. The liquid-glass treatment
    // (blur + displacement + paper tint) carries over so the bar still
    // refracts content scrolling under it; the pill shape just gives it
    // visual lift like a card floating over the page.
    <LiquidGlass
      as="nav"
      preset="bottom-nav"
      radius={64}
      filter="lg-glass-nav"
      blur={4}
      tint="rgba(242,237,228,0.75)"
      edgeColor="242, 237, 228"
      role="navigation"
      aria-label="Primary"
      // Floating placement: 16px from each side, 24px above the bottom
      // edge. Under viewportFit: "cover" the viewport now extends beneath
      // the home indicator, so the offset is measured from the safe area,
      // not the glass — --nav-pill-offset is 8px above the home indicator,
      // or 24px from the edge on phones without one (globals.css).
      // Side offsets pick up the left/right insets too, which are zero in
      // portrait and non-zero in landscape on notched phones.
      style={{
        position: "fixed",
        bottom: "var(--nav-pill-offset)",
        left: "calc(16px + var(--safe-left))",
        right: "calc(16px + var(--safe-right))",
        // Out of the way while typing (see useKeyboardOpen). visibility
        // as well as opacity, so it cannot be tapped and drops out of the
        // accessibility tree while hidden; the delay on visibility lets
        // the fade play.
        opacity: keyboardOpen ? 0 : 1,
        visibility: keyboardOpen ? "hidden" : "visible",
        transition: keyboardOpen
          ? "opacity 120ms ease-out, visibility 0s linear 120ms"
          : "opacity 180ms ease-out, visibility 0s",
      }}
      className="z-40"
    >
      {/* Row is 72px tall per Figma. 8px horizontal padding, no vertical
          padding — the row fills the full height (LiquidGlass wraps it
          exactly). Items are equal flex-1 columns. A single absolutely-
          positioned indicator (the lifted paper pill) slides between
          columns on tab change instead of being per-item — Instagram's
          pattern. One GPU-accelerated transform animation, no layout
          thrash. */}
      <ul className="relative flex items-center h-[72px] w-full px-2">
        {/* Sliding selected-state pill. Width = (full - horizontal
            padding) / tab count. Sits at left: 8px (matches px-2) and
            translates by its own width × activeIndex to land on the
            current tab. transform is the only animated property — GPU
            cheap and consistent across browsers. Fully rounded (64px)
            per Figma so the active state reads as a floating capsule. */}
        <div
          aria-hidden
          className="absolute inset-y-0 left-2 rounded-[64px] bg-paper/60 shadow-[0_8px_20px_2px_rgba(0,0,0,0.15)] pointer-events-none"
          style={{
            width: `calc((100% - 16px) / ${TABS.length})`,
            transform: `translateX(${Math.max(0, activeIndex) * 100}%)`,
            opacity: activeIndex >= 0 ? 1 : 0,
            // ease-out-quart (matches the sheet-rise animation) at
            // 280ms — quick enough to feel responsive, eased enough to
            // read as a confident slide instead of a snap.
            transition:
              "transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out",
            // Promote the indicator to its own GPU compositor layer so
            // its slide animation doesn't trigger a repaint of the
            // sibling icons. Without this, the indicator and icons
            // share a paint layer; each transform tick re-rasterizes
            // the whole layer and the icons jitter by a subpixel as
            // anti-aliasing edges recompute. will-change tells the
            // browser to isolate ahead of time, no jitter.
            willChange: "transform",
          }}
        >
          {/* Rim: 1px metallic gradient, top to bottom, per Figma node
              354:315 (2026-12-07). It replaces the flat #a2a2a2/60 border.
              CSS can't put a gradient on a rounded border directly
              (border-image ignores border-radius), so this layer is filled
              with the gradient and masked down to its 1px padding ring. */}
          <span
            className="absolute inset-0 rounded-[inherit] p-px"
            style={{
              background:
                "linear-gradient(to bottom, #A2A2A2 0%, #DADADA 31%, #7F7F7F 61%, #A2A2A2 88%)",
              WebkitMask:
                "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
              WebkitMaskComposite: "xor",
              mask: "linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)",
            }}
          />
        </div>

        {TABS.map((tab) => {
          const active = isActiveTab(pathname, tab);
          return (
            <li key={tab.href} className="flex-1 min-w-0">
              <Link
                href={tab.href}
                scroll={false}
                onPointerDown={() => onTabDown(tab, active)}
                onClick={(e) => onTabClick(e, tab, active)}
                aria-current={active ? "page" : undefined}
                className="relative flex flex-col items-center justify-center gap-1 h-full"
              >
                <span className="flex items-center justify-center w-8 h-8 text-ink/85">
                  {tab.icon(active)}
                </span>
                <span
                  className="text-[10px] font-light text-center whitespace-nowrap text-ink/85"
                  style={{ fontVariationSettings: '"wdth" 100' }}
                >
                  {tab.label}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </LiquidGlass>
  );
}

// Active-state matcher. "/" is special: only matches when pathname is
// EXACTLY "/" so it doesn't light up on every page. Every other tab
// matches when pathname starts with any of its prefixes (with a trailing
// slash or boundary so /house doesn't match /houses incorrectly).
function isActiveTab(pathname: string, tab: Tab): boolean {
  if (tab.href === "/") return pathname === "/";
  return tab.matchPrefixes.some(
    (prefix) =>
      pathname === prefix || pathname.startsWith(prefix + "/") || pathname.startsWith(prefix + "?"),
  );
}

// ===== Icons =====
// Inline SVGs sourced directly from the Spritz Iconography brand
// reference (Figma node 61:4). The original Figma exports hardcoded
// stroke="#2C2420" and (for the scan corner brackets) fill="#2C2420";
// those were swapped to currentColor here so the wrapping span's text
// color (ink/85 inactive, emerald active) themes the icons in place.
//
// The library icon has no fills: its back bottles are drawn as open
// outlines that stop at the front bottle (Figma 356:150), so nothing
// needs a background-coloured fill to hide the overlap.
//
// Home icon stays inline-drawn — the Figma upload didn't include a
// Home SVG. Drop the file into public/icons/home.svg and swap when
// available.
//
// Stroke widths preserved from the Figma source (0.5 for the
// continuous-path icons, 0.66 for the multi-shape ones). The "active"
// state is color-only — no stroke bump, to honor the 1px ultra-light
// brand guideline.

function HomeIcon({ active: _active }: { active: boolean }) {
  // Placeholder until the brand Home SVG is delivered.
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="0.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="w-8 h-8"
      aria-hidden
    >
      <path d="M5 14L16 6l11 8" />
      <path d="M7 13v13h18V13" />
    </svg>
  );
}

function ShelfIcon({ active: _active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className="w-8 h-8"
      aria-hidden
    >
      <path
        d="M16.0001 15.9999V11.9996C16.0001 11.646 15.8596 11.3068 15.6096 11.0567C15.3596 10.8067 15.0205 10.6662 14.6669 10.6662H12.0005C11.6469 10.6662 11.3078 10.8067 11.0578 11.0567C10.8077 11.3068 10.6673 11.646 10.6673 11.9996V15.9999M21.3329 26.6674V22.6671C21.3329 22.3135 21.1924 21.9743 20.9424 21.7242C20.6924 21.4742 20.3533 21.3337 19.9997 21.3337H17.3333C16.9797 21.3337 16.6406 21.4742 16.3906 21.7242C16.1405 21.9743 16.0001 22.3135 16.0001 22.6671V26.6674M26.6657 29.3343V2.66553M5.33447 15.9999H26.6657M5.33447 26.6674H26.6657M5.33447 2.66553V29.3343M5.33447 5.33241H26.6657"
        stroke="currentColor"
        strokeWidth="0.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ScanIcon({ active: _active }: { active: boolean }) {
  // Updated to the simpler "Icon Box 2" variant from the latest Figma
  // export: bottle silhouette (three vertical rects + cap ellipse) sits
  // inside the four corner-bracket scan frame, no curved shoulder paths.
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className="w-8 h-8"
      aria-hidden
    >
      <rect x="6.75293" y="8.33325" width="1.31818" height="18.6666" rx="0.659091" stroke="currentColor" strokeWidth="0.5" />
      <rect x="6.75293" y="8.33325" width="18.4545" height="18.6666" rx="0.66" stroke="currentColor" strokeWidth="0.5" />
      <rect x="23.8896" y="8.33325" width="1.31818" height="18.6666" rx="0.659091" stroke="currentColor" strokeWidth="0.5" />
      <ellipse cx="15.9801" cy="5.66666" rx="2.63636" ry="2.66666" stroke="currentColor" strokeWidth="0.5" />
      {/* Four corner brackets — filled so they tint with currentColor. */}
      <rect x="1" y="1" width="4.5" height="0.75" fill="currentColor" />
      <rect x="1" y="1" width="0.75" height="4.5" fill="currentColor" />
      <rect x="26.5" y="1" width="4.5" height="0.75" fill="currentColor" />
      <rect x="30.25" y="1" width="0.75" height="4.5" fill="currentColor" />
      <rect x="1" y="30.25" width="4.5" height="0.75" fill="currentColor" />
      <rect x="1" y="26" width="0.75" height="4.5" fill="currentColor" />
      <rect x="26.5" y="30.25" width="4.5" height="0.75" fill="currentColor" />
      <rect x="30.25" y="26" width="0.75" height="4.5" fill="currentColor" />
    </svg>
  );
}

function LibraryIcon({ active: _active }: { active: boolean }) {
  // Three bottles: a large front bottle (rounded body + round cap) with
  // a smaller bottle behind it on each side. Matches Figma component
  // Nav Icon / Library (356:150): the front bottle has no fill, and the
  // two back bottles are open outlines that stop where the front bottle
  // covers them, so the icon reads the same on any background.
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className="w-8 h-8"
      aria-hidden
    >
      <ellipse cx="23.425" cy="6.8499" rx="2.635" ry="2.7" stroke="currentColor" strokeWidth="0.5" />
      {/* Back right bottle: starts where its top edge leaves the front
          cap, ends at the front body's right side. */}
      <path d="M19.128 9.55005H29.3585V27.77H25.4076" stroke="currentColor" strokeWidth="0.5" />
      {/* Back left bottle: ends at the front body's left side and top. */}
      <path d="M6.95312 27.77H3.65723V8.19995H11.5672V10.8999" stroke="currentColor" strokeWidth="0.5" />
      <rect x="5.62988" y="4.1499" width="3.95" height="4.05" stroke="currentColor" strokeWidth="0.5" />
      {/* Front bottle: outline only. */}
      <rect x="6.95312" y="10.8999" width="18.4545" height="18.8999" rx="0.66" stroke="currentColor" strokeWidth="0.5" />
      <ellipse cx="16.1801" cy="6.85004" rx="3.95455" ry="4.04999" stroke="currentColor" strokeWidth="0.5" />
    </svg>
  );
}

function ProfileIcon({ active: _active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className="w-8 h-8"
      aria-hidden
    >
      <path
        d="M16.0001 17.3333C19.6816 17.3333 22.6661 14.3486 22.6661 10.6667C22.6661 6.98477 19.6816 4 16.0001 4C12.3185 4 9.33407 6.98477 9.33407 10.6667C9.33407 14.3486 12.3185 17.3333 16.0001 17.3333ZM16.0001 17.3333C18.8288 17.3333 21.5416 18.4571 23.5418 20.4575C25.542 22.4579 26.6657 25.171 26.6657 28M16.0001 17.3333C13.1714 17.3333 10.4585 18.4571 8.45835 20.4575C6.45817 22.4579 5.33447 25.171 5.33447 28"
        stroke="currentColor"
        strokeWidth="0.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
