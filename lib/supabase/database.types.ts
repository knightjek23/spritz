// Hand-rolled Database type that mirrors supabase/migrations/0001_initial_schema.sql.
// Once Josh's Supabase project is live, replace this file with:
//   npx supabase gen types typescript --project-id <id> > lib/supabase/database.types.ts
// Until then, this keeps the SupabaseClient<Database> generic happy and gives the
// API routes real autocomplete + type safety.

import type { Note, DupeRecommendation, Reaction } from "../types";

/** Per-candidate scores logged on scan_events for threshold calibration. */
export interface ScanEventCandidate {
  fragrance_id: string;
  text_score: number | null;
  visual_score: number | null;
  fused: number;
}

export type Database = {
  // Required by @supabase/supabase-js >= 2.50 — the SDK looks for this on the
  // Database generic. The CLI generator emits the same shape.
  __InternalSupabase: { PostgrestVersion: "12" };
  public: {
    Tables: {
      fragrances: {
        Row: {
          id: string;
          name: string;
          house: string;
          family: string[];
          gender: "masculine" | "feminine" | "unisex" | null;
          year: number | null;
          top_notes: Note[];
          mid_notes: Note[];
          base_notes: Note[];
          note_vector: number[] | null;
          longevity_score: number | null;
          longevity_confidence: number | null;
          sillage_score: number | null;
          sillage_confidence: number | null;
          longevity_description: string | null;
          projection_description: string | null;
          season_tags: string[];
          time_tags: string[];
          similar_ids: string[];
          // Library content
          perfumer: string | null;
          house_history: string | null;
          wear_guidance: {
            occasions?: string[];
            how_to_wear?: string;
            layering_notes?: string;
          };
          notes_descriptions: Record<string, string>;
          bottle_image_url: string | null;
          editorial_notes: string | null;
          dupes: DupeRecommendation[];
          concentration: "edt" | "edp" | "parfum" | "extrait" | null;
          concentrations: Array<"edt" | "edp" | "parfum" | "extrait">;
          concentration_source: "name" | "feed" | "ai" | null;
          // Community consensus (Pro feature)
          consensus_summary: string | null;
          consensus_verdict: string | null;
          consensus_pros: string[] | null;
          consensus_cons: string[] | null;
          consensus_confidence: number | null;
          consensus_generated_at: string | null;
          // The source match key that used to sit here moved to the
          // server-only fragrance_provenance table (migration 0047).
          // GTIN-14 normalized barcode learned from affiliate product feeds by
          // scraper/src/backfill-affiliate-images.ts. Used to match feed rows whose
          // titles are in a language the name matcher can't parse.
          ean: string | null;
          avg_retail_price: number | null;
          price_tier: "budget" | "mid" | "designer" | "niche" | null;
          // 0-10 float that popularity_rank is derived from. Added by
          // 0015_popularity_score.sql — already existed in the DB but was missing
          // from this type.
          popularity_score: number | null;
          popularity_rank: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          house: string;
          family?: string[];
          gender?: "masculine" | "feminine" | "unisex" | null;
          year?: number | null;
          top_notes?: Note[];
          mid_notes?: Note[];
          base_notes?: Note[];
          note_vector?: number[] | null;
          longevity_score?: number | null;
          longevity_confidence?: number | null;
          sillage_score?: number | null;
          sillage_confidence?: number | null;
          longevity_description?: string | null;
          projection_description?: string | null;
          season_tags?: string[];
          time_tags?: string[];
          similar_ids?: string[];
          perfumer?: string | null;
          house_history?: string | null;
          wear_guidance?: {
            occasions?: string[];
            how_to_wear?: string;
            layering_notes?: string;
          };
          notes_descriptions?: Record<string, string>;
          bottle_image_url?: string | null;
          editorial_notes?: string | null;
          dupes?: DupeRecommendation[];
          concentration?: "edt" | "edp" | "parfum" | "extrait" | null;
          concentrations?: Array<"edt" | "edp" | "parfum" | "extrait">;
          concentration_source?: "name" | "feed" | "ai" | null;
          consensus_summary?: string | null;
          consensus_verdict?: string | null;
          consensus_pros?: string[] | null;
          consensus_cons?: string[] | null;
          consensus_confidence?: number | null;
          consensus_generated_at?: string | null;
          ean?: string | null;
          avg_retail_price?: number | null;
          price_tier?: "budget" | "mid" | "designer" | "niche" | null;
          popularity_score?: number | null;
          popularity_rank?: number | null;
        };
        Update: Partial<Database["public"]["Tables"]["fragrances"]["Insert"]>;
        Relationships: [];
      };
      users: {
        Row: {
          id: string;
          clerk_user_id: string;
          email: string | null;
          plan: "free" | "pro";
          stripe_customer_id: string | null;
          is_lifetime: boolean;
          // Which billing system granted Pro (migration 0030). NULL = legacy.
          pro_source: "stripe" | "apple" | "play" | null;
          // Free Pro trial (migration 0037). trial_ends_at is null unless trialing.
          trial_ends_at: string | null;
          trial_used_at: string | null;
          // Push campaigns (migration 0048). IANA zone from the app's heartbeat.
          timezone: string | null;
          last_active_at: string | null;
          push_prefs: Record<string, boolean>;
          // Lifecycle email opt-out (migration 0049).
          email_unsubscribed_at: string | null;
          // Self-reported gender (migration 0054). gender is null until
          // answered; gender_asked_at is null until asked.
          gender: "male" | "female" | "other" | null;
          gender_asked_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          clerk_user_id: string;
          email?: string | null;
          plan?: "free" | "pro";
          stripe_customer_id?: string | null;
          is_lifetime?: boolean;
          pro_source?: "stripe" | "apple" | "play" | null;
          trial_ends_at?: string | null;
          trial_used_at?: string | null;
          timezone?: string | null;
          last_active_at?: string | null;
          push_prefs?: Record<string, boolean>;
          email_unsubscribed_at?: string | null;
          gender?: "male" | "female" | "other" | null;
          gender_asked_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["users"]["Insert"]>;
        Relationships: [];
      };
      collection_items: {
        Row: {
          id: string;
          user_id: string;
          fragrance_id: string;
          status: "own" | "tried" | "wishlist";
          note: string | null;
          added_at: string;
          price_paid_cents: number | null;
          /** 1..5 on the user's Top 5 owned bottles, null otherwise (0050). */
          top5_rank: number | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          fragrance_id: string;
          status: "own" | "tried" | "wishlist";
          note?: string | null;
          price_paid_cents?: number | null;
          top5_rank?: number | null;
        };
        Update: Partial<Database["public"]["Tables"]["collection_items"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "collection_items_fragrance_id_fkey";
            columns: ["fragrance_id"];
            referencedRelation: "fragrances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "collection_items_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      wear_log: {
        Row: {
          id: string;
          user_id: string;
          fragrance_id: string;
          worn_on: string;
          created_at: string;
          compliments: number;
        };
        Insert: {
          id?: string;
          user_id: string;
          fragrance_id: string;
          worn_on: string;
          created_at?: string;
          compliments?: number;
        };
        Update: Partial<Database["public"]["Tables"]["wear_log"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "wear_log_fragrance_id_fkey";
            columns: ["fragrance_id"];
            referencedRelation: "fragrances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "wear_log_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      feature_uses: {
        Row: {
          user_id: string;
          feature: "match" | "compare";
          key: string;
          used_on: string;
        };
        Insert: {
          user_id: string;
          feature: "match" | "compare";
          key: string;
          used_on: string;
        };
        Update: Partial<Database["public"]["Tables"]["feature_uses"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "feature_uses_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      user_reactions: {
        Row: {
          user_id: string;
          fragrance_id: string;
          reaction: Reaction;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          fragrance_id: string;
          reaction: Reaction;
        };
        Update: Partial<Database["public"]["Tables"]["user_reactions"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "user_reactions_fragrance_id_fkey";
            columns: ["fragrance_id"];
            referencedRelation: "fragrances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_reactions_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      fragrance_prices: {
        Row: {
          id: string;
          fragrance_id: string;
          source: string;
          price: number;
          currency: string;
          size_ml: number;
          price_per_ml: number;
          confidence: number | null;
          retailer: string | null;
          product_url: string | null;
          fetched_at: string;
        };
        Insert: {
          id?: string;
          fragrance_id: string;
          source: string;
          price: number;
          currency?: string;
          size_ml: number;
          confidence?: number | null;
          retailer?: string | null;
          product_url?: string | null;
          fetched_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["fragrance_prices"]["Insert"]>;
        Relationships: [];
      };
      // Server only: RLS is on with no policy, so anon and authenticated
      // clients see nothing. Read it through the admin client (migration 0043).
      fragrance_provenance: {
        Row: {
          fragrance_id: string;
          fragrantica_url: string | null;
          notes_origin: "fragrantica" | "brand" | "retailer" | "scento" | "unknown";
          family_origin: "fragrantica" | "computed" | "unknown";
          perfumer_origin: "fragrantica" | "brand" | "retailer" | "unknown";
          legacy_family: string[] | null;
          legacy_top_notes: Note[] | null;
          legacy_mid_notes: Note[] | null;
          legacy_base_notes: Note[] | null;
          legacy_perfumer: string | null;
          legacy_saved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          fragrance_id: string;
          fragrantica_url?: string | null;
          notes_origin?: "fragrantica" | "brand" | "retailer" | "scento" | "unknown";
          family_origin?: "fragrantica" | "computed" | "unknown";
          perfumer_origin?: "fragrantica" | "brand" | "retailer" | "unknown";
          legacy_family?: string[] | null;
          legacy_top_notes?: Note[] | null;
          legacy_mid_notes?: Note[] | null;
          legacy_base_notes?: Note[] | null;
          legacy_perfumer?: string | null;
          legacy_saved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["fragrance_provenance"]["Insert"]>;
        Relationships: [];
      };
      fragrance_offers: {
        Row: {
          id: string;
          fragrance_id: string;
          retailer: string;
          product_url: string;
          price: number | null;
          currency: string;
          in_stock: boolean;
          updated_at: string;
          landing_url: string | null;
        };
        Insert: {
          fragrance_id: string;
          retailer: string;
          product_url: string;
          landing_url?: string | null;
          price?: number | null;
          currency?: string;
          in_stock?: boolean;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["fragrance_offers"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "fragrance_offers_fragrance_id_fkey";
            columns: ["fragrance_id"];
            referencedRelation: "fragrances";
            referencedColumns: ["id"];
          },
        ];
      };
      fragrance_photos: {
        Row: {
          id: string;
          fragrance_id: string;
          clerk_user_id: string;
          storage_path: string;
          status: "pending" | "approved" | "rejected";
          created_at: string;
          reviewed_at: string | null;
        };
        Insert: {
          fragrance_id: string;
          clerk_user_id: string;
          storage_path: string;
          status?: "pending" | "approved" | "rejected";
        };
        Update: Partial<Database["public"]["Tables"]["fragrance_photos"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "fragrance_photos_fragrance_id_fkey";
            columns: ["fragrance_id"];
            referencedRelation: "fragrances";
            referencedColumns: ["id"];
          },
        ];
      };
      scan_events: {
        Row: {
          id: string;
          user_id: string | null;
          ip_hash: string;
          image_url: string | null;
          detected_brand: string | null;
          detected_name: string | null;
          matched_fragrance_id: string | null;
          confidence: number | null;
          vision_provider: "gpt4o" | "google";
          latency_ms: number;
          user_reported_brand: string | null;
          user_reported_name: string | null;
          user_reported_at: string | null;
          // scan v2 (migration 0023)
          match_method: string | null;
          candidates: ScanEventCandidate[] | null;
          visual_provider: string | null;
          web_lookup: boolean;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          ip_hash: string;
          image_url?: string | null;
          detected_brand?: string | null;
          detected_name?: string | null;
          matched_fragrance_id?: string | null;
          confidence?: number | null;
          vision_provider: "gpt4o" | "google";
          latency_ms: number;
          user_reported_brand?: string | null;
          user_reported_name?: string | null;
          user_reported_at?: string | null;
          match_method?: string | null;
          candidates?: ScanEventCandidate[] | null;
          visual_provider?: string | null;
          web_lookup?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["scan_events"]["Insert"]>;
        Relationships: [];
      };
      // Push notifications (migration 0028). Service-role only.
      push_tokens: {
        Row: {
          id: string;
          user_id: string;
          token: string;
          platform: "ios" | "android";
          enabled: boolean;
          created_at: string;
          last_seen: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          token: string;
          platform: "ios" | "android";
          enabled?: boolean;
          created_at?: string;
          last_seen?: string;
        };
        Update: Partial<Database["public"]["Tables"]["push_tokens"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      email_sends: {
        Row: {
          id: string;
          user_id: string;
          campaign: string;
          dedupe_key: string;
          sent_at: string;
          resend_id: string | null;
          status: string;
          error: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          campaign: string;
          dedupe_key?: string;
          sent_at?: string;
          resend_id?: string | null;
          status?: string;
          error?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["email_sends"]["Insert"]>;
        Relationships: [];
      };
      push_sends: {
        Row: {
          id: string;
          user_id: string;
          token_id: string | null;
          campaign: string;
          fragrance_id: string | null;
          scan_event_id: string | null;
          sent_at: string;
          apns_status: number | null;
          apns_reason: string | null;
          opened_at: string | null;
        };
        Insert: {
          id?: string;
          user_id: string;
          token_id?: string | null;
          campaign: string;
          fragrance_id?: string | null;
          scan_event_id?: string | null;
          sent_at?: string;
          apns_status?: number | null;
          apns_reason?: string | null;
          opened_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["push_sends"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "push_sends_user_id_fkey";
            columns: ["user_id"];
            referencedRelation: "users";
            referencedColumns: ["id"];
          },
        ];
      };
      // scan v2 visual layer (migration 0023). One row per IMAGE, not per
      // fragrance: approved user photos and affiliate images sit beside the
      // catalog image and all vote for the same fragrance_id.
      bottle_image_embeddings: {
        Row: {
          id: string;
          fragrance_id: string;
          source: "catalog" | "affiliate" | "user_photo";
          image_url: string;
          model: string;
          embedding: number[];
          created_at: string;
        };
        Insert: {
          id?: string;
          fragrance_id: string;
          source: "catalog" | "affiliate" | "user_photo";
          image_url: string;
          model: string;
          embedding: number[];
        };
        Update: Partial<Database["public"]["Tables"]["bottle_image_embeddings"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "bottle_image_embeddings_fragrance_id_fkey";
            columns: ["fragrance_id"];
            referencedRelation: "fragrances";
            referencedColumns: ["id"];
          },
        ];
      };
      affiliate_clicks: {
        Row: {
          id: string;
          user_id: string | null;
          fragrance_id: string;
          retailer: string;
          clicked_at: string;
        };
        Insert: {
          id?: string;
          user_id?: string | null;
          fragrance_id: string;
          retailer: string;
        };
        Update: Partial<Database["public"]["Tables"]["affiliate_clicks"]["Insert"]>;
        Relationships: [];
      };
      dupe_pairs: {
        Row: {
          fragrance_a: string;
          fragrance_b: string;
          score: number;
          shared_notes: Array<{ name: string; weight_a: number; weight_b: number }>;
          computed_at: string;
        };
        Insert: {
          fragrance_a: string;
          fragrance_b: string;
          score: number;
          shared_notes: Array<{ name: string; weight_a: number; weight_b: number }>;
        };
        Update: Partial<Database["public"]["Tables"]["dupe_pairs"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "dupe_pairs_fragrance_a_fkey";
            columns: ["fragrance_a"];
            referencedRelation: "fragrances";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dupe_pairs_fragrance_b_fkey";
            columns: ["fragrance_b"];
            referencedRelation: "fragrances";
            referencedColumns: ["id"];
          },
        ];
      };
      // Find it nearby (migration 0051).
      stores: {
        Row: {
          id: string;
          retailer: string;
          name: string | null;
          address: string;
          city: string;
          state: string | null;
          postal_code: string | null;
          country: string;
          lat: number;
          lng: number;
          phone: string | null;
          source: string;
          source_ref: string;
          updated_at: string;
        };
        Insert: {
          retailer: string;
          name?: string | null;
          address: string;
          city: string;
          state?: string | null;
          postal_code?: string | null;
          country?: string;
          lat: number;
          lng: number;
          phone?: string | null;
          source: string;
          source_ref: string;
          updated_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["stores"]["Insert"]>;
        Relationships: [];
      };
      house_stockists: {
        Row: {
          house_slug: string;
          retailer: string;
          source_url: string;
          coverage: "most" | "select";
          verified_at: string;
        };
        Insert: {
          house_slug: string;
          retailer: string;
          source_url: string;
          coverage?: "most" | "select";
          verified_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["house_stockists"]["Insert"]>;
        Relationships: [];
      };
      zip_centroids: {
        Row: { zip: string; lat: number; lng: number };
        Insert: { zip: string; lat: number; lng: number };
        Update: Partial<Database["public"]["Tables"]["zip_centroids"]["Insert"]>;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      // Find it nearby (migration 0051).
      stores_near: {
        Args: {
          p_house_slug: string;
          p_lat: number;
          p_lng: number;
          p_max_miles?: number;
          p_limit?: number;
        };
        Returns: Array<{
          id: string;
          retailer: string;
          name: string | null;
          address: string;
          city: string;
          state: string | null;
          postal_code: string | null;
          lat: number;
          lng: number;
          phone: string | null;
          miles: number;
          coverage: "most" | "select";
        }>;
      };
      replace_retailer_stores: {
        Args: { p_retailer: string; p_rows: unknown };
        Returns: number;
      };
      replace_house_stockists: {
        Args: { p_rows: unknown };
        Returns: number;
      };
      // Save money, smell great (migration 0050).
      list_affordable_fragrances: {
        Args: { p_max_price?: number; p_limit?: number; p_min_price?: number };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          bottle_image_url: string | null;
          gender: string | null;
          popularity_rank: number;
          price: number;
          price_source: string;
        }>;
      };
      list_dupe_alternatives: {
        Args: { p_limit?: number };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          bottle_image_url: string | null;
          gender: string | null;
          popularity_rank: number | null;
          original_id: string;
          original_name: string;
          original_rank: number;
        }>;
      };
      // Top 5 on the Owned shelf (migration 0050).
      set_collection_top5: {
        Args: { p_user_id: string; p_ids: string[] };
        Returns: undefined;
      };
      most_clicked_fragrances: {
        Args: { p_days?: number; p_limit?: number };
        Returns: Array<{ fragrance_id: string; clicks: number }>;
      };
      search_fragrances: {
        Args: { p_brand: string; p_name: string; p_limit?: number };
        Returns: Array<
          Database["public"]["Tables"]["fragrances"]["Row"] & { match_score: number }
        >;
      };
      // Slim variant for /api/search (migration 0018) — same matching,
      // only the columns the search UI renders.
      // scan v2: cosine kNN over bottle_image_embeddings, best image per
      // fragrance, optionally scoped to one house (migration 0023).
      match_bottle_images: {
        Args: { p_embedding: number[]; p_limit?: number; p_house?: string | null };
        Returns: Array<{
          fragrance_id: string;
          similarity: number;
          name: string;
          house: string;
          bottle_image_url: string | null;
        }>;
      };
      count_embedded_fragrances: {
        Args: { p_model: string };
        Returns: number;
      };
      search_fragrances_lite: {
        Args: { p_brand: string; p_name: string; p_limit?: number };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          family: string[];
          year: number | null;
          bottle_image_url: string | null;
          match_score: number;
        }>;
      };
      // Keyword search across notes and families (migration 0029). p_terms
      // is the resolved term list from lib/search-terms.ts.
      find_fragrances_by_terms: {
        Args: {
          p_terms: Array<{
            key: string;
            names: string[];
            pattern: string | null;
            family: string | null;
          }>;
          p_limit?: number;
        };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          family: string[] | null;
          year: number | null;
          bottle_image_url: string | null;
          popularity_rank: number | null;
          matched: string[];
          match_count: number;
        }>;
      };
      find_similar_fragrances: {
        Args: { p_id: string; p_limit?: number };
        Returns: Array<
          Database["public"]["Tables"]["fragrances"]["Row"] & { similarity: number }
        >;
      };
      shared_notes_between: {
        Args: { p_a: string; p_b: string; p_limit?: number };
        Returns: Array<{ name: string; weight: number }>;
      };
      find_fragrances_by_note: {
        Args: { p_note: string; p_limit?: number };
        Returns: Array<
          Database["public"]["Tables"]["fragrances"]["Row"] & { layer: "top" | "mid" | "base" }
        >;
      };
      list_canonical_notes: {
        Args: { p_limit?: number };
        Returns: Array<{ name: string; fragrance_count: number }>;
      };
      find_fragrances_by_house: {
        Args: { p_slug: string; p_limit?: number };
        Returns: Array<Database["public"]["Tables"]["fragrances"]["Row"]>;
      };
      list_catalog_houses: {
        Args: { p_limit?: number };
        Returns: Array<{ house: string; slug: string; fragrance_count: number }>;
      };
      find_fragrances_by_family: {
        Args: { p_family: string; p_limit?: number };
        Returns: Array<Database["public"]["Tables"]["fragrances"]["Row"]>;
      };
      list_trending_activity: {
        Args: { p_limit?: number; p_days?: number };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          year: number | null;
          bottle_image_url: string | null;
          score: number;
          scanners: number;
          wearers: number;
          shelvers: number;
          clickers: number;
        }>;
      };
      // Find a fragrance (migration 0053). p_notes holds one inner array
      // per picked note: every catalog spelling of that note, lowercase.
      find_fragrances_filtered: {
        Args: {
          p_genders?: string[];
          p_house_slugs?: string[];
          p_families?: string[];
          p_notes?: string[][];
          p_limit?: number;
          p_offset?: number;
        };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          year: number | null;
          bottle_image_url: string | null;
          popularity_rank: number | null;
          matched: number[];
          match_count: number;
          exact_count: number;
          close_count: number;
        }>;
      };
      find_fragrances_by_notes_page: {
        Args: { p_notes: string[]; p_limit?: number; p_offset?: number };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          year: number | null;
          bottle_image_url: string | null;
          popularity_rank: number | null;
          layer: "top" | "mid" | "base";
          total_count: number;
        }>;
      };
      find_fragrances_by_family_page: {
        Args: { p_family: string; p_limit?: number; p_offset?: number };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          year: number | null;
          bottle_image_url: string | null;
          popularity_rank: number | null;
          total_count: number;
        }>;
      };
      list_catalog_families: {
        Args: { p_limit?: number };
        Returns: Array<{ family: string; fragrance_count: number }>;
      };
      normalize_family: {
        Args: { p_accord: string };
        Returns: string;
      };
      list_trending_fragrances: {
        Args: { p_limit?: number; p_days?: number };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          family: string[];
          gender: "masculine" | "feminine" | "unisex" | null;
          year: number | null;
          bottle_image_url: string | null;
          scan_count: number;
        }>;
      };
      find_cost_effective_options: {
        Args: { p_id: string; p_limit?: number; p_min_sim?: number; p_min_saving?: number };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          family: string[] | null;
          year: number | null;
          bottle_image_url: string | null;
          popularity_rank: number | null;
          similarity: number;
          price: number;
          currency: string;
          retailer: string | null;
          product_url: string | null;
          price_source: string;
          source_price: number;
          source_price_source: string;
          saving: number;
          saving_pct: number;
          score: number;
        }>;
      };
      list_perfumers: {
        Args: { p_limit?: number };
        Returns: Array<{
          perfumer: string;
          fragrance_count: number;
          best_rank: number | null;
        }>;
      };
      find_fragrances_by_perfumer: {
        Args: { p_name: string; p_limit?: number };
        Returns: Array<{
          id: string;
          name: string;
          house: string;
          year: number | null;
          family: string[] | null;
          bottle_image_url: string | null;
          popularity_rank: number | null;
          perfumer: string | null;
        }>;
      };
      list_popular_by_house: {
        Args: { p_houses?: number; p_per_house?: number };
        Returns: Array<{
          house: string;
          house_rank: number;
          id: string;
          name: string;
          year: number | null;
          bottle_image_url: string | null;
          popularity_rank: number;
          house_position: number;
        }>;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
