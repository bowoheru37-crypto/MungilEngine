# Vercel deployment policy

## Canonical target

- Repository: `bowoheru37-crypto/MungilEngine`
- Vercel project: `mungil-engine` (team `saung4`)
- Do not deploy this repository through duplicate projects such as `mungil-engine-nf8k`.

## Quota-aware release flow

1. Develop each change on a feature branch and open a pull request.
2. Run source validation in GitHub Actions: Web/TypeScript tests, type-check/build, Android CI, security/dependency checks, and any focused regression workflow required by the change.
3. Keep Vercel Preview Deployments disabled on the canonical project to avoid spending the Hobby deployment quota on every PR update.
4. Group independent, review-ready changes into one release PR targeting `main`. Reconcile the release branch with the current `main` first.
5. Merge the release PR once, after exact-head source checks pass. This should cause one production deployment from `main`.
6. Verify that deployment reaches `READY`, then run production smoke checks for health/readiness, key API routes, static assets, and the changed feature paths.
7. Record the deployed commit SHA and deployment URL. Do not retry a failed quota-limited deployment repeatedly; wait for the rolling quota window or use an approved plan change.

## Safety rules

- A Vercel quota failure is a deployment blocker, not a source-test failure.
- A green GitHub Actions run does not prove production deployment or live integration acceptance.
- Never merge an untested combined head merely because the component PR heads passed independently.
- Keep secrets in Vercel Sensitive environment variables. Never commit token values or print them in CI logs.
- Do not use another Vercel project to bypass the canonical project's quota.
