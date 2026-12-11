# BioAnalyzer

BioAnalyzer provides two application interfaces:

- **BioAnalyzer (Streamlit):** The original Streamlit application.
- **BioAnalyzer (Expo):** The newer React Native application with a FastAPI backend.

## 1. BioAnalyzer (Streamlit)

To run the original Streamlit application:

```bash
pip install -r requirements.txt
streamlit run app.py
```

## 2. BioAnalyzer (Expo)

The Expo application uses a separate frontend and backend.

### Backend (WSL)

Activate the Conda environment:

```bash
conda activate bioanalyzer-rosetta
```

Start the FastAPI server:

```bash
uvicorn api.fastapi_app:app --host 0.0.0.0 --port 8000
```

### Frontend

From the Expo project directory, run:

```bash
npm install
npm run web
```

Open the application at:

```text
http://localhost:8081
```

Keep the backend running while using the Expo application.

## 3. HelixBot (Optional)

HelixBot requires a provider API key configured securely on the backend.

For the original Streamlit application, create `.streamlit/secrets.toml`:

```toml
GROQ_API_KEY = "your-key"
```

Alternatively, set the `GROQ_API_KEY` environment variable.

**Security reminders:**
- Never commit API keys or secrets to Git.
- Never place provider API keys in frontend code.
- Keep Expo application provider credentials on the backend.
- Add local secrets files to `.gitignore`.

## 4. Important Notes

- The Streamlit and Expo applications have separate dependencies and startup commands.
- The Streamlit application uses the root `requirements.txt`.
- The Expo frontend uses `package.json`.
- The Expo backend uses its own Python environment and dependencies.
- Do not overwrite or remove the original Streamlit `app.py` when working on the Expo application.
