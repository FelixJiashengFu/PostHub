#!/bin/bash
set -euo pipefail
out="${1:?usage: packaging/macos/verify.sh OUTPUT_DIRECTORY}"
version=$(node -p "require('./package.json').version")
name="PostHub-v$version-macOS-Universal"
work=$(mktemp -d "${TMPDIR:-/tmp}/PostHubCheck.XXXXXXXX")
mounted=0
cleanup(){
    if [[ $mounted == 1 ]]; then /usr/bin/hdiutil detach "$work/image" || return; fi
    rm -rf -- "$work"
}
trap cleanup EXIT
(cd "$out" && /usr/bin/shasum -a 256 -c SHA256SUMS.txt)
/usr/bin/hdiutil verify "$out/$name.dmg"
/usr/bin/hdiutil attach -nobrowse -readonly -mountpoint "$work/image" "$out/$name.dmg"
mounted=1
test "$(readlink "$work/image/Applications")" = /Applications
/usr/sbin/pkgutil --expand-full "$out/$name.pkg" "$work/installer"
grep -F 'install-location="/Applications"' "$work/installer/PackageInfo" >/dev/null
test ! -e "$work/installer/Scripts"
for app in "$work/image/PostHub.app" "$work/installer/Payload/PostHub.app"; do
    /usr/bin/codesign --verify --deep --strict --all-architectures --verbose=2 "$app"
    test "$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")" = "$version"
    for binary in MacOS/PostHub Helpers/node; do
        for arch in arm64 x86_64; do
            /usr/bin/lipo "$app/Contents/$binary" -verify_arch "$arch"
        done
    done
    test -f "$app/Contents/Resources/runtime/dist/index.html"
    test -f "$app/Contents/Resources/runtime/mcp/index.mjs"
    test -f "$app/Contents/Resources/runtime/server/index.mjs"
done
diff -qr "$work/image/PostHub.app" "$work/installer/Payload/PostHub.app"
echo "Verified matching PostHub $version packages for arm64 and x86_64"
