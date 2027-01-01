# BioAnalyzer — Phase 9.11 Meeko Cold-Cache Regression Fix Report

- **Date (UTC):** `2026-12-13`
- **Backend File Modified:** `/home/arshav_/BioAnalyzer-Backend/api/docking_engine.py` (lines `754-775`)
- **Finding Addressed:** `SAST-004` (Phase 9.10 cold-cache regression)

---

## 1. Root Cause & Meeko 0.8.0 Cache Behavior Discovered
Inspection of the installed Meeko `0.8.0` CLI (`meeko/cli/mk_prepare_receptor.py:652-666`) confirmed:
```python
with open(cache_file, "r") as f:
    json_str = f.read()
templates = ResidueChemTemplates.from_json(json_str)
```
When `--cache_templates <path>` is passed:
- If `<path>` **does not exist**, `open()` raises `FileNotFoundError`, which Meeko catches to initialize `ResidueChemTemplates.create_from_defaults()` and then writes valid JSON to `<path>` (`lines 804-807`).
- If `<path>` **already exists as a 0-byte file** (as created by `tempfile.mkstemp()` in Phase 9.9), `open()` succeeds, `from_json("")` fails with `Expecting value: line 1 column 1 (char 0)`, and Meeko exits with code `1`.

---

## 2. Implementation Change
In `/home/arshav_/BioAnalyzer-Backend/api/docking_engine.py:754-775` (inside `_MEEKO_TEMPLATE_CACHE_LOCK`):
- Replaced `tempfile.mkstemp(...)` with a private `0700` temporary directory inside `MEEKO_CACHE_DIR`:
  ```python
  with tempfile.TemporaryDirectory(dir=str(cache_path.parent), prefix="init_") as init_dir:
      os.chmod(init_dir, 0o700)
      tmp_cache = Path(init_dir) / cache_path.name
      init_cmd = cmd[:-1] + [str(tmp_cache)]
      proc = subprocess.run(init_cmd, capture_output=True, text=True, timeout=120)
      if proc.returncode == 0 and tmp_cache.exists() and tmp_cache.stat().st_size > 0:
          os.chmod(tmp_cache, 0o600)
          os.replace(tmp_cache, cache_path)
  ```
- **Why this is safe:** `tmp_cache` does not exist prior to Meeko execution, is isolated inside an owner-only (`0700`) directory, is chmodded `0600` and atomically promoted via `os.replace()` only on success, and `TemporaryDirectory` cleans up `init_dir` automatically on success or failure without affecting any existing valid `cache_path`.

---

## 3. Verification & Test Results

| Test | Result | Evidence |
|---|---|---|
| **1–2. Cold-cache `3PTB.pdb` → PDBQT** | **PASS** | `prepare_receptor_pdbqt` succeeded on cold cache (`160,880`-byte PDBQT) |
| **3, 6, 7. Valid JSON + `0700` dir + `0600` file** | **PASS** | Valid JSON (`3` keys), `MEEKO_CACHE_DIR` mode `0o700`, cache file mode `0o600` |
| **4. Warm-cache second run (`3PTB.pdb`)** | **PASS** | Reused populated cache (`160,880`-byte PDBQT) |
| **5, 8. Two concurrent cold-cache runs + zero leftovers** | **PASS** | `ThreadPoolExecutor(max_workers=2)` returned `[160880, 160880]`, valid JSON, `0` `init_*`/`.tmp.json` leftovers |
| **9. Failure cleanup preserves valid cache** | **PASS** | Invalid PDB raised `ValueError` while preserving existing populated `MEEKO_TEMPLATE_CACHE_PATH` |
| **10. Zero predictable `/tmp` cache paths** | **PASS** | `grep -n 'gettempdir' api/docking_engine.py` returned `0` matches |
| **Backend `py_compile` + `validate_fastapi_cors.py` + `.env`** | **PASS** | `py_compile` exit `0`, CORS suite `10/10 PASSED`, `.env` remains `600 arshav_:arshav_` |
| **Frontend `typecheck` + `test:frontend` + `git diff --check`** | **PASS** | `tsc --noEmit` `0` errors, `18/18` suites passed, `git diff --check` exit `0` |

---

## 4. Remaining Limitations
- Full Phase 9.10 SAST/DAST workbook update is intentionally deferred until authorized (per Phase 9.11 instructions, QA workbook was not modified).
- Warm-cache invocations of `mk_prepare_receptor.py` still pass `cache_path` directly (which Meeko re-writes on exit); only first-time cold initialization is serialized by `_MEEKO_TEMPLATE_CACHE_LOCK`.
