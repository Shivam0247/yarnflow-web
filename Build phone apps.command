#!/bin/zsh -l
# Double-click: builds the two Android test apps (Customer + Sales, APK) in Expo's cloud and prints a link for each.
# Open the link on the phone to install. Needs an Expo account (free, https://expo.dev/signup); you sign in once.
cd "$(dirname "$0")/mobile"
[ -s "$HOME/.nvm/nvm.sh" ] && source "$HOME/.nvm/nvm.sh"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
say() { print -P "%F{cyan}›%f $1"; }
# the apps' tools need Node 22 or newer: with nvm, it is installed / used here (the Mac's default stays as it is)
if command -v nvm >/dev/null; then
  nvm install 22 >/dev/null 2>&1 || true
  nvm use 22 >/dev/null || { echo "✗ Could not switch to Node 22 with nvm"; read; exit 1; }
fi
command -v node >/dev/null || { echo "Node.js 22 or newer is needed: https://nodejs.org"; read; exit 1; }
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || { echo "✗ Node $(node -v) is too old: install Node 22 or newer from https://nodejs.org, then run this again"; read; exit 1; }
say "Using Node $(node -v)"

# 1. the ERP the apps talk to (kept for next time)
SAVED=$([ -s .api-url ] && cat .api-url || node -p "require('./eas.json').build.base.env.API_URL" 2>/dev/null)
print -n "ERP address the apps use${SAVED:+ [$SAVED]}: "; read URL
URL=${URL:-$SAVED}; URL=${URL%/}
[[ "$URL" == https://* ]] || { echo "✗ Give the https address, e.g. https://erp.shreeumiyayarn.com"; read; exit 1; }
curl -fsS -m 15 "$URL/api/ping" >/dev/null || { echo "✗ $URL/api/ping does not answer — is the ERP running with the latest update?"; read; exit 1; }
echo "$URL" > .api-url
export API_URL="$URL"

# 2. packages, Expo sign-in (once)
say "Installing app packages…"; npm install --no-audit --no-fund >/dev/null || { read; exit 1; }
# Expo's build tool (a function: zsh does not split a command kept in a variable)
eas() { npx --yes eas-cli@latest "$@"; }
eas whoami >/dev/null 2>&1 || { say "Sign in to your Expo account:"; eas login || { read; exit 1; }; }
OWNER=$(eas whoami 2>/dev/null | head -1)

# 3. each app is its own Expo project (once): its id, then the address and id go into eas.json, which the cloud build reads
for v in customer sales; do
  f=.eas-project-id-$v
  if [ ! -s $f ]; then
    say "Creating the Expo project of the $v app (once)…"
    APP_VARIANT=$v eas init --non-interactive --force 2>&1 | tee .eas-init-$v.log
    grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' .eas-init-$v.log | head -1 > $f
    if [ ! -s $f ]; then
      echo "Open https://expo.dev → Projects → umiya-$v (create it if missing) and copy its ID."
      print -n "Project ID of the $v app: "; read pid; echo "$pid" > $f
    fi
  fi
done
node -e "
const fs = require('fs'); const e = JSON.parse(fs.readFileSync('eas.json', 'utf8'));
e.build.base.env.API_URL = process.argv[1];
for (const [p, v] of [['customer-apk', 'customer'], ['customer', 'customer'], ['sales-apk', 'sales'], ['sales', 'sales']])
  if (e.build[p]) e.build[p].env = { ...e.build[p].env, EAS_PROJECT_ID: fs.readFileSync('.eas-project-id-' + v, 'utf8').trim() };
fs.writeFileSync('eas.json', JSON.stringify(e, null, 2) + '\n');
" "$URL"

# 4. both APKs in Expo's cloud, one after the other: the first time Expo asks to make each app's signing key
#    ("Generate a new Android Keystore?" → Yes); after that it asks nothing
say "Building the Customer app, then the Sales app, in Expo's cloud…"
for v in customer sales; do
  say "The ${v} app — if Expo asks to generate a new Android Keystore, answer Yes"
  APP_VARIANT=$v EAS_PROJECT_ID=$(cat .eas-project-id-$v) eas build --profile $v-apk --platform android --no-wait 2>&1 | tee .build-$v.log
done
started=0
for v in customer sales; do
  link=$(grep -Eo 'https://expo.dev/accounts/[^ ]+/builds/[0-9a-f-]+' .build-$v.log | head -1)
  if [ -n "$link" ]; then echo "  $v app: $link"; started=$((started+1)); else echo "✗ the $v app did not start (see above)"; fi
done
# the code these APKs are built from: Send app update.command checks nothing native changed since
[ $started = 2 ] && git -C .. rev-parse HEAD > .last-build-commit
say "Each build takes about 15 minutes. When it shows Finished, open its link on the phone and tap Install"
say "(allow installing from the browser once). Both are also on https://expo.dev → Projects → Builds."
read "?Press Return to close."
