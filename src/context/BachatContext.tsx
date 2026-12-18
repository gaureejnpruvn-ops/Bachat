import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ref as storageRef, uploadBytes } from 'firebase/storage';
import { auth as firebaseAuth, storage as firebaseStorage } from '../lib/firebase';
import {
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
import { computeFinancialSummary, FinancialSummary } from '../engine/accountingEngine';
import { allocateLoanRepayment, calculateLoanSchedule } from '../engine/loanCalculator';
import {
  bachatApi,
  BootstrapStatusResponse,
  fileToBase64,
  setAuthToken,
} from '../services/apiClient';
import { createIsolatedDemoDataset, DemoDataset } from '../services/demoData';
import {
  formatINR,
  generateDocId,
  getFinancialYearFromISO,
  paymentModeToAccountType,
  todayISO,
} from '../utils/formatters';

export interface AuthState {
  authReady: boolean;
  userProfile: UserAccount | null;
  pendingApprovalMessage: string | null;
  verificationLink: string | null;
}

interface BachatContextValue {
  // Mode & Auth
  isDemoMode: boolean;
  enterDemoMode: (actorUid?: string) => void;
  exitDemoMode: () => void;
  switchDemoActor: (uid: string) => void;
  bootstrapStatus: BootstrapStatusResponse | null;
  refreshBootstrapStatus: () => Promise<void>;
  refreshLiveState: () => Promise<void>;
  authState: AuthState;

  // Zero-OTP Mobile + Email + 4-Digit PIN Authentication
  setupTwoAdminsAndGroup: (input: {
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
  }) => Promise<void>;
  activateAdminOrStaff: (input: { mobile: string; email: string; pin: string; confirmPin: string }) => Promise<string>;
  loginAdminOrStaff: (input: { mobile: string; pin: string }) => Promise<void>;
  activateMemberAccount: (input: {
    mobile: string;
    email: string;
    pin: string;
    confirmPin: string;
  }) => Promise<{ status: 'pending_approval' | 'active'; verificationLink: string; message?: string }>;
  loginMemberAccount: (input: { mobile: string; pin: string }) => Promise<void>;
  requestEmailVerificationLink: () => Promise<string>;
  clearPendingApprovalNotice: () => void;
  changePin: (input: { currentPin: string; email: string; newPin: string; confirmPin: string }) => Promise<string>;
  adminResetPin: (input: { targetUid?: string; memberId?: string }) => Promise<string>;
  logout: () => Promise<void>;

  // Permissions helper
  can: (perm: keyof StaffPermissionFlags | 'super_admin_only') => boolean;

  // Live Financial & Governance Data
  loadingData: boolean;
  settings: GroupSettings | null;
  preAuthorizedAdmins: PreAuthorizedAdmin[];
  summary: FinancialSummary;
  users: UserAccount[];
  invites: AccountInvite[];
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
  staffPermissions: StaffPermission[];
  currentStaffPerms: StaffPermission | null;
  notifications: NotificationItem[];
  auditLogs: AuditLog[];

  // Operations
  addMember: (input: {
    memberCode: string;
    fullName: string;
    mobile: string;
    email: string;
    address: string;
    joiningDate: string;
    monthlySavingsPaise: number;
    aadhaarNumber?: string;
  }) => Promise<Member>;
  editMember: (
    memberId: string,
    patch: Partial<
      Pick<Member, 'fullName' | 'mobile' | 'email' | 'address' | 'joiningDate' | 'monthlySavingsPaise' | 'status'>
    > & { aadhaarNumber?: string }
  ) => Promise<void>;
  approveMemberLogin: (memberId: string) => Promise<void>;
  uploadMemberDocument: (input: {
    memberId: string;
    docType: MemberDocType;
    file: File;
    aadhaarNumber?: string;
  }) => Promise<MemberDocument>;
  fetchMemberDocumentUrl: (docId: string, download?: boolean) => Promise<{ url: string; mimeType: string }>;
  inviteStaff: (input: {
    fullName: string;
    mobile: string;
    email: string;
    presetPermissions: StaffPermissionFlags;
  }) => Promise<void>;
  revokeInvite: (inviteId: string) => Promise<void>;
  updateStaffPermissionDoc: (userId: string, flags: StaffPermissionFlags, isActive: boolean) => Promise<void>;
  toggleUserStatus: (userId: string, status: 'active' | 'inactive') => Promise<void>;
  generateMonthlyDues: (periodKey: string, dueDate: string, financialYear: string) => Promise<number>;
  recordSavingsCollection: (input: {
    dueId: string;
    member: Member;
    periodKey: string;
    financialYear: string;
    amountPaise: number;
    paymentMode: PaymentMode;
    referenceNo: string;
    paymentDate: string;
    remarks: string;
  }) => Promise<string>;
  reverseSavingsTransaction: (tx: SavingsTransaction, remarks: string) => Promise<void>;
  submitLoanApplication: (input: {
    member: Member;
    requestedPaise: number;
    purpose: string;
    requestedTenureMonths: number;
    preferredInterestRate: number;
    interestMethod: InterestMethod;
    remarks: string;
  }) => Promise<void>;
  reviewLoanApplication: (input: {
    app: LoanApplication;
    status: LoanAppStatus;
    approvedPaise?: number;
    approvedRate?: number;
    approvedTenureMonths?: number;
    interestMethod?: InterestMethod;
    reviewRemarks: string;
  }) => Promise<void>;
  disburseLoan: (input: {
    app: LoanApplication;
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
  }) => Promise<string>;
  recordLoanRepayment: (input: {
    loan: Loan;
    amountPaise: number;
    paymentMode: PaymentMode;
    referenceNo: string;
    paymentDate: string;
    repaymentType: RepaymentType;
    remarks: string;
  }) => Promise<string>;
  reverseLoanRepayment: (rep: LoanRepayment, remarks: string) => Promise<void>;
  recordCashBankManualEntry: (input: {
    txDate: string;
    accountType: 'cash' | 'bank';
    category: CashBankCategory;
    direction: 'inflow' | 'outflow';
    amountPaise: number;
    particulars: string;
  }) => Promise<void>;
  updateGroupSettings: (patch: Partial<GroupSettings>) => Promise<void>;
  markNotificationRead: (notifId: string) => Promise<void>;
  submitMemberPayment: (input: {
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
    attachmentFile?: File | null;
  }) => Promise<MemberPaymentSubmission>;
  updateMemberPayment: (
    submissionId: string,
    input: {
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
      attachmentFile?: File | null;
    }
  ) => Promise<MemberPaymentSubmission>;
  verifyMemberPayment: (
    submissionId: string,
    input: {
      action: PaymentSubmissionStatus;
      verification_remarks?: string;
      rejection_reason?: string;
    }
  ) => Promise<{ submission: MemberPaymentSubmission; receiptNo?: string }>;
  fetchPaymentAttachmentUrl: (submissionId: string, download?: boolean) => Promise<{ url: string; mimeType: string }>;
  exportBackupData: () => Record<string, unknown>;
}

const BachatContext = createContext<BachatContextValue | null>(null);

export const DEFAULT_STAFF_FLAGS: StaffPermissionFlags = {
  canViewMembers: true,
  canAddMembers: false,
  canRecordSavings: true,
  canRecordRepayments: true,
  canViewLoans: true,
  canApproveLoans: false,
  canDisburseLoans: false,
  canVerifyPayments: false,
  canViewReports: true,
  canExportReports: true,
  canManageSettings: false,
};

export const BachatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [demoData, setDemoData] = useState<DemoDataset>(() => createIsolatedDemoDataset());
  const [demoActorUid, setDemoActorUid] = useState<string>('demo_admin_1');
  const [demoDocBlobs, setDemoDocBlobs] = useState<Record<string, { url: string; mimeType: string }>>({});

  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatusResponse | null>(null);
  const [authState, setAuthState] = useState<AuthState>({
    authReady: false,
    userProfile: null,
    pendingApprovalMessage: null,
    verificationLink: null,
  });

  const [loadingData, setLoadingData] = useState(false);
  const [settings, setSettings] = useState<GroupSettings | null>(null);
  const [preAuthorizedAdmins, setPreAuthorizedAdmins] = useState<PreAuthorizedAdmin[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [invites, setInvites] = useState<AccountInvite[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [memberDocuments, setMemberDocuments] = useState<MemberDocument[]>([]);
  const [documentAccessLogs, setDocumentAccessLogs] = useState<DocumentAccessLog[]>([]);
  const [dues, setDues] = useState<MonthlySavingsDue[]>([]);
  const [savingsTxs, setSavingsTxs] = useState<SavingsTransaction[]>([]);
  const [loanApps, setLoanApps] = useState<LoanApplication[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [schedules, setSchedules] = useState<RepaymentScheduleItem[]>([]);
  const [repayments, setRepayments] = useState<LoanRepayment[]>([]);
  const [cashBankTxs, setCashBankTxs] = useState<CashBankTransaction[]>([]);
  const [memberPaymentSubmissions, setMemberPaymentSubmissions] = useState<MemberPaymentSubmission[]>([]);
  const [staffPermissions, setStaffPermissions] = useState<StaffPermission[]>([]);
  const [currentStaffPerms, setCurrentStaffPerms] = useState<StaffPermission | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);

  const refreshBootstrapStatus = useCallback(async () => {
    try {
      const status = await bachatApi.getBootstrapStatus();
      setBootstrapStatus(status);
    } finally {
      setAuthState((prev) => ({ ...prev, authReady: true }));
    }
  }, []);

  useEffect(() => {
    refreshBootstrapStatus();
  }, [refreshBootstrapStatus]);

  const refreshLiveState = useCallback(async () => {
    setLoadingData(true);
    try {
      const [meRes, stateRes] = await Promise.all([bachatApi.getMe(), bachatApi.getState()]);
      setAuthState((prev) => ({
        ...prev,
        authReady: true,
        userProfile: meRes.user,
        pendingApprovalMessage: null,
      }));
      setCurrentStaffPerms(meRes.staffPermissions);
      setSettings(stateRes.settings);
      setPreAuthorizedAdmins(stateRes.preAuthorizedAdmins);
      setUsers(stateRes.users);
      setInvites(stateRes.invites);
      setStaffPermissions(stateRes.staffPermissions);
      setMembers(stateRes.members);
      setMemberDocuments(stateRes.memberDocuments);
      setDocumentAccessLogs(stateRes.documentAccessLogs);
      setDues(stateRes.dues);
      setSavingsTxs(stateRes.savingsTxs);
      setLoanApps(stateRes.loanApps);
      setLoans(stateRes.loans);
      setSchedules(stateRes.schedules);
      setRepayments(stateRes.repayments);
      setCashBankTxs(stateRes.cashBankTxs);
      setMemberPaymentSubmissions(stateRes.memberPaymentSubmissions || []);
      setNotifications(stateRes.notifications);
      setAuditLogs(stateRes.auditLogs);
    } finally {
      setLoadingData(false);
    }
  }, []);

  // Poll live state softly while authenticated so both Super Admins see each other's changes in real time
  useEffect(() => {
    if (isDemoMode || !authState.userProfile || authState.userProfile.status !== 'active') return;
    const timer = window.setInterval(() => {
      refreshLiveState().catch(() => {});
    }, 15000);
    return () => window.clearInterval(timer);
  }, [isDemoMode, authState.userProfile, refreshLiveState]);

  // Active data layer (Live Server vs Isolated Demo Sandbox)
  const activeProfile = useMemo(() => {
    if (isDemoMode) {
      return demoData.users.find((u) => u.uid === demoActorUid) || demoData.users[0];
    }
    return authState.userProfile;
  }, [isDemoMode, demoData.users, demoActorUid, authState.userProfile]);

  const activeSettings = isDemoMode ? demoData.settings : settings;
  const activeStaffPerm = useMemo(() => {
    if (isDemoMode) {
      if (activeProfile?.role === 'staff') {
        return demoData.staffPermissions.find((s) => s.userId === activeProfile.uid) || null;
      }
      return null;
    }
    return currentStaffPerms;
  }, [isDemoMode, activeProfile, demoData.staffPermissions, currentStaffPerms]);

  const activeMembers = useMemo(() => {
    if (!isDemoMode) return members;
    if (activeProfile?.role === 'member') {
      return demoData.members.filter((m) => m.id === activeProfile.memberId);
    }
    return demoData.members;
  }, [isDemoMode, members, demoData.members, activeProfile]);

  const activeDues = useMemo(() => {
    if (!isDemoMode) return dues;
    if (activeProfile?.role === 'member') {
      return demoData.dues.filter((d) => d.memberId === activeProfile.memberId);
    }
    return demoData.dues;
  }, [isDemoMode, dues, demoData.dues, activeProfile]);

  const activeSavingsTxs = useMemo(() => {
    if (!isDemoMode) return savingsTxs;
    if (activeProfile?.role === 'member') {
      return demoData.savingsTxs.filter((s) => s.memberId === activeProfile.memberId);
    }
    return demoData.savingsTxs;
  }, [isDemoMode, savingsTxs, demoData.savingsTxs, activeProfile]);

  const activeLoanApps = useMemo(() => {
    if (!isDemoMode) return loanApps;
    if (activeProfile?.role === 'member') {
      return demoData.loanApps.filter((a) => a.memberId === activeProfile.memberId);
    }
    return demoData.loanApps;
  }, [isDemoMode, loanApps, demoData.loanApps, activeProfile]);

  const activeLoans = useMemo(() => {
    if (!isDemoMode) return loans;
    if (activeProfile?.role === 'member') {
      return demoData.loans.filter((l) => l.memberId === activeProfile.memberId);
    }
    return demoData.loans;
  }, [isDemoMode, loans, demoData.loans, activeProfile]);

  const activeSchedules = useMemo(() => {
    if (!isDemoMode) return schedules;
    if (activeProfile?.role === 'member') {
      return demoData.schedules.filter((s) => s.memberId === activeProfile.memberId);
    }
    return demoData.schedules;
  }, [isDemoMode, schedules, demoData.schedules, activeProfile]);

  const activeRepayments = useMemo(() => {
    if (!isDemoMode) return repayments;
    if (activeProfile?.role === 'member') {
      return demoData.repayments.filter((r) => r.memberId === activeProfile.memberId);
    }
    return demoData.repayments;
  }, [isDemoMode, repayments, demoData.repayments, activeProfile]);

  const activeCashBank = isDemoMode ? demoData.cashBankTxs : cashBankTxs;
  const activePaymentSubmissions = useMemo(() => {
    if (!isDemoMode) return memberPaymentSubmissions;
    if (activeProfile?.role === 'member') {
      return demoData.memberPaymentSubmissions.filter((s) => s.member_id === activeProfile.memberId);
    }
    return demoData.memberPaymentSubmissions;
  }, [isDemoMode, memberPaymentSubmissions, demoData.memberPaymentSubmissions, activeProfile]);
  const activeUsers = isDemoMode ? demoData.users : users;
  const activeInvites = isDemoMode ? [] : invites;
  const activeStaffPermissions = isDemoMode ? demoData.staffPermissions : staffPermissions;
  const activeAuditLogs = isDemoMode ? demoData.auditLogs : auditLogs;
  const activeMemberDocs = useMemo(() => {
    if (!isDemoMode) return memberDocuments;
    if (activeProfile?.role === 'member') {
      return demoData.memberDocuments.filter((d) => d.memberId === activeProfile.memberId);
    }
    return demoData.memberDocuments;
  }, [isDemoMode, memberDocuments, demoData.memberDocuments, activeProfile]);
  const activeDocAccessLogs = isDemoMode ? demoData.documentAccessLogs : documentAccessLogs;

  const activeNotifications = useMemo(() => {
    if (!isDemoMode) return notifications;
    if (activeProfile?.role === 'member') {
      return demoData.notifications.filter((n) => n.targetUid === activeProfile.uid);
    }
    if (activeProfile?.role === 'staff') {
      return demoData.notifications.filter((n) => n.targetRole === 'staff' || n.targetUid === activeProfile.uid);
    }
    return demoData.notifications;
  }, [isDemoMode, notifications, demoData.notifications, activeProfile]);

  const summary = useMemo(
    () =>
      computeFinancialSummary({
        settings: activeSettings,
        members: activeMembers,
        dues: activeDues,
        savingsTxs: activeSavingsTxs,
        loanApps: activeLoanApps,
        loans: activeLoans,
        schedules: activeSchedules,
        repayments: activeRepayments,
        cashBankTxs: activeCashBank,
        todayISO: todayISO(),
      }),
    [
      activeSettings,
      activeMembers,
      activeDues,
      activeSavingsTxs,
      activeLoanApps,
      activeLoans,
      activeSchedules,
      activeRepayments,
      activeCashBank,
    ]
  );

  const can = useCallback(
    (perm: keyof StaffPermissionFlags | 'super_admin_only') => {
      if (!activeProfile || activeProfile.status !== 'active') return false;
      if (activeProfile.role === 'super_admin') return true;
      if (perm === 'super_admin_only') return false;
      if (activeProfile.role === 'staff' && activeStaffPerm?.isActive) {
        return Boolean(activeStaffPerm[perm]);
      }
      return false;
    },
    [activeProfile, activeStaffPerm]
  );

  // Demo Actions
  const enterDemoMode = (actorUid = 'demo_admin_1') => {
    setDemoData(createIsolatedDemoDataset());
    setDemoActorUid(actorUid);
    setIsDemoMode(true);
  };

  const exitDemoMode = () => {
    setIsDemoMode(false);
  };

  const switchDemoActor = (uid: string) => {
    setDemoActorUid(uid);
  };

  // Zero-OTP Auth Actions
  const setupTwoAdminsAndGroup: BachatContextValue['setupTwoAdminsAndGroup'] = async (input) => {
    await bachatApi.setupBootstrap(input);
    await refreshBootstrapStatus();
  };

  const activateAdminOrStaff: BachatContextValue['activateAdminOrStaff'] = async (input) => {
    const res = await bachatApi.activateAdminOrStaff(input);
    setAuthToken(res.token);
    setAuthState({
      authReady: true,
      userProfile: res.user,
      pendingApprovalMessage: null,
      verificationLink: res.verificationLink,
    });
    await refreshBootstrapStatus();
    await refreshLiveState();
    return res.verificationLink;
  };

  const loginAdminOrStaff: BachatContextValue['loginAdminOrStaff'] = async (input) => {
    const res = await bachatApi.loginAdminOrStaff(input);
    setAuthToken(res.token);
    setAuthState({
      authReady: true,
      userProfile: res.user,
      pendingApprovalMessage: null,
      verificationLink: null,
    });
    await refreshLiveState();
  };

  const activateMemberAccount: BachatContextValue['activateMemberAccount'] = async (input) => {
    const res = await bachatApi.activateMember(input);
    if (res.status === 'active' && res.token && res.user) {
      setAuthToken(res.token);
      setAuthState({
        authReady: true,
        userProfile: res.user,
        pendingApprovalMessage: null,
        verificationLink: res.verificationLink,
      });
      await refreshLiveState();
    } else {
      setAuthToken(null);
      setAuthState({
        authReady: true,
        userProfile: null,
        pendingApprovalMessage: res.message || null,
        verificationLink: res.verificationLink,
      });
    }
    return res;
  };

  const loginMemberAccount: BachatContextValue['loginMemberAccount'] = async (input) => {
    const res = await bachatApi.loginMember(input);
    setAuthToken(res.token);
    setAuthState({
      authReady: true,
      userProfile: res.user,
      pendingApprovalMessage: null,
      verificationLink: null,
    });
    await refreshLiveState();
  };

  const requestEmailVerificationLink = async () => {
    const res = await bachatApi.requestEmailVerificationLink();
    setAuthState((prev) => ({ ...prev, verificationLink: res.verificationLink }));
    return res.verificationLink;
  };

  const clearPendingApprovalNotice = () => {
    setAuthState((prev) => ({ ...prev, pendingApprovalMessage: null }));
  };

  const changePin: BachatContextValue['changePin'] = async (input) => {
    if (isDemoMode) {
      return 'डेमो मोडमध्ये पिन बदलण्याची चाचणी यशस्वी.';
    }
    const res = await bachatApi.changePin(input);
    await refreshLiveState();
    return res.message;
  };

  const adminResetPin: BachatContextValue['adminResetPin'] = async (input) => {
    if (isDemoMode) {
      return 'डेमो वापरकर्त्याचा पिन रीसेट केला आहे.';
    }
    const res = await bachatApi.adminResetPin(input);
    await refreshLiveState();
    return res.message;
  };

  const logout = async () => {
    if (isDemoMode) {
      setIsDemoMode(false);
      return;
    }
    setAuthToken(null);
    setAuthState({
      authReady: true,
      userProfile: null,
      pendingApprovalMessage: null,
      verificationLink: null,
    });
    setSettings(null);
    setPreAuthorizedAdmins([]);
    setUsers([]);
    setInvites([]);
    setMembers([]);
    setMemberDocuments([]);
    setDocumentAccessLogs([]);
    setDues([]);
    setSavingsTxs([]);
    setLoanApps([]);
    setLoans([]);
    setSchedules([]);
    setRepayments([]);
    setCashBankTxs([]);
    setMemberPaymentSubmissions([]);
    setStaffPermissions([]);
    setCurrentStaffPerms(null);
    setNotifications([]);
    setAuditLogs([]);
    await refreshBootstrapStatus();
  };

  // Helper to append demo audit entry
  const makeAuditDoc = (
    action: string,
    entityType: string,
    entityId: string,
    previousValue: string,
    newValue: string,
    remarks: string
  ): Omit<AuditLog, 'id'> => ({
    txId: `TX-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    userId: activeProfile?.uid || 'system',
    userName: activeProfile?.fullName || 'System',
    userRole: activeProfile?.role || 'super_admin',
    action,
    entityType,
    entityId,
    previousValue: previousValue.slice(0, 950),
    newValue: newValue.slice(0, 950),
    txDate: todayISO(),
    remarks: remarks.slice(0, 290),
  });

  // 1. Add Member
  const addMember: BachatContextValue['addMember'] = async (input) => {
    if (isDemoMode) {
      const memberId = generateDocId('mem');
      const digits = (input.aadhaarNumber || '').replace(/\D/g, '');
      const masked = digits.length >= 4 ? `XXXX-XXXX-${digits.slice(-4)}` : undefined;
      const newMember: Member = {
        id: memberId,
        memberCode: input.memberCode.trim().toUpperCase(),
        fullName: input.fullName.trim(),
        mobile: input.mobile.trim(),
        email: input.email.trim().toLowerCase(),
        address: input.address.trim(),
        joiningDate: input.joiningDate,
        monthlySavingsPaise: input.monthlySavingsPaise,
        status: 'active',
        hasLoginAccount: false,
        loginStatus: 'unregistered',
        aadhaarMasked: masked,
        linkedUid: 'unclaimed',
        createdBy: activeProfile?.uid || 'demo_admin_1',
      };
      setDemoData((prev) => ({
        ...prev,
        members: [...prev.members, newMember],
        auditLogs: [
          {
            id: generateDocId('aud'),
            ...makeAuditDoc('MEMBER_CREATED', 'members', memberId, '-', `${newMember.memberCode} ${newMember.fullName}`, 'नवीन सदस्य नोंदणी'),
          },
          ...prev.auditLogs,
        ],
      }));
      return newMember;
    }

    const res = await bachatApi.createMember(input);
    await refreshLiveState();
    return res.member;
  };

  const editMember: BachatContextValue['editMember'] = async (memberId, patch) => {
    const existing = activeMembers.find((m) => m.id === memberId);
    if (!existing) return;

    if (isDemoMode) {
      setDemoData((prev) => ({
        ...prev,
        members: prev.members.map((m) => (m.id === memberId ? { ...m, ...patch } : m)),
        auditLogs: [
          {
            id: generateDocId('aud'),
            ...makeAuditDoc('MEMBER_UPDATED', 'members', memberId, `${existing.fullName} (${existing.status})`, JSON.stringify(patch), 'सदस्य माहिती अद्ययावत'),
          },
          ...prev.auditLogs,
        ],
      }));
      return;
    }

    await bachatApi.updateMember(memberId, patch);
    await refreshLiveState();
  };

  const approveMemberLogin = async (memberId: string) => {
    if (isDemoMode) {
      setDemoData((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === memberId ? { ...m, hasLoginAccount: true, loginStatus: 'active' } : m
        ),
      }));
      return;
    }
    await bachatApi.approveMemberLogin(memberId);
    await refreshLiveState();
  };

  const uploadMemberDocument: BachatContextValue['uploadMemberDocument'] = async (input) => {
    if (isDemoMode) {
      const docId = generateDocId('doc');
      const url = URL.createObjectURL(input.file);
      setDemoDocBlobs((prev) => ({ ...prev, [docId]: { url, mimeType: input.file.type } }));
      const mem = demoData.members.find((m) => m.id === input.memberId);
      const docObj: MemberDocument = {
        id: docId,
        memberId: input.memberId,
        memberCode: mem?.memberCode || 'DEMO',
        docType: input.docType,
        fileName: input.file.name,
        mimeType: input.file.type,
        sizeBytes: input.file.size,
        uploadedBy: activeProfile?.uid || 'demo_admin_1',
        uploadedAt: new Date().toISOString(),
      };
      setDemoData((prev) => ({
        ...prev,
        memberDocuments: [
          ...prev.memberDocuments.filter((d) => !(d.memberId === input.memberId && d.docType === input.docType)),
          docObj,
        ],
        members: prev.members.map((m) =>
          m.id === input.memberId
            ? {
                ...m,
                photoDocId: input.docType === 'passport_photo' ? docId : m.photoDocId,
                aadhaarDocId: input.docType === 'aadhaar' ? docId : m.aadhaarDocId,
                panDocId: input.docType === 'pan' ? docId : m.panDocId,
                passbookDocId: input.docType === 'bank_passbook' ? docId : m.passbookDocId,
              }
            : m
        ),
      }));
      return docObj;
    }

    // Attempt private Firebase Storage upload if Firebase session exists, while securely storing in private server vault
    let firebaseStoragePath: string | undefined;
    if (firebaseAuth.currentUser) {
      try {
        const sPath = `member_docs/${input.memberId}/${input.docType}/${Date.now()}_${input.file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        await uploadBytes(storageRef(firebaseStorage, sPath), input.file, { contentType: input.file.type });
        firebaseStoragePath = sPath;
      } catch {
        // Server vault remains primary secure private storage without public URLs
      }
    }

    const base64Data = await fileToBase64(input.file);
    const res = await bachatApi.uploadMemberDocument({
      memberId: input.memberId,
      docType: input.docType,
      fileName: input.file.name,
      base64Data,
      aadhaarNumber: input.aadhaarNumber,
      firebaseStoragePath,
    });
    await refreshLiveState();
    return res.document;
  };

  const fetchMemberDocumentUrl = async (docId: string, download = false) => {
    if (isDemoMode) {
      const hit = demoDocBlobs[docId];
      if (!hit) throw new Error('डेमो सत्रात ही फाइल उपलब्ध नाही.');
      return hit;
    }
    return bachatApi.fetchDocumentBlobUrl(docId, download);
  };

  const inviteStaff: BachatContextValue['inviteStaff'] = async (input) => {
    if (isDemoMode) {
      const uid = generateDocId('demo_u');
      const newU: UserAccount = {
        uid,
        mobile: input.mobile.trim(),
        email: input.email.trim().toLowerCase(),
        fullName: input.fullName.trim(),
        role: 'staff',
        status: 'active',
        pinActivated: true,
      };
      setDemoData((prev) => ({
        ...prev,
        users: [...prev.users, newU],
        staffPermissions: [
          ...prev.staffPermissions,
          {
            userId: uid,
            email: newU.email,
            fullName: newU.fullName,
            ...input.presetPermissions,
            isActive: true,
            updatedBy: activeProfile?.uid || 'demo_admin_1',
          },
        ],
      }));
      return;
    }

    await bachatApi.inviteStaff(input);
    await refreshLiveState();
  };

  const revokeInvite = async (inviteId: string) => {
    if (isDemoMode) return;
    await bachatApi.revokeInvite(inviteId);
    await refreshLiveState();
  };

  const updateStaffPermissionDoc = async (userId: string, flags: StaffPermissionFlags, isActive: boolean) => {
    if (isDemoMode) {
      setDemoData((prev) => ({
        ...prev,
        staffPermissions: prev.staffPermissions.map((s) =>
          s.userId === userId ? { ...s, ...flags, isActive } : s
        ),
        auditLogs: [
          {
            id: generateDocId('aud'),
            ...makeAuditDoc('STAFF_PERMISSIONS_UPDATED', 'staff_permissions', userId, '-', JSON.stringify({ ...flags, isActive }), 'कर्मचारी परवानग्या बदलल्या'),
          },
          ...prev.auditLogs,
        ],
      }));
      return;
    }

    await bachatApi.updateStaffPermissions(userId, flags, isActive);
    await refreshLiveState();
  };

  const toggleUserStatus = async (userId: string, status: 'active' | 'inactive') => {
    if (isDemoMode) {
      setDemoData((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.uid === userId ? { ...u, status } : u)),
      }));
      return;
    }

    await bachatApi.toggleUserStatus(userId, status);
    await refreshLiveState();
  };

  // 2. Monthly Savings Dues Generation
  const generateMonthlyDues: BachatContextValue['generateMonthlyDues'] = async (periodKey, dueDate, financialYear) => {
    if (isDemoMode) {
      const activeList = activeMembers.filter((m) => m.status === 'active');
      const existingKeys = new Set(activeDues.filter((d) => d.periodKey === periodKey).map((d) => d.memberId));
      const missing = activeList.filter((m) => !existingKeys.has(m.id));
      if (missing.length === 0) return 0;

      const created: MonthlySavingsDue[] = missing.map((m) => ({
        id: `due_${m.id}_${periodKey}`,
        memberId: m.id,
        memberCode: m.memberCode,
        memberName: m.fullName,
        ownerUid: m.linkedUid || 'unclaimed',
        financialYear,
        periodKey,
        dueDate,
        expectedPaise: m.monthlySavingsPaise,
        paidPaise: 0,
        status: dueDate < todayISO() ? 'overdue' : 'pending',
        createdBy: activeProfile?.uid || 'demo_admin_1',
      }));
      setDemoData((prev) => ({
        ...prev,
        dues: [...prev.dues, ...created],
        auditLogs: [
          {
            id: generateDocId('aud'),
            ...makeAuditDoc('MONTHLY_DUES_GENERATED', 'monthly_savings_dues', periodKey, '-', `${created.length} सदस्य देयके तयार`, `मासिक बचत निर्मिती (${periodKey})`),
          },
          ...prev.auditLogs,
        ],
      }));
      return created.length;
    }

    const res = await bachatApi.generateMonthlyDues({ periodKey, dueDate, financialYear });
    await refreshLiveState();
    return res.count;
  };

  // 3. Record Savings Collection
  const recordSavingsCollection: BachatContextValue['recordSavingsCollection'] = async (input) => {
    if (isDemoMode) {
      const due = activeDues.find((d) => d.id === input.dueId);
      if (!due) throw new Error('देय नोंद सापडली नाही.');
      const txId = generateDocId('stx');
      const receiptNo = `RCP-S-${Date.now().toString().slice(-6)}`;
      const newPaid = due.paidPaise + input.amountPaise;
      const newStatus = newPaid >= due.expectedPaise ? 'paid' : newPaid > 0 ? 'partial' : due.status;

      const txObj: SavingsTransaction = {
        id: txId,
        memberId: input.member.id,
        memberCode: input.member.memberCode,
        memberName: input.member.fullName,
        ownerUid: input.member.linkedUid || 'unclaimed',
        dueId: due.id,
        periodKey: input.periodKey,
        financialYear: input.financialYear,
        amountPaise: input.amountPaise,
        paymentMode: input.paymentMode,
        referenceNo: input.referenceNo.trim(),
        paymentDate: input.paymentDate,
        receiptNo,
        entryType: 'collection',
        remarks: input.remarks.trim(),
        recordedBy: activeProfile?.uid || 'demo_admin_1',
      };
      const cbObj: CashBankTransaction = {
        id: generateDocId('cb'),
        txDate: input.paymentDate,
        financialYear: input.financialYear,
        accountType: paymentModeToAccountType(input.paymentMode),
        category: 'savings_collection',
        direction: 'inflow',
        amountPaise: input.amountPaise,
        memberId: input.member.id,
        referenceId: txId,
        particulars: `मासिक बचत संकलन - ${input.member.fullName} (${input.periodKey})`,
        recordedBy: activeProfile?.uid || 'demo_admin_1',
      };
      setDemoData((prev) => ({
        ...prev,
        dues: prev.dues.map((d) => (d.id === due.id ? { ...d, paidPaise: newPaid, status: newStatus } : d)),
        savingsTxs: [txObj, ...prev.savingsTxs],
        cashBankTxs: [cbObj, ...prev.cashBankTxs],
        auditLogs: [
          {
            id: generateDocId('aud'),
            ...makeAuditDoc('SAVINGS_COLLECTED', 'savings_transactions', txId, `paid: ${due.paidPaise}`, `paid: ${newPaid}, receipt: ${receiptNo}`, input.remarks),
          },
          ...prev.auditLogs,
        ],
      }));
      return receiptNo;
    }

    const res = await bachatApi.collectSavings({
      dueId: input.dueId,
      memberId: input.member.id,
      periodKey: input.periodKey,
      financialYear: input.financialYear,
      amountPaise: input.amountPaise,
      paymentMode: input.paymentMode,
      referenceNo: input.referenceNo,
      paymentDate: input.paymentDate,
      remarks: input.remarks,
    });
    await refreshLiveState();
    return res.receiptNo;
  };

  // 4. Reverse Savings Transaction
  const reverseSavingsTransaction: BachatContextValue['reverseSavingsTransaction'] = async (tx, remarks) => {
    if (isDemoMode) {
      const due = activeDues.find((d) => d.id === tx.dueId);
      const revId = generateDocId('stx_rev');
      const receiptNo = `REV-${tx.receiptNo}`;
      const newPaid = due ? Math.max(0, due.paidPaise - Math.abs(tx.amountPaise)) : 0;
      const newStatus = due
        ? newPaid >= due.expectedPaise
          ? 'paid'
          : newPaid > 0
            ? 'partial'
            : due.dueDate < todayISO()
              ? 'overdue'
              : 'pending'
        : 'pending';
      setDemoData((prev) => ({
        ...prev,
        dues: prev.dues.map((d) => (due && d.id === due.id ? { ...d, paidPaise: newPaid, status: newStatus } : d)),
        savingsTxs: [
          {
            ...tx,
            id: revId,
            amountPaise: -Math.abs(tx.amountPaise),
            entryType: 'reversal',
            reversedTxId: tx.id,
            receiptNo,
            paymentDate: todayISO(),
            remarks,
            recordedBy: activeProfile?.uid || 'demo_admin_1',
          },
          ...prev.savingsTxs,
        ],
        cashBankTxs: [
          {
            id: generateDocId('cb_rev'),
            txDate: todayISO(),
            financialYear: tx.financialYear,
            accountType: paymentModeToAccountType(tx.paymentMode),
            category: 'reversal',
            direction: 'outflow',
            amountPaise: Math.abs(tx.amountPaise),
            memberId: tx.memberId,
            referenceId: revId,
            particulars: `बचत उलट नोंद (${tx.receiptNo}): ${remarks}`,
            recordedBy: activeProfile?.uid || 'demo_admin_1',
          },
          ...prev.cashBankTxs,
        ],
      }));
      return;
    }

    await bachatApi.reverseSavings(tx.id, remarks);
    await refreshLiveState();
  };

  // 5. Submit Loan Application
  const submitLoanApplication: BachatContextValue['submitLoanApplication'] = async (input) => {
    if (isDemoMode) {
      const appId = generateDocId('lapp');
      const appNo = `APP-${new Date().getFullYear()}-${String(activeLoanApps.length + 1).padStart(3, '0')}`;
      const newApp: LoanApplication = {
        id: appId,
        applicationNo: appNo,
        memberId: input.member.id,
        memberCode: input.member.memberCode,
        memberName: input.member.fullName,
        ownerUid: input.member.linkedUid || activeProfile?.uid || 'unclaimed',
        requestedPaise: input.requestedPaise,
        purpose: input.purpose.trim(),
        requestedTenureMonths: input.requestedTenureMonths,
        preferredInterestRate: input.preferredInterestRate,
        applicationDate: todayISO(),
        remarks: input.remarks.trim(),
        status: 'submitted',
        interestMethod: input.interestMethod,
      };
      setDemoData((prev) => ({
        ...prev,
        loanApps: [newApp, ...prev.loanApps],
        notifications: [
          {
            id: generateDocId('ntf'),
            targetUid: activeProfile?.uid || 'demo_admin_1',
            targetRole: 'all_admins',
            memberId: input.member.id,
            type: 'loan_application_submitted',
            title: 'नवीन कर्ज अर्ज सादर',
            message: `${input.member.fullName} (${input.member.memberCode}) यांनी ${formatINR(input.requestedPaise)} कर्जासाठी अर्ज केला आहे.`,
            isRead: false,
            createdBy: activeProfile?.uid || 'demo_mem_1',
          },
          ...prev.notifications,
        ],
      }));
      return;
    }

    await bachatApi.applyLoan({
      memberId: input.member.id,
      requestedPaise: input.requestedPaise,
      purpose: input.purpose,
      requestedTenureMonths: input.requestedTenureMonths,
      preferredInterestRate: input.preferredInterestRate,
      interestMethod: input.interestMethod,
      remarks: input.remarks,
    });
    await refreshLiveState();
  };

  // 6. Review Loan Application
  const reviewLoanApplication: BachatContextValue['reviewLoanApplication'] = async (input) => {
    const { app, status, approvedPaise, approvedRate, approvedTenureMonths, interestMethod, reviewRemarks } = input;
    if (isDemoMode) {
      setDemoData((prev) => ({
        ...prev,
        loanApps: prev.loanApps.map((a) =>
          a.id === app.id
            ? {
                ...a,
                status,
                approvedPaise: approvedPaise ?? a.requestedPaise,
                approvedRate: approvedRate ?? a.preferredInterestRate,
                approvedTenureMonths: approvedTenureMonths ?? a.requestedTenureMonths,
                interestMethod: interestMethod ?? a.interestMethod,
                reviewedBy: activeProfile?.uid,
                reviewRemarks,
              }
            : a
        ),
        auditLogs: [
          {
            id: generateDocId('aud'),
            ...makeAuditDoc('LOAN_APP_REVIEWED', 'loan_applications', app.id, `status: ${app.status}`, `status: ${status}`, reviewRemarks),
          },
          ...prev.auditLogs,
        ],
      }));
      return;
    }

    await bachatApi.reviewLoan({
      appId: app.id,
      status,
      approvedPaise,
      approvedRate,
      approvedTenureMonths,
      interestMethod,
      reviewRemarks,
    });
    await refreshLiveState();
  };

  // 7. Disburse Approved Loan
  const disburseLoan: BachatContextValue['disburseLoan'] = async (input) => {
    const { app } = input;
    if (isDemoMode) {
      if (app.status !== 'approved') {
        throw new Error('केवळ मंजूर (Approved) झालेले कर्ज वितरित केले जाऊ शकते.');
      }
      const accountType = paymentModeToAccountType(input.disbursementMode);
      const availableInAccount = accountType === 'cash' ? summary.availableCashPaise : summary.availableBankPaise;
      if (input.principalPaise > summary.totalGroupFundsPaise) {
        throw new Error(`गटाकडे पुरेसा निधी उपलब्ध नाही! उपलब्ध गट निधी: ${formatINR(summary.totalGroupFundsPaise)}`);
      }
      if (input.principalPaise > availableInAccount) {
        throw new Error(
          `${accountType === 'cash' ? 'रोख शिल्लक' : 'बँक शिल्लक'} अपुरी आहे (${formatINR(availableInAccount)}).`
        );
      }

      const calc = calculateLoanSchedule({
        principalPaise: input.principalPaise,
        annualInterestRate: input.annualInterestRate,
        monthlyInterestRate: input.monthlyInterestRate,
        tenureCount: input.tenureMonths,
        interestMethod: input.interestMethod,
        repaymentFrequency: input.repaymentFrequency,
        firstRepaymentDate: input.firstRepaymentDate,
        customEmiPaise: input.customEmiPaise,
      });

      const loanId = generateDocId('ln');
      const loanNo = `LN-${new Date().getFullYear()}-${String(activeLoans.length + 1).padStart(3, '0')}`;
      const fy = getFinancialYearFromISO(input.disbursementDate);

      const loanObj: Loan = {
        id: loanId,
        loanNo,
        applicationId: app.id,
        memberId: app.memberId,
        memberCode: app.memberCode,
        memberName: app.memberName,
        ownerUid: app.ownerUid,
        financialYear: fy,
        principalPaise: input.principalPaise,
        annualInterestRate: input.annualInterestRate,
        monthlyInterestRate: calc.effectiveMonthlyRate,
        interestMethod: input.interestMethod,
        tenureMonths: input.tenureMonths,
        repaymentFrequency: input.repaymentFrequency,
        emiPaise: calc.emiPaise,
        totalInterestPaise: calc.totalInterestPaise,
        totalPayablePaise: calc.totalPayablePaise,
        principalPaidPaise: 0,
        interestPaidPaise: 0,
        outstandingPrincipalPaise: input.principalPaise,
        outstandingInterestPaise: calc.totalInterestPaise,
        disbursementDate: input.disbursementDate,
        firstRepaymentDate: input.firstRepaymentDate,
        disbursementMode: input.disbursementMode,
        status: 'active',
        disbursedBy: activeProfile?.uid || 'demo_admin_1',
      };
      const schRows: RepaymentScheduleItem[] = calc.schedule.map((row) => ({
        id: generateDocId('sch'),
        loanId,
        loanNo,
        memberId: app.memberId,
        ownerUid: app.ownerUid,
        installmentNo: row.installmentNo,
        dueDate: row.dueDate,
        openingPrincipalPaise: row.openingPrincipalPaise,
        principalDuePaise: row.principalDuePaise,
        interestDuePaise: row.interestDuePaise,
        totalDuePaise: row.totalDuePaise,
        closingPrincipalPaise: row.closingPrincipalPaise,
        principalPaidPaise: 0,
        interestPaidPaise: 0,
        status: row.dueDate < todayISO() ? 'overdue' : 'pending',
        paidDate: '',
      }));
      const cbEntry: CashBankTransaction = {
        id: generateDocId('cb'),
        txDate: input.disbursementDate,
        financialYear: fy,
        accountType,
        category: 'loan_disbursement',
        direction: 'outflow',
        amountPaise: input.principalPaise,
        memberId: app.memberId,
        loanId,
        particulars: `कर्ज वितरण - ${app.memberName} (${loanNo})`,
        recordedBy: activeProfile?.uid || 'demo_admin_1',
      };
      setDemoData((prev) => ({
        ...prev,
        loanApps: prev.loanApps.map((a) => (a.id === app.id ? { ...a, status: 'disbursed' } : a)),
        loans: [loanObj, ...prev.loans],
        schedules: [...prev.schedules, ...schRows],
        cashBankTxs: [cbEntry, ...prev.cashBankTxs],
        auditLogs: [
          {
            id: generateDocId('aud'),
            ...makeAuditDoc('LOAN_DISBURSED', 'loans', loanId, 'approved', `${loanNo} ${formatINR(input.principalPaise)}`, 'कर्ज वितरण पूर्ण'),
          },
          ...prev.auditLogs,
        ],
      }));
      return loanNo;
    }

    const res = await bachatApi.disburseLoan({
      appId: app.id,
      principalPaise: input.principalPaise,
      annualInterestRate: input.annualInterestRate,
      monthlyInterestRate: input.monthlyInterestRate,
      tenureMonths: input.tenureMonths,
      interestMethod: input.interestMethod,
      repaymentFrequency: input.repaymentFrequency,
      customEmiPaise: input.customEmiPaise,
      disbursementDate: input.disbursementDate,
      firstRepaymentDate: input.firstRepaymentDate,
      disbursementMode: input.disbursementMode,
    });
    await refreshLiveState();
    return res.loanNo;
  };

  // 8. Record Loan Repayment
  const recordLoanRepayment: BachatContextValue['recordLoanRepayment'] = async (input) => {
    const { loan } = input;
    if (isDemoMode) {
      const loanSchedules = activeSchedules.filter((s) => s.loanId === loan.id);
      const alloc = allocateLoanRepayment(loan, loanSchedules, input.amountPaise, input.paymentDate, input.repaymentType);
      const totalApplied = alloc.principalAllocatedPaise + alloc.interestAllocatedPaise;
      if (totalApplied <= 0) throw new Error('या कर्जावर कोणतीही देय रक्कम शिल्लक नाही.');

      const repId = generateDocId('rep');
      const receiptNo = `RCP-L-${Date.now().toString().slice(-6)}`;
      const fy = getFinancialYearFromISO(input.paymentDate);
      const accountType = paymentModeToAccountType(input.paymentMode);

      const repObj: LoanRepayment = {
        id: repId,
        loanId: loan.id,
        loanNo: loan.loanNo,
        memberId: loan.memberId,
        memberCode: loan.memberCode,
        memberName: loan.memberName,
        ownerUid: loan.ownerUid,
        financialYear: fy,
        amountPaise: totalApplied,
        principalAllocatedPaise: alloc.principalAllocatedPaise,
        interestAllocatedPaise: alloc.interestAllocatedPaise,
        paymentMode: input.paymentMode,
        referenceNo: input.referenceNo,
        paymentDate: input.paymentDate,
        receiptNo,
        repaymentType: input.repaymentType,
        remarks: input.remarks,
        recordedBy: activeProfile?.uid || 'demo_admin_1',
      };

      const cbEntries: CashBankTransaction[] = [];
      if (alloc.principalAllocatedPaise > 0) {
        cbEntries.push({
          id: generateDocId('cb_p'),
          txDate: input.paymentDate,
          financialYear: fy,
          accountType,
          category: 'principal_recovery',
          direction: 'inflow',
          amountPaise: alloc.principalAllocatedPaise,
          memberId: loan.memberId,
          loanId: loan.id,
          referenceId: repId,
          particulars: `मुद्दल वसुली - ${loan.memberName} (${loan.loanNo})`,
          recordedBy: activeProfile?.uid || 'demo_admin_1',
        });
      }
      if (alloc.interestAllocatedPaise > 0) {
        cbEntries.push({
          id: generateDocId('cb_i'),
          txDate: input.paymentDate,
          financialYear: fy,
          accountType,
          category: 'interest_collection',
          direction: 'inflow',
          amountPaise: alloc.interestAllocatedPaise,
          memberId: loan.memberId,
          loanId: loan.id,
          referenceId: repId,
          particulars: `व्याज संकलन - ${loan.memberName} (${loan.loanNo})`,
          recordedBy: activeProfile?.uid || 'demo_admin_1',
        });
      }

      setDemoData((prev) => ({
        ...prev,
        repayments: [repObj, ...prev.repayments],
        loans: prev.loans.map((l) =>
          l.id === loan.id
            ? {
                ...l,
                principalPaidPaise: alloc.newLoanPrincipalPaidPaise,
                interestPaidPaise: alloc.newLoanInterestPaidPaise,
                outstandingPrincipalPaise: alloc.newOutstandingPrincipalPaise,
                outstandingInterestPaise: alloc.newOutstandingInterestPaise,
                status: alloc.newLoanStatus,
              }
            : l
        ),
        schedules: prev.schedules.map((s) => {
          const patch = alloc.updatedSchedulePatches.find((p) => p.id === s.id);
          return patch ? { ...s, ...patch } : s;
        }),
        cashBankTxs: [...cbEntries, ...prev.cashBankTxs],
        auditLogs: [
          {
            id: generateDocId('aud'),
            ...makeAuditDoc('LOAN_REPAYMENT', 'loan_repayments', repId, `outPrin: ${loan.outstandingPrincipalPaise}`, `prin: ${alloc.principalAllocatedPaise}, int: ${alloc.interestAllocatedPaise}, status: ${alloc.newLoanStatus}`, input.remarks),
          },
          ...prev.auditLogs,
        ],
      }));
      return receiptNo;
    }

    const res = await bachatApi.repayLoan({
      loanId: loan.id,
      amountPaise: input.amountPaise,
      paymentMode: input.paymentMode,
      referenceNo: input.referenceNo,
      paymentDate: input.paymentDate,
      repaymentType: input.repaymentType,
      remarks: input.remarks,
    });
    await refreshLiveState();
    return res.receiptNo;
  };

  // 9. Reverse Loan Repayment
  const reverseLoanRepayment: BachatContextValue['reverseLoanRepayment'] = async (rep, remarks) => {
    if (isDemoMode) {
      const loan = activeLoans.find((l) => l.id === rep.loanId);
      if (!loan) return;
      const revId = generateDocId('rep_rev');
      const receiptNo = `REV-${rep.receiptNo}`;
      const newPrinPaid = Math.max(0, loan.principalPaidPaise - rep.principalAllocatedPaise);
      const newIntPaid = Math.max(0, loan.interestPaidPaise - rep.interestAllocatedPaise);
      const newOutPrin = Math.min(loan.principalPaise, loan.outstandingPrincipalPaise + rep.principalAllocatedPaise);
      const newOutInt = Math.min(loan.totalInterestPaise, loan.outstandingInterestPaise + rep.interestAllocatedPaise);
      const accountType = paymentModeToAccountType(rep.paymentMode);

      setDemoData((prev) => ({
        ...prev,
        repayments: [
          {
            ...rep,
            id: revId,
            amountPaise: -Math.abs(rep.amountPaise),
            principalAllocatedPaise: -Math.abs(rep.principalAllocatedPaise),
            interestAllocatedPaise: -Math.abs(rep.interestAllocatedPaise),
            repaymentType: 'reversal',
            reversedRepaymentId: rep.id,
            receiptNo,
            paymentDate: todayISO(),
            remarks,
            recordedBy: activeProfile?.uid || 'demo_admin_1',
          },
          ...prev.repayments,
        ],
        loans: prev.loans.map((l) =>
          l.id === loan.id
            ? {
                ...l,
                principalPaidPaise: newPrinPaid,
                interestPaidPaise: newIntPaid,
                outstandingPrincipalPaise: newOutPrin,
                outstandingInterestPaise: newOutInt,
                status: 'active',
              }
            : l
        ),
        cashBankTxs: [
          {
            id: generateDocId('cb_rev'),
            txDate: todayISO(),
            financialYear: rep.financialYear,
            accountType,
            category: 'reversal',
            direction: 'outflow',
            amountPaise: Math.abs(rep.amountPaise),
            memberId: rep.memberId,
            loanId: rep.loanId,
            referenceId: revId,
            particulars: `कर्ज परतफेड उलट नोंद - ${rep.receiptNo}: ${remarks}`,
            recordedBy: activeProfile?.uid || 'demo_admin_1',
          },
          ...prev.cashBankTxs,
        ],
      }));
      return;
    }

    await bachatApi.reverseRepayment(rep.id, remarks);
    await refreshLiveState();
  };

  // 10. Manual Cash/Bank Entry
  const recordCashBankManualEntry: BachatContextValue['recordCashBankManualEntry'] = async (input) => {
    if (isDemoMode) {
      const id = generateDocId('cb');
      const fy = getFinancialYearFromISO(input.txDate);
      setDemoData((prev) => ({
        ...prev,
        cashBankTxs: [
          {
            id,
            txDate: input.txDate,
            financialYear: fy,
            accountType: input.accountType,
            category: input.category,
            direction: input.direction,
            amountPaise: input.amountPaise,
            particulars: input.particulars,
            recordedBy: activeProfile?.uid || 'demo_admin_1',
          },
          ...prev.cashBankTxs,
        ],
      }));
      return;
    }

    await bachatApi.recordManualAccounting(input);
    await refreshLiveState();
  };

  const updateGroupSettings = async (patch: Partial<GroupSettings>) => {
    if (isDemoMode) {
      setDemoData((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
      return;
    }

    await bachatApi.updateSettings(patch);
    await refreshLiveState();
  };

  const markNotificationRead = async (notifId: string) => {
    if (isDemoMode) {
      setDemoData((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) => (n.id === notifId ? { ...n, isRead: true } : n)),
      }));
      return;
    }

    await bachatApi.markNotificationRead(notifId);
    await refreshLiveState();
  };

  const submitMemberPayment: BachatContextValue['submitMemberPayment'] = async (input) => {
    if (isDemoMode) {
      const mem = demoData.members.find((m) => m.id === input.member_id);
      if (!mem) throw new Error('सदस्य नोंद सापडली नाही.');
      const normTxn = input.transaction_id.trim().toLowerCase();
      if (
        normTxn &&
        demoData.memberPaymentSubmissions.some(
          (s) => s.status !== 'REJECTED' && s.transaction_id.trim().toLowerCase() === normTxn
        )
      ) {
        throw new Error('हा ट्रान्झॅक्शन आयडी / UTR आधीच वापरला गेला आहे.');
      }
      const subId = generateDocId('psub');
      let attName: string | undefined;
      let attMime: string | undefined;
      if (input.attachmentFile) {
        const url = URL.createObjectURL(input.attachmentFile);
        setDemoDocBlobs((prev) => ({ ...prev, [subId]: { url, mimeType: input.attachmentFile!.type } }));
        attName = input.attachmentFile.name;
        attMime = input.attachmentFile.type;
      }
      const total = input.savings_amount + input.principal_amount + input.interest_amount + input.other_charges;
      const targetLoan = input.loan_id
        ? demoData.loans.find((l) => l.id === input.loan_id)
        : demoData.loans.find((l) => l.memberId === mem.id && l.status !== 'closed');
      const now = new Date().toISOString();
      const subObj: MemberPaymentSubmission = {
        id: subId,
        submission_id: subId,
        member_id: mem.id,
        member_code: mem.memberCode,
        member_name: mem.fullName,
        payment_month: input.payment_month,
        payment_reference_no: `PAYREF-${input.payment_month.replace('-', '')}-${String(demoData.memberPaymentSubmissions.length + 1).padStart(4, '0')}`,
        payment_date: input.payment_date,
        savings_amount: input.savings_amount,
        principal_amount: input.principal_amount,
        interest_amount: input.interest_amount,
        other_charges: input.other_charges,
        total_amount: total,
        loan_id: targetLoan?.id,
        loan_no: targetLoan?.loanNo,
        transaction_id: input.transaction_id.trim(),
        payment_mode: input.payment_mode,
        attachment_path: attName ? subId : undefined,
        attachment_file_name: attName,
        attachment_mime_type: attMime,
        remarks: input.remarks.trim(),
        status: 'SUBMITTED',
        submitted_at: now,
        submitted_by: activeProfile?.uid || 'demo_mem_1',
        accounting_posted: false,
      };
      setDemoData((prev) => ({
        ...prev,
        memberPaymentSubmissions: [subObj, ...prev.memberPaymentSubmissions],
      }));
      return subObj;
    }

    let attachment_base64: string | undefined;
    let attachment_file_name: string | undefined;
    let firebase_storage_path: string | undefined;
    if (input.attachmentFile) {
      attachment_base64 = await fileToBase64(input.attachmentFile);
      attachment_file_name = input.attachmentFile.name;
      if (firebaseAuth.currentUser) {
        try {
          const sPath = `payment_receipts/${input.member_id}/${Date.now()}/${input.attachmentFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          await uploadBytes(storageRef(firebaseStorage, sPath), input.attachmentFile, {
            contentType: input.attachmentFile.type,
          });
          firebase_storage_path = sPath;
        } catch {
          // Server private vault remains primary receipt store
        }
      }
    }
    const res = await bachatApi.submitPayment({
      member_id: input.member_id,
      payment_month: input.payment_month,
      payment_date: input.payment_date,
      savings_amount: input.savings_amount,
      principal_amount: input.principal_amount,
      interest_amount: input.interest_amount,
      other_charges: input.other_charges,
      loan_id: input.loan_id,
      payment_mode: input.payment_mode,
      transaction_id: input.transaction_id,
      remarks: input.remarks,
      attachment_file_name,
      attachment_base64,
      firebase_storage_path,
    });
    await refreshLiveState();
    return res.submission;
  };

  const updateMemberPayment: BachatContextValue['updateMemberPayment'] = async (submissionId, input) => {
    if (isDemoMode) {
      const existing = demoData.memberPaymentSubmissions.find((s) => s.id === submissionId);
      if (!existing) throw new Error('पेमेंट सापडले नाही.');
      if (existing.accounting_posted || existing.status === 'APPROVED') {
        throw new Error('मंजूर पेमेंटमध्ये बदल करता येत नाहीत.');
      }
      const total = input.savings_amount + input.principal_amount + input.interest_amount + input.other_charges;
      const updated: MemberPaymentSubmission = {
        ...existing,
        payment_month: input.payment_month,
        payment_date: input.payment_date,
        savings_amount: input.savings_amount,
        principal_amount: input.principal_amount,
        interest_amount: input.interest_amount,
        other_charges: input.other_charges,
        total_amount: total,
        payment_mode: input.payment_mode,
        transaction_id: input.transaction_id.trim(),
        remarks: input.remarks.trim(),
        status: 'SUBMITTED',
        rejection_reason: undefined,
        updated_at: new Date().toISOString(),
      };
      setDemoData((prev) => ({
        ...prev,
        memberPaymentSubmissions: prev.memberPaymentSubmissions.map((s) => (s.id === submissionId ? updated : s)),
      }));
      return updated;
    }

    let attachment_base64: string | undefined;
    let attachment_file_name: string | undefined;
    if (input.attachmentFile) {
      attachment_base64 = await fileToBase64(input.attachmentFile);
      attachment_file_name = input.attachmentFile.name;
    }
    const res = await bachatApi.updatePaymentSubmission(submissionId, {
      payment_month: input.payment_month,
      payment_date: input.payment_date,
      savings_amount: input.savings_amount,
      principal_amount: input.principal_amount,
      interest_amount: input.interest_amount,
      other_charges: input.other_charges,
      loan_id: input.loan_id,
      payment_mode: input.payment_mode,
      transaction_id: input.transaction_id,
      remarks: input.remarks,
      attachment_file_name,
      attachment_base64,
    });
    await refreshLiveState();
    return res.submission;
  };

  const verifyMemberPayment: BachatContextValue['verifyMemberPayment'] = async (submissionId, input) => {
    if (isDemoMode) {
      const sub = demoData.memberPaymentSubmissions.find((s) => s.id === submissionId);
      if (!sub) throw new Error('पेमेंट सापडले नाही.');
      if (sub.accounting_posted || sub.status === 'APPROVED') {
        throw new Error('हे पेमेंट आधीच मंजूर झाले आहे.');
      }
      const now = new Date().toISOString();
      if (input.action !== 'APPROVED') {
        const nextSub: MemberPaymentSubmission = {
          ...sub,
          status: input.action,
          verified_by: activeProfile?.uid,
          verified_by_name: activeProfile?.fullName,
          verified_at: now,
          verification_remarks: input.verification_remarks,
          rejection_reason: input.rejection_reason,
          updated_at: now,
        };
        setDemoData((prev) => ({
          ...prev,
          memberPaymentSubmissions: prev.memberPaymentSubmissions.map((s) => (s.id === submissionId ? nextSub : s)),
        }));
        return { submission: nextSub };
      }

      const mem = demoData.members.find((m) => m.id === sub.member_id);
      if (!mem) throw new Error('सदस्य सापडला नाही.');
      const receiptNo = `RCP-V-${Date.now().toString().slice(-6)}`;
      const fy = getFinancialYearFromISO(sub.payment_date);
      const accountType = paymentModeToAccountType(sub.payment_mode);

      let nextDues = [...demoData.dues];
      let nextSavingsTxs = [...demoData.savingsTxs];
      let nextCashBank = [...demoData.cashBankTxs];
      let nextLoans = [...demoData.loans];
      let nextSchedules = [...demoData.schedules];
      let nextRepayments = [...demoData.repayments];

      if (sub.savings_amount > 0) {
        let due = nextDues.find((d) => d.memberId === mem.id && d.periodKey === sub.payment_month);
        if (!due) {
          due = {
            id: `due_${mem.id}_${sub.payment_month}`,
            memberId: mem.id,
            memberCode: mem.memberCode,
            memberName: mem.fullName,
            ownerUid: mem.linkedUid || 'unclaimed',
            financialYear: fy,
            periodKey: sub.payment_month,
            dueDate: `${sub.payment_month}-10`,
            expectedPaise: mem.monthlySavingsPaise,
            paidPaise: 0,
            status: 'pending',
            createdBy: activeProfile?.uid || 'demo_admin_1',
          };
          nextDues.push(due);
        }
        const paid = due.paidPaise + sub.savings_amount;
        nextDues = nextDues.map((d) =>
          d.id === due!.id ? { ...d, paidPaise: paid, status: paid >= d.expectedPaise ? 'paid' : 'partial' } : d
        );
        const stxId = generateDocId('stx');
        nextSavingsTxs = [
          {
            id: stxId,
            memberId: mem.id,
            memberCode: mem.memberCode,
            memberName: mem.fullName,
            ownerUid: mem.linkedUid || 'unclaimed',
            dueId: due.id,
            periodKey: sub.payment_month,
            financialYear: fy,
            amountPaise: sub.savings_amount,
            paymentMode: sub.payment_mode,
            referenceNo: sub.transaction_id || sub.payment_reference_no,
            paymentDate: sub.payment_date,
            receiptNo,
            entryType: 'collection',
            remarks: `सत्यापित पेमेंट (${sub.payment_reference_no})`,
            recordedBy: activeProfile?.uid || 'demo_admin_1',
          },
          ...nextSavingsTxs,
        ];
        nextCashBank = [
          {
            id: generateDocId('cb'),
            txDate: sub.payment_date,
            financialYear: fy,
            accountType,
            category: 'savings_collection',
            direction: 'inflow',
            amountPaise: sub.savings_amount,
            memberId: mem.id,
            referenceId: stxId,
            particulars: `सत्यापित बचत संकलन - ${mem.fullName} (${sub.payment_month})`,
            recordedBy: activeProfile?.uid || 'demo_admin_1',
          },
          ...nextCashBank,
        ];
      }

      const loanPay = sub.principal_amount + sub.interest_amount;
      if (loanPay > 0) {
        const loan = sub.loan_id
          ? nextLoans.find((l) => l.id === sub.loan_id)
          : nextLoans.find((l) => l.memberId === mem.id && l.status !== 'closed');
        if (!loan) throw new Error('सक्रिय कर्ज सापडले नाही.');
        const loanSch = nextSchedules.filter((s) => s.loanId === loan.id);
        const alloc = allocateLoanRepayment(loan, loanSch, loanPay, sub.payment_date, 'partial');
        const repId = generateDocId('rep');
        nextRepayments = [
          {
            id: repId,
            loanId: loan.id,
            loanNo: loan.loanNo,
            memberId: loan.memberId,
            memberCode: loan.memberCode,
            memberName: loan.memberName,
            ownerUid: loan.ownerUid,
            financialYear: fy,
            amountPaise: alloc.principalAllocatedPaise + alloc.interestAllocatedPaise,
            principalAllocatedPaise: alloc.principalAllocatedPaise,
            interestAllocatedPaise: alloc.interestAllocatedPaise,
            paymentMode: sub.payment_mode,
            referenceNo: sub.transaction_id || sub.payment_reference_no,
            paymentDate: sub.payment_date,
            receiptNo,
            repaymentType: 'partial',
            remarks: `सत्यापित पेमेंट (${sub.payment_reference_no})`,
            recordedBy: activeProfile?.uid || 'demo_admin_1',
          },
          ...nextRepayments,
        ];
        nextLoans = nextLoans.map((l) =>
          l.id === loan.id
            ? {
                ...l,
                principalPaidPaise: alloc.newLoanPrincipalPaidPaise,
                interestPaidPaise: alloc.newLoanInterestPaidPaise,
                outstandingPrincipalPaise: alloc.newOutstandingPrincipalPaise,
                outstandingInterestPaise: alloc.newOutstandingInterestPaise,
                status: alloc.newLoanStatus,
              }
            : l
        );
        nextSchedules = nextSchedules.map((s) => {
          const p = alloc.updatedSchedulePatches.find((u) => u.id === s.id);
          return p ? { ...s, ...p } : s;
        });
        if (alloc.principalAllocatedPaise > 0) {
          nextCashBank = [
            {
              id: generateDocId('cb_p'),
              txDate: sub.payment_date,
              financialYear: fy,
              accountType,
              category: 'principal_recovery',
              direction: 'inflow',
              amountPaise: alloc.principalAllocatedPaise,
              memberId: mem.id,
              loanId: loan.id,
              referenceId: repId,
              particulars: `सत्यापित मुद्दल वसुली - ${mem.fullName} (${loan.loanNo})`,
              recordedBy: activeProfile?.uid || 'demo_admin_1',
            },
            ...nextCashBank,
          ];
        }
        if (alloc.interestAllocatedPaise > 0) {
          nextCashBank = [
            {
              id: generateDocId('cb_i'),
              txDate: sub.payment_date,
              financialYear: fy,
              accountType,
              category: 'interest_collection',
              direction: 'inflow',
              amountPaise: alloc.interestAllocatedPaise,
              memberId: mem.id,
              loanId: loan.id,
              referenceId: repId,
              particulars: `सत्यापित व्याज संकलन - ${mem.fullName} (${loan.loanNo})`,
              recordedBy: activeProfile?.uid || 'demo_admin_1',
            },
            ...nextCashBank,
          ];
        }
      }

      if (sub.other_charges > 0) {
        nextCashBank = [
          {
            id: generateDocId('cb_o'),
            txDate: sub.payment_date,
            financialYear: fy,
            accountType,
            category: 'other_receipt',
            direction: 'inflow',
            amountPaise: sub.other_charges,
            memberId: mem.id,
            referenceId: sub.id,
            particulars: `इतर शुल्क संकलन - ${mem.fullName} (${sub.payment_month})`,
            recordedBy: activeProfile?.uid || 'demo_admin_1',
          },
          ...nextCashBank,
        ];
      }

      const approvedSub: MemberPaymentSubmission = {
        ...sub,
        status: 'APPROVED',
        accounting_posted: true,
        verified_by: activeProfile?.uid,
        verified_by_name: activeProfile?.fullName,
        verified_at: now,
        verification_remarks: input.verification_remarks,
        rejection_reason: undefined,
        official_receipt_no: receiptNo,
        official_transaction_id: generateDocId('otx'),
        updated_at: now,
      };
      setDemoData((prev) => ({
        ...prev,
        dues: nextDues,
        savingsTxs: nextSavingsTxs,
        loans: nextLoans,
        schedules: nextSchedules,
        repayments: nextRepayments,
        cashBankTxs: nextCashBank,
        memberPaymentSubmissions: prev.memberPaymentSubmissions.map((s) => (s.id === submissionId ? approvedSub : s)),
      }));
      return { submission: approvedSub, receiptNo };
    }

    const res = await bachatApi.verifyPaymentSubmission(submissionId, input);
    await refreshLiveState();
    return res;
  };

  const fetchPaymentAttachmentUrl = async (submissionId: string, download = false) => {
    if (isDemoMode) {
      const hit = demoDocBlobs[submissionId];
      if (!hit) throw new Error('डेमो सत्रात या नोंदीची अपलोड केलेली फाइल उपलब्ध नाही.');
      return hit;
    }
    return bachatApi.fetchPaymentAttachmentBlobUrl(submissionId, download);
  };

  const exportBackupData = () => ({
    exportedAt: new Date().toISOString(),
    app: 'बचत (BACHAT)',
    mode: isDemoMode ? 'DEMO_SANDBOX' : 'LIVE_SERVER',
    settings: activeSettings,
    members: activeMembers,
    member_documents: activeMemberDocs,
    document_access_logs: activeDocAccessLogs,
    monthly_savings_dues: activeDues,
    savings_transactions: activeSavingsTxs,
    loan_applications: activeLoanApps,
    loans: activeLoans,
    repayment_schedules: activeSchedules,
    loan_repayments: activeRepayments,
    cash_bank_transactions: activeCashBank,
    member_payment_submissions: activePaymentSubmissions,
    audit_logs: activeAuditLogs,
  });

  return (
    <BachatContext.Provider
      value={{
        isDemoMode,
        enterDemoMode,
        exitDemoMode,
        switchDemoActor,
        bootstrapStatus,
        refreshBootstrapStatus,
        refreshLiveState,
        authState,
        setupTwoAdminsAndGroup,
        activateAdminOrStaff,
        loginAdminOrStaff,
        activateMemberAccount,
        loginMemberAccount,
        requestEmailVerificationLink,
        clearPendingApprovalNotice,
        changePin,
        adminResetPin,
        logout,
        can,
        loadingData,
        settings: activeSettings,
        preAuthorizedAdmins,
        summary,
        users: activeUsers,
        invites: activeInvites,
        members: activeMembers,
        memberDocuments: activeMemberDocs,
        documentAccessLogs: activeDocAccessLogs,
        dues: activeDues,
        savingsTxs: activeSavingsTxs,
        loanApps: activeLoanApps,
        loans: activeLoans,
        schedules: activeSchedules,
        repayments: activeRepayments,
        cashBankTxs: activeCashBank,
        memberPaymentSubmissions: activePaymentSubmissions,
        staffPermissions: activeStaffPermissions,
        currentStaffPerms: activeStaffPerm,
        notifications: activeNotifications,
        auditLogs: activeAuditLogs,
        addMember,
        editMember,
        approveMemberLogin,
        uploadMemberDocument,
        fetchMemberDocumentUrl,
        inviteStaff,
        revokeInvite,
        updateStaffPermissionDoc,
        toggleUserStatus,
        generateMonthlyDues,
        recordSavingsCollection,
        reverseSavingsTransaction,
        submitLoanApplication,
        reviewLoanApplication,
        disburseLoan,
        recordLoanRepayment,
        reverseLoanRepayment,
        recordCashBankManualEntry,
        updateGroupSettings,
        markNotificationRead,
        submitMemberPayment,
        updateMemberPayment,
        verifyMemberPayment,
        fetchPaymentAttachmentUrl,
        exportBackupData,
      }}
    >
      {children}
    </BachatContext.Provider>
  );
};

export function useBachat() {
  const ctx = useContext(BachatContext);
  if (!ctx) throw new Error('useBachat must be used inside BachatProvider');
  return ctx;
}
