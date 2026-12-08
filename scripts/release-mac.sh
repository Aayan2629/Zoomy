#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# release-mac.sh: ship a new Zoomy for Mac in ONE command.
#
#   npm run release:mac -- 0.1.1
#
# What it does, step by step (like a main() in C that calls each step in order):
#   1. Checks you have everything set up (certificate, notary login, GitHub CLI)
#   2. Sets the app's version number
#   3. Builds Zoomy and signs it with your Apple Developer ID
#   4. Sends it to Apple to be notarized (Apple scans it and approves it)
#   5. Packs it into Zoomy-mac-arm64.dmg, notarizes and "staples" that too
#   6. Checks macOS will accept it, then publishes it as the latest GitHub release
#
# Because every release is signed with the SAME Developer ID, macOS remembers the
# Screen Recording and Accessibility permissions across updates: people approve
# once, ever, instead of after every new version.
#
# One-time setup (see the bottom of this file).
# ---------------------------------------------------------------------------
set -euo pipefail   # stop at the first error, like checking every return value in C

VERSION="${1:-}"
PROFILE="${ZOOMY_NOTARY_PROFILE:-zoomy-notary}"  # saved Apple login for notarizing
OUT="$HOME/zoomy-release"                          # outside iCloud Desktop, so signing works
REPO="Aayan2629/Zoomy"
DMG="$OUT/Zoomy-mac-arm64.dmg"                     # the name the website's Download button asks for

say() { printf "\n\033[1;36m▸ %s\033[0m\n" "$1"; }
fail() { printf "\n\033[1;31m✘ %s\033[0m\n" "$1"; exit 1; }

if [ -z "$VERSION" ]; then
  fail "Give a version number, e.g.  npm run release:mac -- 0.1.1"
fi

cd "$(dirname "$0")/.."   # run from the project folder, wherever the script is called from

# ---- 1. Checks -------------------------------------------------------------
say "Checking your setup"
security find-identity -v -p codesigning | grep -q "Developer ID Application" \
  || fail "No 'Developer ID Application' certificate. Create one in Xcode → Settings → Accounts → Manage Certificates → + → Developer ID Application."
xcrun notarytool history --keychain-profile "$PROFILE" >/dev/null 2>&1 \
  || fail "Apple notary login not saved yet. Run: xcrun notarytool store-credentials $PROFILE --apple-id YOUR-APPLE-ID --team-id YOUR-TEAM-ID"
command -v gh >/dev/null || fail "GitHub CLI missing. Run: brew install gh"
gh auth status >/dev/null 2>&1 || fail "Not logged in to GitHub CLI. Run: gh auth login"
if gh release view "v$VERSION" --repo "$REPO" >/dev/null 2>&1; then
  fail "Release v$VERSION already exists on GitHub. Pick a higher number."
fi

# ---- 2. Version number -----------------------------------------------------
say "Setting version to $VERSION"
npm version "$VERSION" --no-git-tag-version --allow-same-version >/dev/null

# ---- 3 + 4. Build, sign with Developer ID, notarize the app ---------------
say "Building, signing and notarizing Zoomy (5 to 15 minutes, mostly waiting on Apple)"
rm -rf "$OUT"
npx tsc
npx vite build --config vite.config.ts
npm run normalize:electron-main-cjs
# APPLE_KEYCHAIN_PROFILE tells electron-builder to notarize with the saved login.
APPLE_KEYCHAIN_PROFILE="$PROFILE" npx electron-builder \
  --mac dmg --arm64 --publish never \
  -c.directories.output="$OUT"

# ---- 5. Name, notarize and staple the DMG ---------------------------------
say "Notarizing the DMG"
BUILT_DMG="$(ls "$OUT"/*.dmg | head -1)"
[ -f "$BUILT_DMG" ] || fail "No DMG was built in $OUT"
mv "$BUILT_DMG" "$DMG"
xcrun notarytool submit "$DMG" --keychain-profile "$PROFILE" --wait
xcrun stapler staple "$DMG"   # attaches Apple's approval so it opens even offline

# ---- 6. Verify, then publish ----------------------------------------------
say "Checking macOS accepts it"
spctl -a -vvv -t install "$DMG" 2>&1 | tee /tmp/zoomy-spctl.txt
grep -q "accepted" /tmp/zoomy-spctl.txt || fail "macOS rejected the DMG. Paste the lines above to Claude."

say "Publishing Zoomy $VERSION on GitHub"
git add package.json package-lock.json
git commit -m "Zoomy $VERSION" >/dev/null || true
git push
gh release create "v$VERSION" "$DMG" \
  --repo "$REPO" \
  --title "Zoomy $VERSION" \
  --notes "Download Zoomy-mac-arm64.dmg, open it, and drag Zoomy into Applications. Signed and notarized by Apple." \
  --latest

say "Done! The website's Download button now gives everyone Zoomy $VERSION."

# ---------------------------------------------------------------------------
# ONE-TIME SETUP (do these once, then every release is just the one command)
#
#   1. Developer ID certificate:
#        Xcode → Settings → Accounts → (your Apple Developer account)
#        → Manage Certificates → + → Developer ID Application
#   2. Save your Apple notary login (asks for an app-specific password from
#      account.apple.com → Sign-In and Security → App-Specific Passwords):
#        xcrun notarytool store-credentials zoomy-notary --apple-id YOU@EMAIL --team-id TEAMID
#   3. GitHub CLI:
#        brew install gh && gh auth login
# ---------------------------------------------------------------------------
