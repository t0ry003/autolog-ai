<div align="center">

<img src="public/icon.svg" alt="Miracol AutoLog AI" width="84" height="84" />

# Miracol AutoLog AI

**Self-hostable AI-powered car maintenance, compliance (ITP, RCA, CASCO, Rovinietă) &amp; service history vault.**

[![Next.js](https://img.shields.io/badge/Next.js-16.5-09090b?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres_RLS-09090b?style=flat-square&logo=supabase&logoColor=34d399)](https://supabase.com)
[![Gemini](https://img.shields.io/badge/Gemini-Free_Tier_Shield-09090b?style=flat-square&logo=googlegemini&logoColor=38bdf8)](https://ai.google.dev)
[![Vercel](https://img.shields.io/badge/Deploy-Vercel-09090b?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com)

</div>

<br />

> **Privacy note:** This repository is a clean, secret-free template ready to self-host for your own household or garage. No live instance, API keys, emails, VINs, or plates are committed.

## Features

| Capability | Description |
| :--- | :--- |
| **AI Receipt &amp; Policy Scanner** | Snap a photo or upload a PDF of any service invoice, RCA policy, ITP sheet, or Rovinietă — Gemini extracts VIN, license plate, dates, costs, line items &amp; full text straight into Postgres. |
| **Text-Only Zero-Bloat Vault** | Raw uploaded receipts are processed in memory and immediately discarded (`0 bytes` of document storage bloat). Car photos are auto-compressed to ~45 KB WebP avatars. |
| **Private Multi-User Access** | Locked to separate email/password accounts via Postgres triggers and Row Level Security. Public registration is disabled by default; unactivated users get single-use invite links inside email digests. |
| **Expiration Alerts** | Automated daily checks (`08:00 Europe/Bucharest`) send email digests via Gmail SMTP (or Resend) plus **Web Push** browser alerts. |
| **Installable PWA** | Mobile-first dark UI with a native bottom dock, snap-scroll car switcher, shimmer skeleton loading, animated click-outside sheets, and cross-device Home Screen install support. |
| **Strict \$0 Free-Tier Shield** | Designed to run at \$0/month using Gemini Free Tier limits backed by a Postgres usage circuit breaker (`15` scans/day, `150` scans/month). |

## Deploy Easily with an Agentic AI

Paste this prompt into your coding agent (e.g., Antigravity, Cursor, Claude Code) after cloning this repo:

```text
Clone https://github.com/t0ry003/autolog-ai and help me deploy my own private instance on free tiers only ($0/month):
1. Create a Supabase project (Postgres + Auth + private Storage bucket "car-avatars") and set up tables: family_members, cars, compliance_items, service_records, account_invites, ai_usage_logs, and push_subscriptions with RLS enabled.
2. Add my household user accounts (email + default car) to family_members with strict Auth signup restrictions.
3. Generate VAPID keys for Web Push (`npx web-push generate-vapid-keys`).
4. Deploy to Vercel and set all environment variables from `.env.example` as encrypted server secrets (use my own Gemini Free Tier API key and Gmail App Password or Resend key). Never commit `.env.local` or secrets to git.
5. Verify `/login`, `/manifest.webmanifest`, `/favicon.ico`, and `/api/extract`.
```

## Deploy Manually

1. **Fork or clone the repo:**
   ```bash
   git clone https://github.com/t0ry003/autolog-ai.git
   cd autolog-ai
   npm install
   ```

2. **Create a free Supabase project** ([supabase.com](https://supabase.com)):
   - Enable Email + Password Auth (disable public signups if keeping private).
   - Create a private Storage bucket named `car-avatars`.
   - Create your tables (`family_members`, `cars`, `compliance_items`, `service_records`, `account_invites`, `ai_usage_logs`, `push_subscriptions`) with Row Level Security policies scoped to authenticated household members.

3. **Generate free keys:**
   - **Gemini API key (Free Tier):** [aistudio.google.com](https://aistudio.google.com) (no billing required).
   - **Web Push VAPID keys:**
     ```bash
     npx web-push generate-vapid-keys
     ```
   - **Email alerts (optional):** Gmail App Password (`smtp.gmail.com:465`) or Resend API key.

4. **Configure environment variables:**
   Copy `.env.example` to `.env.local` for local dev, or add them in **Vercel → Project Settings → Environment Variables** (mark server secrets as sensitive):

   | Variable | Scope | Purpose |
   | :--- | :--- | :--- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Public | Your Supabase project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public | Your Supabase publishable/anon key |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Public | Public Web Push VAPID key |
   | `NEXT_PUBLIC_APP_URL` | Public | Your deployed origin URL (for invite links) |
   | `GEMINI_API_KEY` | Secret | Server-only Gemini API key |
   | `GEMINI_MODEL` | Config | Primary model (e.g., `gemini-3.5-flash-lite`) |
   | `SUPABASE_SECRET_KEY` | Secret | Server-only key for scheduled jobs &amp; invite activation |
   | `GMAIL_USER` / `GMAIL_APP_PASSWORD` | Secret | Gmail SMTP credentials for multi-recipient alerts |
   | `RESEND_API_KEY` / `RESEND_FROM_EMAIL` | Secret | Optional Resend fallback |
   | `VAPID_PRIVATE_KEY` | Secret | Server-only Web Push signing key |

5. **Run locally or deploy to Vercel:**
   ```bash
   npm run dev        # local dev at http://localhost:3000
   npx vercel --prod  # or import the repo directly in Vercel
   ```

## Security Practices

- Write-only encrypted server secrets (never exposed to the client bundle)
- `server-only` import guards on every secret-using helper
- Strict CSP &amp; security headers in `next.config.ts`
- Same-origin CSRF checks on state-changing API routes

<div align="center">
  <br />
  <sub>Built by <a href="https://t0ry003.github.io/t0ry003.me/">Rareș-Cristian Olteanu</a></sub>
</div>
