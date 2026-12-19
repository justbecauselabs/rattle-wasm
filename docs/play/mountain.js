// Render once per light setting. The animation reuses the finished pixels.
import { create } from '../pkg/v0.2.0/alpine-wasm/index.js';
const renderer = create();
onmessage = async ({ data: clock }) => {
  try {
    const m = await renderer;
    const frame = m.render({
      width: 464,
      height: 290,
      angle: 20,
      clock,
      mesh: true,
      samples: 3,
    });
    postMessage({ clock, frame }, [frame.data.buffer]);
  } catch (e) {
    postMessage({ error: e.message });
  }
};
