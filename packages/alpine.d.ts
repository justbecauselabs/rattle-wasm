export type Scene = {
  width?: number;
  height?: number;
  angle?: number;
  clock?: 0 | 1 | 2;
  mesh?: boolean;
  flags?: boolean;
  samples?: number;
};
export interface Alpine {
  raw: WebAssembly.Exports;
  render(scene?: Scene): {
    width: number;
    height: number;
    data: Uint8ClampedArray;
  };
}
export function create(bytes?: BufferSource): Promise<Alpine>;
