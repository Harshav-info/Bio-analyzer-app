# BioAnalyzer — Expo SDK 58

This project contains the supplied BioAnalyzer React Native application adapted for Expo SDK 58.

## SDK 58 baseline

- Expo SDK: `~58.0.0`
- React Native: `0.88.0`
- React: `19.3.0`
- `expo-document-picker`: `~58.0.5`
- `expo-file-system`: `~58.0.16`
- `react-native-webview`: `14.0.1`

## Run

Use Node.js 22.13+ (or a supported newer Node.js version).

```bash
npm install
npx expo install --fix
npx expo-doctor
npx expo start
```

Install the matching Expo Go release on your phone and scan the QR code. Expo Go must support SDK 58.

## Files

- `App.tsx` — complete BioAnalyzer application.
- `app.json` — Expo app configuration.
- `package.json` — SDK 58 dependencies and scripts.
- `tsconfig.json` — TypeScript configuration.

## File handling changes

The document picker keeps `copyToCacheDirectory: true`. The reader now uses the SDK 58 `File` API (`new File(uri).text()`) rather than relying on `fetch(file://...)`.

## PDB / 3D viewer

The supplied app already renders PDB structures using 3Dmol.js inside `react-native-webview`. The WebView package is supported in Expo Go and remains in place.

## AI assistant security

Direct client-side AI API calls and public AI API keys are disabled in the frontend. **Any `EXPO_PUBLIC_*` variable is embedded in the app bundle and can be extracted.** HelixBot will remain temporarily unavailable until connected to a secure server-side backend endpoint.

For local development, copy `.env.example` to `.env` and configure the public Supabase values and `EXPO_PUBLIC_API_URL`, then restart Expo.

## Structural Mutation Backend (`EXPO_PUBLIC_API_URL`)

The Mutant Viewer sends authenticated requests (`Authorization: Bearer <supabase_access_token>`) to the FastAPI backend (`POST /api/v1/structures/mutate`). Set `EXPO_PUBLIC_API_URL` in `.env`:

- **Windows web browser**: `http://127.0.0.1:8000`
- **Android emulator**: `http://10.0.2.2:8000` (`localhost` inside an Android emulator refers to the emulator itself, not the Windows host)
- **Physical Android / iOS device**: `http://<your-host-lan-ip>:8000`

## Important

The uploaded source was a single React Native screen file, not a complete Expo project. This package supplies the Expo project configuration around it. I have not run a device build in this environment; after installing, run `npx expo-doctor` and test document picking, WebView rendering, and exports on the target devices.
