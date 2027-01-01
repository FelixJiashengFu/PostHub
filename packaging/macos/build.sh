#!/bin/bash
set -euo pipefail

# Builds from the tracked tree, so local settings and media never enter the staging directory.
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
cd "$root"
out="${1:?usage: packaging/macos/build.sh NEW_OUTPUT_DIRECTORY}"
dmgbuild="${DMGBUILD:-dmgbuild}"
version=$(node -p 'require("./package.json").version')
node_version=24.24.0
name="PostHub-v$version-macOS-Universal"
if [[ -e "$out" ]]; then echo "Choose an unused output directory." >&2; exit 1; fi
git diff --quiet HEAD -- . || { echo "Commit tracked changes before packaging." >&2; exit 1; }
mkdir -p "$out"
out=$(cd "$out" && pwd -P)
work=$(mktemp -d "${TMPDIR:-/tmp}/PostHub.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
mkdir "$work/source" "$work/PostHub.iconset"
git archive HEAD | /usr/bin/tar -xf - -C "$work/source"

for cpu in arm64 x64; do
    case "$cpu" in
        arm64) sha=b44dda7ea8b483f634fc68905757ce3f75f20a52467d748a12dfc364eb605960 ;;
        x64) sha=9f749d88dc6e897408052afabe47634f9543b3f79a1e019324cbc8adba4c4862 ;;
    esac
    tree="node-v$node_version-darwin-$cpu"
    archive="$tree.tar.xz"
    if [[ -n "${POSTHUB_NODE_CACHE:-}" && -f "$POSTHUB_NODE_CACHE/$archive" ]]; then
        cp "$POSTHUB_NODE_CACHE/$archive" "$work/$archive"
    else
        /usr/bin/curl -fsSL --retry 3 --max-time 240 -o "$work/$archive" "https://nodejs.org/dist/v$node_version/$archive"
    fi
    (cd "$work" && printf '%s  %s\n' "$sha" "$archive" | /usr/bin/shasum -a 256 -c -)
    mkdir "$work/$cpu"
    /usr/bin/tar -xf "$work/$archive" -C "$work/$cpu" --strip-components 1 "$tree/bin/node" "$tree/LICENSE"
done

cd "$work/source"
npm ci --ignore-scripts --no-fund
npm run build
npm run stage -- "$work/runtime"
cd packaging/macos
xcrun clang -O2 -fobjc-arc -framework Cocoa Artwork.m -o "$work/art"
"$work/art" "$work" "$version"
xcrun clang -arch arm64 -arch x86_64 -mmacosx-version-min=13.5 -O2 -fobjc-arc \
    -framework Cocoa -framework WebKit PostHub.m -o "$work/PostHub"
app="$work/PostHub.app"
contents="$app/Contents"
resources="$contents/Resources"
mkdir -p "$contents/MacOS" "$contents/Helpers" "$resources/runtime"
sed "s/VERSION_STRING/$version/g" Info.plist > "$contents/Info.plist"
plutil -lint "$contents/Info.plist"
install -m755 "$work/PostHub" "$contents/MacOS/PostHub"
/usr/bin/lipo -create "$work/arm64/bin/node" "$work/x64/bin/node" -output "$contents/Helpers/node"
/usr/bin/codesign --verify --strict --all-architectures "$contents/Helpers/node"
/usr/bin/iconutil -c icns "$work/PostHub.iconset" -o "$resources/PostHub.icns"
cp "$work/arm64/LICENSE" "$resources/LICENSE-node.txt"
cp "$work/runtime/LICENSE-liquid-glass.txt" "$resources/"
cp ../../node_modules/@fontsource-variable/manrope/LICENSE "$resources/LICENSE-Manrope.txt"
cp ../../node_modules/react/LICENSE "$resources/LICENSE-React.txt"
cp ../../node_modules/react-dom/LICENSE "$resources/LICENSE-ReactDOM.txt"
cp ../../node_modules/lucide-react/LICENSE "$resources/LICENSE-Lucide.txt"
cp ../../node_modules/@icons-pack/react-simple-icons/LICENSE "$resources/LICENSE-SimpleIcons.txt"
cp ../../node_modules/scheduler/LICENSE "$resources/LICENSE-Scheduler.txt"
for entry in dist mcp server shared package.json; do cp -R "$work/runtime/$entry" "$resources/runtime/"; done
# TypeScript is an optional peer for a validator, never used in the running application.
/usr/bin/rsync -a --exclude '/typescript' --exclude '/@typescript' --exclude '.bin' \
    --exclude '.DS_Store' --exclude '*.map' "$work/runtime/node_modules/" "$resources/runtime/node_modules/"
find "$resources" -type d -exec chmod 755 {} +
find "$resources" -type f -exec chmod 644 {} +
if [[ -n $(find "$resources" \( -name .env -o -name '*.node' -o -name '*.sqlite*' -o -name 'channels.json' \
    -o -name 'browser-accounts.json' -o -name 'bluesky-oauth.json' -o -name 'video-plan.json' \
    -o -name '*.key' -o -name '*.pem' \) -print -quit) ]]; then
    echo "Unexpected data or native dependency in application." >&2
    exit 1
fi
/usr/bin/codesign --force --sign - --timestamp=none "$app"
/usr/bin/codesign --verify --deep --strict --all-architectures --verbose=2 "$app"
"$dmgbuild" -s dmg.py -Dstage="$work" "PostHub $version" "$out/$name.dmg"
mkdir -m 755 "$work/installer"
mv "$app" "$work/installer/"
/usr/bin/pkgbuild --analyze --root "$work/installer" "$work/components.plist"
plutil -replace 0.BundleIsRelocatable -bool NO "$work/components.plist"
plutil -replace 0.BundleOverwriteAction -string upgrade "$work/components.plist"
/usr/bin/pkgbuild --root "$work/installer" --component-plist "$work/components.plist" \
    --install-location /Applications --identifier io.github.felixjiashengfu.posthub.pkg \
    --version "$version" --ownership recommended "$out/$name.pkg"
(cd "$out" && /usr/bin/shasum -a 256 "$name.dmg" "$name.pkg" > SHA256SUMS.txt)
cd "$work/source"
packaging/macos/verify.sh "$out"
echo "Built $out/$name.dmg and $out/$name.pkg"
