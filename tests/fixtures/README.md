# Test fixtures

Synthetic fixtures belong here. Real-data fixtures live in `../test_data` (git-ignored personal data and absent in CI). Tests that use real-data fixtures must skip when that directory or fixture is absent.

`perf/cover-1.jpg` … `cover-4.jpg` are generated art (683x1024 gradients and shapes, no real covers), made by `scripts/make-perf-covers.py` for `scripts/make-synthetic-library.mjs --real-covers` (performance tests).
