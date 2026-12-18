import type {
  AccountInvite,
  AuditLog,
  CashBankCategory,
  CashBankTransaction,
  DocumentAccessLog,
  GroupSettings,
  InterestMethod,
  Loan,
  LoanAppStatus,
  LoanApplication,
  LoanRepayment,
  Member,
  MemberDocType,
  MemberDocument,
  MemberPaymentSubmission,
  MonthlySavingsDue,
  NotificationItem,
  PaymentMode,
  PaymentSubmissionStatus,
  PreAuthorizedAdmin,
  RepaymentFrequency,
  RepaymentScheduleItem,
  RepaymentType,
  SavingsTransaction,
  StaffPermission,
  StaffPermissionFlags,
  UserAccount,
} from '../types/bachat';

// Session Bearer token held strictly in module memory (never written to localStorage/sessionStorage)
let memoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return memoryAuthToken;
}

export interface BootstrapStatusResponse {
  configured: boolean;
  setupKeyRequired: boolean;
  groupName: string;
  groupTagline: string;
  adminSlots: Array<{ slot: 1 | 2; activated: boolean }>;
}

export interface ServerStateResponse {
  settings: GroupSettings | null;
  preAuthorizedAdmins: PreAuthorizedAdmin[];
  users: UserAccount[];
  invites: AccountInvite[];
  staffPermissions: StaffPermission[];
  members: Member[];
  memberDocuments: MemberDocument[];
  documentAccessLogs: DocumentAccessLog[];
  dues: MonthlySavingsDue[];
  savingsTxs: SavingsTransaction[];
  loanApps: LoanApplication[];
  loans: Loan[];
  schedules: RepaymentScheduleItem[];
  repayments: LoanRepayment[];
  cashBankTxs: CashBankTransaction[];
  memberPaymentSubmissions: MemberPaymentSubmission[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
}

export class ApiError extends Error {
  status: number;
  code?: string;
  lockedUntil?: number;
  constructor(message: string, status: number, code?: string, lockedUntil?: number) {
    super(message);
    this.status = status;
    this.code = code;
    this.lockedUntil = lockedUntil;
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryAuthToken) {
    headers.set('Authorization', `Bearer ${memoryAuthToken}`);
  }
  const resp = await fetch(url, { ...options, headers });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new ApiError(
      data?.error || `Request failed (${resp.status})`,
      resp.status,
      data?.code,
      data?.lockedUntil
    );
  }
  return data as T;
}

