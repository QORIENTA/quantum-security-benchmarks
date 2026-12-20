// Reproducible storage measurements. No cryptographic operations or network access.
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// [ML-KEM parameter set, encapsulation key bytes, ciphertext bytes]
// FIPS 203 (final), Table 3. The SPKI and JSON choices are separate.
const sizes = [[512, 800, 768], [768, 1184, 1088], [1024, 1568, 1568]];
const limitBytes = 3072;

export function measure() {
  const rows = [];
  for (const [variant, raw, ciphertextBytes] of sizes) {
    for (const format of ["raw", "spki"]) {
      const publicKeyBytes = raw + (format === "spki" ? 22 : 0);
      const record = {
        publicKey: Buffer.alloc(publicKeyBytes).toString("base64"),
        ciphertext: Buffer.alloc(ciphertextBytes).toString("base64")
      };
      const baseBytes = Buffer.byteLength(JSON.stringify(record), "utf8");
      const versionedBytes = Buffer.byteLength(JSON.stringify({ ...record, version: 1 }), "utf8");
      rows.push({
        variant, format, publicKeyBytes, ciphertextBytes,
        baseBytes, versionedBytes, addedBytes: versionedBytes - baseBytes,
        limitBytes, baseRemainingBytes: limitBytes - baseBytes,
        versionedRemainingBytes: limitBytes - versionedBytes,
        baseFits: baseBytes <= limitBytes, versionedFits: versionedBytes <= limitBytes
      });
    }
  }
  return rows;
}

function csv(rows) {
  // Only fixed identifiers, integers and booleans are written.
  const fields = Object.keys(rows[0]);
  return [fields.join(","), ...rows.map(row => fields.map(key => row[key]).join(","))].join("\n") + "\n";
}

function chart(rows) {
  const labels = { raw: "Raw", spki: "SPKI" };
  const bars = rows.filter(row => row.variant === 768).flatMap(row => [
    [labels[row.format] + " · base", row.baseRemainingBytes, row.baseBytes],
    [labels[row.format] + " · version 1", row.versionedRemainingBytes, row.versionedBytes]
  ]);
  const x = margin => 540 + margin * 10;
  const describe = n => Math.abs(n) + (n < 0 ? " B over" : " B free");
  const summary = bars.map(([name, n]) => name + ", " + describe(n)).join(". ");
  const grid = [-32, -24, -16, -8, 0, 8].map(n => `
    <path d="M${x(n)} 136v241" stroke="${n === 0 ? "#bcd1ed" : "#304761"}"/>
    <text x="${x(n)}" y="405" text-anchor="middle" fill="#c6d7ec">${n > 0 ? "+" : ""}${n}</text>`
  ).join("");
  const marks = bars.map(([name, n, total], i) => {
    const y = 164 + i * 62;
    const color = n >= 0 ? "#75ecd0" : "#ffb47e";
    return `
    <g transform="translate(0 ${y})">
      <text x="34" y="6">${name}</text>
      <rect x="${Math.min(x(n), x(0))}" y="-12" width="${Math.abs(n) * 10}" height="24" rx="3" fill="${color}"/>
      <text x="684" y="6" fill="${color}" font-weight="bold">${describe(n)}</text>
      <text x="900" y="6" text-anchor="end">${total.toLocaleString("en-US")} B</text>
    </g>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="940" height="460" viewBox="0 0 940 460" role="img" aria-labelledby="title desc">
  <title id="title">ML-KEM-768 storage margins at a 3,072-byte limit</title>
  <desc id="desc">${summary}. Negative values exceed the budget.</desc>
  <rect width="940" height="460" rx="16" fill="#0a1b32"/>
  <g font-family="Arial, Helvetica, sans-serif" fill="#f4f8ff" font-size="18">
    <text x="34" y="42" font-size="16" letter-spacing="2" fill="#75ecd0">QORIENTA   /   ML-KEM-768</text>
    <text x="34" y="84" font-size="30" font-weight="bold">What fits in 3,072 bytes?</text>
    <g fill="#bbd0ed" font-size="16">
      <text x="34" y="122">Record</text>
      <text x="220" y="122">Over budget</text>
      <text x="620" y="122" text-anchor="end">Free</text>
      <text x="684" y="122">Margin</text>
      <text x="900" y="122" text-anchor="end">Total</text>
    </g>${grid}${marks}
    <text x="34" y="437" fill="#bbd0ed" font-size="16">Margin in bytes = 3,072 − the size of the compact UTF-8 JSON record</text>
  </g>
</svg>
`;
}

export function artifacts(rows = measure()) {
  return {
    "results.json": JSON.stringify(rows, null, 2) + "\n",
    "results.csv": csv(rows),
    "headroom.svg": chart(rows)
  };
}

export function checkSdk(measureEnvelope, rows = measure()) {
  for (const row of rows) {
    const { variant, format, limitBytes } = row;
    for (const [name, fields] of [["base", {}], ["versioned", {version: 1}]]) {
      const report = measureEnvelope(variant, limitBytes, fields);
      const record = report[format];
      const label = `ML-KEM-${variant} ${format} ${name}`;
      assert.equal(record.publicKeyBytes, row.publicKeyBytes, label);
      assert.equal(record.baseBytes, row.baseBytes, label);
      assert.equal(record.recordBytes, row[name + "Bytes"], label);
      assert.equal(record.remainingBytes, row[name + "RemainingBytes"], label);
      assert.equal(record.fits, row[name + "Fits"], label);
      assert.equal(report.addedBytes, name === "base" ? 0 : row.addedBytes, label);
    }
  }
}

async function main(args) {
  if (args.length === 0) {
    process.stdout.write(artifacts()["results.json"]);
  } else if (args.length === 1 && args[0] === "--write") {
    for (const [name, contents] of Object.entries(artifacts())) {
      writeFileSync(new URL(name, import.meta.url), contents, "utf8");
    }
  } else if (args.length === 2 && args[0] === "--check-sdk") {
    const moduleUrl = pathToFileURL(args[1]);
    const manifest = JSON.parse(readFileSync(new URL("package.json", moduleUrl), "utf8"));
    assert.equal(manifest.name, "@qorienta/sizing");
    assert.equal(manifest.version, "1.1.0");
    const { measureEnvelope } = await import(moduleUrl.href);
    checkSdk(measureEnvelope);
    console.log("SDK v1.1.0 agrees on all 12 record sizes, margins and fit decisions.");
  } else {
    console.error("Usage: node benchmark.mjs [--write | --check-sdk path/to/qorienta-sizing.mjs]");
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
