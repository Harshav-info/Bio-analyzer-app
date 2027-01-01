# BioAnalyzer — iPhone Personal Hotspot Startup & Diagnostic Guide

Use [bioanalyzer-hotspot.ps1](./bioanalyzer-hotspot.ps1) to diagnose or start the local BioAnalyzer development stack (WSL FastAPI + Expo Go LAN + Expo Web) when your laptop is connected to your iPhone Personal Hotspot.

---

## 1. Connect iPhone Personal Hotspot
1. On your iPhone, turn on **Personal Hotspot** (`Allow Others to Join`).
2. Connect your Windows laptop's **Wi-Fi** to your iPhone hotspot (typically assigns `172.20.10.x` on Windows).

---

## 2. Run the Script

From `expo/`:

### Read-Only Health Check (Default)
```powershell
.\scripts\bioanalyzer-hotspot.ps1 -CheckOnly
```
Inspects Wi-Fi IPv4, WSL IPv4, `iphlpsvc`, `netsh interface portproxy`, firewall rules, listening ports (`8000`, `8081`, `8082`), CORS preflight, and HTTP health endpoints without modifying anything.

### Start & Repair Mode
```powershell
.\scripts\bioanalyzer-hotspot.ps1 -Start
```
- Starts any missing service without duplicating already-running processes:
  - **WSL FastAPI** (`0.0.0.0:8000`, Conda env `bioanalyzer-rosetta`, `api.fastapi_app:app`)
  - **Expo Go Metro (LAN)** (`--go --lan --port 8081`, `EXPO_PUBLIC_API_URL=http://<HOTSPOT_IP>:8000`)
  - **Expo Web** (`--web --port 8082`, `EXPO_PUBLIC_API_URL=http://<HOTSPOT_IP>:8000`)
- Loads `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` into the Expo child process memory from `%USERPROFILE%\Desktop\BioAnalyzer-Expo-SDK58\.env` without printing or modifying `.env`.

---

## 3. When Administrator PowerShell Is Needed
Run PowerShell **as Administrator** when `-CheckOnly` reports **`ACTION REQUIRED`** for:
- **Stale or missing `portproxy` rule** (for example, after a Windows reboot or WSL IP change).
- **`iphlpsvc` (IP Helper) not bound** to `<HOTSPOT_IP>:8000`.
- **Adding a scoped firewall rule** (never disable Windows Firewall or add unrestricted `Public` rules).

In an elevated PowerShell:
```powershell
.\scripts\bioanalyzer-hotspot.ps1 -Start
```
The script will automatically replace any stale port `8000` `portproxy` rule with `<CURRENT_HOTSPOT_IP>:8000 -> <CURRENT_WSL_IP>:8000` and restart `iphlpsvc`.

---

## 4. Interpreting the Health Report
- **`PASS`**: Check succeeded and endpoint/service is healthy.
- **`FAIL`**: Service is down or unreachable (e.g., FastAPI/Expo not running or connection refused).
- **`ACTION REQUIRED`**: System configuration needs attention (e.g., stale `portproxy`, `iphlpsvc` needs restart in Admin PowerShell, or `8081` firewall rule needed on `Public` profile).

---

## 5. Opening the App
- **Laptop (Expo Web):** Open `http://localhost:8082` in your browser.
- **iPhone (Expo Go):** Open **Expo Go** on your iPhone, scan the QR code shown in the Metro `8081` terminal window, or tap **Enter URL manually** and enter:
  ```text
  exp://<CURRENT_HOTSPOT_IP>:8081
  ```
  *(Currently `exp://172.20.10.5:8081`.)*

---

## 6. Common Fixes If Hotspot IP or WSL IP Changes
1. Run `.\scripts\bioanalyzer-hotspot.ps1 -CheckOnly` to see the new Wi-Fi IPv4 and WSL IPv4.
2. Run `.\scripts\bioanalyzer-hotspot.ps1 -Start` in an **Administrator PowerShell** to update `portproxy` (`<NEW_HOTSPOT_IP>:8000 -> <NEW_WSL_IP>:8000`) and restart `iphlpsvc`.
3. If your hotspot IP changed while Expo was already running, close the `8081`/`8082` Expo terminal windows and re-run `.\scripts\bioanalyzer-hotspot.ps1 -Start` so Expo bundles receive the updated `EXPO_PUBLIC_API_URL`.
