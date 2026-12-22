# StatsConnect agent guidance

Read `README.md` first. This is a deliberately small demo: one Worker, one D1 database, one runtime dependency. Prefer removing to adding, and don't bring back accounts, client-side frameworks or crawlers that grow with traffic.

- Run `pnpm verify` before you finish. For page changes, also run `pnpm dev` and look at the result at desktop and phone width.
- Anything that writes to D1 per visit, or that crawlers can trigger, needs a cost estimate against the limits in the README.
- Use `pnpm` only.

## Service access

On the repo owner's machine, use `wrangler` or `cf` for Cloudflare before any dashboard or browser. Reading is always fine. Ask before you deploy to production, change routes or secrets, or delete anything.
