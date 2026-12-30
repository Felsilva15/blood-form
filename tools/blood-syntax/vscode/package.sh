#!/bin/sh
set -eu

icon=false
if [ "${1:-}" = --icon ]; then
  icon=true
  shift
fi
case "${1:-}" in
  /*.vsix) out=$1 ;;
  *.vsix) out=$PWD/$1 ;;
  *) echo "Usage: sh $0 [--icon] /path/to/extension.vsix" >&2; exit 2 ;;
esac

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/blood-syntax.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
cd "$work"
mkdir extension

if [ "$icon" = true ]; then
  cp "$here/icon/package.json" "$here/icon/blood.svg" "$here/icon/blood-lock.svg" \
    "$here/icon/blood-lock.tmLanguage.json" "$here/icon/blood-lock.configuration.json" \
    "$here/icon/README.md" "$here/../../../LICENSE" extension/
  npm install --ignore-scripts --no-audit --no-fund --no-save --prefix "$PWD" @vscode/vsce@4.1.1
  cd extension
  ../node_modules/.bin/vsce package --no-dependencies --out "$out"
  exit 0
fi

# Blood v0.0.25, matching the project's compiler. Only declarative editor files.
revision=427981f4d5a53da52eaa1f70b75170bd23c2de46
base=https://raw.githubusercontent.com/anomalyco/blood/$revision/editors/textmate
for file in package.json blood.tmLanguage.json language-configuration.json LICENSE README.md; do
  curl -fsS --retry 2 "$base/$file" -o "extension/$file"
done

npm install --ignore-scripts --no-audit --no-fund --no-save --prefix "$PWD" \
  @vscode/vsce@4.1.1 vscode-textmate@9.4.1 vscode-oniguruma@2.0.1
node "$here/check.mjs" "$PWD/extension"
cd extension
../node_modules/.bin/vsce package --no-dependencies --out "$out"
