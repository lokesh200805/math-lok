# MATH LOK ∞ — Personal Universe of Knowledge

A full-stack, mobile-first personal knowledge management application combining a mathematical research laboratory, rich story studio, private multi-cloud file archive, Markdown + LaTeX notebook, interactive graphing & geometry workspace, and offline-ready PWA.

## Core Capabilities

- **Dashboard:** Personalized greeting, real-time statistics cards, Quick Actions, Recently Added, Continue Reading, Knowledge Activity timeline, interactive 3D Manifold Explorer (`φ-Icosahedron`, `4D Tesseract`, `(2,3) Torus`), Daily Mathematical Inspiration, and the unified **Multi-Cloud Storage Dashboard** (total available/used/remaining capacity, Cloudflare R2 + Backblaze B2 individual meters, usage %, file counts, and storage breakdown by file type).
- **Prominent Top Global Search Bar (`Ctrl + K`):** Visible in the top header on both desktop and mobile. Searches live across **Stories, Files, Notes, Folders, Mathematics Library, and Formulas** by title, category/subject, tags, or file type, with instant suggestions and persistent per-user search history.
- **My Stories:** Tiptap rich text editor with headings, lists, cover & inline image uploads, auto-save, version history, Reading Mode, and PDF/DOCX export.
- **My Files:** Private multi-cloud archive supporting PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, TXT, CSV, JPG, JPEG, PNG, WEBP, and ZIP, nested folders, live XHR progress, server-authorized previews (`pdfjs-dist`, `mammoth`, `read-excel-file`, `papaparse`, `jszip`), signed downloads, move/rename/copy, and Trash recovery.
- **My Notes:** 7 structured templates, folders, tags, pinning, archiving, Markdown + KaTeX math preview, auto-save, and version snapshots.
- **Mathematics Library & Formula Vault:** 14 mathematical disciplines, formal theorem/proof reader, KaTeX rendering, and Formula Vault.
- **Mathematical Workspace:** Equation Editor with symbol keypad, `mathjs` Function Graph Plotter + interactive Coordinate Plane (with derivative overlay), Geometric Drawing Board, and Whiteboard with cloud PNG export.
- **Knowledge Graph, Favourites, Recently Viewed, Trash & Verified Backups:** Force-directed Knowledge Graph, unified Favourites, Trash with multi-cloud object purge, JSON export/restore, and SHA-256 verified cloud backups.

