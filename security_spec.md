# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any path outside the explicit `/users/{userId}` tree is unconditionally denied (`allow read, write: if false`).
2. **Strict Ownership**: Every document under `/users/{userId}` belongs exclusively to `userId == request.auth.uid`. Cross-user reads, lists, creates, updates, and deletes are forbidden.
3. **Verified Identity for Writes**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **PII Isolation**: User email is isolated inside `/users/{userId}/private/info` — never exposed inside shared collections or blanket-readable profiles.
5. **Relational Master Gate**: Subcollection creates, updates, and deletes verify parent ownership (`exists` / `get` on `/users/$(userId)`).
6. **Immutable Identity & Timestamps**: `ownerId`, `itemId`, and `createdAt` cannot change after creation. `createdAt` and `updatedAt` must strictly equal `request.time`.
7. **Strict Keys & Bounds**: Every string, map, and array is bounded by size limits, and document IDs match `^[a-zA-Z0-9_\-]+$`.
8. **Append-Only Audit Log**: `/users/{userId}/loginEvents/{eventId}` forbids `update` and `delete`.

## 2. The "Dirty Dozen" Malicious Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated profile read**: `GET /users/alice` with `auth = null`.
2. **Cross-user profile read**: `GET /users/alice` as `bob`.
3. **Cross-user PII leak**: `GET /users/alice/private/info` as `bob`.
4. **Spoofed ownerId on create**: `CREATE /users/bob` with `{ ownerId: "alice", ... }`.
5. **Shadow/Ghost field injection on create**: `CREATE /users/bob` with extra field `isAdmin: true`.
6. **Unverified email write**: `CREATE /users/bob` with `email_verified: false`.
7. **Poisoned document ID**: `CREATE /users/bob/studyItems/bad$id/../../../x` or ID > 128 chars.
8. **Invalid kind enum in StudyItem**: `CREATE /users/bob/studyItems/item-1` with `{ kind: "admin_override" }`.
9. **Client-forged createdAt timestamp**: `CREATE /users/bob/studyItems/item-1` with `createdAt: "2020-01-01"`.
10. **Immutable field mutation on update**: `UPDATE /users/bob/studyItems/item-1` changing `ownerId` or `createdAt`.
11. **Login event tampering**: `UPDATE` or `DELETE /users/bob/loginEvents/ev-1`.
12. **Unbounded array injection on IQ progress**: `CREATE /users/bob/iqProgress/summary` with 201+ items in `solvedIds` or non-string first element.