export const bachatApi = {
  getBootstrapStatus: () => apiFetch<BootstrapStatusResponse>('/api/bootstrap/status'),

  setupBootstrap: (payload: {
    admin1Name: string;
    admin1Mobile: string;
    admin1Email: string;
    admin2Name: string;
    admin2Mobile: string;
    admin2Email: string;
    groupName: string;
    groupTagline: string;
    groupAddress: string;
    financialYear: string;
    standardMonthlySavingsPaise: number;
    collectionDueDay: number;
    defaultInterestRate: number;
    defaultInterestMethod: InterestMethod;
    repaymentFrequency: RepaymentFrequency;
    openingCashPaise: number;
    openingBankPaise: number;
    setupKey?: string;
  }) =>
    apiFetch<{ configured: boolean; adminSlots: Array<{ slot: 1 | 2; activated: boolean }> }>(
      '/api/bootstrap/setup',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  activateAdminOrStaff: (payload: { mobile: string; email: string; pin: string; confirmPin: string }) =>
    apiFetch<{ token: string; user: UserAccount; verificationLink: string }>('/api/auth/admin/activate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginAdminOrStaff: (payload: { mobile: string; pin: string }) =>
    apiFetch<{ token: string; user: UserAccount }>('/api/auth/admin/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  activateMember: (payload: { mobile: string; email: string; pin: string; confirmPin: string }) =>
    apiFetch<{
      status: 'pending_approval' | 'active';
      token?: string;
      user?: UserAccount;
      verificationLink: string;
      message?: string;
    }>('/api/auth/member/activate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  loginMember: (payload: { mobile: string; pin: string }) =>
    apiFetch<{ token: string; user: UserAccount }>('/api/auth/member/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  requestEmailVerificationLink: () =>
    apiFetch<{ verificationLink: string }>('/api/auth/request-email-verification', { method: 'POST' }),

  getMe: () => apiFetch<{ user: UserAccount; staffPermissions: StaffPermission | null }>('/api/auth/me'),

  changePin: (payload: { currentPin: string; email: string; newPin: string; confirmPin: string }) =>
    apiFetch<{ ok: boolean; message: string }>('/api/auth/change-pin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  adminResetPin: (payload: { targetUid?: string; memberId?: string }) =>
    apiFetch<{ ok: boolean; message: string }>('/api/auth/admin-reset-pin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getState: () => apiFetch<ServerStateResponse>('/api/state'),

  createMember: (payload: {
    memberCode?: string;
    fullName: string;
    mobile: string;
    email: string;
    address: string;
    joiningDate: string;
    monthlySavingsPaise: number;
    aadhaarNumber?: string;
  }) => apiFetch<{ member: Member }>('/api/members', { method: 'POST', body: JSON.stringify(payload) }),

  updateMember: (
    memberId: string,
    patch: Partial<
      Pick<Member, 'fullName' | 'mobile' | 'email' | 'address' | 'joiningDate' | 'monthlySavingsPaise' | 'status'>
    > & { aadhaarNumber?: string }
  ) =>
    apiFetch<{ member: Member }>(`/api/members/${encodeURIComponent(memberId)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  approveMemberLogin: (memberId: string) =>
    apiFetch<{ member: Member }>(`/api/members/${encodeURIComponent(memberId)}/approve-login`, {
      method: 'POST',
    }),

  uploadMemberDocument: (payload: {
    memberId: string;
    docType: MemberDocType;
    fileName: string;
    base64Data: string;
    aadhaarNumber?: string;
    firebaseStoragePath?: string;
  }) =>
    apiFetch<{ document: MemberDocument; member: Member }>('/api/documents/upload', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  async fetchDocumentBlobUrl(docId: string, download = false): Promise<{ url: string; mimeType: string }> {
    const headers = new Headers();
    if (memoryAuthToken) {
      headers.set('Authorization', `Bearer ${memoryAuthToken}`);
    }
    const resp = await fetch(
      `/api/documents/${encodeURIComponent(docId)}/content${download ? '?download=1' : ''}`,
      { headers }
    );
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData?.error || 'कागदपत्र लोड करता आले नाही.');
    }
    const blob = await resp.blob();
    return { url: URL.createObjectURL(blob), mimeType: blob.type };
  },

  inviteStaff: (payload: {
    fullName: string;
    mobile: string;
    email: string;
    presetPermissions: StaffPermissionFlags;
  }) => apiFetch<{ invite: AccountInvite }>('/api/staff', { method: 'POST', body: JSON.stringify(payload) }),

  revokeInvite: (inviteId: string) =>
    apiFetch<{ ok: boolean }>(`/api/invites/${encodeURIComponent(inviteId)}/revoke`, { method: 'POST' }),

  updateStaffPermissions: (uid: string, flags: StaffPermissionFlags, isActive: boolean) =>
    apiFetch<{ staffPermission: StaffPermission }>(`/api/staff/${encodeURIComponent(uid)}/permissions`, {
      method: 'PATCH',
      body: JSON.stringify({ flags, isActive }),
    }),

  toggleUserStatus: (uid: string, status: 'active' | 'inactive') =>
    apiFetch<{ user: UserAccount }>(`/api/users/${encodeURIComponent(uid)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  generateMonthlyDues: (payload: { periodKey: string; dueDate: string; financialYear: string }) =>
    apiFetch<{ count: number }>('/api/savings/dues/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  collectSavings: (payload: {
    dueId: string;
    memberId: string;
    periodKey: string;
    financialYear: string;
    amountPaise: number;
    paymentMode: PaymentMode;
    referenceNo: string;
    paymentDate: string;
    remarks: string;
  }) => apiFetch<{ receiptNo: string; tx: SavingsTransaction }>('/api/savings/collect', { method: 'POST', body: JSON.stringify(payload) }),

  reverseSavings: (txId: string, remarks: string) =>
    apiFetch<{ ok: boolean }>('/api/savings/reverse', {
      method: 'POST',
      body: JSON.stringify({ txId, remarks }),
    }),

  applyLoan: (payload: {
    memberId: string;
    requestedPaise: number;
    purpose: string;
    requestedTenureMonths: number;
    preferredInterestRate: number;
    interestMethod: InterestMethod;
    remarks: string;
  }) => apiFetch<{ application: LoanApplication }>('/api/loans/apply', { method: 'POST', body: JSON.stringify(payload) }),

  reviewLoan: (payload: {
    appId: string;
    status: LoanAppStatus;
    approvedPaise?: number;
    approvedRate?: number;
    approvedTenureMonths?: number;
    interestMethod?: InterestMethod;
    reviewRemarks: string;
  }) => apiFetch<{ application: LoanApplication }>('/api/loans/review', { method: 'POST', body: JSON.stringify(payload) }),

  disburseLoan: (payload: {
    appId: string;
    principalPaise: number;
    annualInterestRate: number;
    monthlyInterestRate?: number;
    tenureMonths: number;
    interestMethod: InterestMethod;
    repaymentFrequency: RepaymentFrequency;
    customEmiPaise?: number;
    disbursementDate: string;
    firstRepaymentDate: string;
    disbursementMode: PaymentMode;
  }) => apiFetch<{ loanNo: string; loan: Loan }>('/api/loans/disburse', { method: 'POST', body: JSON.stringify(payload) }),

  repayLoan: (payload: {
    loanId: string;
    amountPaise: number;
    paymentMode: PaymentMode;
    referenceNo: string;
    paymentDate: string;
    repaymentType: RepaymentType;
    remarks: string;
  }) => apiFetch<{ receiptNo: string; repayment: LoanRepayment }>('/api/loans/repay', { method: 'POST', body: JSON.stringify(payload) }),

  reverseRepayment: (repaymentId: string, remarks: string) =>
    apiFetch<{ ok: boolean }>('/api/loans/reverse-repayment', {
      method: 'POST',
      body: JSON.stringify({ repaymentId, remarks }),
    }),

  recordManualAccounting: (payload: {
    txDate: string;
    accountType: 'cash' | 'bank';
    category: CashBankCategory;
    direction: 'inflow' | 'outflow';
    amountPaise: number;
    particulars: string;
  }) => apiFetch<{ entry: CashBankTransaction }>('/api/accounting/manual', { method: 'POST', body: JSON.stringify(payload) }),

  updateSettings: (patch: Partial<GroupSettings>) =>
    apiFetch<{ settings: GroupSettings }>('/api/settings', { method: 'PATCH', body: JSON.stringify(patch) }),

  markNotificationRead: (notifId: string) =>
    apiFetch<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(notifId)}/read`, { method: 'POST' }),

  getBackup: () => apiFetch<Record<string, unknown>>('/api/backup'),

  submitPayment: (payload: {
    member_id: string;
    payment_month: string;
    payment_date: string;
    savings_amount: number;
    principal_amount: number;
    interest_amount: number;
    other_charges: number;
    loan_id?: string;
    payment_mode: PaymentMode;
    transaction_id: string;
    remarks: string;
    attachment_file_name?: string;
    attachment_base64?: string;
    firebase_storage_path?: string;
  }) =>
    apiFetch<{ submission: MemberPaymentSubmission }>('/api/payment-submissions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePaymentSubmission: (
    submissionId: string,
    payload: {
      payment_month: string;
      payment_date: string;
      savings_amount: number;
      principal_amount: number;
      interest_amount: number;
      other_charges: number;
      loan_id?: string;
      payment_mode: PaymentMode;
      transaction_id: string;
      remarks: string;
      attachment_file_name?: string;
      attachment_base64?: string;
      firebase_storage_path?: string;
    }
  ) =>
    apiFetch<{ submission: MemberPaymentSubmission }>(`/api/payment-submissions/${encodeURIComponent(submissionId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  verifyPaymentSubmission: (
    submissionId: string,
    payload: {
      action: PaymentSubmissionStatus;
      verification_remarks?: string;
      rejection_reason?: string;
    }
  ) =>
    apiFetch<{ submission: MemberPaymentSubmission; receiptNo?: string }>(
      `/api/payment-submissions/${encodeURIComponent(submissionId)}/verify`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  async fetchPaymentAttachmentBlobUrl(submissionId: string, download = false): Promise<{ url: string; mimeType: string }> {
    const headers = new Headers();
    if (memoryAuthToken) {
      headers.set('Authorization', `Bearer ${memoryAuthToken}`);
    }
    const resp = await fetch(
      `/api/payment-submissions/${encodeURIComponent(submissionId)}/attachment${download ? '?download=1' : ''}`,
      { headers }
    );
    if (!resp.ok) {
      const errData = await resp.json().catch(() => ({}));
      throw new Error(errData?.error || 'पावती / स्क्रीनशॉट लोड करता आला नाही.');
    }
    const blob = await resp.blob();
    return { url: URL.createObjectURL(blob), mimeType: blob.type };
  },
};

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('फाइल वाचता आली नाही.'));
    reader.readAsDataURL(file);
  });
}
