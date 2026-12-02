# Launching Read & Fill (`ReadAndFill.com`) to the Public ($0/Month Hosting)

Everything in this folder is 100% static (plain HTML, CSS, and JavaScript). There is no backend server to pay for or maintain, and every PDF is processed strictly inside each user's own browser.

---

## Step 1: Add Your Donate, GitHub & Contact Links (Optional, 1 Minute)

Open `js/config.js` in Notepad (or any editor) and fill in your links:

```js
window.READANDFILL_CONFIG = {
  siteName: 'Read & Fill',
  donateUrl: 'https://ko-fi.com/readandfill',       // Ko-fi takes 0% platform fee!
  githubUrl: 'https://github.com/yourname/readandfill',
  contactEmail: 'hello@readandfill.com'
};
```

As soon as you save `js/config.js`, your live Donate button, GitHub verification link, and Accessibility feedback email turn on automatically.

---

## Step 2: Publish Free on Cloudflare Pages or Netlify ($0/Month)

### Option A — Cloudflare Pages (Recommended, Free Unlimited Bandwidth)
1. Create a free account at **pages.cloudflare.com**.
2. Click **Create a project → Direct Upload**.
3. Give your project a name (`readandfill`) and **drag and drop this entire folder** into the upload box.
4. Click **Deploy site** — your site is live globally with free HTTPS and automatic `_headers` security lock (`connect-src 'none'`).

### Option B — Netlify Drop (Fastest 60-Second Test)
1. Go to **app.netlify.com/drop**.
2. Drag and drop this entire folder onto the page — it goes live immediately with free HTTPS and reads `_headers` automatically.

---

## Step 3: Connect `readandfill.com` (~$10–$12/Year)
1. Register **`readandfill.com`** (and optionally `readandfill.org`) at **Cloudflare Registrar** or **Porkbun**.
2. In your Cloudflare Pages or Netlify dashboard, click **Custom Domains → Add Domain** and enter `readandfill.com`.

---

## Step 4: Verify Your A+ Security & Zero-Tracker Proof (Free)
Once live on `https://readandfill.com`, run these two free independent scans and share the proof with users:
1. **The Markup's Blacklight** (`themarkup.org/blacklight`) — verifies **0 ad trackers & 0 third-party cookies**.
2. **SecurityHeaders.com** — verifies your **A+** security grade from `_headers` (including `Content-Security-Policy: connect-src 'none'`).
