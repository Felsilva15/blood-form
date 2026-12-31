#!/bin/sh
# Hostinger's Linux x64 builder has no system Clang or wasm-ld.
set -eu
cd "$(dirname "$0")/.."
tools=$(mktemp -d "$PWD/.bloodform-build.XXXXXX")
trap 'rm -rf "$tools"' EXIT

download() {
  curl --fail --silent --show-error --location --retry 3 "$1" -o "$tools/$2"
  echo "$3  $tools/$2" | sha256sum -c -
}

download https://github.com/anomalyco/blood/releases/download/v0.0.25/blood-0.0.25-linux-x86_64.tar.gz \
  blood.tgz 0c5e90877eda2a174500dbe02f37b35b0c5e771a7e60919b3eb42cb517fd7e84
tar -xzf "$tools/blood.tgz" -C "$tools"
# The official Zig wheel contains a standalone Clang and WebAssembly linker.
download https://files.pythonhosted.org/packages/db/81/f9f5c7fd68d80b8edff2a641a1c95ac4125356387d298374227040b8e1e8/ziglang-0.15.2-py3-none-manylinux_2_12_x86_64.manylinux2010_x86_64.musllinux_1_1_x86_64.whl \
  zig.whl 806316453d1ede7174ed3fefb8e5348154629089c3bb5fe812dfd0e172fac130
unzip -p "$tools/zig.whl" ziglang/zig > "$tools/zig"
for command in clang wasm-ld; do
  printf '#!/bin/sh\nexec "%s/zig" %s "$@"\n' "$tools" "$command" > "$tools/$command"
done
chmod +x "$tools/zig" "$tools/clang" "$tools/wasm-ld" scripts/link.sh
export PATH="$tools:$PATH" BLOOD_CC="$tools/clang" BLOOD_WASM_LD="$tools/wasm-ld" BLOOD_JOBS=2
blood --version

# Test the compiled modules here. Native tests need development headers and run in pnpm build.
sh scripts/kernel.sh --wasm-only
sh scripts/ui.sh --wasm-only
pnpm build:web
pnpm test

# Messages reads at most 1 MB of HTML. Serve Vite's small entry page online
# and keep the self-contained workbench in the offline download.
mkdir -p site/gallery
cp dist/index.html dist/bloodform-share.png site/
cp brand/mark.png site/apple-touch-icon.png
cp -R dist/assets site/
test "$(wc -c < site/index.html)" -lt 1000000
cp dist/KernelGallery.html site/gallery/index.html
cp LICENSE site/LICENSE.txt
cp dist/THIRD-PARTY-NOTICES.txt site/
zip -q -X -j "$tools/BloodForm.zip" dist/BloodForm.html LICENSE dist/THIRD-PARTY-NOTICES.txt
cp "$tools/BloodForm.zip" site/
git rev-parse --verify HEAD > site/version.txt 2>/dev/null || sha256sum site/index.html > site/version.txt
