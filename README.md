# Rattle to WebAssembly

**TL;DR** — Run an [Anthropic Rattle ray tracer](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/examples/ray_tracer) in the browser, or take just the graphics math. We translated eight Rattle modules through Rust to WebAssembly. The three math packages share an API so you can compare speed and image quality on your own hardware.

[**Play with the demos**](https://justbecauselabs.github.io/rattle-wasm/play/) · [**Run the benchmark**](https://justbecauselabs.github.io/rattle-wasm/compare.html) · [**Download packages**](#download-a-package) · [Porting guide](PORTING.md)

## [Run the assembly edition](https://justbecauselabs.github.io/rattle-wasm/assembly/)

Compare the original and tuned mountain pixel by pixel. Then time all 43 workloads locally and export the raw rounds. [Download the four experimental builds](https://justbecauselabs.github.io/rattle-wasm/assembly/#packages) or [reproduce the experiment](assembly/).

| Same input, original → tuned | Chrome 159 | Safari 26.6.2 |
| --- | ---: | ---: |
| Generate 4,096 samples in Rattle, buffers in Wasm | 58.05 → 7.49 µs | 57.29 → 5.49 µs |
| Same request through the package with validation and copies | 67.92 → 17.15 µs | 64.33 → 11.72 µs |
| Render a 448 × 280 mountain with shadows and read back the pixels | 74.75 → 55.10 ms | 77.00 → 59.50 ms |
| Render the full 640 × 320 studio image | 87.10 → 86.15 ms | 81.00 → 80.00 ms |

Medians of 12 alternating pairs per workload on one Apple M4. Cached sequences were faster still. The studio changed by only about 1%. [Chrome data](assembly/evidence/chrome.json) · [Safari data](assembly/evidence/safari.json).

## Interactive demos

| [Shake the snow globe](https://justbecauselabs.github.io/rattle-wasm/play/#globe) | [Throw the mirror marbles](https://justbecauselabs.github.io/rattle-wasm/play/#marbles) |
| --- | --- |
| [![An alpine scene with falling snow inside a glass globe](assets/globe.webp)](https://justbecauselabs.github.io/rattle-wasm/play/#globe) | [![Reflective marbles floating above a dark field of rings](assets/marbles.webp)](https://justbecauselabs.github.io/rattle-wasm/play/#marbles) |
| Drag through the flakes and switch the light from dawn to dusk. A worker traces the mountain once per light setting. | Fling a marble, switch on gravity or launch the whole set. Change the math engine in either scene. |

## Download a package

These are self-contained npm tarballs from [release v0.2.0](https://github.com/justbecauselabs/rattle-wasm/releases/tag/v0.2.0). Each includes a browser and Node loader, TypeScript declarations, the compiled binary and examples. No compiler or registry account required.

| Package | What you get | Installable archive | Raw Wasm |
| --- | --- | --- | --- |
| Rattle | Translated vectors, reflections, tone mapping and sampling | [Download .tgz](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/rattle-wasm-0.2.0.tgz) | [18,486 B](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/rattle-wasm.wasm) |
| Rust | Independent implementations of the same five operations | [Download .tgz](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/rust-wasm-0.2.0.tgz) | [18,551 B](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/rust-wasm.wasm) |
| Zerolang | Direct Wasm with SIMD for cached sampling | [Download .tgz](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/zerolang-wasm-0.2.0.tgz) | [768 B](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/zerolang-wasm.wasm) |
| Alpine | Full Rattle-based path tracer and mountain scene | [Download .tgz](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/alpine-wasm-0.2.0.tgz) | [53,736 B](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/alpine-wasm.wasm) |

```sh
npm install https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/rattle-wasm-0.2.0.tgz
```

```js
import { create } from '@justbecauselabs/rattle-wasm';
const math = await create();
const result = math.process('mirror', new Float64Array([1, -2, 3, 0, 1, 0]));
// Float64Array [1, 2, 3]
```

[Browser imports and API examples](packages/) · [SHA-256 checksums](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/SHA256SUMS) · [Offline renderer](https://github.com/justbecauselabs/rattle-wasm/releases/latest/download/alpine-light.html)

## What changed performance?

Rattle’s sampler uses **289 repeating patterns**. Caching those patterns cut a batch of 4,096 requests from **69.86 to 8.76 µs in Chrome** and **65.00 to 7.32 µs in Safari**, including copies. The experiment also shows where typed JavaScript wins.

## Rattle, Rust, Zerolang or JavaScript?

[Run the five comparisons](https://justbecauselabs.github.io/rattle-wasm/compare.html). The second demo renders a mirrored sphere using the fastest qualifying implementation for each operation on your browser. It checks all **204,800 pixels** against a JavaScript reference before reporting success.

| Cached sampling · 4,096 records | Typed JS | Rattle via Rust | Handwritten Rust | Zerolang |
| --- | ---: | ---: | ---: | ---: |
| Chrome on M4 | 71.29 µs | 8.76 µs | 8.63 µs | **7.73 µs** |
| Safari on M4 | 72.22 µs | 7.32 µs | 7.25 µs | **6.35 µs** |

The three comparable math packages serve the same API. Alpine renders entire scenes and is measured separately below. The Rattle and Rust paths build their tables independently and share the lookup loop. Zerolang uses hand-authored Wasm SIMD. Rust won when computing samples from scratch. JavaScript won normalization and tone mapping in both browsers. For reflections, Zerolang won in Chrome and JavaScript won in Safari.

These are warm CPU batch times on one shared Apple M4, including copies into and out of Wasm. Each cell is the median of three 14-round runs. [See all results, limitations and source](examples/) or [inspect the raw rounds](examples/results/). Game FPS and physical phone performance are separate measurements.

## Try the alpine renderer

[![Alpine light, a path-traced snowy mountain pass with sunlit trees, a timber cabin and a line of red flags](assets/ridge.png)](https://justbecauselabs.github.io/rattle-wasm/)

*The included renderer produced this 704 × 440 frame at 48 samples per pixel. The live view starts with a still, then replaces it with progressively traced pixels.*

This independent experiment by **Just Because Labs** supports the eight pinned modules only. The translation drops proof annotations. Rattle’s formal guarantees do not transfer to this build. The alpine renderer is a 53,736-byte Wasm module in the reference build. We added a bounding volume hierarchy (BVH), a triangle mesh, a procedural scene and the browser UI.

1. Open the [demo](https://justbecauselabs.github.io/rattle-wasm/) or double-click `docs/index.html` in a local checkout.
2. Switch between **Original solids** and **Terrain mesh**. Both views use the same height field. Try **Dusk** to see the cabin lights.
3. Select **Run comparison**. The page renders three pairs, checks every output pixel and lets you save the measurements as JSON.

The comparison uses the same module, camera, seed, scene, sampling pattern and four-bounce integrator for both paths. The variable is the search for the first surface a ray hits.

| Path | Solids | Triangle mesh |
| --- | --- | --- |
| Reference | Translated upstream `render` entry point | One scene bound, then a linear scan |
| Indexed | Our BVH over the same solids | Our BVH over the same triangles and solids |

The browser uses a deliberately small **16 × 10** image at the complete 17 × 17 sampling sequence. It reports the ratio of the median reference time to the median indexed time. It includes building the index and tracing, and excludes worker startup, compilation, common scene generation, readback and display. This measures traversal in this scene. It cannot tell you whether Wasm beats JavaScript or how fast a game will run.

## Build from source

Use a POSIX shell, Python 3.10+, Rust with `rustup` and Node 22+ for tests. The reference build used Rust 1.100.1 on Apple Silicon. There are no Cargo or npm dependencies in the renderer build.

```sh
git clone https://github.com/justbecauselabs/rattle-wasm.git
cd rattle-wasm
rustup target add wasm32-unknown-unknown
./build.sh
```

Open `docs/index.html` for the alpine renderer or `docs/compare.html` for the comparison. Generated Rust, the translation report and `rattle.wasm` live in `build/`. [PORTING.md](PORTING.md) walks through the translation, the memory boundary and the browser worker.

## Check the result

```sh
python3 tests/pins.py
node tests/api.cjs
node tests/offline.cjs
node tests/pixels.cjs
node tests/comparisons.cjs
node tests/packages.mjs
node examples/bench.cjs 4096
```

The pixel test compares **530,240 pixels across eight pairs**, including full-sequence reference hashes, multiple light angles, two geometry modes and larger images at lower sample counts. A changed hash or mismatched pixel fails the test. These comparisons can catch regressions. They cannot establish correctness for every camera, geometry or floating-point input.

To reproduce the cover image, run `node scripts/poster.cjs` and rebuild the HTML. For optional end-to-end checks, install `playwright-core` locally and use an installed Chrome. The Safari run needs a Mac with Safari WebDriver enabled.

```sh
npm install --no-save --package-lock=false playwright-core
node tests/browser.mjs chrome touch
node tests/browser.mjs safari
node tests/play.mjs chrome touch safari
```

Screenshots and timing records go into `build/browser/`. The touch test emulates a small screen in Chrome. It does not measure a physical phone.

## License and credit

[Apache-2.0](LICENSE). See [NOTICE](NOTICE) and [upstream notices](licenses/) for Anthropic, Intel Embree and pbrt credits. Upstream files are vendored unchanged at [3237c149](https://github.com/anthropics/rattle/commit/3237c1496bb7566637d2bacf51c67d8c984d4e56). Our generated Rust files carry a modification notice. This project is independent of Anthropic.
