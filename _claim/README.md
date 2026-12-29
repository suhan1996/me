# Personal pages and links on nyu.sh

The [claim form](https://claim.nyu.sh/) lets someone with a verified `@nyu.edu` email choose an available prefix and either create a [LittleLink](https://github.com/sethcottle/littlelink) page there or redirect visitors to an external HTTPS site. Both options use the same form. The service determines whether to create or update the address and requires a fresh code for each change.

## Creating and editing

- A page requires only a display name. An optional photo, a short bio and up to five public HTTPS links can be previewed in the browser before verification. The browser crops the photo to a square and sends a 256-pixel JPEG.
- Use **edit page** on a published profile or type the prefix in the form and choose **load existing page**. Only the original verified mailbox can save changes. Switching between a page and a redirect replaces the previous content.
- **Link a site** accepts an existing HTTPS address. The optional ChatGPT prompt helps users build a separate site. The claim service does not contact ChatGPT or Netlify.
- The editor and public page share a template in `public/littlelink/render.js`. Public pages have no scripts. Styles and selected icons are vendored from LittleLink v3.11.0 with its [MIT license](public/littlelink/LICENSE.txt).

## Ownership

- The server lowercases email addresses and prefixes and rejects plus tags, subdomains of nyu.edu and reserved names. Separate NYU aliases count as separate addresses.
- Availability checks do not reserve a name. Neon Auth verifies the code and the exact email before the app writes a claim. PostgreSQL enforces a unique owner and a unique name even on concurrent requests.
- The private claims table stores the owner email, name, creation time and either a destination URL or a JSON profile. The public availability check returns the public profile when present and never returns the owner email.
- Unclaimed names return 404 at the root. Redirects use HTTP 302 and ignore incoming query parameters.

## Local development

Use Node 24. From the repository root, run

```sh
cd _claim
npm ci
npm test
npm run dev
```

The [local form](http://127.0.0.1:8070/) shows simulated codes and uses in-memory SQLite. No email is sent. Open `/preview/<prefix>` to try the result. Claims disappear on restart. The preview and test adapters are excluded from deployment.

## Production

The `nyu-sh-claim` Vercel project runs `api/index.mjs` independently of the portfolio on GitHub Pages. GoDaddy remains authoritative. Keep the wildcard CNAME pointed to the target assigned by Vercel and the two `_acme-challenge` NS records pointed at `ns1.vercel-dns.com` and `ns2.vercel-dns.com` for [certificate renewal](https://vercel.com/docs/domains/working-with-domains/add-a-domain#use-wildcard-domains-with-an-external-dns-provider). The apex and existing explicit records keep their own routing. Before adding an explicit subdomain, check for an existing claim and reserve the name in `src/rules.mjs`.

The dedicated Neon integration supplies `DATABASE_URL` and `NEON_AUTH_BASE_URL` to the production function. Keep credentials in Vercel. [Neon Auth](https://neon.com/docs/auth/guides/plugins/email-otp) sends sign-in codes. The deployment uses the shared sender. Review [Neon's production checklist](https://neon.com/docs/auth/production-checklist) for a dedicated SMTP sender before scaling up.

From the linked `_claim` directory, apply the first command below before deploying the page builder. It initializes or migrates the database in place and preserves existing redirects. The optional integration tests write temporary randomized records and clean them up. The last command publishes the service. Pushing the GitHub Pages repository alone does not deploy the function.

```sh
vercel env run -e production -- node migrate.mjs
vercel env run -e production -- env RUN_NEON_TESTS=1 npm test
vercel deploy --prod
```
