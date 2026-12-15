// Property fields by type: apartment needs rooms and bathrooms, a villa may leave them empty,
// land and commercial premises have none. Empty fields never show in the generated description.
// No database. Run: node --test scripts/test-listing-fields.mjs
import path from "node:path";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const req = createRequire(path.join(root, "package.json"));
const { createJiti } = req("jiti");
const jiti = createJiti(import.meta.url, { alias: { "@": root } });
const { roomFieldsRule, withoutHiddenRoomFields, hasLayoutNotation, hasFloor, floorLabel } = await jiti.import(path.join(root, "lib/listing-fields.ts"));
const { generateSocialPublicationDescription } = await jiti.import(path.join(root, "lib/social-publication-description.ts"));
const { listingSchema, listingCreateSchema } = await jiti.import(path.join(root, "lib/validators/listing.ts"));

const base = {
  title: "Bien immobilier à Oran",
  status: "En Vente",
  propertyTypeCustom: "",
  location: { city: "Oran", address: "Canastel" },
  evaluation: { positives: [], negatives: [] },
  isPublished: false,
  price: 50_000_000,
  sellerPhone: "+213556510000",
};
const listing = (propertyType, features) => ({ ...base, propertyType, features: { bedrooms: 0, ...features } });
const problems = (data) => {
  const result = listingSchema.safeParse(data);
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join("."));
};

test("rules by type", () => {
  assert.equal(roomFieldsRule("Appartement"), "optional");
  assert.equal(roomFieldsRule("Studio"), "optional");
  assert.equal(roomFieldsRule("Duplex"), "optional");
  assert.equal(roomFieldsRule("Penthouse"), "optional");
  assert.equal(roomFieldsRule("Villa"), "optional");
  assert.equal(roomFieldsRule("Maison"), "optional");
  assert.equal(roomFieldsRule("Terrain"), "hidden");
  assert.equal(roomFieldsRule("Local Commercial"), "hidden");
  assert.equal(roomFieldsRule("Hangar"), "hidden");
});

test("a villa with only its surface is valid, its description has no rooms line and no 0", () => {
  const villa = listing("Villa", { area: 300 });
  assert.deepEqual(problems(villa), []);
  const text = generateSocialPublicationDescription(villa);
  assert.match(text, /Superficie : 300 m²/);
  assert.doesNotMatch(text, /pièces|Salles de bain| 0\b|undefined|NaN/);
  assert.match(text, /Une belle villa de 300 m² à Canastel – Oran/);
});

test("a villa with rooms and bathrooms shows them", () => {
  const text = generateSocialPublicationDescription(listing("Villa", { area: 300, roomCount: 6, bathrooms: 3 }));
  assert.match(text, /Nombre de pièces : F6/);
  assert.match(text, /Salles de bain : 3/);
});

test("an empty number field counts as not filled", () => {
  assert.deepEqual(problems(listing("Villa", { area: 250, roomCount: "", bathrooms: "" })), []);
});

test("only the surface and the seller's phone are required, for every type", () => {
  for (const type of ["Appartement", "Studio", "Villa", "Duplex", "Penthouse", "Maison", "Terrain", "Local Commercial"]) {
    assert.deepEqual(problems(listing(type, { area: 90 })), [], type);
    assert.ok(problems(listing(type, { area: "" })).includes("features.area"), type);
    const created = listingCreateSchema.safeParse({ ...listing(type, { area: 90 }), sellerPhone: "" });
    assert.ok(!created.success && created.error.issues.some((issue) => issue.path.join(".") === "sellerPhone"), type);
  }
  const appartement = listing("Appartement", { area: 90, layoutNotation: "F", roomCount: 3, bathrooms: 1, etage: 2 });
  const text = generateSocialPublicationDescription(appartement);
  assert.match(text, /Nombre de pièces : F3/);
  assert.match(text, /Salles de bain : 1/);
});

test("land and commercial premises: room values typed before changing the type are dropped", () => {
  for (const type of ["Terrain", "Local Commercial"]) {
    const data = withoutHiddenRoomFields(listing(type, { area: 120, roomCount: 3, bathrooms: 2, layoutNotation: "F" }));
    assert.equal(data.features.roomCount, undefined);
    assert.equal(data.features.bathrooms, undefined);
    assert.deepEqual(problems(data), []);
    const text = generateSocialPublicationDescription(listing(type, { area: 120, roomCount: 3, bathrooms: 2 }));
    assert.doesNotMatch(text, /pièces|Salles de bain|F3/);
    assert.match(text, /Superficie : 120 m²/);
  }
});

test("duplex and penthouse show the F/T notation without requiring it", () => {
  for (const type of ["Duplex", "Penthouse"]) {
    assert.equal(hasLayoutNotation(type), true);
    assert.deepEqual(problems(listing(type, { area: 180 })), []);
  }
  assert.equal(hasLayoutNotation("Villa"), false);
});

test("land has no floor: hidden, dropped and never in the description", () => {
  assert.equal(hasFloor("Terrain"), false);
  assert.equal(withoutHiddenRoomFields(listing("Terrain", { area: 500, etage: 2 })).features.etage, undefined);
  assert.doesNotMatch(generateSocialPublicationDescription(listing("Terrain", { area: 500, etage: 2 })), /Étage/);
  assert.match(generateSocialPublicationDescription(listing("Local Commercial", { area: 80, etage: 1 })), /Étage : 1/);
});

test("the surface stays required for every type", () => {
  assert.ok(problems(listing("Villa", { area: "" })).includes("features.area"));
  assert.ok(problems(listing("Terrain", { area: 0 })).includes("features.area"));
});

test("descriptions printed for the report", () => {
  for (const [type, features] of [
    ["Villa", { area: 300 }],
    ["Local Commercial", { area: 80, etage: 0 }],
    ["Terrain", { area: 500, facade: 2 }],
    ["Appartement", { area: 90, layoutNotation: "F", roomCount: 3, bathrooms: 1, etage: 2 }],
  ]) {
    console.log(`----- ${type}\n${generateSocialPublicationDescription(listing(type, features))}`);
  }
});

test("the floor is written as an ordinal", () => {
  assert.deepEqual([0, 1, 2, 3].map(floorLabel), ["Rez-de-chaussée", "1er", "2ème", "3ème"]);
  assert.match(generateSocialPublicationDescription(listing("Appartement", { area: 60, etage: 2 })), /Étage : 2ème\n/);
  assert.match(generateSocialPublicationDescription(listing("Appartement", { area: 60, etage: 0 })), /Étage : Rez-de-chaussée\n/);
});
