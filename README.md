# BioAnalyzer

**BioAnalyzer** is a cross-platform bioinformatics analysis, 3D structural mutation, molecular docking, and AI-assisted research workstation powered by an **Expo / React Native** frontend (`expo/`) and a **FastAPI** structural biology backend.

- **Primary Application (GitHub Pages):** `https://harshav-info.github.io/Bio-analyzer-app/` (deployed from `expo/` via `.github/workflows/bioanalyzer-pages-e2e.yml`)
- **Legacy Prototype:** Root `app.py` and `requirements.txt` are temporarily retained as legacy Streamlit files and are no longer the primary deployed UI.

---

## 1. Primary Application: Expo Frontend (`expo/`)

The primary BioAnalyzer UI includes:
- Responsive desktop sidebar (`244 px`), `DashboardView` overview, and tablet/mobile layouts
- **15 Bioinformatics Tools:** GC Content, Reverse Complement, Protein Translation, Sequence Alignment, Restriction Enzymes, ORF Finder, Primer Designer, Codon Usage, Molecular Weight, FASTA Parser, 3D PDB Viewer, Mutant Viewer (OpenMM + PDBFixer), Molecular Docking (AutoDock Vina / Drag-and-Score), Motif Finder, and Phylogenetic Tree
- **HelixBot:** Context-aware scientific assistant (`src/services/helixbotApi.ts`)
- **Authentication & Persistence:** Supabase Auth (`AuthGate`) and mutation history persistence

### Local Development (Frontend)

```bash
cd expo
cp .env.example .env   # Configure EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_ANON_KEY, EXPO_PUBLIC_API_URL
npm ci
npm run web            # http://localhost:8081
```

### Production Web Build (GitHub Pages)

The production web bundle is built with Expo's web exporter using `EXPO_BASE_URL=/Bio-analyzer-app`:

```bash
cd expo
npm run build:web:gh-pages
```

**Production Backend Requirement:** Static GitHub Pages hosting serves only the compiled frontend (`expo/dist/`). Live structural mutation, molecular docking, and HelixBot features require a publicly reachable **HTTPS** FastAPI backend configured via the `EXPO_PUBLIC_API_URL` GitHub repository variable (never `localhost` or `127.0.0.1` in production).

---

## 2. Structural & Docking Backend (FastAPI in WSL)

For local development with structural mutation and docking:

```bash
conda activate bioanalyzer-rosetta
cd ~/BioAnalyzer-Backend
uvicorn api.fastapi_app:app --host 0.0.0.0 --port 8000
```

---

## 3. Validation & Testing

From `expo/`:

```bash
npm run typecheck
npm run validate:config
npm run security:scan-bundle
npm run test:frontend
```

---

## 4. Security Reminders

- Never commit `.env`, API keys, Supabase service-role keys, or provider secrets.
- Keep all AI provider keys (`GROQ_API_KEY`) strictly on the FastAPI backend.

---

## 5. Legacy Streamlit Prototype (Temporary)

`app.py` and `requirements.txt` remain temporarily at the repository root for archival reference only (`streamlit run app.py`).
