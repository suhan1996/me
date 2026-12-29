# Personal links on nyu.sh

[claim.nyu.sh](https://claim.nyu.sh/) lets someone with a verified `@nyu.edu` email choose an available prefix and point it at an external HTTPS page. The owner can change that destination with a fresh code using **Edit a link**. The service provides an HTTP 302 redirect at the root of the chosen subdomain. It does not host pages, email or user-managed DNS.

## Ownership

- The server lowercases email addresses and prefixes and rejects plus tags, subdomains of nyu.edu and reserved names. Separate NYU aliases count as separate addresses.
- Availability checks do not reserve a name. Neon Auth verifies the code and the exact email before the app writes a claim. PostgreSQL enforces a unique owner and a unique name even on concurrent requests.
- The private claims table stores the owner email, name, destination and creation time. Only the matching verified owner can edit the destination. The public availability check never returns the email.
- Unclaimed names return 404. Redirects use the stored URL and ignore incoming query parameters.

## Local development

Use Node 24. From the repository root, run

```sh
cd _claim
npm ci
npm test
npm run dev
```

The [local form](http://127.0.0.1:8070/) shows simulated codes and uses in-memory SQLite. No email is sent. Claims disappear on restart. The preview and test adapters are excluded from deployment.

## Production

The `nyu-sh-claim` Vercel project runs `api/index.mjs` independently of the portfolio on GitHub Pages. GoDaddy remains authoritative. Keep the wildcard CNAME pointed to the target assigned by Vercel and the two `_acme-challenge` NS records pointed at `ns1.vercel-dns.com` and `ns2.vercel-dns.com` for [certificate renewal](https://vercel.com/docs/domains/working-with-domains/add-a-domain#use-wildcard-domains-with-an-external-dns-provider). The apex and existing explicit records keep their own routing. Before adding an explicit subdomain, check for an existing claim and reserve the name in `src/rules.mjs`.

The dedicated Neon integration supplies `DATABASE_URL` and `NEON_AUTH_BASE_URL` to the production function. Keep credentials in Vercel. [Neon Auth](https://neon.com/docs/auth/guides/plugins/email-otp) sends sign-in codes. The deployment uses the shared sender. Review [Neon's production checklist](https://neon.com/docs/auth/production-checklist) for a dedicated SMTP sender before scaling up.

In the linked `_claim` directory, initialize a new database with the first command below. The optional integration test writes temporary randomized records and cleans them up. The last command publishes the service. Pushing the GitHub Pages repository alone does not deploy the function.

```sh
vercel env run -e production -- node migrate.mjs
vercel env run -e production -- env RUN_NEON_TESTS=1 npm test
vercel deploy --prod
```
