# Firestore Cloud Save Security Specification (Phase 0)

## 1. Data Invariants

1. Every document in `/cloudSaves/{saveId}` MUST belong strictly to its creator (`ownerId == request.auth.uid`) and require an authenticated, email-verified user (`request.auth.token.email_verified == true`).
2. `saveId` MUST pass strict ID validation (`^[a-zA-Z0-9_-]+$`, `<= 128` chars) and bind deterministically to the owner (`{uid}_{slotId}`).
3. `ownerId`, `slotId`, and `createdAt` MUST remain immutable across updates (`createdAt == request.time` on create; `updatedAt == request.time` on create and update).
4. Numeric progression fields (`level`, `highScore`, `bestScoreStory`, `bestScoreArena`, `bestScoreSandbox`, `hp`, `maxHp`, `shardsCollected`, `syncVersion`) MUST be integers within strict non-negative bounds (`maxHp >= 1`, `unlockedLevels.size() >= 1 && <= 32`).
5. No shadow/ghost keys or oversized strings are permitted (`keys().hasAll(...) && keys().hasOnly(...)` on create; `affectedKeys().hasOnly(...)` + full entity validator on update).
6. Nested `settings` map MUST contain strictly the 8 validated keys (`eco30Fps`, `sunlightContrast`, `layoutMode`, `themePreference`, `preferredDimension`, `qualityTier`, `audioVolume`, `muted`) with enum regex checks and `audioVolume` integer bounded to `0..100`.

## 2. Dirty Dozen Adversarial Payloads (All Must Result in PERMISSION_DENIED)

1. Unauthenticated read/write to `/cloudSaves/{uid}_primary`.
2. Unverified email user (`email_verified: false`) attempting create or read.
3. Cross-user identity spoofing: User B setting `ownerId: UserA` when creating `/cloudSaves/UserA_primary`.
4. Cross-user read/list scraping: User B running `list` without `ownerId == UserB` or requesting `get` on User A's save.
5. Oversized / poisoned document ID (`saveId` > 128 chars or containing spaces/slashes).
6. Ghost/shadow field injection (`isAdmin: true` or `extra: "junk"` on document or inside `settings`) on `create` or `update`.
7. Mutating immutable `ownerId` or `createdAt` on `update`.
8. Client-spoofed timestamp (`updatedAt` != `request.time`).
9. Unbounded `unlockedLevels` array (`size > 32`) or empty array (`size == 0`) or wrong first-element type (`["bad"]`).
10. Negative or overflowing scores (`highScore: -10` or `highScore: 1e15`), `maxHp: 0`, or out-of-range `settings.audioVolume` (`-1` or `150`) / invalid `settings.layoutMode`.
11. Regression bypass attempt via `affectedKeys` injection of an unauthorized key (`slotId` change).
12. Accessing undeclared collections (`/test/connection`, `/users/abc`, `/admin/config`).
