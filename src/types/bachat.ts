export type UserRole = 'super_admin' | 'staff' | 'member';
export type AccountStatus = 'active' | 'inactive';
export type PaymentMode = 'cash' | 'upi' | 'bank_transfer' | 'other';
export type DueStatus = 'paid' | 'partial' | 'pending' | 'overdue';
export type LoanAppStatus = 'submitted' | 'under_review' | 'approved' | 'rejected' | 'disbursed' | 'closed';
export type InterestMethod = 'flat' | 'reducing' | 'custom';
export type RepaymentFrequency = 'monthly' | 'biweekly' | 'weekly';
export type LoanStatus = 'active' | 'closed' | 'overdue';
export type RepaymentType = 'regular' | 'partial' | 'advance' | 'early_closure' | 'reversal';

export type MemberDocType = 'aadhaar' | 'pan' | 'bank_passbook' | 'passport_photo';
export type MemberLoginStatus = 'unregistered' | 'pending_approval' | 'active' | 'locked' | 'pin_reset_required';

export interface StaffPermissionFlags {
  canViewMembers: boolean;
  canAddMembers: boolean;
  canRecordSavings: boolean;
  canRecordRepayments: boolean;
  canViewLoans: boolean;
  canApproveLoans: boolean;
  canDisburseLoans: boolean;
  canVerifyPayments: boolean;
  canViewReports: boolean;
  canExportReports: boolean;
  canManageSettings: boolean;
}

export interface PreAuthorizedAdmin {
  slot: 1 | 2;
  fullName: string;
  mobile: string;
  email: string;
  activated: boolean;
  activatedUid?: string;
}

