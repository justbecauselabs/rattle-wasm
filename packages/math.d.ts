export const maxRecords: 16384;
export type Buffers<A, B> = { input: A; output: B; run(): B };
export interface Graphics {
  raw: WebAssembly.Exports;
  process(kind: 'unit' | 'mirror', data: Float64Array): Float64Array;
  process(kind: 'develop', data: Float64Array): Uint8Array;
  process(kind: 'samples' | 'cached', data: Uint16Array): Uint16Array;
  batch(
    kind: 'unit' | 'mirror',
    count: number,
  ): Buffers<Float64Array, Float64Array>;
  batch(kind: 'develop', count: number): Buffers<Float64Array, Uint8Array>;
  batch(
    kind: 'samples' | 'cached',
    count: number,
  ): Buffers<Uint16Array, Uint16Array>;
}
export function create(bytes?: BufferSource): Promise<Graphics>;
