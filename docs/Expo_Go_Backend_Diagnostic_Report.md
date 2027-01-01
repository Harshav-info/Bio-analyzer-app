# BioAnalyzer — Expo Go Backend & Mobile Connectivity Diagnostic Report

**Date:** 2026-12-15  
**Scope:** End-to-end network, portproxy, firewall, WSL, FastAPI, and Expo Go bundle diagnostics

---

## 1. Current Network Configuration

| Component | Observed Value | Status |
|---|---|---|
| Windows Hotspot IPv4 (`Wi-Fi`, `Harshav’s iPhone 6`) | `172.20.10.5 / 28` (Gateway: `172.20.10.1`) | Active |
| Wi-Fi Windows Network Profile | **`Public`** | **Mismatch with 8081 rule** |
| WSL Ubuntu IPv4 | `172.20.148.113` | Active |
| FastAPI Listening Address | `0.0.0.0:8000` (WSL PID `303`) | Healthy |
| Windows `portproxy` (TCP 8000) | `172.20.10.5:8000` → `172.20.148.113:8000` | Matches current IPs |
| Firewall Rule (TCP 8000) | `BioAnalyzer iPhone Hotspot FastAPI` (`Public`, `172.20.10.5` ← `172.20.10.1`, Allow) | Active |
| Firewall Rule (TCP 8081) | `BioAnalyzer Expo Metro LAN (8081)` (`Private` only; **no `Public` rule**) | **Blocked on Public Wi-Fi** |
| Expo Go Bundled API URL (`:8081`) | `http://172.20.10.5:8000` | Matches hotspot IP |
| Expo Web API URL (`:8082`) | `http://127.0.0.1:8000` | Working (unchanged) |

---

## 2. Layer-by-Layer Connectivity Tests

- **A. Inside WSL:**
  - `GET http://127.0.0.1:8000/api/v1/health` → **HTTP 200**
  - `GET http://172.20.148.113:8000/api/v1/health` → **HTTP 200**
- **B. Windows Host & Portproxy:**
  - `GET http://127.0.0.1:8000/api/v1/health` → **HTTP 200**
  - `GET http://172.20.148.113:8000/api/v1/health` → **HTTP 200**
  - `GET http://172.20.10.5:8000/api/v1/health` → **HTTP 200**
  - `GET http://172.20.10.5:8000/api/v1/docking/health` → **HTTP 200** (Vina 1.2.7, Meeko 0.8.0, RDKit 2026.03.1)
  - `GET http://172.20.10.5:8000/api/v1/helixbot/health` (unauthenticated) → **HTTP 401** (JWT auth enforced)
  - `Test-NetConnection 172.20.10.5 -Port 8000` → `TcpTestSucceeded: True`
- **C. Expo Go Metro (`:8081`):**
  - `GET http://172.20.10.5:8081` (`expo-platform: ios`) → `debuggerHost: 172.20.10.5:8081`, `launchAsset.url: http://172.20.10.5:8081/...`
  - Inspected compiled iOS bundle: `EXPO_PUBLIC_API_URL` is `http://172.20.10.5:8000`.
- **D. FastAPI Request Logs (`task-6125.log`):**
  - Zero incoming requests from `172.20.10.1` (the phone) were recorded by FastAPI.

---

## 3. Root Cause

1. **Primary Network Blocker (Firewall Profile Mismatch on Port 8081):** `Wi-Fi` (`Harshav’s iPhone 6`) is categorized as **`Public`**, while `BioAnalyzer Expo Metro LAN (8081)` only allows **`Private`** traffic. Consequently, the phone cannot reach Metro on `172.20.10.5:8081` to load the current Expo Go bundle (which contains `http://172.20.10.5:8000`), or falls back to a stale cached bundle.
2. **Secondary Check for Port 8000:** `BioAnalyzer iPhone Hotspot FastAPI` (`Public`, TCP 8000) restricts `RemoteAddr` strictly to `172.20.10.1`. If the phone is connected as a second client on the hotspot (e.g., `172.20.10.2`–`172.20.10.14` in `172.20.10.0/28`), or if iOS hotspot assigns a different client IP, TCP 8000 from that client IP is also blocked unless scoped to `172.20.10.0/28`.

No stale portproxy, wrong `EXPO_PUBLIC_API_URL`, or FastAPI binding issue was found (`172.20.10.5:8000 -> 172.20.148.113:8000` and `0.0.0.0:8000` are already valid and healthy).

---

## 4. Recommended Minimal Fix (Requires Administrator PowerShell)

Run in an **Administrator PowerShell** window to allow scoped inbound access from the `172.20.10.0/28` hotspot subnet on `Public` profile without disabling Windows Firewall:

```powershell
New-NetFirewallRule -DisplayName 'BioAnalyzer iPhone Hotspot Metro' -Direction Inbound -Protocol TCP -LocalPort 8081 -LocalAddress 172.20.10.5 -RemoteAddress 172.20.10.0/28 -Profile Public -Action Allow
```

*(Optional, if testing from a second phone on the same iPhone hotspot rather than the hotspot host iPhone itself, widen `BioAnalyzer iPhone Hotspot FastAPI` `RemoteAddress` from `172.20.10.1` to `172.20.10.0/28`.)*

---

## 5. Verification Status

- **Verified:** WSL FastAPI (`127.0.0.1:8000` & `172.20.148.113:8000`), Windows `portproxy` (`172.20.10.5:8000`), `/api/v1/health` (HTTP 200), `/api/v1/docking/health` (HTTP 200), `/api/v1/helixbot/health` auth (HTTP 401), and Expo Go iOS bundle (`http://172.20.10.5:8000`).
- **Unverified (Phone-Level):** Direct phone-to-laptop connectivity (`exp://172.20.10.5:8081` and `http://172.20.10.5:8000/api/v1/health` from the iPhone) cannot be executed from this environment and remains unverified until the `Public` port `8081` firewall rule is added and Expo Go is reloaded on the phone.
