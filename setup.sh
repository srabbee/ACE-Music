#!/bin/sh
# Set up ACE Music Studio on an Apple-chip Mac, in the folder this script is in.
# It downloads the ACE Music V1 Flash program (checked against its published checksum),
# its source code at the same version, a Python environment, and the model files (about 10 GB).
set -eu
HERE=$(cd "$(dirname "$0")" && pwd -P)
VERSION=v0.1.1
UPSTREAM=ACE-Music/ACE-Music-V1-Flash
cd "$HERE"

[ "$(uname -s)-$(uname -m)" = Darwin-arm64 ] || { echo "This needs a Mac with an Apple chip (M1 or newer)."; exit 1; }
command -v uv >/dev/null || { echo "Install uv first: https://docs.astral.sh/uv/"; exit 1; }

# 1. The acemusic program, checked against its checksum.
mkdir -p bin dl
asset=acemusic-darwin-arm64.tar.gz
for f in "$asset" "$asset.sha256"; do
    curl -fsSL --retry 3 -o "dl/$f" "https://github.com/$UPSTREAM/releases/download/$VERSION/$f"
done
[ "$(awk 'NR==1{print $1}' "dl/$asset.sha256")" = "$(shasum -a 256 "dl/$asset" | awk '{print $1}')" ] \
    || { echo "Checksum mismatch: the download is not the published file."; exit 1; }
tar -xOf "dl/$asset" acemusic > bin/acemusic
chmod 755 bin/acemusic
xattr -c bin/acemusic 2>/dev/null || true
bin/acemusic --version

# 2. The source code at the same version, and its Python environment (MLX).
[ -d repo ] || git clone --depth 1 --branch "$VERSION" "https://github.com/$UPSTREAM.git" repo
(cd repo && UV_PROJECT_ENVIRONMENT="$HERE/venv" uv sync --frozen --extra mlx --python 3.13)

# 3. The model files for this Mac (about 10 GB; run again to continue a stopped download).
bin/acemusic download --models "$HERE/models"

echo "Done. Start it with: $HERE/start.sh"
