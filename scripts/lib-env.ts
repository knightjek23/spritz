// Shared setup for the Find it nearby importers: read .env.local the way
// scripts/research-match.ts does, and hand back a service-role client.

import fs from "node:fs";
import { createClient } from "@supabase/supabase-js";

export function loadEnv() {
  if (!fs.existsSync(".env.local")) {
    console.error("No .env.local here. Run this from the repo root.");
    process.exit(1);
  }
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    const value = m[2].trim().replace(/^["']|["']$/g, "");
    if (value) process.env[m[1]] = value;
  }
}

export function serviceClient() {
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.");
    process.exit(1);
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const flag = (name: string) => process.argv.includes(`--${name}`);
export const option = (name: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
