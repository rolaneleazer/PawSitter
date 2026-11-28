# Deploying PawShield on Vercel (Free Tier) + Supabase (Free Tier)

This project is pre-configured for **Vercel Hobby (Free Tier)** and **Supabase Free Tier**, including automatic schema creation, enum bootstrapping, and seed data initialization on first connection.

---

## 1. Push Latest Changes to GitHub

Vercel reads dependencies and build configuration directly from your GitHub repository (`main` branch). Before importing (or after editing in AI Studio), commit and push your latest files—especially `package.json`, `vercel.json`, `api/index.js`, and `src/`.

Because `@supabase/supabase-js` is included in `package.json`, Vercel will recognize Supabase during repository import.

---

## 2. Connect Supabase via Vercel Marketplace

### Option A: Fresh GitHub Import on Vercel
1. Go to **Vercel → Add New → Project** and select your GitHub repository.
2. Under **Optional Integrations**, locate **Supabase** (alongside Stripe) and click **Add**.
3. Follow the Marketplace prompt to create a new **Free Tier Supabase** database (or link an existing one).
4. Vercel will automatically inject `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `SUPABASE_URL`, and Supabase API keys into your project environment variables.
5. Click **Deploy**.

### Option B: Existing Vercel Project (e.g., already on the Import screen)
1. Click **Deploy** to finish creating the Vercel project.
2. Open your project in the Vercel Dashboard and go to the **Storage** tab (or **Settings → Integrations → Browse Marketplace**).
3. Select **Supabase → Create / Connect Database (Free Plan)** and link it to **Production** and **Preview** environments.
4. Go to **Deployments → Redeploy** so the serverless API picks up the injected `POSTGRES_URL`.

> **Manual Connection Tip:** If you paste a Supabase URI manually into `DATABASE_URL` instead of using the Marketplace integration, always use the **Transaction Pooler** URI (port `6543`, host `*.pooler.supabase.com`) or **Session Pooler** URI (`*.pooler.supabase.com:5432`). Do **not** use the direct `db.*.supabase.co` host on Vercel Serverless Functions because it is IPv6-only.

---

## 3. Add Required Environment Variables on Vercel

In **Vercel Project → Settings → Environment Variables**, configure:

| Variable | Required | Notes |
| :--- | :--- | :--- |
| `POSTGRES_URL` or `DATABASE_URL` | Yes | Auto-set by Vercel Supabase Marketplace. |
| `JWT_SECRET` | Yes | Random 32+ character string for signing auth sessions. |
| `GEMINI_API_KEY` | Optional | Enables AI Bug Inspector, UX, SEO, and QA Agents. |
| `STRIPE_SECRET_KEY` / `STRIPE_PUBLISHABLE_KEY` / `STRIPE_WEBHOOK_SECRET` | Optional | Enables Stripe Escrow checkout; omit for Cash-on-Service mode. |
| `VITE_GOOGLE_ADSENSE_CLIENT_ID` | Optional | Your Google AdSense `ca-pub-...` publisher ID. |

---

## 4. Enable Google Sign-In on Your Vercel Domain (Firebase Auth)

If users sign in with Google on your deployed `*.vercel.app` URL (or custom domain):
1. Open **Firebase Console → Authentication → Settings → Authorized domains**.
2. Click **Add domain** and enter your Vercel domain (for example `paw-sitter.vercel.app`).

Email/password sign-in and admin quick-login work automatically via `JWT_SECRET` and PostgreSQL without extra domain setup.

---

## 5. Verify After Deploy

1. Visit `/api/health` on your deployed URL — it should return `{"status":"ok","databaseConfigured":true,"runtime":"vercel-serverless"}`.
2. Sign in as Admin and open **Environment & API Keys** to run the **Test Database & Schema** check and verify all tables bootstrapped cleanly in Supabase.
