#!/bin/sh
# Keep WebAssembly-only flags off the native Blood test linker.
exec "$LINKER" --export-memory --allow-undefined-file="$(dirname "$0")/imports.txt" "$@"
