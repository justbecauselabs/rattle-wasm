export async function create(bytes) {
  const raw = await load(bytes);
  function render({
    width = 160,
    height = 100,
    angle = 29,
    clock = 1,
    mesh = true,
    flags = true,
    samples = 1,
  } = {}) {
    if (
      !Number.isInteger(width) ||
      width < 1 ||
      width > 1280 ||
      !Number.isInteger(height) ||
      height < 1 ||
      height > 960
    )
      throw RangeError('Image size outside 1–1280 by 1–960');
    if (!Number.isInteger(samples) || samples < 1 || samples > 289)
      throw RangeError('Expected 1–289 samples');
    if (!Number.isFinite(angle) || ![0, 1, 2].includes(clock))
      throw RangeError('Invalid camera or light');
    alpineScene(raw, { width, height, angle, clock, mesh, flags });
    if (!raw.prepare(1) || !raw.trace(0, width * height, 0, samples))
      throw Error('Render failed');
    return {
      width,
      height,
      data: new Uint8ClampedArray(
        raw.memory.buffer,
        raw.pixels(),
        width * height * 4,
      ).slice(),
    };
  }
  return { raw, render };
}
