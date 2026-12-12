"use client";

// "What's your gender?" (D46): the question itself, used in three places.
//
//   /welcome            first step for a new account
//   GenderPrompt        the one-time sheet for accounts that already exist
//   Account             "Suggestions for" → Change
//
// Male, Female and Other are three large buttons; "Prefer not to say" is a
// quieter text button under them. Nothing is pre-selected and nothing here
// can block the person: on /welcome and in the sheet, "Prefer not to say"
// moves on even if the save fails.
//
// The answer is saved to the account (POST /api/account/gender) and, with
// it, to PostHog as the person property `gender`, so usage can be read by
// gender. "Prefer not to say" stores no gender in either place; it only
// records that we asked.

import { useState } from "react";
import { track } from "@/lib/analytics";
import { USER_GENDERS, type UserGender } from "@/lib/user-gender-shared";

export type GenderWhere = "welcome" | "sheet" | "account";

const ASKED_PREFIX = "spritz:gender:asked:";

/** Asked on this device, for this account: saves the sheet a round trip. */
export function genderAskedLocally(clerkUserId: string): boolean {
  try {
    return window.localStorage.getItem(ASKED_PREFIX + clerkUserId) === "1";
  } catch {
    return false;
  }
}

export function markGenderAskedLocally(clerkUserId: string | null | undefined): void {
  if (!clerkUserId) return;
  try {
    window.localStorage.setItem(ASKED_PREFIX + clerkUserId, "1");
  } catch {
    // Private mode: the account's own record still stops a repeat.
  }
}

/**
 * Save an answer (null = prefer not to say / dismissed). Resolves true when
 * the account was updated. `how` separates a tapped "Prefer not to say"
 * from a sheet that was simply closed.
 */
export async function saveGender(
  gender: UserGender | null,
  where: GenderWhere,
  how: "choice" | "closed" = "choice",
): Promise<boolean> {
  let ok = false;
  try {
    const res = await fetch("/api/account/gender", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ gender }),
    });
    ok = res.ok;
  } catch {
    ok = false;
  }
  if (ok) {
    track("gender_answered", {
      where,
      answer: gender ?? (how === "closed" ? "closed" : "prefer_not_to_say"),
      // Person property, so retention and purchases can be split by it.
      ...(gender ? { $set: { gender } } : { $unset: ["gender"] }),
    });
  }
  return ok;
}

export function GenderQuestion({
  where,
  current = null,
  clerkUserId,
  note = "We use it to pick which fragrances to suggest. You can change it any time in Account.",
  onDone,
}: {
  where: GenderWhere;
  /** The saved answer, marked as selected (Account). */
  current?: UserGender | null;
  /** For the "asked on this device" flag. */
  clerkUserId?: string | null;
  /** The line under the question. */
  note?: string;
  /** Called once the answer is saved (or skipped). */
  onDone: (gender: UserGender | null) => void;
}) {
  const [saving, setSaving] = useState<UserGender | "none" | null>(null);
  const [failed, setFailed] = useState(false);

  async function choose(gender: UserGender | null) {
    if (saving !== null) return;
    setSaving(gender ?? "none");
    setFailed(false);
    const ok = await saveGender(gender, where);
    setSaving(null);
    if (ok) {
      markGenderAskedLocally(clerkUserId);
      onDone(gender);
      return;
    }
    // A real answer that did not save: say so and let them try again.
    // "Prefer not to say" never holds anyone up outside Account.
    if (gender === null && where !== "account") {
      onDone(null);
      return;
    }
    setFailed(true);
  }

  return (
    <div>
      <h2 className="font-display text-2xl leading-tight">What&apos;s your gender?</h2>
      <p className="mt-2 text-sm text-slate leading-relaxed">{note}</p>

      <div className="mt-6 space-y-3" role="group" aria-label="Gender">
        {USER_GENDERS.map((g) => {
          const selected = current === g.value;
          return (
            <button
              key={g.value}
              type="button"
              aria-pressed={selected}
              disabled={saving !== null}
              onClick={() => void choose(g.value)}
              className={
                "w-full h-14 text-base border transition disabled:opacity-60 " +
                (selected
                  ? "bg-emerald border-emerald text-cream"
                  : "bg-paper border-ink/10 text-ink hover:brightness-95")
              }
            >
              {saving === g.value ? "Saving" : g.label}
            </button>
          );
        })}
      </div>

      <div className="mt-4 text-center">
        <button
          type="button"
          disabled={saving !== null}
          onClick={() => void choose(null)}
          className="min-h-[44px] px-4 text-sm text-slate underline underline-offset-4 hover:text-ink transition disabled:opacity-60"
        >
          {saving === "none" ? "Saving" : "Prefer not to say"}
        </button>
      </div>

      {failed && (
        <p role="alert" className="mt-2 text-sm text-burgundy text-center">
          Couldn&apos;t save. Try again.
        </p>
      )}
    </div>
  );
}
