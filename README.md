# AutoLog AI — 3-Car Family Maintenance, ITP, RCA & Document Vault

AI-powered household car maintenance, Romanian compliance (**ITP**, **RCA**, **CASCO**, **Rovinietă**, **Stingător**, **Trusă Medicală**), and service history web app built with **Next.js 16.5**, **Supabase** (Auth, Postgres RLS & private `car-vault` Storage), **Gemini 2.5 Flash** (`@google/genai`), and **Vercel Schedules**.

## Household Accounts (`Me`, `Dad`, `Mom`)
- Every signed-in member belongs to the shared family garage (enforced in Postgres RLS via `private.is_family_member()`).
- Each member has a **`default_car_id`** so opening the app lands directly on *their* car first while allowing 1-tap switching across all 3 cars or the combined **All 3 Cars** fleet view.
- Add Dad's and Mom's emails in **Family & Alerts** inside the app UI so they can sign in on `/login`.

## Environment Variables (`.env.local` & Vercel Project Settings)
- `NEXT_PUBLIC_SUPABASE_URL` — Supabase project URL (`https://myxvjzabwfiorkrcfabp.supabase.co`)
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key (`sb_publishable_...`)
- `GEMINI_API_KEY` — Free Google AI Studio API key (`https://aistudio.google.com/apikey`)
- `GEMINI_MODEL` — Defaults to `gemini-2.5-flash`
- `SUPABASE_SECRET_KEY` — Server-only Supabase secret key (`sb_secret_...`) for the daily `08:00 Europe/Bucharest` Vercel Schedule
- `RESEND_API_KEY` — Resend API key (`https://resend.com`) for delivering 30 / 14 / 7 / 1-day expiration reminder emails
- `RESEND_FROM_EMAIL` — Sender address (e.g. `AutoLog AI <alerts@yourdomain.com>`)

## Local Development
```bash
npm install
npm run dev
```
