<div align="center">

<img src="public/icon.svg" alt="Miracol AutoLog AI" width="84" height="84" />

# Miracol AutoLog AI

**AI-powered 3-car maintenance, Romanian compliance (ITP, RCA, CASCO, Rovinietă) &amp; service history vault.**

[![Live App](https://img.shields.io/badge/Live-autolog--ai.vercel.app-09090b?style=flat-square&logo=vercel&logoColor=white)](https://autolog-ai.vercel.app)
[![Next.js](https://img.shields.io/badge/Next.js-16.5-09090b?style=flat-square&logo=nextdotjs&logoColor=white)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres_RLS-09090b?style=flat-square&logo=supabase&logoColor=34d399)](https://supabase.com)
[![Gemini](https://img.shields.io/badge/Gemini-Free_Tier_Shield-09090b?style=flat-square&logo=googlegemini&logoColor=38bdf8)](https://ai.google.dev)

</div>

<br />

## Features

| Capability | Description |
| :--- | :--- |
| **AI Receipt &amp; Policy Scanner** | Snap a photo or upload a PDF of any service invoice, RCA policy, ITP sheet, or Rovinietă — Gemini extracts VIN, license plate, dates, costs, line items &amp; full text straight into Postgres. |
| **Text-Only Zero-Bloat Vault** | Raw uploaded receipts are processed in memory and immediately discarded (`0 bytes` of document storage bloat). Car photos are auto-compressed to ~45 KB WebP avatars. |
| **3-Account Private Access** | Strictly locked to 3 separate email/password accounts (`Rareș`, `Claudiu`, `Mirela`) enforced by Postgres triggers and Row Level Security. Public registration is disabled. |
| **Expiration Alerts** | Automated daily checks (`08:00 Europe/Bucharest`) send email digests via Gmail SMTP (including 7-day single-use setup links for unactivated accounts) plus **Web Push** browser alerts. |
| **Installable PWA** | Mobile-first dark UI with a native-style bottom dock, snap-scroll car switcher, shimmer skeleton loading, animated click-outside sheets, and cross-device Home Screen install support. |
| **Strict \$0 Free-Tier Shield** | Built to run at \$0/month using Gemini Free Tier rate limits backed by a Postgres usage circuit breaker (`15` scans/day, `150` scans/month). |

## Architecture

- **Frontend:** Next.js 16.5 (App Router, Turbopack, Cache Components), Tailwind CSS, Geist Typography
- **Backend &amp; Auth:** Supabase Auth + Postgres with RLS + private `car-avatars` Storage bucket
- **AI Extraction:** Gemini (`gemini-3.5-flash-lite` primary, `gemini-3.6-flash` &amp; `gemini-3.8-flash` fallback)
- **Notifications:** Nodemailer (Gmail SMTP) + Web Push (VAPID) + Vercel Schedules
- **Security:** Write-only encrypted server secrets, `server-only` guards, CSP headers, same-origin CSRF checks

## Environment Variables

Secrets are stored exclusively as write-only encrypted environment variables on Vercel (never committed):

| Variable | Purpose |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public anon/publishable client key |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Public Web Push VAPID key |
| `GEMINI_API_KEY` | Server-only Gemini API key |
| `GEMINI_MODEL` | Primary Gemini model (`gemini-3.5-flash-lite`) |
| `SUPABASE_SECRET_KEY` | Server-only key for scheduled jobs &amp; invite activation |
| `GMAIL_USER` / `GMAIL_APP_PASSWORD` | Gmail SMTP credentials for multi-recipient alerts |
| `VAPID_PRIVATE_KEY` | Server-only Web Push signing key |

<div align="center">
  <br />
  <sub>Built by <a href="https://t0ry003.github.io/t0ry003.me/">Rareș-Cristian Olteanu</a></sub>
</div>
