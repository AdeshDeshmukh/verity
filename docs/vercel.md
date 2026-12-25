# Deploy Verity for a private review

The [local setup](../README.md#run-locally) still works without a password. The hosted version uses one shared workspace for trusted reviewers. Anyone with the workspace password can read existing reports, create reports and save snapshots. Use synthetic data and send the password privately. The React shell is public. Express protects every API route, including health and export.

## Prepare the project

1. Import the repository root (`./`) as one **Services** project on Vercel Hobby. Choose Node.js 24.x and keep both services. [vercel.json](../vercel.json) sends `/api/*` to Express with the original path intact. Vite serves the rest. React uses hash routes, so a saved review can be reloaded directly.
2. Use a dedicated Atlas Free cluster and a database user with `readWrite` only on the `verity` database, restricted to that cluster. Use **Connect → Drivers → Node.js** in Atlas. Set the database path to `/verity` before the query string. Percent-encode reserved characters in the username and password. Preserve the driver's query parameters. A small pool such as `maxPoolSize=5` limits connections per function instance.
3. Add the following secrets in Vercel for the intended environment. Scope them to the server where available. Keep production credentials out of untrusted preview builds. Never commit them, use the `VITE_` prefix for them or copy them into client code.

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | The Atlas application user's complete connection string for `verity`. |
| `VERITY_PASSWORD` | A separate random workspace password, 20–128 printable ASCII characters without spaces. A password manager can generate 32 letters and digits. |

Leave `PORT` and `MONGODB_TEST_URI` unset on Vercel. The Express function reuses one lazy database connection per warm instance. Redeploy after updating secrets.

## Network access

[Atlas IP access](https://www.mongodb.com/docs/atlas/security/ip-access-list/) applies to the entire Atlas project. [Vercel Hobby uses dynamic outbound addresses](https://vercel.com/docs/networking/static-ips). Adding your computer's IP alone covers your local tests. A temporary all-IPv4 entry allows connection attempts from anywhere and should be removed immediately after a short test. New connections can fail after expiry. For ongoing review, use a backend with known outgoing addresses if you need a restricted network allowlist. Keep the local setup available to reviewers.

## Verify before sharing

1. Over HTTPS, open `/api/health` in a private window. Expect a browser sign-in prompt. Enter username `verity` and the workspace password. The response should show `status` as `ok` and `database` as `ready`. Open the site root in the same window.
2. Select **Explore demo**. Confirm **Regression detected** for the incomplete September 30 fix and **Verified for recorded scenarios** for the correct fix. Save a snapshot, reopen it, reload and export Markdown.
3. Create a manual report with synthetic inputs. Refresh and check that the report still appears. Close the private session and confirm that a new session requires sign-in to read `/api/reports`.
4. A 401 means workspace sign-in is needed. A 503 with `HOSTING_NOT_CONFIGURED` means an environment setting is missing or invalid. For `DATABASE_UNAVAILABLE`, check Atlas connectivity, the user permissions and the database path. Never paste secret values into a ticket.

[Vercel Services](https://vercel.com/docs/services) is in beta. Check the actual deployment before sending a hosted URL. The local test suite must always use a disposable database.
