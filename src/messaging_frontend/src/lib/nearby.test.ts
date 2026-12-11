import { describe, expect, it } from "vitest";
import { isVisitablePlace } from "./nearby";

describe("nearby destinations", () => {
  it("includes places people can visit", () => {
    expect(isVisitablePlace("Market Theatre", "Theatre in Johannesburg")).toBe(true);
    expect(isVisitablePlace("The Oyster Box", "Hotel and restaurant in South Africa")).toBe(true);
    expect(isVisitablePlace("Botanical Gardens", "Public garden")).toBe(true);
  });
  it("excludes towns and non-destinations", () => {
    expect(isVisitablePlace("Verulam", "Town in KwaZulu-Natal, South Africa")).toBe(false);
    expect(isVisitablePlace("City Park Road", "Road in South Africa")).toBe(false);
    expect(isVisitablePlace("Carlton Centre", "Skyscraper in Johannesburg")).toBe(false);
  });
});
