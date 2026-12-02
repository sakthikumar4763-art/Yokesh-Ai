# YOKESH AI

Mobile-first AI chat app, packaged as an Android APK with Capacitor.

## Structure
- `www/` – the app (index.html, style.css, app.js, manifest.json, sw.js, icon.svg)
- `capacitor.config.json` – Capacitor config (`webDir` = `www`)
- `.github/workflows/build-apk.yml` – builds the APK in the cloud

## Build the APK (no computer needed)
See `BUILD_APK_ANDROID.txt`.

## Features
- Dark mobile UI, chat history in local storage
- Offline mode: simple rule-based helper and calculator
- Online mode: Gemini API (add your key in Settings)
- Speech input where the device supports it

## Notes
- The API key is stored on the device and can be extracted by someone with access to it. Never commit a key to GitHub.
- Offline mode is not a neural language model.
- Speech recognition often isn't available inside the Android WebView; use your keyboard's mic button instead.
- The workflow produces a **debug** APK for personal use. A Play Store release needs a signed release build.
