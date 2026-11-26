# JOBORA AI Security Specification (Firestore Rules TDD)

## Data Invariants
1. **Strict Tenant Isolation**: Every document under `/users/{userId}` and its subcollections (`knowledge`, `tracks`, `masterCvs`, `jobs`, `applications`, `documents`, `emails`, `interviews`, `agentTasks`, `notifications`, `auditLogs`) is readable and writable ONLY by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`), with `ownerId == request.auth.uid` verified on subcollection payloads.
2. **PII & Private Document Isolation**: Admins cannot read or write private user CVs (`masterCvs`), private emails (`emails`), or personal knowledge profiles (`knowledge`). Admins only manage `/admins/{uid}` and `/platformConfig/{configId}`.
3. **Temporal & Immutability Integrity**: `createdAt` must equal `request.time` on creation and never change on update. `updatedAt` must equal `request.time` on both create and update. `auditLogs` are append-only (no client update or delete).
4. **Terminal State Locking**: Applications with `stage == 'Closed'` and AgentTasks with `status in ['completed', 'cancelled']` cannot be mutated by non-admin client writes.
5. **Anti-Shadow-Field & Size Bounds**: Every create validates required keys (`hasAll`) and allowed keys (`hasOnly`), strict types, and maximum string/array bounds.

## The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-Tenant Profile Read**: User B (`uid_b`) requests `get /users/uid_a`.
2. **Cross-Tenant Subcollection List**: User B (`uid_b`) queries `list /users/uid_a/applications`.
3. **OwnerId Spoofing on Create**: User B creates `/users/uid_b/jobs/j1` with `ownerId: "uid_a"`.
4. **Unverified Email Spoofing**: User with `email: "agimuche1@gmail.com"` and `email_verified: false` attempts write to `/platformConfig/default`.
5. **Shadow Field Injection on Profile Create**: User A creates `/users/uid_a` with extra key `isAdmin: true`.
6. **Privilege Escalation via Profile Update**: User A updates `/users/uid_a` attempting to alter `uid` or `createdAt`.
7. **Timestamp Forgery**: User A creates `/users/uid_a/tracks/t1` with client-supplied `createdAt` instead of `request.time`.
8. **ID Poisoning**: User A attempts `create /users/uid_a/jobs/<1500_char_id>` or invalid characters `../etc/passwd`.
9. **Resource Exhaustion (1MB String)**: User A submits `summary` > 2000 chars or `desiredTitles` array > 25 items.
10. **Audit Log Tampering**: User A attempts `update` or `delete` on `/users/uid_a/auditLogs/log1`.
11. **Terminal State Bypass**: User A attempts to mutate an `agentTask` already in `status: "completed"`.
12. **Admin Config Tampering by Regular User**: Non-admin User B attempts `write` on `/platformConfig/default`.
