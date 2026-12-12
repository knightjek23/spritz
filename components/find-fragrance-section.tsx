// Find a fragrance (D45), as it sits on Home (under "Based on what you
// wear") and on Library (under the Browse cards).
//
// Server Component: it reads the most common notes for the Notes pills and
// hands them to the client section. popularNotes() never throws; if the
// catalog can't be read it returns the list as it stood at launch, so the
// section renders either way.

import { FindFragranceEntry } from "@/components/find-fragrance";
import { popularNotes } from "@/lib/find";

export async function FindFragranceSection({ surface }: { surface: "home" | "library" }) {
  const notes = await popularNotes();
  return <FindFragranceEntry popularNotes={notes} surface={surface} />;
}
