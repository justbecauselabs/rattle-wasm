"""Apply a narrow, fail-closed patch to the pinned Alpine tracer build tree."""

from pathlib import Path
import sys

base = Path(sys.argv[1])
out = Path("build/alpine")
out.mkdir(exist_ok=True, parents=True)
for f in base.glob("*.rs"):
    (out / f.name).write_bytes(f.read_bytes())
accel = (out / "accel.rs").read_text()
a = accel.index("    fn covers(")
b = accel.index("\n}\nstruct Node", a)
assert "near = near.max(a.min(b));" in accel[a:b]
# We use comparison and select instead of wasm f64.min/max with NaN fixups.
# Non-finite reciprocal means an axis-parallel ray. Keep the reference test
# in that case, including rays lying exactly on a slab boundary.
slabs = """
    #[inline(always)]
    fn covers(&self, org: &[f64; 3], inv: &[f64; 3], last: f64) -> bool {
        let mut near = 0.0;
        let mut far = if last > 0.0 { last } else { 0.0 };
        for j in 0..3 {
            let d = inv[j];
            if d.is_infinite() {
                if org[j] < self.lo[j] || org[j] > self.hi[j] { return false; }
                continue;
            }
            let a = (self.lo[j] - org[j]) * d;
            let b = (self.hi[j] - org[j]) * d;
            let enter = if d < 0.0 { b } else { a };
            let exit = if d < 0.0 { a } else { b };
            if enter > near { near = enter; }
            if exit < far { far = exit; }
            if near > far { return false; }
        }
        true
    }"""
# Primary and bounce rays still select the nearest surface with the same
# tie break. A shadow query only needs one blocker. Use a const generic to
# let LLVM specialize both loops without a branch per hit.
accel = accel[:a] + slabs + accel[b:]
accel = accel.replace(
    "pub(crate) fn first(&self, scene: &Scene, r: Ray)",
    "pub(crate) fn first<const ANY:bool>(&self, scene: &Scene, r: Ray)",
)
accel = accel.replace(
    "out = Some((item, hit));",
    "if ANY { return Some((item, hit)); }\n                        out = Some((item, hit));",
)
(out / "accel.rs").write_text(accel)
light = (out / "light.rs").read_text()
light = light.replace(
    "index.first(self.scene, ray)", "index.first::<false>(self.scene, ray)"
)
a = light.index("        let None = self.first_hit(ray)")
b = light.index("\n    }", a)
sun = """        let weight = ray.toward.dot(hit.normal).max(0.0);
        if weight == 0.0 { return ZERO; }
        if let Some(index) = self.index {
            if index.first::<true>(self.scene, ray).is_some() { return ZERO; }
        } else if self.first_hit(ray).is_some() {
            return ZERO;
        }
        color(self.scene.sun.color) * weight"""
(out / "light.rs").write_text(light[:a] + sun + light[b:])
