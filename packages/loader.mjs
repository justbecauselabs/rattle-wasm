// SPDX-License-Identifier: Apache-2.0
export const wasmURL = new URL('./__NAME__.wasm', import.meta.url);
export const backend = '__NAME__';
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
