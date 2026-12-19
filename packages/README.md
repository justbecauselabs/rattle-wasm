# Browser packages

Each download contains a prebuilt WebAssembly module, an ES module loader, TypeScript declarations, usage examples and license files. Install the tarball directly with npm or use the browser import below. No registry account, Rust toolchain or build step is required.

| Package | Included code | Download | Raw binary |
| --- | --- | --- | --- |
| [Rattle](../upstream/) | Translated vector, radiance and ray sampling math | [rattle-wasm.tgz](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/rattle-wasm-0.2.0.tgz) | [Wasm](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/rattle-wasm.wasm) |
| [Rust](../examples/rust.rs) | Independent formulas using the same math interface | [rust-wasm.tgz](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/rust-wasm-0.2.0.tgz) | [Wasm](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/rust-wasm.wasm) |
| [Zerolang](../examples/zero.hex) | Five hand-authored Wasm routines | [zerolang-wasm.tgz](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/zerolang-wasm-0.2.0.tgz) | [Wasm](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/zerolang-wasm.wasm) |
| [Alpine](../PORTING.md) | The complete Rattle-based path tracer, acceleration structure and procedural mountain | [alpine-wasm.tgz](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/alpine-wasm-0.2.0.tgz) | [Wasm](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/alpine-wasm.wasm) |

[Compare all five workloads](https://justbecauselabs.github.io/rattle-wasm/compare.html) · [Measurements and caveats](../examples/) · [Checksums](https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/SHA256SUMS)

## Use a math package

Choose any of the first three downloads. Substitute its file name in the URL and its package name in the import. The examples use Node 22+ or a modern browser with Wasm SIMD.

```sh
npm install https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/rattle-wasm-0.2.0.tgz
```

```js
import { create } from '@justbecauselabs/rattle-wasm';
const math = await create();
const normal = math.process('unit', new Float64Array([3, 4, 0]));
console.log(normal); // Float64Array [0.6, 0.8, 0]
```

For a browser without a bundler, put the next snippet in an HTML file served over HTTP. The relative Wasm URL resolves next to the module. You can also self-host the package files side by side. Pass a Uint8Array to `create(bytes)` if you already loaded the binary.

```html
<script type="module">
  import { create } from 'https://justbecauselabs.github.io/rattle-wasm/pkg/v0.2.0/zerolang-wasm/index.js';
  const math = await create();
  const job = math.batch('mirror', 1);
  job.input.set([1, -2, 3, 0, 1, 0]);
  console.log(job.run()); // Float64Array [1, 2, 3]
</script>
```

### Input layout

| Operation | Input per record | Output per record |
| --- | --- | --- |
| unit | Float64 XYZ, nonzero with finite squared length | Float64 unit XYZ |
| mirror | Float64 XYZ followed by a unit normal XYZ | Float64 reflected XYZ |
| develop | Three finite nonnegative Float64 radiances | Three Uint8 color channels |
| samples | Uint16 throw index 0–288 and 16 Uint16 shifts | 16 Uint16 draws |
| cached | Same as samples, reusing 289 patterns | Identical draws |

Use **process** for a checked copy of the result. Use **batch** for valid data you control, with up to 16,384 records per call. Fill `job.input`, then call `job.run()` to get a view of the output. Batch views share a workspace per instance. Read or copy results before using another job. The low-level batch path trusts component ranges and normal lengths. Use separate instances for concurrent jobs. The underlying Wasm exports are available as `raw`.

For direct Wasm use, read [the interface and timing notes](../examples/) and [the Rust buffer definitions](../examples/kernels.rs). Initialize the sample table before calling `cached`. The JS loader handles this for you. The Rattle translation supports only the pinned modules and drops their proof annotations.

## Render a mountain

```sh
npm install https://github.com/justbecauselabs/rattle-wasm/releases/download/v0.2.0/alpine-wasm-0.2.0.tgz
```

```js
import { create } from '@justbecauselabs/alpine-wasm';
const renderer = await create();
const {width, height, data} = renderer.render({
  width: 160, height: 100, clock: 2, samples: 4, angle: 18,
});
// In a browser, paint these RGBA bytes with new ImageData(data, width, height).
```

The renderer accepts width 1–1,280, height 1–960, samples 1–289, an angle in degrees, booleans for mesh and flags, and a light preset of 0, 1 or 2. Each call returns owned pixels. Rendering is synchronous. Use a worker for large images or interactive controls. [The offline demo](https://justbecauselabs.github.io/rattle-wasm/) shows progressive rendering, and [the porting guide](../PORTING.md) describes the raw interface.

## Rebuild and verify

Run `./build.sh` at the repository root to create the release files in `build/release/`. The packaging step uses the Python standard library, fixed tar metadata and the same Wasm bytes as the comparison. The versioned browser modules live in `docs/pkg/`. Run `node tests/packages.mjs` to install the archives in a fresh temporary directory and exercise their exports. Check downloads with `shasum -a 256 -c SHA256SUMS` in a directory containing all release assets.
