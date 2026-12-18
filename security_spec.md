# Security Specification — बचत (BACHAT)

## 1. Data Invariants
1. **No Self-Assigned Roles**: A user creating `/users/{uid}` cannot assign `super_admin` or `staff` unless either (a) `/group_settings/config` does not yet exist and they are atomically completing Initial Super Admin Setup (`existsAfter(/databases/$(database)/documents/group_settings/config)`), OR (b) a verified `/account_invites/{email}` document exists with `status == 'pending'` matching their verified `request.auth.token.email` and requested `role`.
2. **Member PII & Financial Isolation**: Members can only read/list documents in `members`, `monthly_savings_dues`, `savings_transactions`, `loan_applications`, `loans`, `repayment_schedules`, `loan_repayments`, `member_payment_submissions`, and `notifications` where `ownerUid == request.auth.uid` / `member_id == userDoc().memberId` (or `linkedUid == request.auth.uid` on `members`). Members cannot read `cash_bank_transactions`, `audit_logs`, `staff_permissions`, or other members' records.
3. **Immutable Financial Ledger & Approved Payment Lock**: Documents in `savings_transactions`, `loan_repayments`, `cash_bank_transactions`, `audit_logs`, `member_payment_submissions` (delete disabled, `APPROVED` / `REJECTED` / `accounting_posted == true` locked against modification), and `members` can never be deleted (`allow delete: if false`). Corrections use reversal/adjustment entries.
4. **Staff Least-Privilege Enforcement**: Staff members must have `staff_permissions/{uid}.isActive == true` and the exact granular boolean permission (`canViewMembers`, `canAddMembers`, `canRecordSavings`, `canRecordRepayments`, `canViewLoans`, `canApproveLoans`, `canDisburseLoans`, `canVerifyPayments`, `canViewReports`, `canExportReports`, `canManageSettings`) verified inside Firestore rules.
5. **Strict Server Timestamps & Schema Validation**: Every `create` verifies `createdAt == request.time` (or `submitted_at == request.time`), `keys().hasAll(...) && keys().hasOnly(...)`, string length bounds, valid integer paise amounts, and `total_amount == savings_amount + principal_amount + interest_amount + other_charges`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Signup**: Member attempts to create `/users/{uid}` with `role: "super_admin"` after `group_settings/config` already exists and without an invite.
2. **Role Self-Upgrade on Update**: Member attempts to update `/users/{uid}` changing `role` from `"member"` to `"super_admin"`.
3. **Unverified Email Access**: Unauthenticated or unverified-email user (`email_verified: false`) attempts to write to `members` or `users`.
4. **Shadow Field Injection**: Authenticated user includes `"isApprovedOverride": true` in a `/loan_applications` create payload.
5. **Member Cross-Read (PII Leak)**: Member A attempts `get(/members/BCH002)` or `list(/savings_transactions)` or `get(/member_payment_submissions/sub_B)` without ownership.
6. **Member Direct Loan/Payment Self-Approval**: Member updates their own `/loan_applications/{appId}` setting `status: "approved"` or `/member_payment_submissions/{id}` setting `status: "APPROVED"` / `accounting_posted: true`.
7. **Staff Unauthorized Loan/Payment Approval**: Staff user with `canApproveLoans: false` or `canVerifyPayments: false` attempts to approve a loan or verify a payment submission.
8. **Financial Ledger Tampering / Deletion**: Even a Super Admin attempts `delete(/savings_transactions/{txId})`, `delete(/member_payment_submissions/{id})`, or `update(/audit_logs/{logId})`.
9. **Member Deletion**: Admin attempts `delete(/members/{memberId})`.
10. **Path Variable ID Poisoning**: User attempts to write to `/members/invalid id with spaces and 200 chars...`.
11. **Timestamp Forgery**: User submits `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
12. **Staff Permission Escalation**: Staff user attempts to write to `/staff_permissions/{uid}` granting themselves `canDisburseLoans: true` or `canVerifyPayments: true`.
13. **Approved Payment Tampering**: Member or Admin attempts to alter an already `APPROVED` (`accounting_posted: true`) entry in `/member_payment_submissions/{id}`.

