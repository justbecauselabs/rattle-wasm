"""Small, pinned Wasm assembly pass for two v0.2 math entry points.

Keep each port's original module, pointers, ABI and non-target functions.
Only substitute named loops in a checked release. Emit the exact WAT too.
"""

from pathlib import Path
import re
import subprocess
import sys

OUT = Path("build")
PORTS = ["zero", "rust", "translated"]
KINDS = ["unit", "mirror", "develop", "samples", "cached"]


def advance(step, width, consumed):
    return f"""
    local.get $src i32.const {step} i32.add local.set $src
    local.get $dst i32.const {width} i32.add local.set $dst
    local.get $n i32.const {consumed} i32.sub local.set $n"""


def sampling():
    # The last 16-bit lane starts 32 bytes into a 34-byte record.
    def one():
        start = """
      local.get $src i32.load16_u local.tee $throw
      i32.const 289 i32.ge_u if unreachable end"""
        # floor(x / 17) == (x * 241) >> 12 for x in 0..288.
        # 241*17=4097. Even the largest possible fractional residue,
        # 16/17 + 288/(17*4096), is below 1. No float rounding.
        start += """
      local.get $throw i32.const 241 i32.mul i32.const 12 i32.shr_u local.tee $row
      i16x8.splat local.set $slope
      local.get $throw i16x8.splat local.set $column
      local.get $row i32.const 227 i32.mul i16x8.splat local.set $add"""
        for lane in [0, 8]:
            start += "\n      local.get $dst"
            # throw + (k - 17)*row == column + k*row, from 0 to 256.
            # 241*value fits u16. 17*3859 = 65536 + 67, so we can
            # multiply the numerator in parallel with its quotient.
            # Final addition intentionally wraps modulo 65536.
            ks = " ".join(str(k - 17) for k in range(lane, lane + 8))
            start += f"""
      local.get $slope v128.const i16x8 {ks} i16x8.mul
      local.get $column i16x8.add local.tee $v
      i32.const 3859 i16x8.splat i16x8.mul
      local.get $v i32.const 241 i16x8.splat i16x8.mul i32.const 12 i16x8.shr_u
      i32.const 67 i16x8.splat i16x8.mul i16x8.sub
      local.get $add i16x8.add"""
            start += f"""
      local.get $src v128.load offset={2 + lane * 2} align=2 i16x8.add
      v128.store offset={lane * 2}"""
        return start

    # Keep the measured v0.2.0 comparison loop, including its entry guard.
    return f"""
  local.get $n i32.const 1 i32.ge_u if
    loop
      {one()}
      {advance(34, 32, 1)}
      local.get $n i32.const 1 i32.ge_u br_if 0
    end
  end"""


def develop():
    # Four pairs of RGB channels per trip. Keep f64, original evaluation
    # order and exact truncation. Each positive result fits a byte.
    def two(i):
        return f"""
      local.get $src v128.load offset={i * 8} align=8 local.tee $v
      local.get $v v128.const f64x2 0.03125 0.03125 f64x2.add f64x2.div
      v128.const f64x2 255 255 f64x2.mul v128.const f64x2 0.5 0.5 f64x2.add
      i32x4.trunc_sat_f64x2_s_zero"""

    def four(i):
        return (
            two(i)
            + two(i + 2)
            + "\n      i8x16.shuffle 0 4 16 20 0 4 16 20 0 4 16 20 0 4 16 20"
        )

    return f"""
  local.get $n i32.const 3 i32.mul local.tee $n
  i32.const 8 i32.ge_u if
    loop
      local.get $dst {four(0)} {four(4)}
      i8x16.shuffle 0 1 2 3 16 17 18 19 0 1 2 3 16 17 18 19
      v128.store64_lane align=1 0
      {advance(64, 8, 8)}
      local.get $n i32.const 8 i32.ge_u br_if 0
    end
  end
  local.get $n if
    loop
      local.get $dst local.get $src f64.load local.tee $d local.get $d
      f64.const 0.03125 f64.add f64.div f64.const 255 f64.mul f64.const 0.5 f64.add
      i32.trunc_sat_f64_s i32.store8
      {advance(8, 1, 1)}
      local.get $n br_if 0
    end
  end"""


def rewrite(wat, name, kinds):
    ids = {k: int(i) for k, i in re.findall(r'\(export "(\w+)" \(func (\d+)\)\)', wat)}
    assert set(KINDS).issubset(ids)
    for key in kinds:
        old = re.search(
            r"^  \(func \(;"
            + str(ids[key])
            + r";\) \(type (\d+)\) \(param i32\).*?(?=^  \()",
            wat,
            re.M | re.S,
        )
        if not old:
            raise ValueError("Unexpected release function layout for " + key)
        sample = key == "samples"
        if name == "zero":
            init = "i32.const 786432 local.set $dst"
        else:
            init = f"""i32.const {int(sample)} call {ids["input"]} local.set $src
    i32.const {2 if sample else 1} call {ids["output"]} local.set $dst"""
        code = sampling() if sample else develop()
        locals_ = ""
        for ty, labels in [
            ("i32", "src dst row throw"),
            ("f64", "d"),
            ("v128", "slope column add v"),
        ]:
            locals_ += "\n    " + " ".join(
                f"(local ${v} {ty})"
                for v in labels.split()
                if re.search(r"\$" + v + r"\b", init + code)
            )
        replacement = f"""  (func (type {old[1]}) (param $n i32){locals_}
    local.get $n i32.const 16384 i32.gt_u if unreachable end
    local.get $n i32.eqz if return end
    {init}
    {code})
"""
        wat = wat[: old.start()] + replacement + wat[old.end() :]
    return wat


if __name__ == "__main__":
    source = Path(sys.argv[1])
    OUT.mkdir(exist_ok=True)
    for name in PORTS:
        src = source / (name + ".wasm")
        wat = subprocess.check_output(["wasm2wat", src], text=True)
        path = OUT / (name + ".wat")
        selected = ["samples", "develop"]
        path.write_text(rewrite(wat, name, selected))
        encoding = ["--no-canonicalize-leb128s"] if name == "zero" else []
        subprocess.run(
            ["wat2wasm", *encoding, path, "-o", path.with_suffix(".wasm")], check=True
        )
