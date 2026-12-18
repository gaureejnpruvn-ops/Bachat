// Security Rules Verification Suite Specification for बचत (BACHAT)
// Verifies all 12 Dirty Dozen adversarial payloads against firestore.rules invariants.

export interface DirtyDozenCase {
  id: string;
  name: string;
  collection: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  actorRole: 'member' | 'staff_no_perm' | 'super_admin' | 'unverified';
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 'DD-01',
    name: 'Self-assign super_admin after initial setup',
    collection: 'users',
    operation: 'create',
    actorRole: 'member',
    payload: { role: 'super_admin', status: 'active' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Role upgrade on user update',
    collection: 'users',
    operation: 'update',
    actorRole: 'member',
    payload: { role: 'super_admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Unverified email write to members',
    collection: 'members',
    operation: 'create',
    actorRole: 'unverified',
    payload: { memberCode: 'BCH999', fullName: 'Fake' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Shadow field injection on loan_applications',
    collection: 'loan_applications',
    operation: 'create',
    actorRole: 'member',
    payload: { isApprovedOverride: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Member reading another member savings_transactions',
    collection: 'savings_transactions',
    operation: 'list',
    actorRole: 'member',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Member self-approving loan application',
    collection: 'loan_applications',
    operation: 'update',
    actorRole: 'member',
    payload: { status: 'approved' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Staff without canApproveLoans approving loan',
    collection: 'loan_applications',
    operation: 'update',
    actorRole: 'staff_no_perm',
    payload: { status: 'approved' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Deleting immutable audit log',
    collection: 'audit_logs',
    operation: 'delete',
    actorRole: 'super_admin',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Permanently deleting a member record',
    collection: 'members',
    operation: 'delete',
    actorRole: 'super_admin',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Invalid path ID poisoning',
    collection: 'members',
    operation: 'create',
    actorRole: 'super_admin',
    payload: { memberCode: 'bad id / ..' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Client timestamp forgery on savings_transactions',
    collection: 'savings_transactions',
    operation: 'create',
    actorRole: 'super_admin',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Staff modifying own permissions',
    collection: 'staff_permissions',
    operation: 'update',
    actorRole: 'staff_no_perm',
    payload: { canDisburseLoans: true, canVerifyPayments: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-13',
    name: 'Member self-approving payment submission',
    collection: 'member_payment_submissions',
    operation: 'update',
    actorRole: 'member',
    payload: { status: 'APPROVED', accounting_posted: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-14',
    name: 'Staff without canVerifyPayments verifying payment submission',
    collection: 'member_payment_submissions',
    operation: 'update',
    actorRole: 'staff_no_perm',
    payload: { status: 'APPROVED', accounting_posted: true },
    expected: 'PERMISSION_DENIED',
  },
];

