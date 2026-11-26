# JOBORA AI — Cross-Platform Packaging & External Integration Guide

Owner: **ZendaForge Technologies Limited**

## 1. Web & Installable PWA (Live)
- Runs directly on Next.js 15 App Router with Web App Manifest (`/app/manifest.ts`) and icons in `/public/`.
- Supported out of the box on Chrome, Edge, Android Chrome, and Safari iOS ("Add to Home Screen").

## 2. Mobile Packaging: Android & iOS (Capacitor)
Configuration file: `/capacitor.config.ts` (`appId: com.zendaforge.joboraai`).

Because JOBORA AI uses Next.js server-side API routes (`/api/*`) to keep AI keys secure:
1. Deploy the Next.js app to your production HTTPS origin (e.g., Cloud Run) and set `CAPACITOR_SERVER_URL`.
2. Initialize Capacitor native platforms locally on your build machine:
   ```bash
   npm install @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
   npx cap add android
   npx cap add ios
   npx cap sync
   ```
3. **Android (APK / Play Store AAB)**:
   ```bash
   npx cap open android
   # Build -> Generate Signed Bundle / APK in Android Studio
   ```
4. **iOS (Xcode / App Store)**:
   ```bash
   npx cap open ios
   # Configure Signing & Capabilities on macOS Xcode -> Product -> Archive
   ```

## 3. Desktop Packaging: Windows & macOS (Tauri v2)
Configuration file: `/src-tauri/tauri.conf.json`.

1. Install Tauri CLI & Rust toolchain on your build host:
   ```bash
   npm install -D @tauri-apps/cli
   npx tauri init
   ```
2. Point Tauri's production shell to your deployed HTTPS origin (or run the Next.js standalone server locally on `127.0.0.1:3000`).
3. Build signed installers:
   - **Windows**: `npx tauri build` generates `.msi` and `.exe` NSIS installers.
   - **macOS**: `npx tauri build` on macOS generates `.dmg` and `.app` bundles (configure Apple Developer Team ID for notarization).

## 4. Optional External Keys
Set these strictly in server environment variables (`.env.local` / Cloud Run secrets):
- `PAYSTACK_SECRET_KEY` — Live NGN & card billing via Paystack.
- `STRIPE_SECRET_KEY` & `STRIPE_WEBHOOK_SECRET` — Live global billing via Stripe.
- `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` — Optional secondary AI model providers.
- `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` — Optional Microsoft Outlook / Graph integration.
