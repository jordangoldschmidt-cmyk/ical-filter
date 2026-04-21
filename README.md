# iCal Filter — Netlify Deployment Guide

A self-service tool that lets anyone create a filtered iCal calendar subscription. Clients paste their iCal URL, choose which phrases to filter out, and get a live subscription URL powered by Cloudflare Workers.

---

## How It Works

1. **Client visits your Netlify site** and fills out the form
2. **A Cloudflare Worker is auto-deployed** with their specific filters
3. **They get a subscription URL** (e.g., `https://ical-abc123.jordan-goldschmidt.workers.dev`)
4. **They subscribe** in any calendar app — it works like a normal iCal subscription
5. **(Optional) They receive an email** with their new calendar link

---

## Deployment Steps

### Step 1: Create a Netlify Account (if you don't have one)

1. Go to [app.netlify.com](https://app.netlify.com)
2. Sign up for free (GitHub, GitLab, or email)

### Step 2: Deploy the Site

**Option A: Drag & Drop (Easiest)**

1. Go to [app.netlify.com/drop](https://app.netlify.com/drop)
2. Drag the entire `ical-filter-netlify` folder onto the page
3. Done! Your site is live.

**Option B: Via GitHub**

1. Push this folder to a GitHub repository
2. In Netlify, click **"Import from Git"**
3. Select the repository
4. Deploy settings are auto-configured via `netlify.toml`

### Step 3: Set Environment Variables

In your Netlify dashboard:

1. Go to **Site settings → Environment variables**
2. Add these variables:

| Variable | Value | Required |
|----------|-------|----------|
| `CF_API_TOKEN` | Your Cloudflare API token | ✅ Yes |
| `CF_ACCOUNT_ID` | `b0dce897cc7b794e92d0aa83cf9d9f43` | ✅ Yes |
| `CF_SUBDOMAIN` | `jordan-goldschmidt` | ✅ Yes |
| `RESEND_API_KEY` | Your Resend.com API key | Optional (for email) |
| `FROM_EMAIL` | Email address to send from | Optional |

3. **Redeploy** the site after adding variables (Deploys → Trigger deploy)

### Step 4: Set Up Email Notifications (Optional)

To email clients their filtered calendar URL:

1. Sign up at [resend.com](https://resend.com) (free: 100 emails/day)
2. Get your API key from the dashboard
3. Add `RESEND_API_KEY` and `FROM_EMAIL` to your Netlify environment variables
4. If using a custom domain for email, verify it in Resend

---

## Environment Variables Reference

### `CF_API_TOKEN` (Required)
Your Cloudflare API token with "Edit Workers" permissions.
- Get it at: Cloudflare Dashboard → My Profile → API Tokens → Create Token → "Edit Cloudflare Workers" template

### `CF_ACCOUNT_ID` (Required)
Your Cloudflare Account ID.
- Value: `b0dce897cc7b794e92d0aa83cf9d9f43`

### `CF_SUBDOMAIN` (Required)
Your workers.dev subdomain.
- Value: `jordan-goldschmidt`

### `RESEND_API_KEY` (Optional)
API key from [resend.com](https://resend.com) for sending email notifications.

### `FROM_EMAIL` (Optional)
The sender email address. Default: `noreply@resend.dev`

---

## Customization

### Change the look
Edit `public/style.css` — the teal accent color is `#3dbdb4`.

### Change form fields
Edit `public/index.html` — add or remove fields as needed.

### Modify filtering logic
The filter logic lives in the generated Cloudflare Worker script inside `netlify/functions/deploy.js` in the `buildWorkerScript()` function.

---

## Cost

- **Netlify**: Free tier (100GB bandwidth, 125K function invocations/month)
- **Cloudflare Workers**: Free tier (100K requests/day per worker)
- **Resend**: Free tier (100 emails/day)

**Total cost: $0/month** for typical usage.

---

## Troubleshooting

**"Server configuration error"**: Environment variables not set. Add them in Netlify dashboard and redeploy.

**Calendar not updating**: Cloudflare caches for 5 minutes. Wait and refresh. Calendar apps may also cache for hours — this is normal.

**Worker deployment fails**: Check that your Cloudflare API token has "Edit Workers" permissions.