## Technology Stack & Architecture

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7, `vite-plugin-pwa` (Workbox)
- **Server API Layer:** Node.js 26 Vercel Function ([api/storage.ts](file:///api/storage.ts) + [server/storageHandler.ts](file:///server/storageHandler.ts)) with `@aws-sdk/client-s3` & `@aws-sdk/s3-request-presigner`, bridged identically into Vite `dev` & `preview` middleware
- **Authentication & Database:** Supabase Auth + PostgreSQL with Row Level Security (user metadata, folders, file locations, search history, versions)
- **Cloud Object Storage:**
  1. **Cloudflare R2** (Primary — up to **10 GB** free) via S3-compatible API
  2. **Backblaze B2** (Secondary & automatic overflow — first **10 GB** free) via S3-compatible API
  3. **Supabase Storage** fallback (when external providers are unconfigured; **1 GB** free plan)
- **Hosting & Mobile:** GitHub + Vercel Fluid Compute, PWA installable on mobile/desktop, and Capacitor Android project (`android/`)

## Automatic Multi-Cloud Storage Routing (~20 GB Combined Free Storage)

When both Cloudflare R2 (10 GB free) and Backblaze B2 (10 GB free) are configured and verified:
1. New files upload to **Cloudflare R2** first (`<= 4 MB` streamed server-side through `/api/storage`; `> 4 MB` uploaded directly via server-signed S3 Presigned PUT URL + `HeadObject` verification to stay clear of Vercel's 4.5 MB body limit).
2. Once R2 reaches its configured limit, MATH LOK automatically routes new uploads and copies to **Backblaze B2** overflow without deleting or overwriting any existing file.
3. Once both R2 and B2 are full, uploads pause cleanly with a **507 Storage Full** warning until you empty Trash or free up space.
4. Combined capacity displayed in the UI is calculated strictly from **successfully connected & verified providers** (`R2 + B2 = 20 GB` only when both verify cleanly via `HeadBucket` + `ListObjectsV2`).

---

## Step-by-Step Cloud Storage Credential Setup Guide

**Security Rule:** Never prefix R2 or B2 secrets with `VITE_`, and never commit `.env.local` or secrets to GitHub. Keep all object-storage secrets strictly on the server side.

### 1. Cloudflare R2 (Primary — Up to 10 GB Free)
1. Sign in to the **Cloudflare Dashboard** → **R2 Object Storage**.
2. Copy your **Account ID** (right-hand panel of R2 Overview) → `R2_ACCOUNT_ID`.
3. Click **Create bucket** → create a **private** bucket (e.g. `math-lok-primary`) → `R2_BUCKET_NAME`.
4. *(Recommended for files > 4 MB)* Under **Bucket → Settings → CORS Policy**, allow `PUT`, `GET`, `HEAD` from your local & Vercel app origins so browser direct uploads and direct PDF previews succeed:
   ```json
   [
     {
       "AllowedOrigins": ["http://localhost:5173", "http://127.0.0.1:4173", "https://your-app.vercel.app"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["*"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```
   *(Files up to 4 MB and inline previews via `/api/storage?action=stream` work even without CORS configured.)*
5. Go to **R2 → Manage R2 API Tokens → Create API token** with **Object Read & Write** permissions scoped to your bucket → save:
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`

### 2. Backblaze B2 (Secondary Overflow — First 10 GB Free)
1. Sign in to **Backblaze B2 Cloud Storage** → **Buckets → Create a Bucket** (`Private` encryption/files, e.g. `math-lok-overflow`) → `B2_BUCKET_NAME`.
2. Copy the bucket's **Endpoint** shown on the bucket card (e.g. `s3.us-west-004.backblazeb2.com`) → `B2_ENDPOINT`.
3. Go to **Account → App Keys → Add a New Application Key**, restrict it to your B2 bucket with **Read and Write** access → save:
   - `keyID` → `B2_ACCESS_KEY_ID`
   - `applicationKey` → `B2_SECRET_ACCESS_KEY`
4. *(Recommended for files > 4 MB)* Under **Bucket Settings → CORS Rules**, allow S3 API `s3_put`, `s3_get`, `s3_head` from your app origins.

### 3. Add Environment Variables

Copy `.env.example` to `.env.local` for local development (NEVER commit `.env.local`):

```env
# Public Supabase Client Config
VITE_SUPABASE_URL=https://fahzcydiegfppmknariq.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<your-supabase-publishable-key>

# Cloudflare R2 (Server-Side Only)
R2_ACCOUNT_ID=<your-cloudflare-account-id>
R2_ACCESS_KEY_ID=<your-r2-access-key-id>
R2_SECRET_ACCESS_KEY=<your-r2-secret-access-key>
R2_BUCKET_NAME=<your-r2-bucket-name>

# Backblaze B2 (Server-Side Only)
B2_ENDPOINT=s3.<your-b2-region>.backblazeb2.com
B2_ACCESS_KEY_ID=<your-b2-key-id>
B2_SECRET_ACCESS_KEY=<your-b2-application-key>
B2_BUCKET_NAME=<your-b2-bucket-name>
```

For production on Vercel, add those exact same variables in **Vercel Dashboard → Project `math-lok` → Settings → Environment Variables** (across `Production`, `Preview`, and `Development`) and redeploy.

---

## Local Installation & Development

```bash
npm install
npm run dev
```

Build and preview with integrated `/api/storage` Node middleware:

```bash
npm run build
npm run preview
```

## Database Migrations

Migrations live in `supabase/migrations/`:
1. `20261213074800_initial_schema.sql` — 12 RLS-protected tables, triggers, and private Supabase buckets.
2. `20261214070000_storage_accounting_and_search.sql` — `search_history` table, `storage_plan` profile columns, and initial `get_storage_summary()`.
3. `20261214120000_multi_cloud_r2_b2.sql` — `storage_provider`, `storage_bucket`, `object_etag` columns on `files`/`stories`/`backups` + multi-cloud `get_storage_summary()` file-type breakdown RPC.

## GitHub & Automatic Vercel Deployment

1. Create a GitHub repository (e.g., `math-lok`).
2. Add remote and push `main`:
   ```bash
   git remote add origin https://github.com/<your-username>/math-lok.git
   git push -u origin main
   ```
3. In **Vercel Dashboard → Project `math-lok` → Settings → Git**, connect your GitHub repository (`main` branch).
   - Framework Preset: `Vite`
   - Build Command: `npm run build`
   - Output Directory: `dist`
4. Add your `R2_*`, `B2_*`, and `VITE_SUPABASE_*` variables under **Vercel → Settings → Environment Variables**.
5. In **Supabase Dashboard → Authentication → URL Configuration**, add your production `https://*.vercel.app` URL under **Site URL** and **Redirect URLs**.

## Mobile PWA & Android Build

- **PWA:** Open the live HTTPS URL in Chrome (Android) or Safari (iOS) and tap **Install app / Add to Home screen**.
- **Android Native (Capacitor):**
  ```bash
  npm run cap:sync
  npx cap open android
  ```
  Build the signed `.apk` or `.aab` inside Android Studio. Note: configure `VITE_API_BASE_URL` to your deployed Vercel HTTPS URL before building an offline-wrapped APK so Capacitor can reach `/api/storage`.
