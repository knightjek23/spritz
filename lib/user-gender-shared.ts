// Gender on the account (D46): the values and the one mapping, shared by
// the server (lib/user-gender.ts, app/api/account/gender) and the client
// (components/gender-*.tsx). Pure, so both sides can import it.

export type UserGender = "male" | "female" | "other";

export const USER_GENDERS: { value: UserGender; label: string }[] = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "other", label: "Other" },
];

export function isUserGender(v: unknown): v is UserGender {
  return v === "male" || v === "female" || v === "other";
}

export function genderLabel(g: UserGender | null): string {
  return USER_GENDERS.find((x) => x.value === g)?.label ?? "Not set";
}

/** What GET /api/account/gender returns. */
export interface UserGenderState {
  gender: UserGender | null;
  /** True once the question has been answered or dismissed. */
  asked: boolean;
}

/**
 * Which side of a Men / Women list opens first. Male opens on Men, Female
 * on Women. Other, "Prefer not to say" and not-asked return null: they
 * see what everyone saw before (Men first, both sides one tap away).
 * Nothing is hidden from anyone; unisex bottles are already in both lists.
 */
export function sideFor(g: UserGender | null | undefined): "men" | "women" | null {
  return g === "male" ? "men" : g === "female" ? "women" : null;
}
