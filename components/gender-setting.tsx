"use client";

// Account → "Suggestions for" (D46). Shows the saved gender and lets the
// person change or clear it. Change opens the same question the sign-up
// step and the one-time sheet use, with the current answer marked.
// "Prefer not to say" here clears a saved answer.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@clerk/nextjs";
import { GenderQuestion } from "@/components/gender-question";
import { genderLabel, type UserGender } from "@/lib/user-gender-shared";

export function GenderSetting({ initial }: { initial: UserGender | null }) {
  const router = useRouter();
  const { user } = useUser();
  const [gender, setGender] = useState<UserGender | null>(initial);
  const [editing, setEditing] = useState(false);

  return (
    <section className="mb-6">
      <p className="font-mono text-xs uppercase tracking-widest text-slate mb-3">Suggestions</p>
      <div className="border border-ink/10">
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-ink">Suggestions for</p>
            <p className="text-xs text-slate mt-0.5">{genderLabel(gender)}</p>
          </div>
          <button
            type="button"
            aria-expanded={editing}
            onClick={() => setEditing((v) => !v)}
            className="min-h-[44px] px-2 text-sm text-emerald underline underline-offset-4 hover:text-emerald/80 transition"
          >
            {editing ? "Cancel" : "Change"}
          </button>
        </div>
        {editing && (
          <div className="px-4 pt-4 pb-4 border-t border-ink/10">
            <GenderQuestion
              where="account"
              current={gender}
              clerkUserId={user?.id}
              note="We use it to pick which fragrances to suggest. Unisex bottles show for everyone."
              onDone={(g) => {
                setGender(g);
                setEditing(false);
                // The lists on Home and Library read this on the server.
                router.refresh();
              }}
            />
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-slate leading-relaxed">
        Sets which side of the Men and Women lists opens first. Both stay one tap away.
      </p>
    </section>
  );
}
