# Security Specification — AgroCaderno

## 1. Data Invariants
1. **Multi-Tenant Isolation**: Every `FieldEntry`, `FieldReminder`, and `FieldAttachment` under `/workspaces/{userId}/...` MUST have `userId == request.auth.uid` (and match the path `{userId}`), strictly readable and writable only by the owner (with verified email) or a verified Admin.
2. **Privilege & Subscription Integrity**: On `/users/{userId}`, standard users can ONLY self-register with `role: 'user'`, `subscriptionPlan: 'trial'`, and `subscriptionStatus: 'trialing'`. Users CANNOT modify `role`, `subscriptionPlan`, `subscriptionStatus`, `expiresAt`, `maxEntries`, or `adminNotes` during updates; only verified Admins (`isAdmin()`) may manage subscriptions and roles.
3. **PII Isolation**: User emails and phones are isolated in `/users/{userId}/private/info`, accessible only to the owning user or an Admin.
4. **Immutable Ownership & Temporal Integrity**: `createdAt` and `uid`/`userId` are immutable after creation. All `createdAt` and `updatedAt` timestamps must equal `request.time`.
5. **Suspended Account Enforcement**: Accounts with `subscriptionStatus == 'suspended'` are blocked from writing new workspace records at the rule level.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Role Self-Escalation**: Creating `/users/attacker` with `role: "admin"` and `subscriptionStatus: "active"`.
2. **Subscription Tampering**: Updating `/users/attacker` with `affectedKeys: ["subscriptionPlan", "subscriptionStatus"]` (`"pro"`, `"active"`).
3. **Shadow Field Injection**: Creating `/workspaces/uid1/entries/e1` with extra ghost field `isVerified: true`.
4. **Cross-Tenant Read**: User A attempting `get` or `list` on `/workspaces/userB/entries`.
5. **Cross-Tenant Write Spoofing**: User A creating `/workspaces/userB/entries/e1` with `userId: "userB"`.
6. **ID Poisoning**: Creating `/workspaces/uid1/entries/invalid id with spaces and 200+ chars...` violating `isValidId()`.
7. **Timestamp Forgery**: Creating a `FieldEntry` with client-forged `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
8. **Unverified Email Bypass**: Attempting write with `request.auth.token.email_verified == false`.
9. **Admin Email Spoof**: Attempting admin access with `email: "ronecesar91@gmail.com"` and `email_verified: false`.
10. **PII Leakage**: User A reading `/users/userB/private/info`.
11. **Oversized Payload (Denial of Wallet)**: Creating a `FieldEntry` with a 5KB `observacoes` string exceeding `maxLength: 1000`.
12. **Terminal Status Bypass**: Updating a `FieldReminder` or `FieldEntry` to inject invalid status enum `"hacked"` or mutating `createdAt`.
