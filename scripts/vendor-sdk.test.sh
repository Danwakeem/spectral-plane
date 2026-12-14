#!/usr/bin/env bash
# scripts/vendor-sdk against a fixture repository and a stub npm that hands over a
# locally built tarball. Nothing is downloaded.
set -u

HERE=$(cd "$(dirname "$0")" && pwd)
TMP=$(mktemp -d "${TMPDIR:-/tmp}/vendor-sdk-test.XXXXXX") || exit 1
trap 'rm -rf "$TMP"' EXIT

NAME=@ui-sdk/web@1.0.0-beta.1
OUT=workers/view/assets/_sdk/$NAME
LIST=packages/core/src/sdk-files.ts

mkdir "$TMP/bin"
# Records its arguments and "downloads" the prepared tarball.
cat >"$TMP/bin/npm" <<'STUB'
#!/usr/bin/env bash
echo "$*" >>"$STUB_DIR/npm-args"
dest=''
while [ $# -gt 0 ]; do
  [ "$1" != --pack-destination ] || dest=$2
  shift
done
cp "$STUB_DIR/pkg.tgz" "$dest/ui-sdk-web-1.0.0-beta.1.tgz"
STUB
chmod +x "$TMP/bin/npm"

passed=0
failed=0
out=''
not_ok() {
  failed=$((failed + 1))
  echo "FAIL: $1"
  printf '%s\n' "$out" | sed 's/^/    /'
}
check() { # check LABEL COMMAND...
  local label=$1
  shift
  if "$@"; then passed=$((passed + 1)); else not_ok "$label"; fi
}

# fixture: a package tree to edit, and a repository with an earlier vendored copy.
fixture() {
  rm -rf "$TMP/package" "$TMP/repo" "$TMP/pkg.tgz" "$TMP/npm-args"
  mkdir -p "$TMP/package/browser/web" "$TMP/repo/$OUT" "$TMP/repo/packages/core/src"
  echo 'export {};' >"$TMP/package/browser/web.js"
  echo 'a {}' >"$TMP/package/browser/web.css"
  echo 'export {};' >"$TMP/package/browser/web/button.js"
  echo licence >"$TMP/package/LICENSE"
  echo '{}' >"$TMP/package/package.json"
  echo old >"$TMP/repo/$OUT/old.js"
  echo old-list >"$TMP/repo/$LIST"
  printf '{"devDependencies":{"@ui-sdk/web":"1.0.0-beta.1"}}\n' >"$TMP/repo/package.json"
}

# pack: build the tarball and lock its real hash.
pack() {
  (cd "$TMP" && tar -czf pkg.tgz package)
  lock "sha512-$(openssl dgst -sha512 -binary "$TMP/pkg.tgz" | openssl base64 -A)"
}
lock() {
  printf '{"packages":{"node_modules/@ui-sdk/web":{"version":"1.0.0-beta.1","integrity":"%s"}}}\n' "$1" \
    >"$TMP/repo/package-lock.json"
}

run() { out=$(STUB_DIR="$TMP" PATH="$TMP/bin:$PATH" "$BASH" "$HERE/vendor-sdk" "$TMP/repo" 2>&1); }

# rejects LABEL MESSAGE: fails saying MESSAGE, and leaves the earlier copy alone.
rejects() {
  if run; then
    not_ok "$1: should fail"
    return
  fi
  case $out in
    *"$2"*) passed=$((passed + 1)) ;;
    *) not_ok "$1: output lacks '$2'" ;;
  esac
  check "$1: earlier copy kept" test -f "$TMP/repo/$OUT/old.js"
  check "$1: list kept" test "$(cat "$TMP/repo/$LIST")" = old-list
}

fixture
pack
check "vendors a good package" run
check "copies the build" cmp -s "$TMP/package/browser/web/button.js" "$TMP/repo/$OUT/browser/web/button.js"
check "copies LICENSE" cmp -s "$TMP/package/LICENSE" "$TMP/repo/$OUT/LICENSE"
check "writes NOTICE with the version" grep -qx 'Version:   1.0.0-beta.1' "$TMP/repo/$OUT/NOTICE"
check "writes NOTICE with the hash" grep -q '^Integrity: sha512-' "$TMP/repo/$OUT/NOTICE"
check "drops the earlier copy" test ! -e "$TMP/repo/$OUT/old.js"
check "leaves out the rest of the package" test ! -e "$TMP/repo/$OUT/package.json"
want="  \"/_sdk/$NAME/LICENSE\",
  \"/_sdk/$NAME/NOTICE\",
  \"/_sdk/$NAME/browser/web.css\",
  \"/_sdk/$NAME/browser/web.js\",
  \"/_sdk/$NAME/browser/web/button.js\","
check "lists exactly the files" test "$(grep '^  "' "$TMP/repo/$LIST")" = "$want"
check "asks the npm registry for the exact version" \
  grep -q '^pack @ui-sdk/web@1.0.0-beta.1 --registry https://registry.npmjs.org ' "$TMP/npm-args"

# Our own look (assets/_sdk/@speck/) is kept, and listed beside the package's files.
fixture
mkdir -p "$TMP/repo/workers/view/assets/_sdk/@speck/look@0.1.0"
echo 'a {}' >"$TMP/repo/workers/view/assets/_sdk/@speck/look@0.1.0/look.css"
pack
check "vendors with our own look beside it" run
check "keeps our own look" test -f "$TMP/repo/workers/view/assets/_sdk/@speck/look@0.1.0/look.css"
check "lists our own look too" grep -qx '  "/_sdk/@speck/look@0.1.0/look.css",' "$TMP/repo/$LIST"

fixture
pack
lock "sha512-AAAA"
rejects "a tarball that does not match the lock file" "integrity mismatch"

fixture
pack
echo tampered >>"$TMP/pkg.tgz"
rejects "a tampered tarball" "integrity mismatch"

fixture
pack
lock "sha1-AAAA"
rejects "a weaker hash" "not sha512"

for name in page.html icon.svg data.json a.JS README; do
  fixture
  echo x >"$TMP/package/browser/$name"
  pack
  rejects "a package holding $name" "file types that may not be served"
done

fixture
ln -s web.js "$TMP/package/browser/link.js"
pack
rejects "a package holding a link" "links or special files"

fixture
echo upstream >"$TMP/package/NOTICE"
pack
rejects "an upstream NOTICE" "upstream now ships a NOTICE"

fixture
rm "$TMP/package/LICENSE"
pack
rejects "no LICENSE" "lacks browser/ or LICENSE"

fixture
echo x >"$TMP/package/browser/a\"b.js"
pack
rejects "a name that would break the list" "unexpected characters"

for spec in '^1.0.0-beta.1' latest '1.x'; do
  fixture
  pack
  printf '{"devDependencies":{"@ui-sdk/web":"%s"}}\n' "$spec" >"$TMP/repo/package.json"
  rejects "the spec $spec" "exact version"
  check "$spec: nothing fetched" test ! -e "$TMP/npm-args"
done

fixture
pack
printf '{"devDependencies":{"@ui-sdk/web":"1.0.0-beta.2"}}\n' >"$TMP/repo/package.json"
rejects "a lock file for another version" "does not lock"

echo "vendor-sdk.test: $passed passed, $failed failed"
[ "$failed" -eq 0 ]
