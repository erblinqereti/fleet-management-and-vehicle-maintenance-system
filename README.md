# Fleet Management and Vehicle Maintenance System

Web app to manage vehicles, maintenance, reminders, costs, documents and problem reports. English and Albanian, light and dark, desktop and phone.

Built with Next.js 16 (App Router), TypeScript, Tailwind 4, PostgreSQL, Drizzle, Zod and Recharts.

## Try it in the browser

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/erblinqereti/fleet-management-and-vehicle-maintenance-system?quickstart=1)

Starts a private demo with 56 invented vehicles. The first start takes a few minutes, then the app opens in a new tab (or open port 3000 in the *Ports* tab). Sign in with `admin@demo.local`, `manager@demo.local` or `employee@demo.local`, password `demo-password-1`. Keep the port private: that password is public. This is for trying things out, not for real data.

## Run with Docker (recommended)

1. Create a file named `.env` next to `docker-compose.yml`:

   ```
   POSTGRES_PASSWORD=<long random password, letters and digits only>
   APP_URL=https://fleet.example.com
   ```
2. `docker compose up -d --build`
3. Open the app **right away** and create the first admin. The setup page is open to anyone until that is done.

The database is migrated on every start. The `daily` service writes a backup once a day and sends reminder emails when SMTP is set.

Put a reverse proxy with HTTPS (Caddy, nginx, Traefik) in front for use outside the office network, and set `TRUST_PROXY=1`. Cookies become `Secure` when `APP_URL` starts with `https://`.

**Update:** back up, `git pull`, `docker compose up -d --build`.

## Run without Docker

Needs Node.js 22+ and PostgreSQL 14+.

```
cp .env.example .env         # fill in DATABASE_URL and APP_URL
npm ci
npm run db:migrate
npm run build
npm start                    # http://localhost:3000
```

The first migration creates the `pg_trgm` extension, so the database user must own the database. Schedule the daily jobs with cron:

```
0 2 * * *  cd /path/to/app && npm run backup
0 7 * * *  cd /path/to/app && npm run reminders:email
```

For development use `npm run dev`.

## Settings (environment variables)

| Name | Needed | Meaning |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection |
| `APP_URL` | yes | Public address. QR codes and emails link to it, so set it before printing labels |
| `UPLOAD_DIR` | no | Folder for uploaded files (`./data/uploads`) |
| `BACKUP_DIR`, `BACKUP_KEEP` | no | Backup folder and how many to keep (30) |
| `TRUST_PROXY` | no | Number of reverse proxies in front (0) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | no | Your mail server, for reminder emails. Each admin or manager also turns them on under *My account* |

Everything else (company name, currency, thresholds, categories, intervals, departments, users) is set in the app.

## Roles

| | Admin | Manager | Employee |
| --- | --- | --- | --- |
| Vehicles, maintenance, calendar, documents, expenses, reports | all | all | assigned vehicles, without costs |
| Report problems, submit mileage | yes | yes | assigned vehicles, or any vehicle by its QR code |
| Users, settings, backup, restore, demo data | yes | – | – |

The server checks the role and the vehicle on every page, action, file and export.

## How reminders work

- A service is due by distance, by time, or whichever comes first, counted from the last completed service.
- Order of rules: a next date or mileage written on the service, then the interval of the vehicle, then the default of the category.
- Only recorded odometer readings count. The app never estimates mileage. Old readings are flagged instead.
- A service without a first record has no reminder, because nothing is known to count from.

**Check the default intervals (Settings → Categories and intervals) against your vehicle manuals.** They are starting values.

## Backups

*Settings → Data and email* downloads and restores one zip with all records and files. It contains personal data and password hashes, so keep it private. **Copy backups to another machine**: the daily ones are on the same disk as the app. With Docker: `docker compose cp daily:/data/backups ./backups`.

A backup restores only into the same version of the app. The upload limit for restoring in the browser is 25 MB. For bigger backups restore the database with `pg_dump`/`pg_restore` and copy the upload folder.

## Useful commands

| Command | |
| --- | --- |
| `npm run db:create-admin -- name@company.com "Full Name"` | New admin, or reset a lost admin password |
| Docker: `docker compose exec app node dist/create-admin.js name@company.com "Full Name"` | Same |
| `DEMO_PASSWORD=... npm run db:seed-demo` | Demo data with demo users |
| `npm test` | Unit and database tests (database `fleet_test`, or `TEST_DATABASE_URL`) |
| `npm run build && npm run test:e2e` | Browser tests (database `fleet_e2e_test`, or `E2E_DATABASE_URL`) |

The tests empty their database, and refuse any whose name does not end in `_test`.

## Limits

- Files are stored on the local disk. For S3 or similar, implement the `FileStore` interface in `src/server/storage.ts`.
- No password reset by email: an admin sets a new temporary password.
- PDF exports have charts, Excel and CSV exports have data only.
- Changing the currency changes the symbol. Amounts are not converted.
- QR codes are scanned with the phone camera, which opens the app. There is no scanner inside the app.

## Code map

`src/app` pages and API routes · `src/actions` changes (all through one wrapper for sign-in, permission, validation) · `src/server` database, services, reports, exports · `src/lib` rules shared by server and browser · `src/components` interface · `drizzle` migrations
