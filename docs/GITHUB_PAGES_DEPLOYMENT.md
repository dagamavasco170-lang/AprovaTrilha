# GitHub Pages deployment

The repository is currently named `AprovaTrilha`. GitHub Pages project sites use the repository slug as their URL path, so the public site path is:

`https://dagamavasco170-lang.github.io/AprovaTrilha/`

Keep this path synchronized in:

- `vite.config.js` — Vite asset base for GitHub Actions builds.
- `playwright.config.js` — local preview path used by CI.
- `android/app/src/main/java/br/com/editalradar/app/MainActivity.kt` — Android WebView home URL and trusted path.
- `.github/workflows/build.yml` — built-asset assertion and post-deployment smoke-test URL.

Vercel and local development continue to use the root path. The Vercel release workflow explicitly sets `VITE_BASE_PATH=/`.

## Manual publication

The `Test, build and deploy EditalRadar` workflow validates pushes and pull requests but does not publish GitHub Pages automatically.

To publish the site, run the workflow manually on `main` and enable `publish_github_pages`. The read-only Supabase migration preflight must pass and report no pending migrations. This publication option does not apply migrations or publish Edge Functions.

The separate `release_production` input authorizes the existing protected production migration and Edge Function release flow. It does not publish GitHub Pages unless `publish_github_pages` is also enabled. If migrations are pending, the Pages deployment remains blocked unless that migration release is separately authorized and completes successfully.

The post-deployment smoke test checks the same repository-scoped URL and runs the Playwright suite against the published site.
