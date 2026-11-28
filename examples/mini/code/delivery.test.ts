import { describe, expect, it } from "vitest";
import { deliveryFee } from "./delivery";

describe("L.2 — on the island, delivery is never free", () => {
  it("above the threshold on the island: full rate and note", () => {
    const d = deliveryFee({ amount: 100, weight: 12, zone: "island", loyal: false });
    expect(d).toEqual({ possible: true, fee: 17, message: "Delivery: €17 (never free on the island)" });
  });
  it("threshold reached exactly (loyal customer, €50) on the island: note", () => {
    const d = deliveryFee({ amount: 50, weight: 5, zone: "island", loyal: true });
    expect(d.message).toBe("Delivery: €15 (never free on the island)");
  });
  it("below the threshold on the island: usual message", () => {
    const d = deliveryFee({ amount: 20, weight: 5, zone: "island", loyal: false });
    expect(d).toEqual({ possible: true, fee: 15, message: "Delivery: €15" });
  });
  it("above the threshold off the island: free", () => {
    const d = deliveryFee({ amount: 80, weight: 5, zone: "city", loyal: false });
    expect(d).toEqual({ possible: true, fee: 0, message: "Free delivery" });
  });
  it("island and more than 30 kg: stop first", () => {
    const d = deliveryFee({ amount: 100, weight: 31, zone: "island", loyal: false });
    expect(d.possible).toBe(false);
    expect(d.message).toBe("Too heavy for island delivery (30 kg at most)");
  });
});
