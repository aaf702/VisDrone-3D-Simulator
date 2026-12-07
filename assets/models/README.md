# 3D Model Assets

The simulator references nine GLB files through \`js/modelAssets.js\`. Their source URLs, licenses, expected byte sizes, and SHA-256 hashes are recorded in [PHASE19_ASSET_MANIFEST.json](./PHASE19_ASSET_MANIFEST.json). See [SOURCES.md](./SOURCES.md) for the source and license notes.

The website build downloads the exact files listed in the manifest and verifies each download before publishing the site. The local Windows launcher uses the same manifest to download missing files and validate existing copies.

The eight Tevy models are listed as CC0 1.0 on their individual source pages. The quadcopter source is listed as CC0/public domain. The deployed website serves verified copies, so visitors do not depend on the original model hosts at runtime.

The GLB binaries are excluded from Git to keep the repository small. They are retrieved when building the website or preparing a local installation.
