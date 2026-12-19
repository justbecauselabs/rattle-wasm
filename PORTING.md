# Porting the Rattle path tracer to the browser

The useful shortcut is that the renderer’s executable subset is already close to Rust. The proof language and the verified x86 backend are separate concerns. We translate a fixed set of inputs, add a small Rust interface, then use Rust’s [bare Wasm target](https://doc.rust-lang.org/rustc/platform-support/wasm32-unknown-unknown.html).

```text
Eight pinned .rt files
    ↓  scripts/translate.py
Rust modules + src/api.rs + src/accel.rs
    ↓  rustc --target wasm32-unknown-unknown
build/rattle.wasm
    ↓  scripts/bundle.py
docs/index.html  →  Web Worker  →  transferable RGBA buffer  →  canvas
```

## 1. Freeze the source boundary

Start from [the example at this exact revision](https://github.com/anthropics/rattle/tree/3237c1496bb7566637d2bacf51c67d8c984d4e56/rattle/examples/ray_tracer). The seven `plain/src/*.rt` files keep their names in [upstream/](upstream/). The eighth file, `optics/src/lib.rt`, becomes `upstream/optics.rt` so both module roots can coexist.

[The translator](scripts/translate.py) checks file names and SHA-256 digests against [the manifest](upstream/sha256.json) before emitting any code. It rejects changed inputs. To adapt it, inspect new syntax and contracts first. Updating the manifest alone defeats the point of the check.

## 2. Lower only the syntax you have inspected

The script removes proof-only imports, contracts, totality attributes and level parameters, then rewrites paths so optics is a local module. For example, the source header `impl<level l> Tracer<'_>` and its logic constraint become `impl Tracer<'_>`. It exposes the sampler for progressive rendering and adds an optional search index to the tracer.

The regular expressions assume the particular non-nested contract syntax in this revision. Use a real parser before accepting a broader grammar. The generated modules and `build/translation.json` are available for inspection after `./build.sh`.

**Trust boundary.** We do not run the verified Rattle compiler, translate the proof objects, compile the AVX implementation or certify the generated Wasm. Restrict this demonstration to its bundled, trusted inputs. See the [upstream project’s warning](https://github.com/anthropics/rattle).

## 3. Preserve a slow reference

The full 289-sample solids path still calls the translated `render` entry point with the original search. The indexed path uses [src/accel.rs](src/accel.rs). It groups nearby objects in a tree and jumps over a subtree when a ray misses its bounds. Ties use original input order, which matters where two surfaces meet.

Triangles are an extension. Their reference path scans the primitives inside one enclosing bound. The two paths share the triangle intersection routine. Agreement checks traversal, and cannot independently validate the triangle math. Changing between the solids and mesh modes intentionally changes the picture.

## 4. Keep the Wasm interface small

[src/api.rs](src/api.rs) owns scene storage and sample accumulation. A JavaScript host sends camera and geometry parameters as numbers, then calls the renderer by ranges. The core interface is usable from Node as well as a worker.

```js
// In Node, after running ./build.sh
const fs = require('node:fs');
const vm = require('node:vm');
const mod = new WebAssembly.Module(fs.readFileSync('build/rattle.wasm'));
const w = new WebAssembly.Instance(mod).exports;
vm.runInThisContext(fs.readFileSync('web/scene.js', 'utf8'));
const width = 160, height = 100;
alpineScene(w, { width, height, mesh: true });
if (!w.prepare(1) || !w.trace(0, width * height, 0, 4)) throw Error('Trace failed');
const rgba = new Uint8Array(w.memory.buffer, w.pixels(), width * height * 4).slice();
console.log(rgba.byteLength); // 64000
```

- `setup` creates a new scene. The image limit is 1280 × 960, with up to 16,384 objects.
- `camera`, `lights`, `object` and `face` populate it. [web/scene.js](web/scene.js) converts the procedural model into the renderer’s fixed-point coordinates.
- `prepare(0)` prepares a reference render. `prepare(1)` builds the BVH. Both reset accumulation.
- `trace(start, end, first, last)` uses half-open pixel and sample ranges. Begin at sample 0. For each pixel, the next call must start where its previous call stopped, up to 289. The caller is responsible for that sequence.
- `pixels()` returns an offset into exported linear memory. Create a fresh view after calls that can allocate. Copy the final bytes before transferring them or rebuilding the scene.

## 5. Move coarse work to a worker

[build.sh](build.sh) calls `rustc` directly and enables optimization, link-time optimization and overflow checks. There is no binding generator or imported host function.

[The packer](scripts/bundle.py) embeds the compiled bytes, worker, UI, cover image and notices into one HTML document. [The worker](web/worker.js) instantiates Wasm, builds a scene, traces batches of scanlines and sends complete progressive frames to the UI. [The client](web/app.js) transfers copies of the pixel buffer and terminates obsolete workers when a control changes. A site with a restrictive content security policy may need a separately hosted worker and Wasm asset.

## 6. Check cost and correctness separately

Run [the tests](README.md#check-the-result) first. In the browser, select **Run comparison** and save the JSON. Each result includes three pairs in AB, BA, AB order. A is the reference path. B includes the cost of index construction. Use the same camera, lights and geometry across machines, and separate cold launch from tracing if you are evaluating a real application.

The renderer is a CPU path tracer. A fast intersection test can still take much longer than a real-time frame when multiplied by hundreds of thousands of pixels and many light samples.
