# Which parts of a renderer benefit from Wasm?

[**Run the browser comparison**](https://justbecauselabs.github.io/rattle-wasm/compare.html) · [Raw measurements](results/) · [Porting guide](../PORTING.md)

[**Compare the assembly edition**](https://justbecauselabs.github.io/rattle-wasm/assembly/) against each original build. Switch between a path-traced image and its pixel difference, then measure the effect of copies and validation. The [reproduction guide](../assembly/) includes the full paired runs.

Start with **4,096 records** and **With copies**. This is the cost when your application owns the inputs and needs the results back. Switch to **Resident** to see the cost when the buffers live in Wasm. In Safari that switch changes which implementation wins the reflection test.

The picture is a second, smaller renderer built for this comparison. A worker shades a chrome sphere at four samples per pixel. It renders the same frame with JS, each of three Wasm modules, and a mix chosen from your timings. A single mismatched channel stops the comparison. Move the sun to check the selected code against JS under different lighting.

## Results you can reproduce

Median **microseconds per batch of 4,096 records**, including input and output copies for Wasm. JS uses its own arrays. Lower is faster. Each number is the median of three run medians. Each run has 14 timed rounds per implementation.

| Browser | Operation | Typed JS | Rattle via Rust | Rust | Zerolang |
| --- | --- | ---: | ---: | ---: | ---: |
| Chrome | Normalize | **6.12** | 8.89 | 8.95 | 9.02 |
| Chrome | Reflect | 11.35 | 10.57 | 10.66 | **8.62** |
| Chrome | Tone map | **8.88** | 15.03 | 15.04 | 12.48 |
| Chrome | Sample rays | 113.57 | 69.86 | **27.28** | 59.78 |
| Chrome | Reuse patterns | 71.29 | 8.76 | 8.63 | **7.73** |
| Safari | Normalize | **5.75** | 8.79 | 8.79 | 8.79 |
| Safari | Reflect | **5.23** | 8.93 | 8.79 | 8.16 |
| Safari | Tone map | **8.16** | 13.67 | 13.67 | 12.21 |
| Safari | Sample rays | 144.44 | 65.00 | **23.41** | 56.64 |
| Safari | Reuse patterns | 72.22 | 7.32 | 7.25 | **6.35** |

The biggest gain came from **reusing work**. For the Rattle path, precomputing the repeating pattern reduced Chrome's 69.86 µs to 8.76 µs. Changing that optimized implementation to Zerolang saved another 1.03 µs. In the [16,384-record Safari run](results/safari-16384.json), all three cached Wasm medians tied at 25.36 µs. The browser clock limits how finely we can resolve close results.

For reflections, resident Zerolang took 3.63 µs in Safari against 5.23 µs for JS. With both copies it took 8.16 µs. Keeping a buffer in one place can change the decision as much as changing the code.

These are CPU measurements on a shared Apple M4 running macOS 26.7.1, headless Chrome 159.0.8154.108 and native Safari 26.6.2 via WebDriver. We ran one browser at a time, alternating their order across three default-size runs. The 32- and 16,384-record batches have one run per browser. The [JSON files](results/) include the host load, time, version, per-round measurements, repetition counts and renderer choices. They measure these implementations and inputs. Whole-frame time, GPU load, battery use and physical phone performance need separate tests.

## Follow the code

| Test | Packed input → output per record | Source |
| --- | --- | --- |
| Normalize | Three finite f64 components of a nonzero direction → unit XYZ | [Vec3::unit](../upstream/vector.rt) |
| Reflect | Incident XYZ and a unit normal, six f64 values → reflected XYZ | [Vec3::mirrored](../upstream/vector.rt) |
| Tone map | Three nonnegative finite f64 radiances → RGB8 | [develop](../upstream/numbers.rt) |
| Sample rays | A throw from 0 through 288 and 16 u16 shifts → 16 u16 draws | [shifted](../upstream/dice.rt) |
| Reuse patterns | Identical input and output to Sample rays | [Table and loop](kernels.rs) · [Zerolang SIMD](zero.hex) |

**Rattle.** The first four rows call the pinned translated functions. [The wrapper](kernels.rs) adapts slices and arrays. The translator drops proof annotations in this experiment, so the upstream proofs do not transfer.

**Rust.** [Independent scalar formulas](rust.rs) use the same wrapper, buffers, compiler and flags. Both builds use optimized Rust with link-time optimization, overflow checks and Wasm SIMD enabled. Rust can automatically vectorize either implementation. The direct sampler in handwritten Rust uses wider intermediates. Rattle retains the original u16 operations.

**Zerolang.** [Five directly authored Wasm functions](zero.hex) occupy a 768-byte module. Vercel Labs defines [a binary format and validation tools](https://github.com/vercel-labs/zerolang/blob/76dd636aca9b0675f4dec64482f0ae404f23a678/docs/wasm-contract.md). The build removes comments and decodes the hex. It performs no instruction generation. All five functions take a count from 0 through 16,384. Inputs start at byte 0, results at 0xc0000, and the table at 0x140000. The module imports nothing and fixes memory at 21 pages. The first four functions are scalar. The last uses two explicit eight-lane additions.

**JavaScript.** [The typed-array implementation and timer](suite.js) run in the same worker as the Wasm. JS reads and writes its arrays directly. It also supplies the independent image reference.

**The table.** Each path generates all 289 patterns with zero shifts using its own direct sampler. A 9,248-byte table then turns each request into a lookup and 16 wrapping additions. Both Rust builds share the same table application loop. This last row measures an optimization around the translated code. It cannot isolate a language advantage. Every cached result is checked against the direct formula.

## Timing and correctness

- Each variant gets the same seeded inputs and preallocated buffers. The worker checks every output before timing and after every round, including signed zeros. Nonfinite reference values fail.
- The runner warms up each variant, then calibrates the repetition count to approximately 14 ms per timing block. Each of seven variants takes each position twice, once per direction. Each recorded time is the elapsed block time divided by its repetition count. Some clocks round sub-millisecond startup values to zero.
- The resident measurement includes a call per batch. The copy measurement also includes two typed-array copies. Module instantiation and table setup are separate fields. Worker startup, decoding, allocation of benchmark arrays, input generation, comparisons, UI and final rendering sit outside the timed loop.
- [The picture](studio.js) uses JS-owned buffers. For each operation [the worker](worker.js) considers Wasm paths whose copy-inclusive median is more than 5% below JS and whose time beats JS in at least 10 of 14 paired rounds. It takes the lowest qualifying median, with exact ties resolved in Rattle, Rust, Zerolang order. Otherwise it uses JS. This is a demo heuristic. Rerun on your target hardware before choosing a production path.
- The app checks 204,800 final pixels per render against the JS image. CI checks the numeric boundary cases, repeatability and both sun positions. Test fixtures cover finite inputs in the ranges used here. Neither timing nor pixel equality constitutes a formal proof.

## Run it locally

From the repository root, follow the [build prerequisites](../README.md#build-from-source) and run the following commands.

```sh
./build.sh
node tests/comparisons.cjs
node examples/bench.cjs 4096
node examples/bench.cjs 32 --json > build/small.json
python3 examples/results/summary.py
```

Open `docs/compare.html` offline in a browser with Wasm SIMD. **Save JSON** exports the result locally. To repeat the optional browser checks, install `playwright-core` and Chrome. The Safari run requires a Mac with Safari WebDriver enabled.

```sh
SIZES=4096,32,16384 node tests/compare-browser.mjs chrome safari
SIZES=4096 node tests/compare-browser.mjs touch
```

The touch check emulates a small Chrome viewport. It exercises the controls. The reference measurements above come from desktop browsers.

For the optional independent binary check, use [Zero v0.13.0](https://github.com/vercel-labs/zerolang/releases/tag/v0.13.0). Both commands should give the same module digest as the [validation record](results/zero-validation.json). The validator checks format and instructions. The numerical and image tests check behavior.

```sh
zero validate-wasm --file examples/zero.hex --target wasm32-browser --require-padded
zero validate-wasm --wasm build/zero.wasm --target wasm32-browser --require-padded
```
