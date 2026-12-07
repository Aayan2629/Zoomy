# Zoomy website

The download page for Zoomy, plus a working email sign-up.

```
website/
  public/              the site itself (index.html + sfx/ sounds)
  src/worker.js        the sign-up server: saves emails into Cloudflare D1
  schema.sql           creates the "signups" table
  wrangler.toml        Cloudflare settings (project name + database link)
```

## Put it online (one time, about 5 minutes)

Run these in Terminal from this folder (`cd ~/Desktop/recordly/website`).

1. Log in to Cloudflare:
   ```
   npx wrangler login
   ```
2. Create the database:
   ```
   npx wrangler d1 create zoomy-signups
   ```
   It prints a `database_id`. Paste it into `wrangler.toml` where it says `PASTE_YOUR_DATABASE_ID_HERE`.
3. Create the table:
   ```
   npx wrangler d1 execute zoomy-signups --remote --file schema.sql
   ```
4. Deploy (updates your Worker at https://young-breeze-4940.buisaayan.workers.dev):
   ```
   npx wrangler deploy
   ```

Don't drag and drop files into the Cloudflare dashboard. That uploads the pages without
`src/worker.js`, so the sign-up stops working. Always deploy with `npx wrangler deploy`.

## See who signed up

```
npx wrangler d1 execute zoomy-signups --remote --command "SELECT email, country, created_at FROM signups ORDER BY created_at DESC"
```

Export as a CSV for an email tool:

```
npx wrangler d1 execute zoomy-signups --remote --json --command "SELECT email, created_at FROM signups" > signups.json
```

## Test it on your Mac before deploying

```
npx wrangler d1 execute zoomy-signups --local --file schema.sql
npx wrangler dev
```

Open http://localhost:8787 and try the form.
