# Personal pages and links on nyu.sh

The [claim form](https://claim.nyu.sh/) lets someone with a verified `@nyu.edu` email choose an available prefix and either create a [LittleLink](https://github.com/sethcottle/littlelink) page there or redirect visitors to an external HTTPS site. Both options use the same form. The service determines whether to create or update the address and requires a fresh code for each change.

## Creating and editing

- A page requires only a display name. An optional photo, a short bio and up to five public HTTPS links can be previewed in the browser before verification. The browser crops the photo to a square and sends a 256-pixel JPEG.
- Use **edit page** on a published profile or type the prefix in the form and choose **load existing page**. Only the original verified mailbox can save changes. Switching between a page and a redirect replaces the previous content.
- **Redirect** accepts an existing HTTPS address. The optional ChatGPT prompt helps users build a separate site. The claim service does not contact ChatGPT or Netlify.
- The editor and public page share a script-free profile template in `public/littlelink/render.js`. Styles and selected icons are vendored from LittleLink v3.11.0 with its [MIT license](public/littlelink/LICENSE.txt). Only pages with an animated background load the separate drawing frame.

## Personal backgrounds

Connect a client that supports Streamable HTTP to `http://127.0.0.1:8070/mcp` during development or `https://claim.nyu.sh/mcp` after deploying the claim service. The local endpoint requires a client running on the same computer. The only tool is `preview_background`. For example, ask your AI to do the following.

> Draw slow, overlapping violet waves for lisa.nyu.sh. Keep the center quiet for my bio. Call preview_background with the prefix lisa and send me the full preview link.

The tool takes a required `code` string and an optional `name` prefix. It validates the sketch and returns `structuredContent.previewUrl`. The complete link includes the source in a `#p5=` fragment. Anyone with the link can read it. The tool has no access to mail or profile storage. Keep the verification code in the claim form.

Open the link to see the sketch behind the existing profile. You can also choose **+ background** and paste code or select **try example**. Move over the waves in [Afterglow](public/littlelink/example.js) and click or tap to send a pulse. Choose **use this background**, then verify the original NYU email to publish. To go back to a plain page, choose **edit background** and **remove background**, then verify again. The public source lives in `profile.background` in the same claim row as the bio. This uses the existing profile column.

### Supported p5.js sketches

Start the sketch with `// theme: dark` to use a dark profile card. Without that comment the card follows the visitor’s color scheme. For mouse and touch interactions use `mouseX`, `mouseY`, `pmouseX`, `pmouseY` and `mouseIsPressed` (1 or 0). Only gestures within the drawing frame reach the sketch.

Use global-mode `function draw()` and an optional `function setup()`. The canvas fills the page automatically. The editor accepts up to 4,096 UTF-8 bytes, 512 total loop iterations and 512 shapes per frame. The drawing interpreter supports numeric variables, arithmetic, fixed `for` loops, p5 math, transforms, colors and basic shapes. See [the interpreter](public/littlelink/sketch.js) for the full list and limits.

```js
function draw() {
  background('#f6f2ff');
  noStroke();
  fill(100, 60, 210, 90);
  for (let i = 0; i < 60; i++) {
    const y = height * (0.18 + 0.09 * sin(i * 0.14 + frameCount * 0.02));
    circle(width * i / 60, y, 10);
  }
}
```

Acorn parses the source in the tool, browser and claim API. A sandboxed frame interprets the allowed commands using bundled p5.js, with no sketch access to the DOM, networking, external assets or form data. The animation targets 24 frames per second, pauses offscreen when the tab is hidden and shows a still frame with reduced motion. A drawing failure leaves the profile and links available.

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
