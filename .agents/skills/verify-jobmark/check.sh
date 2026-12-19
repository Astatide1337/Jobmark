#!/usr/bin/env bash
set -euo pipefail

# Only forward tool locations, never application or database settings.
if [[ ${1:-} != --isolated ]]; then
  paths=(PATH="$PATH" HOME="$HOME" TMPDIR="${TMPDIR:-/tmp}")
  for key in PLAYWRIGHT_BROWSERS_PATH NEXT_FONT_GOOGLE_MOCKED_RESPONSES \
             PRISMA_SCHEMA_ENGINE_BINARY PRISMA_QUERY_ENGINE_LIBRARY NODE_EXTRA_CA_CERTS; do
    if [[ -n ${!key:-} ]]; then paths+=("$key=${!key}"); fi
  done
  exec env -i "${paths[@]}" bash "$0" --isolated "$@"
fi
shift

# Run from the repo root. Keep local dotenv files and Next caches out of the test.
for tool in initdb pg_ctl curl openssl; do
  command -v "$tool" >/dev/null || { echo "Missing $tool on PATH" >&2; exit 1; }
done
out=$(mktemp -d "${TMPDIR:-/tmp}/jobmark.XXXXXXXX")
case "$out/" in
  "$PWD/"*) echo "Set TMPDIR outside the repository" >&2; rmdir "$out"; exit 1 ;;
esac
echo "Evidence: $out"
work="$out/work"
mkdir "$work"
cleanup() {
  if [[ -n ${app:-} ]]; then
    kill "$app" 2>/dev/null || true
    wait "$app" || true
  fi
  if [[ -f "$work/db/postmaster.pid" ]]; then
    pg_ctl -D "$work/db" -m fast -w stop
  fi
  cd "$out"
  rm -rf -- "$work"
  echo "Cleanup complete"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

mkdir "$work/app"
# The index still lists unstaged deletions. Keep real copy errors fatal.
git ls-files -co --exclude-standard -z -- . ':!.env*' |
  while IFS= read -r -d '' path; do
    if [[ -f $path || -L $path ]]; then printf '%s\0' "$path"; fi
  done | tar --null -T - -cf - | tar -xf - -C "$work/app"
cp -a node_modules "$work/app/"
cd "$work/app"

password=$(openssl rand -hex 24)
initdb -D "$work/db" -U demo --locale=C -E UTF8 -A scram-sha-256 \
  --pwfile=<(echo "$password") >"$out/init.log"
pg_ctl -D "$work/db" -l "$out/postgres.log" -o "-h 127.0.0.1 -p 55439 -k ''" -w start
export DATABASE_URL="postgresql://demo:$password@127.0.0.1:55439/postgres"
export AUTH_GOOGLE_ID=local AUTH_GOOGLE_SECRET=local AUTH_TRUST_HOST=true
AUTH_SECRET=$(openssl rand -hex 32)
export AUTH_SECRET
export PLAYWRIGHT_BASE_URL=http://127.0.0.1:3179
export NEXTAUTH_URL=$PLAYWRIGHT_BASE_URL NEXT_TELEMETRY_DISABLED=1
npm run db:migrate:deploy >"$out/migrations.log"

node -e "require('node:net').createServer().listen(3179, '127.0.0.1').on('listening', function () { this.close() })"
node_modules/.bin/next dev --hostname 127.0.0.1 --port 3179 >"$out/app.log" 2>&1 &
app=$!
for i in {1..90}; do
  kill -0 "$app" || { echo "App exited. Check $out/app.log and port 3179"; exit 1; }
  curl -fs --max-time 5 "$PLAYWRIGHT_BASE_URL/api/health/live" >/dev/null && break
  sleep 1
done

kill -0 "$app" || exit 1
node <<'JS' 2>&1 | tee "$out/doctor.txt"
const { chromium } = require('@playwright/test');
async function check(name, probe) {
  try {
    await probe();
    console.log(name, 'ready');
  } catch (error) {
    console.error(name, error.message);
    process.exitCode = 1;
  }
}
async function health(route) {
  const response = await fetch(process.env.PLAYWRIGHT_BASE_URL + '/api/health/' + route,
    { signal: AbortSignal.timeout(30000), redirect: 'error' });
  const body = await response.json();
  if (!response.ok || body.service !== 'jobmark' || body.status !== 'ok')
    throw Error(route + ' HTTP ' + response.status + ' — check app.log and postgres.log');
}
check('App', async () => {
  await health('live');
  const page = await fetch(process.env.PLAYWRIGHT_BASE_URL + '/signin',
    { signal: AbortSignal.timeout(90000), redirect: 'error' });
  if (!page.ok || !(await page.text()).includes('Continue as Demo User'))
    throw Error('Demo sign-in unavailable (HTTP ' + page.status + ') — check app.log');
});
check('Database', () => health('ready'));
check('Chromium', async () => (await chromium.launch()).close());
JS

if [[ ${1:-} != doctor ]]; then
  node_modules/.bin/playwright test --reporter=list --output="$out/results" \
    --timeout=120000 --grep "${1:-development-only demo sign-in|creates a note from Capture}" \
    2>&1 | tee "$out/checks.txt"
fi
