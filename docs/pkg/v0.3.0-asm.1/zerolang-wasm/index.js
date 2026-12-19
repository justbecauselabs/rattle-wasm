// SPDX-License-Identifier: Apache-2.0
export const wasmURL = new URL('./zerolang-wasm.wasm', import.meta.url);
export const backend = 'zerolang-wasm';
async function load(bytes) {
  if (!bytes) {
    if (
      wasmURL.protocol === 'file:' &&
      typeof process !== 'undefined' &&
      process.versions?.node
    ) {
      const fs = await import('node:fs/promises');
      bytes = await fs.readFile(wasmURL);
    } else {
      const response = await fetch(wasmURL);
      if (!response.ok)
        throw Error('Wasm download failed (' + response.status + ')');
      bytes = await response.arrayBuffer();
    }
  }
  return (await WebAssembly.instantiate(bytes)).instance.exports;
}

// One module owns one fixed workspace. Batch views alias the next call.
export const maxRecords = 16384;
const layout = {
  unit: [Float64Array, 3, Float64Array, 3, 0],
  mirror: [Float64Array, 6, Float64Array, 3, 0],
  develop: [Float64Array, 3, Uint8Array, 3, 1],
  samples: [Uint16Array, 17, Uint16Array, 16, 2],
  cached: [Uint16Array, 17, Uint16Array, 16, 2],
};
function describe(kind) {
  if (!Object.hasOwn(layout, kind)) throw RangeError('Unknown operation');
  return layout[kind];
}
export async function create(bytes) {
  const raw = await load(bytes);
  const direct = backend === 'zerolang-wasm';
  function batch(kind, n) {
    const [A, width, B, size, tag] = describe(kind);
    if (!Number.isInteger(n) || n < 0 || n > maxRecords)
      throw RangeError('Expected 0 to 16384 records');
    const mem = raw.memory.buffer;
    const input = new A(mem, direct ? 0 : raw.input(tag === 2), n * width);
    const output = new B(mem, direct ? 0xc0000 : raw.output(tag), n * size);
    const call = raw[kind];
    return {
      input,
      output,
      run() {
        call(n);
        return output;
      },
    };
  }
  // Seed a private lookup table using the selected module's own unshifted sampler.
  const setup = batch('samples', 289);
  setup.input.fill(0);
  for (let i = 0; i < 289; i++) setup.input[i * 17] = i;
  new Uint16Array(
    raw.memory.buffer,
    direct ? 0x140000 : raw.table(),
    289 * 16,
  ).set(setup.run());
  function process(kind, input) {
    const [A, width] = describe(kind);
    if (!(input instanceof A) || input.length % width)
      throw TypeError(
        'Expected packed ' + A.name + ' records of width ' + width,
      );
    const job = batch(kind, input.length / width);
    if (A === Uint16Array) {
      for (let i = 0; i < input.length; i += 17)
        if (input[i] >= 289) throw RangeError('Sample index exceeds 288');
    } else if (kind === 'develop') {
      for (let i = 0; i < input.length; i++) {
        const x = input[i];
        if (!(x >= 0 && x <= Number.MAX_VALUE)) throw RangeError('Invalid component');
      }
    } else {
      for (const x of input)
        if (!Number.isFinite(x)) throw RangeError('Invalid component');
      if (kind === 'unit')
        for (let i = 0; i < input.length; i += 3) {
          const norm = input[i] ** 2 + input[i + 1] ** 2 + input[i + 2] ** 2;
          if (!(norm > 0 && Number.isFinite(norm)))
            throw RangeError('Cannot normalize this vector');
        }
    }
    job.input.set(input);
    return job.run().slice();
  }
  return { raw, batch, process };
}