export interface UserAccount {
  uid: string;
  email: string;
  mobile?: string;
  fullName: string;
  role: UserRole;
  memberId?: string;
  memberCode?: string;
  status: AccountStatus;
  emailVerified?: boolean;
  pinActivated?: boolean;
  pinResetRequired?: boolean;
  pinLockedUntil?: number | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AccountInvite {
  id: string;
  email: string;
  mobile?: string;
  role: UserRole;
  fullName: string;
  memberId?: string;
  memberCode?: string;
  status: 'pending' | 'claimed' | 'revoked';
  claimedUid?: string;
  presetPermissions?: StaffPermissionFlags;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MemberDocument {
  id: string;
  memberId: string;
  memberCode: string;
  docType: MemberDocType;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  aadhaarMasked?: string;
  firebaseStoragePath?: string;
  uploadedBy: string;
  uploadedAt: string;
}

export interface DocumentAccessLog {
  id: string;
  docId: string;
  memberId: string;
  memberCode: string;
  docType: MemberDocType;
  action: 'upload' | 'view' | 'download';
  viewerUid: string;
  viewerName: string;
  viewerRole: UserRole;
  accessedAt: string;
}

export interface Member {
  id: string;
  memberCode: string;
  fullName: string;
  mobile: string;
  email: string;
  address: string;
  joiningDate: string; // YYYY-MM-DD
  monthlySavingsPaise: number;
  status: AccountStatus;
  hasLoginAccount: boolean;
  loginStatus?: MemberLoginStatus;
  linkedUid: string;
  aadhaarMasked?: string;
  photoDocId?: string;
  aadhaarDocId?: string;
  panDocId?: string;
  passbookDocId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MonthlySavingsDue {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  ownerUid: string;
  financialYear: string;
  periodKey: string; // YYYY-MM
  dueDate: string; // YYYY-MM-DD
  expectedPaise: number;
  paidPaise: number;
  status: DueStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SavingsTransaction {
  id: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  ownerUid: string;
  dueId: string;
  periodKey: string;
  financialYear: string;
  amountPaise: number; // positive for collection, negative for reversal
  paymentMode: PaymentMode;
  referenceNo: string;
  paymentDate: string; // YYYY-MM-DD
  receiptNo: string;
  entryType: 'collection' | 'reversal';
  reversedTxId?: string;
  remarks: string;
  recordedBy: string;
  createdAt?: unknown;
}

export interface LoanApplication {
  id: string;
  applicationNo: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  ownerUid: string;
  requestedPaise: number;
  purpose: string;
  requestedTenureMonths: number;
  preferredInterestRate: number;
  applicationDate: string; // YYYY-MM-DD
  remarks: string;
  status: LoanAppStatus;
  approvedPaise?: number;
  approvedRate?: number;
  approvedTenureMonths?: number;
  interestMethod: InterestMethod;
  reviewedBy?: string;
  reviewRemarks?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Loan {
  id: string;
  loanNo: string;
  applicationId: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  ownerUid: string;
  financialYear: string;
  principalPaise: number;
  annualInterestRate: number;
  monthlyInterestRate: number;
  interestMethod: InterestMethod;
  tenureMonths: number;
  repaymentFrequency: RepaymentFrequency;
  emiPaise: number;
  totalInterestPaise: number;
  totalPayablePaise: number;
  principalPaidPaise: number;
  interestPaidPaise: number;
  outstandingPrincipalPaise: number;
  outstandingInterestPaise: number;
  disbursementDate: string;
  firstRepaymentDate: string;
  disbursementMode: PaymentMode;
  status: LoanStatus;
  disbursedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RepaymentScheduleItem {
  id: string;
  loanId: string;
  loanNo: string;
  memberId: string;
  ownerUid: string;
  installmentNo: number;
  dueDate: string;
  openingPrincipalPaise: number;
  principalDuePaise: number;
  interestDuePaise: number;
  totalDuePaise: number;
  closingPrincipalPaise: number;
  principalPaidPaise: number;
  interestPaidPaise: number;
  status: DueStatus;
  paidDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LoanRepayment {
  id: string;
  loanId: string;
  loanNo: string;
  memberId: string;
  memberCode: string;
  memberName: string;
  ownerUid: string;
  financialYear: string;
  amountPaise: number;
  principalAllocatedPaise: number;
  interestAllocatedPaise: number;
  paymentMode: PaymentMode;
  referenceNo: string;
  paymentDate: string;
  receiptNo: string;
  repaymentType: RepaymentType;
  reversedRepaymentId?: string;
  remarks: string;
  recordedBy: string;
  createdAt?: unknown;
}

export type CashBankCategory =
  | 'opening_balance'
  | 'savings_collection'
  | 'loan_disbursement'
  | 'principal_recovery'
  | 'interest_collection'
  | 'other_receipt'
  | 'other_payment'
  | 'reversal';

export interface CashBankTransaction {
  id: string;
  txDate: string;
  financialYear: string;
  accountType: 'cash' | 'bank';
  category: CashBankCategory;
  direction: 'inflow' | 'outflow';
  amountPaise: number;
  memberId?: string;
  loanId?: string;
  referenceId?: string;
  particulars: string;
  recordedBy: string;
  createdAt?: unknown;
}

export interface GroupSettings {
  groupName: string;
  groupTagline: string;
  groupAddress: string;
  groupLogoText?: string;
  financialYear: string;
  standardMonthlySavingsPaise: number;
  collectionDueDay: number;
  defaultInterestRate: number;
  defaultInterestMethod: InterestMethod;
  repaymentFrequency: RepaymentFrequency;
  currency: string;
  dateFormat: string;
  openingCashPaise: number;
  openingBankPaise: number;
  initialSetupCompleted: boolean;
  primaryAdminUid: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffPermission extends StaffPermissionFlags {
  userId: string;
  email: string;
  fullName: string;
  isActive: boolean;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  targetUid: string;
  targetRole: 'all_admins' | 'member' | 'staff';
  memberId?: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  txId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  previousValue: string;
  newValue: string;
  txDate: string;
  remarks: string;
  createdAt?: unknown;
}

export type PaymentSubmissionStatus =
  | 'SUBMITTED'
  | 'UNDER VERIFICATION'
  | 'APPROVED'
  | 'REJECTED'
  | 'CORRECTION REQUIRED';

export interface MemberPaymentSubmission {
  id: string;
  submission_id: string;
  member_id: string;
  member_code: string;
  member_name: string;
  payment_month: string; // YYYY-MM
  payment_reference_no: string;
  payment_date: string; // YYYY-MM-DD
  savings_amount: number; // paise
  principal_amount: number; // paise
  interest_amount: number; // paise
  other_charges: number; // paise
  total_amount: number; // paise
  loan_id?: string;
  loan_no?: string;
  transaction_id: string;
  payment_mode: PaymentMode;
  attachment_path?: string;
  attachment_file_name?: string;
  attachment_mime_type?: string;
  remarks: string;
  status: PaymentSubmissionStatus;
  submitted_at: string;
  submitted_by: string;
  verified_by?: string;
  verified_by_name?: string;
  verified_at?: string;
  verification_remarks?: string;
  rejection_reason?: string;
  accounting_posted: boolean;
  official_transaction_id?: string;
  official_receipt_no?: string;
  official_savings_tx_id?: string;
  official_repayment_id?: string;
  official_other_charge_tx_id?: string;
  allocation_mismatch_flag?: boolean;
  allocation_mismatch_note?: string;
  updated_at?: string;
}
