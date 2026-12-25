#!/bin/zsh -l
# Double-click: sends the latest screens and fixes to the Customer and Sales apps already installed on phones,
# without a new APK (Expo Update). Each app downloads it in the background when opened and shows it from the next open.
# A change to the app itself (icon, name, permissions, a new phone feature, a new package) still needs
# "Build phone apps.command": this script checks for that and stops instead of sending something the APK can't run.
cd "$(dirname "$0")/mobile"
[ -s "$HOME/.nvm/nvm.sh" ] && source "$HOME/.nvm/nvm.sh"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
say() { print -P "%F{cyan}›%f $1"; }
fail() { print -P "%F{red}✗%f $1"; read "?Press Return to close."; exit 1; }
if command -v nvm >/dev/null; then
  nvm install 22 >/dev/null 2>&1 || true
  nvm use 22 >/dev/null || fail "Could not switch to Node 22 with nvm"
fi
command -v node >/dev/null || fail "Node.js 22 or newer is needed: https://nodejs.org"
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || fail "Node $(node -v) is too old: install Node 22 or newer"

# 1. the latest code
say "Getting the latest code…"
# eas.json only holds what Build phone apps.command writes into it (it writes it again on each build)
git -C .. checkout -- mobile/eas.json 2>/dev/null
git -C .. pull --ff-only || fail "Could not get the latest code (git pull). Is this the yarnflow-apps folder with no local edits?"

# 2. the same ERP address and Expo projects the APKs were built with (saved by Build phone apps.command)
[ -s .api-url ] || fail "Run Build phone apps.command once first (it saves the ERP address and the apps' Expo projects)."
URL=$(cat .api-url)
for v in customer sales; do [ -s .eas-project-id-$v ] || fail "The $v app has no Expo project yet: run Build phone apps.command first."; done
curl -fsS -m 15 "$URL/api/ping" >/dev/null || fail "$URL does not answer. Update the server first (sudo bash /opt/yarnflow-web/deploy/update.sh)."

# 3. only screen and logic changes can go as an update: anything native since the last APK needs a new build
NATIVE='mobile/package.json mobile/app.config.ts mobile/assets/brand mobile/plugins'
if [ -s .last-build-commit ]; then
  since=$(cat .last-build-commit)
  changed=$(git -C .. diff --name-only "$since" HEAD -- ${=NATIVE} 2>/dev/null)
  if [ -n "$changed" ]; then
    echo "$changed" | sed 's/^/    /'
    fail "These changed since the APKs were built, so the installed apps can't take this as an update. Run Build phone apps.command instead."
  fi
else
  say "No record of when the APKs were built (it is kept from the next build on)."
  print -n "Send the update anyway? Only say yes if you built the APKs after today's changes [y/N]: "; read ok
  [[ "$ok" == [yY]* ]] || { echo "Nothing sent."; read "?Press Return to close."; exit 0; }
fi

# 4. what goes out
MSG=$(git -C .. log -1 --pretty=%s)
print -n "Note for this update [$MSG]: "; read note; MSG=${note:-$MSG}
print -n "Which app? 1 = both, 2 = Customer only, 3 = Sales only [1]: "; read which
case "${which:-1}" in 2) APPS=(customer) ;; 3) APPS=(sales) ;; *) APPS=(customer sales) ;; esac

say "Installing app packages…"; npm install --no-audit --no-fund >/dev/null || fail "npm install failed (see above)"
eas() { npx --yes eas-cli@latest "$@"; }
eas whoami >/dev/null 2>&1 || { say "Sign in to your Expo account:"; eas login || fail "Expo sign-in failed"; }

# 5. one update per app, on its own channel (the APKs listen on 'customer' / 'sales'); the app's address and Expo project
#    are set here because a build profile's settings are not used by updates
ok_all=1
for v in $APPS; do
  say "Sending the $v app update…"
  if APP_VARIANT=$v API_URL="$URL" EAS_PROJECT_ID=$(cat .eas-project-id-$v) \
     eas update --channel $v --environment production --platform android --message "$MSG" --non-interactive 2>&1 | tee .update-$v.log; then
    print -P "%F{green}✓%f The $v app update is out"
  else
    ok_all=0; print -P "%F{red}✗%f The $v app update did not go out (see above)"
  fi
done

if [ $ok_all = 1 ]; then
  say "Done. On the phone: open the app, close it fully (swipe it away), open it again: the update shows."
  say "Every update is listed on https://expo.dev → Projects → umiya-customer / umiya-sales → Updates."
fi
read "?Press Return to close."
