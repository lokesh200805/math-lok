# MATH LOK ∞ — Personal Universe of Knowledge

A full-stack, mobile-first personal knowledge management application combining a mathematical research laboratory, rich story studio, encrypted cloud file vault, Markdown + LaTeX notebook, interactive graphing & geometry workspace, and offline-ready PWA.

## Core Capabilities

- **Dashboard:** Personalized greeting, 6 real-time statistics cards, Quick Actions, Recently Added, Continue Reading, Knowledge Activity timeline, interactive 3D Manifold Explorer (`φ-Icosahedron`, `4D Tesseract`, `(2,3) Torus`), Daily Mathematical Inspiration, and live Cloud Storage meter.
- **Prominent Top Global Search Bar (`Ctrl + K`):** Visible in the header on both desktop and mobile. Searches live across **Stories, Files, Notes, Formula Collection, Mathematics Library, and Folders** by title, category/subject, tags, or file type, with instant suggestions and persistent per-user recent search history.
- **My Stories:** Tiptap rich text editor with headings, lists, cover & inline image uploads, auto-save, version history, Reading Mode, and PDF/DOCX export.
- **My Files:** Private encrypted cloud archive supporting PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, TXT, CSV, JPG, JPEG, PNG, WEBP, and ZIP, nested folders, XHR upload progress, in-app previews (`pdfjs-dist`, `mammoth`, `read-excel-file`, `papaparse`, `jszip`), and pre-upload storage quota validation.
- **My Notes:** 7 structured templates, folders, tags, pinning, archiving, Markdown + KaTeX math preview, auto-save, and version snapshots.
- **Mathematics Library & Formula Vault:** 14 mathematical disciplines, formal theorem/proof reader, KaTeX rendering, and Formula Vault.
- **Mathematical Workspace:** Equation Editor with symbol keypad, `mathjs` Function Graph Plotter + interactive Coordinate Plane (with derivative overlay), Geometric Drawing Board, and Whiteboard with cloud PNG export.
- **Knowledge Graph, Favourites, Recently Viewed, Trash & Verified Backups:** Force-directed Knowledge Graph, unified Favourites, Trash with storage cleanup, JSON export/restore, and SHA-256 verified cloud backups.

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7, `vite-plugin-pwa` (Workbox)
- **Backend, Auth & Storage:** Supabase (PostgreSQL with Row Level Security, Supabase Auth, Private Supabase Storage buckets `vault-files` & `story-covers`)
- **Mobile & Android:** Mobile-first PWA + Capacitor Android project (`android/`)

## Cloud Storage Architecture & 100 GB Upgrade Path

MATH LOK tracks real storage usage via `public.get_storage_summary()` across active files, trashed files, verified cloud backups, and story media:

- **Current Active Plan:** Supabase **Free Plan** — **1 GB** (`1,073,741,824` bytes) actual cloud storage quota and **50 MB** per-file upload limit. MATH LOK reports and enforces this actual limit accurately without faking higher capacity.
- **Upgrading to 100 GB Target Capacity:**
  1. Upgrade your Supabase organization (`lokesh200805's Org`) to the **Supabase Pro Plan ($25/month)** in the Supabase Dashboard (includes **100 GB** Storage quota and resumable uploads up to **500 GB/file** via TUS).
  2. Update your user profile storage configuration in PostgreSQL:
     ```sql
     update public.profiles
     set storage_plan = 'pro',
         storage_quota_bytes = 107374182400
     where id = auth.uid();
     ```
  3. Alternatively, attach a 100 GB+ S3-compatible object store (such as Cloudflare R2 or AWS S3) behind signed upload/download endpoints.

## Environment Variables

Create `.env.local` from `.env.example` (never commit `.env.local` or any `service_role` secret key):

```env
VITE_SUPABASE_URL=https://fahzcydiegfppmknariq.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=<your-supabase-publishable-key>
```

For production on Vercel, configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` under **Project Settings → Environment Variables**. Never place Supabase `service_role` or secret keys in `VITE_*` variables.

## Local Installation & Development

```bash
npm install
npm run dev
```

Build and typecheck:

```bash
npm run build
npm run preview
```

## Database Migrations

Migrations live in `supabase/migrations/`:
1. `20261213074800_initial_schema.sql` — 12 RLS-protected tables, triggers, and private storage buckets.
2. `20261214070000_storage_accounting_and_search.sql` — `search_history` table, `storage_plan` profile columns, and `public.get_storage_summary()` RPC.

## GitHub & Automatic Vercel Deployment

1. Create a new repository on GitHub (e.g., `math-lok`).
2. Connect the remote and push `main`:
   ```bash
   git remote add origin https://github.com/<your-username>/math-lok.git
   git push -u origin main
   ```
3. In **Vercel Dashboard → Project `math-lok` → Settings → Git**, connect your GitHub repository (`main` branch).
   - Framework Preset: `Vite`
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Every push to `main` will automatically build and deploy to production.
4. In **Supabase Dashboard → Authentication → URL Configuration**, add your production `https://*.vercel.app` URL under **Site URL** and **Redirect URLs**.

## Mobile PWA & Android Build

- **PWA:** Open the live HTTPS deployment in Android Chrome or iOS Safari and tap **Install app / Add to Home screen**.
- **Android Native (Capacitor):**
  ```bash
  npm run cap:sync
  npx cap open android
  ```
  Build the `.apk` or `.aab` inside Android Studio (requires JDK 17+ and Android SDK).
