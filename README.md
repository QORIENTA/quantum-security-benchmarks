# QORIENTA · ML-KEM storage benchmarks

**A 12-byte field can change whether a record fits.** At a 3,072-byte limit, the raw ML-KEM-768 example leaves 8 bytes free. Append `"version":1` and the record exceeds the limit by 4 bytes.

![ML-KEM-768 at 3,072 bytes. Raw leaves 8 bytes free, then runs 4 bytes over. SPKI is 20 bytes over, then 32 bytes over.](headroom.svg)

[JSON results](results.json) · [CSV results](results.csv) · [Try custom fields](https://qorienta.com/developers#envelope) · [SDK v1.1.0](https://github.com/QORIENTA/QORIENTA/releases/tag/v1.1.0)

## Results in bytes

The margin is the 3,072-byte limit minus the serialized size. A negative margin means the record is too large. All six examples use the same budget for comparison.

| ML-KEM | Key format | Base size | With version | Base margin | New margin |
| --- | --- | ---: | ---: | ---: | ---: |
| 512 | Raw | 2,124 | 2,136 | +948 | +936 |
| 512 | SPKI | 2,152 | 2,164 | +920 | +908 |
| 768 | Raw | 3,064 | 3,076 | +8 | −4 |
| 768 | SPKI | 3,092 | 3,104 | −20 | −32 |
| 1024 | Raw | 4,216 | 4,228 | −1,144 | −1,156 |
| 1024 | SPKI | 4,244 | 4,256 | −1,172 | −1,184 |

## Reproduce locally

Run the following commands from the repository root with Node.js 22 or 24. No packages or network requests are required.

```sh
node benchmark.mjs
node --test
```

The first command prints the six comparisons as JSON. The tests compare them with the committed files and a separate calculation of Base64 lengths. Run `node benchmark.mjs --write` to regenerate the JSON, CSV and SVG in this folder.

### Optional SDK cross-check

If you have a trusted local copy of [QORIENTA SDK v1.1.0](https://github.com/QORIENTA/QORIENTA/tree/v1.1.0) in a sibling folder named `sdk`, run

```sh
node benchmark.mjs --check-sdk ../sdk/qorienta-sizing.mjs
```

This imports the specified local module and compares all 12 serialized sizes, fit decisions and margins with its offline `measureEnvelope` function. Keep the SDK’s `package.json` alongside the module. The standalone benchmark works without the SDK.

## What the numbers mean

The [benchmark](benchmark.mjs) creates zero-filled buffers using the public encapsulation key and ciphertext lengths from [FIPS 203, Table 3](https://csrc.nist.gov/pubs/fips/203/final). The SPKI examples model 22 extra bytes for a SubjectPublicKeyInfo wrapper. They do not construct a DER key.

The script encodes each buffer separately with padded Base64, serializes each example as compact UTF-8 JSON and counts the bytes. The two templates below show where the encoded strings go.

```json
{"publicKey":"","ciphertext":""}
```

```json
{"publicKey":"","ciphertext":"","version":1}
```

The base template uses 32 bytes. The comma, quoted field name, colon and digit add 12. Different field names, formatting or encoding choices can change those totals. The output files contain byte counts and fit flags only.

This exercise measures storage. It uses no real keys and does not assess speed, security strength, encryption performance or quantum hardware. Read the [evaluation license](LICENSE) before reuse.
