// Small fictional rules module (rulesketch example): delivery fee of an online shop.
export type Zone = "city" | "countryside" | "island";
export interface Basket {
  amount: number; // in euros
  weight: number; // in kilograms
  zone: Zone;
  loyal: boolean;
}
export interface Quote {
  possible: boolean;
  fee: number; // in euros
  message: string; // read by the customer under the basket
}

/** Fee by zone, before any surcharge. */
export const ZONE_RATE: Record<Zone, number> = { city: 4, countryside: 7, island: 15 };

export function freeThreshold(b: Basket): number {
  return b.loyal ? 50 : 80;
}

export function deliveryFee(b: Basket): Quote {
  if (b.zone === "island" && b.weight > 30) {
    return { possible: false, fee: 0, message: "Too heavy for island delivery (30 kg at most)" };
  }
  const thresholdReached = b.amount >= freeThreshold(b);
  if (thresholdReached && b.zone !== "island") {
    return { possible: true, fee: 0, message: "Free delivery" };
  }
  let fee = ZONE_RATE[b.zone];
  if (b.weight > 10) fee += Math.ceil((b.weight - 10) / 5) * 2;
  const note = thresholdReached ? " (never free on the island)" : "";
  return { possible: true, fee, message: `Delivery: €${fee}${note}` };
}
