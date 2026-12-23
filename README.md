# Miracol AutoLog AI — 3-Car Family Maintenance, ITP, RCA & Service Vault

AI-powered household car maintenance, Romanian compliance (**ITP**, **RCA**, **CASCO**, **Rovinietă**, **Stingător**, **Trusă Medicală**), and service history web app built with **Next.js 16.5**, **Supabase** (Auth, Postgres RLS & lightweight `car-avatars` Storage), **Gemini 3.5 Flash** (`@google/genai`), and **Vercel Schedules**.

## Storage-Light Design
- **Text-Only Document Extraction:** Uploaded service invoices, RCA policies, and ITP sheets are downscaled in memory, analyzed by Gemini (`extracted_text` + structured dates/VIN/plate/line-items saved in Postgres), and immediately discarded — **0 bytes of document storage bloat**.
- **Compressed Car Avatars:** Each of the 3 cars supports a custom photo avatar auto-compressed to ~45 KB WebP (`car-avatars` private bucket), keeping total cloud storage under `0.2 MB`.

## Environment Variables (Server Secrets Never Committed)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `GEMINI_API_KEY` (server-only secret)
- `GEMINI_MODEL` (`gemini-3.5-flash-lite`)
- `SUPABASE_SECRET_KEY` (server-only secret for daily `08:00 Europe/Bucharest` Vercel Schedule)
- `RESEND_API_KEY` (server-only secret for expiration reminder emails)
- `RESEND_FROM_EMAIL`
