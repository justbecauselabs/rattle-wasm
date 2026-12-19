# Rattle to WebAssembly

**An alpine path tracer in a single HTML file.** Move the sun, orbit the ridge and compare two ways to trace exactly the same rays. Everything runs in a browser worker on your CPU. No server, GPU, JavaScript framework or runtime downloads required.

[**Launch the demo**](https://justbecauselabs.github.io/rattle-wasm/) · [Download the offline page](https://github.com/justbecauselabs/rattle-wasm/releases/latest/download/alpine-light.html) · [Read the porting guide](PORTING.md)

[![Alpine light, a path-traced snowy mountain pass with sunlit trees, a timber cabin and a line of red flags](assets/ridge.png)](https://justbecauselabs.github.io/rattle-wasm/)

*The included renderer produced this 704 × 440 frame at 48 samples per pixel. The live view starts with a still, then replaces it with progressively traced pixels.*

We took eight modules from [Anthropic’s Rattle ray tracer](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/examples/ray_tracer) and wrote a small, source-specific translator. Rust compiles the resulting code to a **53,736-byte Wasm module** in our reference build. Our additions include a scalar bounding volume hierarchy (BVH), a triangle mesh, a procedural scene and a browser UI.

This is an independent experiment by **Just Because Labs**. It supports the eight pinned modules only. The translation drops proof annotations. Rattle’s formal guarantees do not transfer to this build.

## Try the experiment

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

Open `docs/index.html`. Generated Rust, the translation report and `rattle.wasm` live in `build/`. [PORTING.md](PORTING.md) walks through the translation, the memory boundary and the browser worker.

## Check the result

```sh
python3 tests/pins.py
node tests/api.cjs
node tests/offline.cjs
node tests/pixels.cjs
```

The pixel test compares **530,240 pixels across eight pairs**, including full-sequence reference hashes, multiple light angles, two geometry modes and larger images at lower sample counts. A changed hash or mismatched pixel fails the test. These comparisons can catch regressions. They cannot establish correctness for every camera, geometry or floating-point input.

To reproduce the cover image, run `node scripts/poster.cjs` and rebuild the HTML. For optional end-to-end checks, install `playwright-core` locally and use an installed Chrome. The Safari run needs a Mac with Safari WebDriver enabled.

```sh
npm install --no-save --package-lock=false playwright-core
node tests/browser.mjs chrome touch
node tests/browser.mjs safari
```

Screenshots and timing records go into `build/browser/`. The touch test emulates a small screen in Chrome. It does not measure a physical phone.

## License and credit

[Apache-2.0](LICENSE). See [NOTICE](NOTICE) and [upstream notices](licenses/) for Anthropic, Intel Embree and pbrt credits. Upstream files are vendored unchanged at [3237c149](https://github.com/anthropics/rattle/commit/3237c1496bb7566637d2bacf51c67d8c984d4e56). Our generated Rust files carry a modification notice. This project is independent of Anthropic.
