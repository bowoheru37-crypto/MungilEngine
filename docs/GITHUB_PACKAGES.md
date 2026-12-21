# GitHub Packages — MungilEngine

MungilEngine publishes its server/container distribution to GitHub Container Registry (GHCR), attached to the canonical source repository:

- Repository: https://github.com/bowoheru37-crypto/MungilEngine
- Image: `ghcr.io/bowoheru37-crypto/mungilengine`
- Moving channel: `main`
- Immutable commit tag: `sha-<full-commit-sha>`

## Automatic publishing

The `Publish MungilEngine Container Package` workflow runs only after the `Mungil Web & TypeScript CI` workflow completes successfully for a push to the canonical `main` branch. It checks out the exact SHA tested by that CI run; it does not publish a later or unverified branch head.

Each successful publication updates the `main` tag and adds a commit-specific `sha-...` tag. The commit tag is the reproducible pin; consumers that want automatic updates can follow `main`. A failed, cancelled, pull-request, or non-main CI run cannot publish a package.

The build uses the repository Dockerfile and committed Bun lockfile. BuildKit SBOM and provenance attestations are enabled. Publishing uses the workflow-scoped `GITHUB_TOKEN` with only `contents: read` and `packages: write`; no personal access token or long-lived registry secret is required.

## Private access and team sharing

The workflow does not change package visibility or grant access to users. Keep the GHCR package **Private** and, after its first successful publication, open the package settings under the GitHub account/org Packages page:

1. Open the `mungilengine` container package.
2. In **Package settings → Manage access**, grant the intended team or repository access.
3. Prefer inheriting access from the canonical repository where that option is available.
4. Confirm that only the intended team can read the package. Do not make it public merely to simplify pulls.

Repository collaborators who need to pull the image should authenticate with a GitHub identity/token that has `read:packages` and access to the private package. CI in the same repository can use `GITHUB_TOKEN` with `packages: read`.

## Pull and pin

```sh
docker pull ghcr.io/bowoheru37-crypto/mungilengine:main
docker pull ghcr.io/bowoheru37-crypto/mungilengine:sha-<full-commit-sha>
```

Use the immutable SHA tag for deployments that require reproducibility. The `main` tag is intentionally mutable and tracks the newest successfully validated main commit.

## Release and safety boundaries

- This package is the existing Docker/Cloud Run server distribution; it does not claim to publish npm, Maven, Kotlin, C99, WASM, or language SDK packages that are not currently configured as distributable libraries.
- Package publication is separate from production deployment. It does not deploy to Vercel or Cloud Run and does not change production secrets.
- The workflow must be observed succeeding before the package can be considered available. The first successful run creates the package; team access must then be checked in GitHub package settings.
- If the Web CI workflow is renamed, update the exact name in the `workflow_run.workflows` filter.
