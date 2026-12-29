#!/bin/sh
set -eu

# A concurrent check can advance the default store and invalidate a running
# test suite. Blood serializes tests within each package's dedicated slot.
# An explicit store is incompatible with --slot and takes precedence.
if [ -n "${BLOOD_DB:-}" ]; then
  exec blood test
fi
exec blood --slot bloodform-tests test
