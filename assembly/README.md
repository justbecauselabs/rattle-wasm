# How fast can Wasm go?

[Inspect the pixels and run 43 comparisons](https://justbecauselabs.github.io/rattle-wasm/assembly/) · [Explore the tuned scene](https://justbecauselabs.github.io/rattle-wasm/assembly/alpine.html) · [Get the experimental builds](https://justbecauselabs.github.io/rattle-wasm/assembly/#packages)

The mountain took **26% less time in Chrome and 23% less in Safari** on our Apple M4. The same computer showed only about a 1% change in the studio. Both measurements include copying the finished image. Optimizing a loop helps most when that loop takes a meaningful share of the job.

## Three experiments

1. **Generate 16 samples together.** [The assembly pass](kernels.py) replaces two functions inside each pinned math module. A sample record has 17 unsigned 16-bit values. The first value picks one of 289 patterns. Two eight-lane integer vectors calculate the rest. A multiply and shift give exact division by 17 over the permitted range. The original cached implementation still wins when a lookup table fits. For 4,096 resident records it took 3.50 µs in Chrome and 2.44 µs in Safari, against 7.49 and 5.49 µs for tuned generation.
2. **Turn light into RGB.** Two double-precision lanes perform the same ordered operations. The [package wrapper](pin.py) checks channel values with an indexed loop. In the 4,096-record Rattle package the combination was 3.36× faster in Chrome and 5.99× in Safari. Keeping the old wrapper and changing only Wasm yielded 1.11× and 1.10×. The table includes both measurements.
3. **Stop searching for a second shadow blocker.** [The Alpine pass](alpine.py) specializes shadow traversal, skips light with zero contribution and shortens ray–box intersection tests. Other rays still find the nearest hit. The main mountain test builds the index, traces 448 × 280 pixels at one sample each and copies the image. The interactive preview uses three samples per pixel. Change the light and select **Difference** to see every changed pixel in pink. Black means equal RGBA bytes.

The three ports share the two new assembly loops. Each ratio compares a build to its **own** v0.2.0 binary. This experiment cannot rank language compilers. For that comparison, start with the [unmodified examples](../examples/).

## Use one package

Download one of the archives below and install it from disk. Each includes an ES module, Wasm, TypeScript declarations, licenses and a usage example. The archives are marked private to prevent accidental registry publication. They work with npm install. Keep the [stable builds](https://github.com/justbecauselabs/rattle-wasm/releases/tag/v0.2.0) available while evaluating the new builds. The tuned math modules require WebAssembly SIMD.

| Package | Installable archive | Direct module |
| --- | --- | --- |
| Rattle | [rattle-wasm.tgz](https://justbecauselabs.github.io/rattle-wasm/assembly/packages/rattle-wasm-0.3.0-asm.1.tgz) | [rattle-wasm.wasm](https://justbecauselabs.github.io/rattle-wasm/assembly/packages/rattle-wasm.wasm) |
| Rust | [rust-wasm.tgz](https://justbecauselabs.github.io/rattle-wasm/assembly/packages/rust-wasm-0.3.0-asm.1.tgz) | [rust-wasm.wasm](https://justbecauselabs.github.io/rattle-wasm/assembly/packages/rust-wasm.wasm) |
| Zerolang | [zerolang-wasm.tgz](https://justbecauselabs.github.io/rattle-wasm/assembly/packages/zerolang-wasm-0.3.0-asm.1.tgz) | [zerolang-wasm.wasm](https://justbecauselabs.github.io/rattle-wasm/assembly/packages/zerolang-wasm.wasm) |
| Alpine | [alpine-wasm.tgz](https://justbecauselabs.github.io/rattle-wasm/assembly/packages/alpine-wasm-0.3.0-asm.1.tgz) | [alpine-wasm.wasm](https://justbecauselabs.github.io/rattle-wasm/assembly/packages/alpine-wasm.wasm) |

```sh
npm install ./rattle-wasm-0.3.0-asm.1.tgz
```

```js
import { create } from '@justbecauselabs/rattle-wasm';
const math = await create();
const input = new Uint16Array(17);
input[0] = 42;
console.log(math.process('samples', input));
```

See the [API and input contracts](../packages/) and [SHA-256 manifest](../docs/assembly/packages/SHA256SUMS). Direct callers are responsible for valid bounds, lengths, memory and numeric inputs. Prefer the checked package interface for application data.

## Read the measurements

[Chrome 159](evidence/chrome.json) and [native Safari 26.6.2](evidence/safari.json) ran separately on an Apple M4 with macOS 26.7.1. Chrome ran headless. The records include versions, host load, module identities, calibrated counts, every timed pair in microseconds per operation, setup measurements and controls. The page checks the eight binary hashes at build time. The report covers CPU work on a Mac. Mobile hardware, GPU time and gameplay frame rates require separate measurements.

[The worker](worker.js) checks outputs before timing and after each pair, alternates order for 12 rounds, and divides the two medians. Math blocks are calibrated separately for each variant. Resident buffers isolate computation. Copy rows include input and output transfers. Process rows exercise validation, copying and result allocation. Creation, decoding, worker startup and displaying pixels are outside the warm timings. The cached and typed JavaScript controls are six unpaired blocks. Their values are context, not paired wins.

[The extended check](verify.mjs) exercises small and maximum batches, conversion boundaries, invalid inputs and writes beyond the intended result. It checked 28,207,050 math outputs and 1,014,280 pixels across 34 frame pairs. This is a finite sample of scenes and inputs.

## Reproduce

The published demo runs offline when saved as a single HTML file. To verify the checked-in outputs from the repository root with Node 22 and npm, run

```sh
node tests/assembly.mjs
PACKAGE_VERSION=0.3.0-asm.1 RELEASE_DIR=docs/assembly/packages node tests/packages.mjs
```

For a rebuild, use Python 3, Node 22, Rust 1.100.1 with the wasm32-unknown-unknown target, and WABT 1.0.39 on PATH. Run these commands from the repository root.

```sh
rustup target add wasm32-unknown-unknown --toolchain 1.100.1
RUSTUP_TOOLCHAIN=1.100.1 ./assembly/build.sh
(cd assembly && node verify.mjs)
```

The build starts from the checked-in v0.2.0 modules and the pinned translator. It checks inputs before applying the edits and refuses to pair old results with changed binaries. The generated WAT and parity data stay in assembly/build. Rebuild this edition separately from the stable demo. A different compiler can change binary bytes.

To collect new results, open the page and choose **Run on my device**, then **Save JSON**. The optional macOS runner uses the installed Chrome channel, playwright-core and Safari WebDriver with remote automation enabled. Run `cd assembly && node browser.mjs chrome safari` after building. Measurements go to build/ and leave the archived runs intact.
