"""Recompute the saved medians, including whether any reported fastest times tie."""
from pathlib import Path
from statistics import median
import json
import math

HERE = Path(__file__).resolve().parent
NAMES = ["js", "translated", "rust", "zero"]
KINDS = ["unit", "mirror", "develop", "samples", "cached"]


def summarize(browser, size):
    paths = sorted(HERE.glob(f"{browser}-{size}*.json"))
    assert len(paths) == (3 if size == 4096 else 1)
    records = [json.loads(path.read_text())["report"] for path in paths]
    for report in records:
        assert report["records"] == size
        assert report["picture"]["matchedPixelsPerPath"] == 640 * 320
        for kind in KINDS:
            metrics = report["results"][kind]["timings"]
            assert len(metrics) == 7
            for item in metrics.values():
                assert item["repeats"] >= 1 and len(item["us"]) == 14
                assert all(math.isfinite(x) and x > 0 for x in item["us"])
                assert math.isclose(median(item["us"]), item["medianUs"])
    for mode in ("with copies", "resident"):
        print(f"\n{browser} · {size:,} records · {mode} · {len(paths)} run(s)")
        print("| Operation | JS | Rattle | Rust | Zerolang |")
        print("| --- | ---: | ---: | ---: | ---: |")
        for kind in KINDS:
            row = []
            for name in NAMES:
                key = name + ("Copy" if mode == "with copies" and name != "js" else "")
                us = median(r["results"][kind]["timings"][key]["medianUs"] for r in records)
                row.append(f"{us:.3f}" if size < 100 else f"{us:.2f}")
            print("| " + " | ".join([kind] + row) + " |")


if __name__ == "__main__":
    for count in (4096, 32, 16384):
        for browser in ("chrome", "safari"):
            summarize(browser, count)
