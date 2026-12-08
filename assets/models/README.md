# Website 3D Assets

The browser simulator uses the GLB models referenced in `js/modelAssets.js`.

The asset manifest, `PHASE19_ASSET_MANIFEST.json`, records each model's source URL, license, expected file size, and SHA-256 hash. `SOURCES.md` documents the source and license information.

During the GitHub Pages build, the website workflow prepares the required model files and verifies them against the manifest before publishing. The verified files are included in the deployed website, so visitors do not need to install or manually fetch individual 3D models.

The GLB binaries are not stored in Git. The manifest and source records are kept here to document provenance and let the website build validate the assets it publishes.
