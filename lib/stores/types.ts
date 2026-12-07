// Shapes shared by the /api/stores/near route and the page row (D42).

export interface NearbyStore {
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
  /** Miles from the search point (cell centre or ZIP centre). */
  miles: number;
  /** "most": the house is in most of this retailer's stores. "select":
   *  only some of them, so the row says to call ahead. */
  coverage: "most" | "select";
}

export interface NearbyResponse {
  stores: NearbyStore[];
  /** True when the position is outside the US, where v1 has no stores. */
  outsideUs: boolean;
}
