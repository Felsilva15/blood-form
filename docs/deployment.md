# Publishing BloodForm

Push to [`main`](https://github.com/Felsilva15/blood-form/tree/main) to update
[BloodForm](https://bloodform.silvafelipe.dev/). Hostinger watches that branch directly through
its GitHub connection. Leave the old GitHub Actions workflow disabled.

## Hostinger settings

| Setting          | Value                                 |
| ---------------- | ------------------------------------- |
| Repository       | `Felsilva15/blood-form`               |
| Branch           | `main`, automatic deployments enabled |
| Framework        | Vite                                  |
| Node.js          | 24                                    |
| Package manager  | pnpm                                  |
| Project root     | Repository root                       |
| Build script     | `build:hostinger`                     |
| Output directory | `site`                                |

Hostinger installs dependencies from the lockfile and runs [the build script](../scripts/hostinger.sh).
The Linux x64 build verifies the SHA-256 checksums of Blood 0.0.25 and the Zig 0.15.2 toolchain.
Blood compiles the kernel and workbench from source using the bundled Clang and WebAssembly linker.
The build runs Blood checks and lint, both module policy checks, TypeScript checks, and the model
and export tests against the compiled modules. Run `pnpm verify` locally for native Blood tests and
the full Chrome suite.

Hostinger serves Vite’s small `index.html` and its `assets/` directory so messaging apps can
read the Open Graph tags without downloading the workbench. The [share image](https://bloodform.silvafelipe.dev/bloodform-share.png)
is a 1200 × 630 PNG. To regenerate it from the Home impeller sample, run `pnpm artwork:share`
after a local build and commit `public/bloodform-share.png`. The ZIP still contains the
self-contained `BloodForm.html` for offline use.

Hostinger also publishes the [gallery](https://bloodform.silvafelipe.dev/gallery/),
[offline ZIP](https://bloodform.silvafelipe.dev/BloodForm.zip), licenses and
[version file](https://bloodform.silvafelipe.dev/version.txt) from `site/`.
The version is the Git commit when the build has Git metadata, or the workbench SHA-256 checksum
for an archive build. The optional local design agent stays on the development server.

## Checking a release

In Hostinger, open the deployments for `bloodform.silvafelipe.dev` and check the commit and build log.
A failed build leaves the last successful release live. Retry a transient failure from Hostinger.
To undo a published change, revert that commit on `main` and push the revert.
