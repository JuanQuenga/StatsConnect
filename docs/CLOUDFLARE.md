# StatsConnect on Cloudflare

The `statsconnect-web` Worker serves the built site, redirects, crawler previews and profile images. The four routes in [wrangler.jsonc](../wrangler.jsonc) cover the apex, www, cr and bs hosts. Other subdomains, including Clerk, use their own DNS records. The separate Brawl 3D asset Worker is unchanged.

## Release from the repository root

This is a direct upload. A Git push alone does not publish to Cloudflare. Use the production public Vite values for Convex, Clerk, site origins, analytics and error reporting. Keep private credentials out of Vite and the static build.

```sh
cf whoami
pnpm install --frozen-lockfile
pnpm verify
pnpm build:cloudflare
pnpm test:cloudflare
pnpm dlx wrangler@4 deploy --dry-run
```

The build generates the site configuration and the browser renderer with both fonts before typechecking the Worker. After production approval, deploy and check the live routes against that same build.

```sh
pnpm dlx wrangler@4 deploy
node cloudflare/smoke.mjs https://statsconnect.app
```

This upload does not deploy the Convex backend. Keep the existing backend release process separate.

## Profile card costs

Check the X-Card-Cache header on repeated GET requests for the same public profile. HEAD requests skip rendering. The edge cache and the shared R2 bucket `statsconnect-profile-cards` reuse cards for one hour and allow stale responses during refresh for another day. Unchanged visual data can refresh without opening a browser. A render loads artwork before launching Browser Run and closes the session immediately afterward. Incomplete cards are not cached. The bucket lifecycle expires cards under `cards/` after seven days. Monitor Browser Run duration and concurrency, Worker CPU and R2 usage for overages.

## Rollback

For a Worker regression, inspect `pnpm dlx wrangler@4 deployments list` and roll back to a known good version with `pnpm dlx wrangler@4 rollback VERSION_ID`. For a return to Vercel, first verify that Vercel still serves the intended deployment and certificate for each host. Switch the four web CNAMEs to DNS only in Cloudflare, preserving their Vercel targets. Leave the wildcard, mail, verification, Clerk and nameserver records untouched. Verify HTTPS and both game redirects after DNS caches refresh. Re-enable proxying only after checking the Worker routes and certificate.
