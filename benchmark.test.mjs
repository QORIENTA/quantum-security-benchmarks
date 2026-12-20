import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { artifacts, checkSdk, measure } from "./benchmark.mjs";

const read = name => readFileSync(new URL(name, import.meta.url), "utf8").replaceAll("\r\n", "\n");

test("all six fixed and versioned records match the published fixtures", () => {
  assert.deepEqual(measure().map(r => [r.variant, r.format, r.baseBytes, r.versionedBytes]), [
    [512, "raw", 2124, 2136], [512, "spki", 2152, 2164],
    [768, "raw", 3064, 3076], [768, "spki", 3092, 3104],
    [1024, "raw", 4216, 4228], [1024, "spki", 4244, 4256]
  ]);
});

test("serialization agrees with an independent padded Base64 length calculation", () => {
  const encoded = bytes => 4 * Math.ceil(bytes / 3);
  for (const row of measure()) {
    assert.equal(row.baseBytes, 32 + encoded(row.publicKeyBytes) + encoded(row.ciphertextBytes));
    assert.equal(row.addedBytes, 12);
    assert.equal(row.versionedBytes, row.baseBytes + 12);
    assert.equal(row.limitBytes, 3072);
    for (const name of ["base", "versioned"]) {
      const margin = 3072 - row[name + "Bytes"];
      assert.equal(row[name + "RemainingBytes"], margin);
      assert.equal(row[name + "Fits"], margin >= 0);
    }
  }
});

test("the new field changes exactly one fit decision at this limit", () => {
  const changed = measure().filter(row => row.baseFits !== row.versionedFits);
  assert.equal(changed.length, 1);
  assert.equal(changed[0].variant, 768);
  assert.equal(changed[0].format, "raw");
  assert.equal(changed[0].baseRemainingBytes, 8);
  assert.equal(changed[0].versionedRemainingBytes, -4);
});

test("all checked-in outputs regenerate and the CSV carries the JSON fields", () => {
  for (const [name, contents] of Object.entries(artifacts())) assert.equal(read(name), contents, name);
  const [header, ...rows] = read("results.csv").trimEnd().split("\n");
  const keys = header.split(",");
  const records = JSON.parse(read("results.json"));
  assert.deepEqual(keys, Object.keys(records[0]));
  assert.deepEqual(rows, records.map(row => keys.map(key => row[key]).join(",")));
});

test("the chart conveys the margin by label and bar position", () => {
  const svg = read("headroom.svg");
  assert.match(svg, /role="img" aria-labelledby="title desc"/);
  assert.match(svg, /<desc id="desc">[^<]*8 B free[^<]*4 B over[^<]*20 B over[^<]*32 B over/);
  for (const [start, width] of [[540, 80], [500, 40], [340, 200], [220, 320]]) {
    assert.ok(svg.includes(`<rect x="${start}" y="-12" width="${width}"`));
  }
});

test("the optional SDK cross-check catches incorrect margins", () => {
  const wrong = () => ({raw: {publicKeyBytes: 800, baseBytes: 2124, recordBytes: 2124, remainingBytes: 949}});
  assert.throws(() => checkSdk(wrong), /ML-KEM-512 raw base/);
});

test("the default command prints plain JSON without extra status messages", () => {
  const path = fileURLToPath(new URL("./benchmark.mjs", import.meta.url));
  const output = execFileSync(process.execPath, [path], {encoding: "utf8"});
  assert.deepEqual(JSON.parse(output), measure());
});
