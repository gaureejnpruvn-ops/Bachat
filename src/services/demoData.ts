import { calculateLoanSchedule } from '../engine/loanCalculator';
import {
  AuditLog,
  CashBankTransaction,
  DocumentAccessLog,
  GroupSettings,
  Loan,
  LoanApplication,
  LoanRepayment,
  Member,
  MemberDocument,
  MemberPaymentSubmission,
  MonthlySavingsDue,
  NotificationItem,
  RepaymentScheduleItem,
  SavingsTransaction,
  StaffPermission,
  UserAccount,
} from '../types/bachat';

export interface DemoDataset {
  settings: GroupSettings;
  users: UserAccount[];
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
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
}

export function createIsolatedDemoDataset(): DemoDataset {
  const settings: GroupSettings = {
    groupName: 'सह्याद्री महिला व ग्राम बचत गट (डेमो)',
    groupTagline: 'आपली बचत, आपली जबाबदारी!',
    groupAddress: 'मु. पो. बारामती, जि. पुणे - ४१३१०२',
    groupLogoText: 'बचत',
    financialYear: '2026-27',
    standardMonthlySavingsPaise: 200000, // ₹2,000
    collectionDueDay: 10,
    defaultInterestRate: 12,
    defaultInterestMethod: 'reducing',
    repaymentFrequency: 'monthly',
    currency: 'INR',
    dateFormat: 'DD-MM-YYYY',
    openingCashPaise: 5000000, // ₹50,000
    openingBankPaise: 15000000, // ₹1,50,000
    initialSetupCompleted: true,
    primaryAdminUid: 'demo_admin_1',
    updatedBy: 'demo_admin_1',
  };

  const users: UserAccount[] = [
    { uid: 'demo_admin_1', mobile: '9822000001', email: 'admin1@demo.bachat', fullName: 'सुनिता देशमुख (प्रमुख १)', role: 'super_admin', status: 'active', emailVerified: true, pinActivated: true },
    { uid: 'demo_admin_2', mobile: '9822000002', email: 'admin2@demo.bachat', fullName: 'राजेंद्र कुलकर्णी (प्रमुख २)', role: 'super_admin', status: 'active', emailVerified: true, pinActivated: true },
    { uid: 'demo_staff_1', mobile: '9822000003', email: 'staff@demo.bachat', fullName: 'अमोल जाधव (कर्मचारी)', role: 'staff', status: 'active', emailVerified: true, pinActivated: true },
    { uid: 'demo_mem_1', mobile: '9822011223', email: 'bch001@demo.bachat', fullName: 'मीनाक्षी पाटील', role: 'member', memberId: 'demo_m1', memberCode: 'BCH001', status: 'active', emailVerified: true, pinActivated: true },
    { uid: 'demo_mem_2', mobile: '9822044556', email: 'bch002@demo.bachat', fullName: 'प्रकाश शिंदे', role: 'member', memberId: 'demo_m2', memberCode: 'BCH002', status: 'active', emailVerified: true, pinActivated: true },
  ];

  const members: Member[] = [
    {
      id: 'demo_m1',
      memberCode: 'BCH001',
      fullName: 'मीनाक्षी पाटील',
      mobile: '9822011223',
      email: 'bch001@demo.bachat',
      address: 'शिवाजी नगर, पुणे',
      joiningDate: '2026-04-01',
      monthlySavingsPaise: 200000,
      status: 'active',
      hasLoginAccount: true,
      loginStatus: 'active',
      aadhaarMasked: 'XXXX-XXXX-4821',
      linkedUid: 'demo_mem_1',
      createdBy: 'demo_admin_1',
    },
    {
      id: 'demo_m2',
      memberCode: 'BCH002',
      fullName: 'प्रकाश शिंदे',
      mobile: '9822044556',
      email: 'bch002@demo.bachat',
      address: 'मळद रोड, बारामती',
      joiningDate: '2026-04-01',
      monthlySavingsPaise: 200000,
      status: 'active',
      hasLoginAccount: true,
      loginStatus: 'active',
      aadhaarMasked: 'XXXX-XXXX-9104',
      linkedUid: 'demo_mem_2',
      createdBy: 'demo_admin_1',
    },
    {
      id: 'demo_m3',
      memberCode: 'BCH003',
      fullName: 'कविता भोसले',
      mobile: '9822077889',
      email: 'bch003@demo.bachat',
      address: 'सासवड, पुणे',
      joiningDate: '2026-05-01',
      monthlySavingsPaise: 300000,
      status: 'active',
      hasLoginAccount: false,
      loginStatus: 'pending_approval',
      aadhaarMasked: 'XXXX-XXXX-7732',
      linkedUid: 'unclaimed',
      createdBy: 'demo_admin_2',
    },
  ];

  const dues: MonthlySavingsDue[] = [
    { id: 'd_m1_10', memberId: 'demo_m1', memberCode: 'BCH001', memberName: 'मीनाक्षी पाटील', ownerUid: 'demo_mem_1', financialYear: '2026-27', periodKey: '2026-10', dueDate: '2026-10-10', expectedPaise: 200000, paidPaise: 200000, status: 'paid', createdBy: 'demo_admin_1' },
    { id: 'd_m2_10', memberId: 'demo_m2', memberCode: 'BCH002', memberName: 'प्रकाश शिंदे', ownerUid: 'demo_mem_2', financialYear: '2026-27', periodKey: '2026-10', dueDate: '2026-10-10', expectedPaise: 200000, paidPaise: 200000, status: 'paid', createdBy: 'demo_admin_1' },
    { id: 'd_m3_10', memberId: 'demo_m3', memberCode: 'BCH003', memberName: 'कविता भोसले', ownerUid: 'unclaimed', financialYear: '2026-27', periodKey: '2026-10', dueDate: '2026-10-10', expectedPaise: 300000, paidPaise: 300000, status: 'paid', createdBy: 'demo_admin_1' },
    { id: 'd_m1_11', memberId: 'demo_m1', memberCode: 'BCH001', memberName: 'मीनाक्षी पाटील', ownerUid: 'demo_mem_1', financialYear: '2026-27', periodKey: '2026-11', dueDate: '2026-11-10', expectedPaise: 200000, paidPaise: 200000, status: 'paid', createdBy: 'demo_admin_1' },
    { id: 'd_m2_11', memberId: 'demo_m2', memberCode: 'BCH002', memberName: 'प्रकाश शिंदे', ownerUid: 'demo_mem_2', financialYear: '2026-27', periodKey: '2026-11', dueDate: '2026-11-10', expectedPaise: 200000, paidPaise: 100000, status: 'partial', createdBy: 'demo_admin_1' },
    { id: 'd_m3_11', memberId: 'demo_m3', memberCode: 'BCH003', memberName: 'कविता भोसले', ownerUid: 'unclaimed', financialYear: '2026-27', periodKey: '2026-11', dueDate: '2026-11-10', expectedPaise: 300000, paidPaise: 300000, status: 'paid', createdBy: 'demo_admin_1' },
    { id: 'd_m1_12', memberId: 'demo_m1', memberCode: 'BCH001', memberName: 'मीनाक्षी पाटील', ownerUid: 'demo_mem_1', financialYear: '2026-27', periodKey: '2026-12', dueDate: '2026-12-10', expectedPaise: 200000, paidPaise: 200000, status: 'paid', createdBy: 'demo_admin_1' },
    { id: 'd_m2_12', memberId: 'demo_m2', memberCode: 'BCH002', memberName: 'प्रकाश शिंदे', ownerUid: 'demo_mem_2', financialYear: '2026-27', periodKey: '2026-12', dueDate: '2026-12-10', expectedPaise: 200000, paidPaise: 0, status: 'overdue', createdBy: 'demo_admin_1' },
    { id: 'd_m3_12', memberId: 'demo_m3', memberCode: 'BCH003', memberName: 'कविता भोसले', ownerUid: 'unclaimed', financialYear: '2026-27', periodKey: '2026-12', dueDate: '2026-12-10', expectedPaise: 300000, paidPaise: 0, status: 'overdue', createdBy: 'demo_admin_1' },
  ];

  const savingsTxs: SavingsTransaction[] = [
    { id: 'stx_1', memberId: 'demo_m1', memberCode: 'BCH001', memberName: 'मीनाक्षी पाटील', ownerUid: 'demo_mem_1', dueId: 'd_m1_10', periodKey: '2026-10', financialYear: '2026-27', amountPaise: 200000, paymentMode: 'upi', referenceNo: 'UPI409281', paymentDate: '2026-10-08', receiptNo: 'RCP-S-1001', entryType: 'collection', remarks: 'ऑक्टोबर बचत', recordedBy: 'demo_admin_1' },
    { id: 'stx_2', memberId: 'demo_m2', memberCode: 'BCH002', memberName: 'प्रकाश शिंदे', ownerUid: 'demo_mem_2', dueId: 'd_m2_10', periodKey: '2026-10', financialYear: '2026-27', amountPaise: 200000, paymentMode: 'cash', referenceNo: 'CASH-01', paymentDate: '2026-10-09', receiptNo: 'RCP-S-1002', entryType: 'collection', remarks: 'ऑक्टोबर बचत', recordedBy: 'demo_admin_1' },
    { id: 'stx_3', memberId: 'demo_m3', memberCode: 'BCH003', memberName: 'कविता भोसले', ownerUid: 'unclaimed', dueId: 'd_m3_10', periodKey: '2026-10', financialYear: '2026-27', amountPaise: 300000, paymentMode: 'bank_transfer', referenceNo: 'NEFT8821', paymentDate: '2026-10-10', receiptNo: 'RCP-S-1003', entryType: 'collection', remarks: 'ऑक्टोबर बचत', recordedBy: 'demo_admin_2' },
    { id: 'stx_4', memberId: 'demo_m1', memberCode: 'BCH001', memberName: 'मीनाक्षी पाटील', ownerUid: 'demo_mem_1', dueId: 'd_m1_11', periodKey: '2026-11', financialYear: '2026-27', amountPaise: 200000, paymentMode: 'upi', referenceNo: 'UPI509112', paymentDate: '2026-11-06', receiptNo: 'RCP-S-1004', entryType: 'collection', remarks: 'नोव्हेंबर बचत', recordedBy: 'demo_admin_1' },
    { id: 'stx_5', memberId: 'demo_m2', memberCode: 'BCH002', memberName: 'प्रकाश शिंदे', ownerUid: 'demo_mem_2', dueId: 'd_m2_11', periodKey: '2026-11', financialYear: '2026-27', amountPaise: 100000, paymentMode: 'cash', referenceNo: 'CASH-09', paymentDate: '2026-11-10', receiptNo: 'RCP-S-1005', entryType: 'collection', remarks: 'अंशतः बचत जमा', recordedBy: 'demo_staff_1' },
    { id: 'stx_6', memberId: 'demo_m3', memberCode: 'BCH003', memberName: 'कविता भोसले', ownerUid: 'unclaimed', dueId: 'd_m3_11', periodKey: '2026-11', financialYear: '2026-27', amountPaise: 300000, paymentMode: 'upi', referenceNo: 'UPI512990', paymentDate: '2026-11-09', receiptNo: 'RCP-S-1006', entryType: 'collection', remarks: 'नोव्हेंबर बचत', recordedBy: 'demo_admin_2' },
    { id: 'stx_7', memberId: 'demo_m1', memberCode: 'BCH001', memberName: 'मीनाक्षी पाटील', ownerUid: 'demo_mem_1', dueId: 'd_m1_12', periodKey: '2026-12', financialYear: '2026-27', amountPaise: 200000, paymentMode: 'bank_transfer', referenceNo: 'IMPS77321', paymentDate: '2026-12-05', receiptNo: 'RCP-S-1007', entryType: 'collection', remarks: 'डिसेंबर बचत', recordedBy: 'demo_admin_1' },
  ];

  // Sample Loan 1: ₹1,00,000 Flat 12% for 12 months to मीनाक्षी पाटील, 1 EMI paid
  const calc = calculateLoanSchedule({
    principalPaise: 10000000,
    annualInterestRate: 12,
    tenureCount: 12,
    interestMethod: 'flat',
    repaymentFrequency: 'monthly',
    firstRepaymentDate: '2026-11-10',
  });

  const firstSchedule = calc.schedule[0];
  const paidPrin1 = firstSchedule.principalDuePaise;
  const paidInt1 = firstSchedule.interestDuePaise;

  const loans: Loan[] = [
    {
      id: 'demo_loan_1',
      loanNo: 'LN-2026-001',
      applicationId: 'demo_app_1',
      memberId: 'demo_m1',
      memberCode: 'BCH001',
      memberName: 'मीनाक्षी पाटील',
      ownerUid: 'demo_mem_1',
      financialYear: '2026-27',
      principalPaise: 10000000,
      annualInterestRate: 12,
      monthlyInterestRate: 1,
      interestMethod: 'flat',
      tenureMonths: 12,
      repaymentFrequency: 'monthly',
      emiPaise: calc.emiPaise,
      totalInterestPaise: calc.totalInterestPaise,
      totalPayablePaise: calc.totalPayablePaise,
      principalPaidPaise: paidPrin1,
      interestPaidPaise: paidInt1,
      outstandingPrincipalPaise: 10000000 - paidPrin1,
      outstandingInterestPaise: calc.totalInterestPaise - paidInt1,
      disbursementDate: '2026-10-15',
      firstRepaymentDate: '2026-11-10',
      disbursementMode: 'bank_transfer',
      status: 'active',
      disbursedBy: 'demo_admin_1',
    },
  ];

  const schedules: RepaymentScheduleItem[] = calc.schedule.map((row, idx) => ({
    id: `demo_sch_${idx + 1}`,
    loanId: 'demo_loan_1',
    loanNo: 'LN-2026-001',
    memberId: 'demo_m1',
    ownerUid: 'demo_mem_1',
    installmentNo: row.installmentNo,
    dueDate: row.dueDate,
    openingPrincipalPaise: row.openingPrincipalPaise,
    principalDuePaise: row.principalDuePaise,
    interestDuePaise: row.interestDuePaise,
    totalDuePaise: row.totalDuePaise,
    closingPrincipalPaise: row.closingPrincipalPaise,
    principalPaidPaise: idx === 0 ? paidPrin1 : 0,
    interestPaidPaise: idx === 0 ? paidInt1 : 0,
    status: idx === 0 ? 'paid' : row.dueDate < '2026-12-17' ? 'overdue' : 'pending',
    paidDate: idx === 0 ? '2026-11-10' : '',
  }));

  const repayments: LoanRepayment[] = [
    {
      id: 'demo_rep_1',
      loanId: 'demo_loan_1',
      loanNo: 'LN-2026-001',
      memberId: 'demo_m1',
      memberCode: 'BCH001',
      memberName: 'मीनाक्षी पाटील',
      ownerUid: 'demo_mem_1',
      financialYear: '2026-27',
      amountPaise: paidPrin1 + paidInt1,
      principalAllocatedPaise: paidPrin1,
      interestAllocatedPaise: paidInt1,
      paymentMode: 'upi',
      referenceNo: 'UPI662011',
      paymentDate: '2026-11-10',
      receiptNo: 'RCP-L-2001',
      repaymentType: 'regular',
      remarks: 'पहिला हप्ता जमा',
      recordedBy: 'demo_admin_1',
    },
  ];

  const loanApps: LoanApplication[] = [
    {
      id: 'demo_app_1',
      applicationNo: 'APP-2026-001',
      memberId: 'demo_m1',
      memberCode: 'BCH001',
      memberName: 'मीनाक्षी पाटील',
      ownerUid: 'demo_mem_1',
      requestedPaise: 10000000,
      purpose: 'लघु उद्योग विस्तार (सिलाई मशीन)',
      requestedTenureMonths: 12,
      preferredInterestRate: 12,
      applicationDate: '2026-10-12',
      remarks: 'नियमित हप्ते भरण्यात येतील',
      status: 'disbursed',
      approvedPaise: 10000000,
      approvedRate: 12,
      approvedTenureMonths: 12,
      interestMethod: 'flat',
      reviewedBy: 'demo_admin_1',
      reviewRemarks: 'मंजूर व वितरित',
    },
    {
      id: 'demo_app_2',
      applicationNo: 'APP-2026-002',
      memberId: 'demo_m2',
      memberCode: 'BCH002',
      memberName: 'प्रकाश शिंदे',
      ownerUid: 'demo_mem_2',
      requestedPaise: 5000000,
      purpose: 'कृषी साहित्य व बियाणे खरेदी',
      requestedTenureMonths: 10,
      preferredInterestRate: 12,
      applicationDate: '2026-12-14',
      remarks: 'तपासणीसाठी सादर',
      status: 'submitted',
      interestMethod: 'reducing',
    },
  ];

  const cashBankTxs: CashBankTransaction[] = [
    ...savingsTxs.map((s) => ({
      id: `cb_${s.id}`,
      txDate: s.paymentDate,
      financialYear: s.financialYear,
      accountType: (s.paymentMode === 'cash' ? 'cash' : 'bank') as 'cash' | 'bank',
      category: 'savings_collection' as const,
      direction: 'inflow' as const,
      amountPaise: s.amountPaise,
      memberId: s.memberId,
      referenceId: s.id,
      particulars: `मासिक बचत संकलन - ${s.memberName} (${s.periodKey})`,
      recordedBy: s.recordedBy,
    })),
    {
      id: 'cb_disb_1',
      txDate: '2026-10-15',
      financialYear: '2026-27',
      accountType: 'bank',
      category: 'loan_disbursement',
      direction: 'outflow',
      amountPaise: 10000000,
      memberId: 'demo_m1',
      loanId: 'demo_loan_1',
      particulars: 'कर्ज वितरण - मीनाक्षी पाटील (LN-2026-001)',
      recordedBy: 'demo_admin_1',
    },
    {
      id: 'cb_rep_p1',
      txDate: '2026-11-10',
      financialYear: '2026-27',
      accountType: 'bank',
      category: 'principal_recovery',
      direction: 'inflow',
      amountPaise: paidPrin1,
      memberId: 'demo_m1',
      loanId: 'demo_loan_1',
      referenceId: 'demo_rep_1',
      particulars: 'मुद्दल वसुली - मीनाक्षी पाटील (LN-2026-001)',
      recordedBy: 'demo_admin_1',
    },
    {
      id: 'cb_rep_i1',
      txDate: '2026-11-10',
      financialYear: '2026-27',
      accountType: 'bank',
      category: 'interest_collection',
      direction: 'inflow',
      amountPaise: paidInt1,
      memberId: 'demo_m1',
      loanId: 'demo_loan_1',
      referenceId: 'demo_rep_1',
      particulars: 'व्याज संकलन - मीनाक्षी पाटील (LN-2026-001)',
      recordedBy: 'demo_admin_1',
    },
  ];

  const staffPermissions: StaffPermission[] = [
    {
      userId: 'demo_staff_1',
      email: 'staff@demo.bachat',
      fullName: 'अमोल जाधव (कर्मचारी)',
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
      isActive: true,
      updatedBy: 'demo_admin_1',
    },
  ];

  const notifications: NotificationItem[] = [
    {
      id: 'demo_n1',
      targetUid: 'demo_admin_1',
      targetRole: 'all_admins',
      memberId: 'demo_m2',
      type: 'loan_application_submitted',
      title: 'नवीन कर्ज अर्ज प्राप्त',
      message: 'प्रकाश शिंदे (BCH002) यांनी ₹50,000 कर्जासाठी अर्ज सादर केला आहे.',
      isRead: false,
      createdBy: 'demo_mem_2',
    },
    {
      id: 'demo_n2',
      targetUid: 'demo_mem_1',
      targetRole: 'member',
      memberId: 'demo_m1',
      type: 'upcoming_repayment',
      title: 'कर्ज हप्त्याची सूचना',
      message: 'LN-2026-001 चा हप्ता ₹9,333.33 देय आहे.',
      isRead: false,
      createdBy: 'demo_admin_1',
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'demo_audit_1',
      txId: 'TX-DEMO-1001',
      userId: 'demo_admin_1',
      userName: 'सुनिता देशमुख (प्रमुख १)',
      userRole: 'super_admin',
      action: 'LOAN_DISBURSED',
      entityType: 'loans',
      entityId: 'demo_loan_1',
      previousValue: 'status: approved',
      newValue: 'status: disbursed, amount: ₹1,00,000',
      txDate: '2026-10-15',
      remarks: 'बँक ट्रान्सफरद्वारे कर्ज वितरण',
    },
    {
      id: 'demo_audit_2',
      txId: 'TX-DEMO-1002',
      userId: 'demo_admin_2',
      userName: 'राजेंद्र कुलकर्णी (प्रमुख २)',
      userRole: 'super_admin',
      action: 'MEMBER_CREATED',
      entityType: 'members',
      entityId: 'demo_m3',
      previousValue: '-',
      newValue: 'BCH003 कविता भोसले',
      txDate: '2026-05-01',
      remarks: 'नवीन सदस्य नोंदणी',
    },
  ];

  const memberDocuments: MemberDocument[] = [];
  const documentAccessLogs: DocumentAccessLog[] = [];

  const memberPaymentSubmissions: MemberPaymentSubmission[] = [
    {
      id: 'demo_psub_1',
      submission_id: 'demo_psub_1',
      member_id: 'demo_m1',
      member_code: 'BCH001',
      member_name: 'मीनाक्षी पाटील',
      payment_month: '2026-12',
      payment_reference_no: 'PAYREF-202612-0001',
      payment_date: '2026-12-16',
      savings_amount: 0,
      principal_amount: paidPrin1,
      interest_amount: paidInt1,
      other_charges: 0,
      total_amount: paidPrin1 + paidInt1,
      loan_id: 'demo_loan_1',
      loan_no: 'LN-2026-001',
      transaction_id: 'UTR6121699881',
      payment_mode: 'upi',
      remarks: 'डिसेंबर २०२६ कर्ज हप्ता पेमेंट',
      status: 'SUBMITTED',
      submitted_at: '2026-12-16T10:15:00.000Z',
      submitted_by: 'demo_mem_1',
      accounting_posted: false,
      allocation_mismatch_flag: false,
    },
    {
      id: 'demo_psub_2',
      submission_id: 'demo_psub_2',
      member_id: 'demo_m2',
      member_code: 'BCH002',
      member_name: 'प्रकाश शिंदे',
      payment_month: '2026-12',
      payment_reference_no: 'PAYREF-202612-0002',
      payment_date: '2026-12-15',
      savings_amount: 200000,
      principal_amount: 0,
      interest_amount: 0,
      other_charges: 0,
      total_amount: 200000,
      transaction_id: 'UTR6121511002',
      payment_mode: 'bank_transfer',
      remarks: 'डिसेंबर बचत NEFT',
      status: 'REJECTED',
      submitted_at: '2026-12-15T11:30:00.000Z',
      submitted_by: 'demo_mem_2',
      verified_by: 'demo_admin_1',
      verified_by_name: 'सुनिता देशमुख (प्रमुख १)',
      verified_at: '2026-12-15T16:00:00.000Z',
      rejection_reason: 'बँक स्टेटमेंटमध्ये सदर UTR क्रमांक जुळला नाही.',
      accounting_posted: false,
    },
  ];

  return {
    settings,
    users,
    members,
    memberDocuments,
    documentAccessLogs,
    dues,
    savingsTxs,
    loanApps,
    loans,
    schedules,
    repayments,
    cashBankTxs,
    memberPaymentSubmissions,
    staffPermissions,
    notifications,
    auditLogs,
  };
}
