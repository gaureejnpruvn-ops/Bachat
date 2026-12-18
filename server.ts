import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { computeFinancialSummary } from './src/engine/accountingEngine.ts';
import { allocateLoanRepayment, calculateLoanSchedule } from './src/engine/loanCalculator.ts';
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
  UserRole,
} from './src/types/bachat.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = process.cwd();
const DATA_DIR = process.env.BACHAT_DATA_DIR
  ? path.resolve(process.env.BACHAT_DATA_DIR)
  : path.resolve(ROOT_DIR, 'data');
const DB_FILE = path.join(DATA_DIR, 'bachat_db.json');
const VAULT_DIR = path.join(DATA_DIR, 'private_vault');

const MAX_PIN_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
function getSessionSecret(): string {
  return process.env.BACHAT_SESSION_SECRET || EPHEMERAL_SECRET;
}

const DEFAULT_STAFF_FLAGS: StaffPermissionFlags = {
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

interface CredentialRecord {
  uid: string;
  pinHash: string;
  failedAttempts: number;
  lockedUntil: number | null;
  resetRequired: boolean;
  emailVerified: boolean;
  emailVerifyTokenHash?: string;
}

interface BachatDatabase {
  bootstrapConfigured: boolean;
  preAuthorizedAdmins: PreAuthorizedAdmin[];
  settings: GroupSettings | null;
  users: UserAccount[];
  credentials: Record<string, CredentialRecord>;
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

function ensureDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(VAULT_DIR, { recursive: true });
}

function normalizeMobile(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10);
  }
  return digits;
}

function normalizeEmail(raw: string): string {
  return String(raw || '').trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

function isValidMobile(mobile: string): boolean {
  return /^\d{10,15}$/.test(mobile);
}

function isValidFourDigitPin(pin: string): boolean {
  return /^\d{4}$/.test(String(pin || ''));
}

function maskAadhaarNumber(raw?: string): string | undefined {
  if (!raw) return undefined;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length < 4) return undefined;
  const last4 = digits.slice(-4);
  return `XXXX-XXXX-${last4}`;
}

function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPin(pin: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(pin, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signAuthToken(user: UserAccount): string {
  const payload = {
    uid: user.uid,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS,
    jti: crypto.randomBytes(12).toString('hex'),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAuthToken(token: string): { uid: string; role: UserRole; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      uid: string;
      role: UserRole;
      exp: number;
    };
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function genId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getFinancialYearFromISO(isoDate: string): string {
  if (!isoDate || isoDate.length < 7) {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    return m >= 4 ? `${y}-${String((y + 1) % 100).padStart(2, '0')}` : `${y - 1}-${String(y % 100).padStart(2, '0')}`;
  }
  const [yStr, mStr] = isoDate.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(y) || isNaN(m)) return '2026-27';
  return m >= 4 ? `${y}-${String((y + 1) % 100).padStart(2, '0')}` : `${y - 1}-${String(y % 100).padStart(2, '0')}`;
}

function paymentModeToAccountType(mode: PaymentMode): 'cash' | 'bank' {
  return mode === 'cash' ? 'cash' : 'bank';
}

function formatINRSimple(paise: number): string {
  const isNeg = paise < 0;
  const absRupees = Math.abs(paise) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(absRupees);
  return `${isNeg ? '-' : ''}₹${formatted}`;
}

function createEmptyDb(): BachatDatabase {
  const a1Mobile = normalizeMobile(process.env.BACHAT_ADMIN1_MOBILE || '');
  const a1Email = normalizeEmail(process.env.BACHAT_ADMIN1_EMAIL || '');
  const a1Name = (process.env.BACHAT_ADMIN1_NAME || 'सुपर ॲडमिन १').trim();

  const a2Mobile = normalizeMobile(process.env.BACHAT_ADMIN2_MOBILE || '');
  const a2Email = normalizeEmail(process.env.BACHAT_ADMIN2_EMAIL || '');
  const a2Name = (process.env.BACHAT_ADMIN2_NAME || 'सुपर ॲडमिन २').trim();

  const envConfigured =
    isValidMobile(a1Mobile) &&
    isValidEmail(a1Email) &&
    isValidMobile(a2Mobile) &&
    isValidEmail(a2Email) &&
    a1Mobile !== a2Mobile &&
    a1Email !== a2Email;

  const preAuthorizedAdmins: PreAuthorizedAdmin[] = envConfigured
    ? [
        { slot: 1, fullName: a1Name, mobile: a1Mobile, email: a1Email, activated: false },
        { slot: 2, fullName: a2Name, mobile: a2Mobile, email: a2Email, activated: false },
      ]
    : [];

  const settings: GroupSettings | null = envConfigured
    ? {
        groupName: 'सह्याद्री बचत गट',
        groupTagline: 'आपली बचत, आपली जबाबदारी!',
        groupAddress: '',
        groupLogoText: 'बचत',
        financialYear: getFinancialYearFromISO(todayISO()),
        standardMonthlySavingsPaise: 200000,
        collectionDueDay: 10,
        defaultInterestRate: 12,
        defaultInterestMethod: 'reducing',
        repaymentFrequency: 'monthly',
        currency: 'INR',
        dateFormat: 'DD-MM-YYYY',
        openingCashPaise: 0,
        openingBankPaise: 0,
        initialSetupCompleted: true,
        primaryAdminUid: 'pre_auth_admin_1',
        updatedBy: 'system',
      }
    : null;

  return {
    bootstrapConfigured: envConfigured,
    preAuthorizedAdmins,
    settings,
    users: [],
    credentials: {},
    invites: [],
    staffPermissions: [],
    members: [],
    memberDocuments: [],
    documentAccessLogs: [],
    dues: [],
    savingsTxs: [],
    loanApps: [],
    loans: [],
    schedules: [],
    repayments: [],
    cashBankTxs: [],
    memberPaymentSubmissions: [],
    notifications: [],
    auditLogs: [],
  };
}

let dbCache: BachatDatabase | null = null;

function loadDb(): BachatDatabase {
  if (dbCache) return dbCache;
  ensureDirectories();
  if (!fs.existsSync(DB_FILE)) {
    dbCache = createEmptyDb();
    saveDb(dbCache);
    return dbCache;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as BachatDatabase;
    if (!Array.isArray(parsed.memberPaymentSubmissions)) {
      parsed.memberPaymentSubmissions = [];
    }
    if (Array.isArray(parsed.staffPermissions)) {
      parsed.staffPermissions = parsed.staffPermissions.map((sp) => ({
        ...sp,
        canVerifyPayments: Boolean(sp.canVerifyPayments),
      }));
    }
    dbCache = parsed;
    return dbCache;
  } catch {
    dbCache = createEmptyDb();
    saveDb(dbCache);
    return dbCache;
  }
}

function saveDb(db: BachatDatabase): void {
  ensureDirectories();
  dbCache = db;
  const tmpFile = `${DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, DB_FILE);
}

function appendAudit(
  db: BachatDatabase,
  actor: { uid: string; fullName: string; role: UserRole },
  action: string,
  entityType: string,
  entityId: string,
  previousValue: string,
  newValue: string,
  remarks: string
): void {
  db.auditLogs.unshift({
    id: genId('aud'),
    txId: `TX-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    userId: actor.uid,
    userName: actor.fullName,
    userRole: actor.role,
    action,
    entityType,
    entityId,
    previousValue: previousValue.slice(0, 950),
    newValue: newValue.slice(0, 950),
    txDate: todayISO(),
    remarks: remarks.slice(0, 290),
    createdAt: new Date().toISOString(),
  });
}

function detectFileSignature(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 4) return null;
  // %PDF
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) {
    return { mime: 'application/pdf', ext: '.pdf' };
  }
  // JPEG FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }
  // PNG 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: '.png' };
  }
  return null;
}

interface AuthedRequest extends Request {
  authUser?: UserAccount;
  staffPerm?: StaffPermission | null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'प्रमाणीकरण आवश्यक आहे. कृपया लॉगिन करा.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const decoded = verifyAuthToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'सत्र कालबाह्य किंवा अवैध आहे. कृपया पुन्हा लॉगिन करा.' });
    return;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.uid === decoded.uid);
  if (!user || user.status !== 'active') {
    res.status(403).json({ error: 'खाते सक्रिय नाही किंवा प्रवेश नाकारला आहे.' });
    return;
  }
  const cred = db.credentials[user.uid];
  if (cred?.resetRequired) {
    res.status(403).json({ error: 'पिन रीसेट प्रलंबित आहे. कृपया प्रथम नवीन ४-अंकी पिन सेट करा.' });
    return;
  }
  req.authUser = user;
  req.staffPerm = user.role === 'staff' ? db.staffPermissions.find((s) => s.userId === user.uid) || null : null;
  next();
}

function hasPerm(req: AuthedRequest, perm: keyof StaffPermissionFlags | 'super_admin_only'): boolean {
  const u = req.authUser;
  if (!u || u.status !== 'active') return false;
  if (u.role === 'super_admin') return true;
  if (perm === 'super_admin_only') return false;
  if (u.role === 'staff' && req.staffPerm?.isActive) {
    return Boolean(req.staffPerm[perm]);
  }
  return false;
}

function buildPublicUser(db: BachatDatabase, user: UserAccount): UserAccount {
  const cred = db.credentials[user.uid];
  return {
    ...user,
    emailVerified: cred ? cred.emailVerified : Boolean(user.emailVerified),
    pinActivated: cred ? !cred.resetRequired : Boolean(user.pinActivated),
    pinResetRequired: cred ? cred.resetRequired : false,
    pinLockedUntil: cred ? cred.lockedUntil : null,
  };
}

async function startServer() {
  ensureDirectories();
  loadDb();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  // ==================== 1. BOOTSTRAP & ZERO-OTP AUTH ROUTES ====================

  // Strictly NO PII returned here (no mobiles, no emails)
  app.get('/api/bootstrap/status', (_req, res) => {
    const db = loadDb();
    res.json({
      configured: db.bootstrapConfigured,
      setupKeyRequired: Boolean(process.env.BACHAT_SETUP_KEY),
      groupName: db.settings?.groupName || 'बचत (BACHAT)',
      groupTagline: db.settings?.groupTagline || 'आपली बचत, आपली जबाबदारी!',
      adminSlots: db.preAuthorizedAdmins.map((a) => ({
        slot: a.slot,
        activated: a.activated,
      })),
    });
  });

  // One-time initial configuration of the 2 Super Admins + Group Settings (locks immediately)
  app.post('/api/bootstrap/setup', (req, res) => {
    const db = loadDb();
    if (db.bootstrapConfigured) {
      res.status(409).json({ error: 'प्रारंभिक दोन प्रमुख सेटअप आधीच पूर्ण झाले आहे.' });
      return;
    }

    const expectedSetupKey = process.env.BACHAT_SETUP_KEY;
    if (expectedSetupKey && String(req.body.setupKey || '') !== expectedSetupKey) {
      res.status(403).json({ error: 'अवैध सेटअप की (Setup Key).' });
      return;
    }

    const a1Name = String(req.body.admin1Name || '').trim();
    const a1Mobile = normalizeMobile(req.body.admin1Mobile || '');
    const a1Email = normalizeEmail(req.body.admin1Email || '');
    const a2Name = String(req.body.admin2Name || '').trim();
    const a2Mobile = normalizeMobile(req.body.admin2Mobile || '');
    const a2Email = normalizeEmail(req.body.admin2Email || '');

    if (!a1Name || !a2Name) {
      res.status(400).json({ error: 'दोन्ही सुपर ॲडमिनची पूर्ण नावे आवश्यक आहेत.' });
      return;
    }
    if (!isValidMobile(a1Mobile) || !isValidMobile(a2Mobile)) {
      res.status(400).json({ error: 'दोन्ही प्रमुखांसाठी वैध १०-अंकी मोबाईल क्रमांक आवश्यक आहे.' });
      return;
    }
    if (!isValidEmail(a1Email) || !isValidEmail(a2Email)) {
      res.status(400).json({ error: 'दोन्ही प्रमुखांसाठी वैध ईमेल पत्ता आवश्यक आहे.' });
      return;
    }
    if (a1Mobile === a2Mobile || a1Email === a2Email) {
      res.status(400).json({ error: 'दोन्ही प्रमुखांचे मोबाईल क्रमांक व ईमेल वेगळे असणे आवश्यक आहे.' });
      return;
    }

    const groupName = String(req.body.groupName || 'सह्याद्री बचत गट').trim();
    const groupTagline = String(req.body.groupTagline || 'आपली बचत, आपली जबाबदारी!').trim();
    const groupAddress = String(req.body.groupAddress || '').trim();
    const financialYear = String(req.body.financialYear || getFinancialYearFromISO(todayISO())).trim();

    db.preAuthorizedAdmins = [
      { slot: 1, fullName: a1Name, mobile: a1Mobile, email: a1Email, activated: false },
      { slot: 2, fullName: a2Name, mobile: a2Mobile, email: a2Email, activated: false },
    ];
    db.settings = {
      groupName,
      groupTagline,
      groupAddress,
      groupLogoText: 'बचत',
      financialYear,
      standardMonthlySavingsPaise: Math.max(0, Math.round(Number(req.body.standardMonthlySavingsPaise) || 200000)),
      collectionDueDay: Math.min(28, Math.max(1, Math.round(Number(req.body.collectionDueDay) || 10))),
      defaultInterestRate: Math.max(0, Number(req.body.defaultInterestRate) || 12),
      defaultInterestMethod: (['flat', 'reducing', 'custom'].includes(req.body.defaultInterestMethod)
        ? req.body.defaultInterestMethod
        : 'reducing') as InterestMethod,
      repaymentFrequency: (['monthly', 'biweekly', 'weekly'].includes(req.body.repaymentFrequency)
        ? req.body.repaymentFrequency
        : 'monthly') as RepaymentFrequency,
      currency: 'INR',
      dateFormat: 'DD-MM-YYYY',
      openingCashPaise: Math.max(0, Math.round(Number(req.body.openingCashPaise) || 0)),
      openingBankPaise: Math.max(0, Math.round(Number(req.body.openingBankPaise) || 0)),
      initialSetupCompleted: true,
      primaryAdminUid: 'pre_auth_admin_1',
      updatedBy: 'initial_bootstrap',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.bootstrapConfigured = true;

    appendAudit(
      db,
      { uid: 'system_setup', fullName: 'प्रारंभिक सेटअप', role: 'super_admin' },
      'TWO_ADMIN_BOOTSTRAP_LOCKED',
      'group_settings',
      'config',
      '-',
      `${groupName} | Admin1: ${a1Mobile}, Admin2: ${a2Mobile}`,
      'दोन पूर्व-अधिकृत सुपर ॲडमिन नोंदी लॉक केल्या'
    );

    saveDb(db);
    res.json({
      configured: true,
      adminSlots: db.preAuthorizedAdmins.map((a) => ({ slot: a.slot, activated: a.activated })),
    });
  });

  // Admin / Staff First-Time PIN Activation (Mobile + Email verified against Pre-Authorized Admin OR Admin-Created Staff)
  app.post('/api/auth/admin/activate', (req, res) => {
    const db = loadDb();
    if (!db.bootstrapConfigured) {
      res.status(400).json({ error: 'प्रथम गट आणि दोन सुपर ॲडमिन सेटअप पूर्ण करा.' });
      return;
    }

    const mobile = normalizeMobile(req.body.mobile || '');
    const email = normalizeEmail(req.body.email || '');
    const pin = String(req.body.pin || '');
    const confirmPin = String(req.body.confirmPin || '');

    if (!isValidMobile(mobile) || !isValidEmail(email)) {
      res.status(400).json({ error: 'वैध मोबाईल क्रमांक आणि ईमेल पत्ता प्रविष्ट करा.' });
      return;
    }
    if (!isValidFourDigitPin(pin)) {
      res.status(400).json({ error: 'पिन नेमका ४ अंकी (उदा. 1234) असणे आवश्यक आहे.' });
      return;
    }
    if (pin !== confirmPin) {
      res.status(400).json({ error: 'पिन आणि पुष्टी पिन जुळत नाहीत.' });
      return;
    }

    // 1. Check pre-authorized Super Admin records (both mobile AND email must match)
    const adminSlot = db.preAuthorizedAdmins.find((a) => a.mobile === mobile && a.email === email);
    if (adminSlot) {
      const existingUid = adminSlot.activatedUid || `adm_slot_${adminSlot.slot}`;
      const existingCred = db.credentials[existingUid];

      if (adminSlot.activated && existingCred && !existingCred.resetRequired) {
        res.status(409).json({
          error: 'हे सुपर ॲडमिन खाते आधीच सक्रिय आहे. कृपया मोबाईल क्रमांक व ४-अंकी पिन वापरून लॉगिन करा.',
        });
        return;
      }

      const verifyToken = crypto.randomBytes(24).toString('hex');
      const now = new Date().toISOString();
      let user = db.users.find((u) => u.uid === existingUid);
      if (!user) {
        user = {
          uid: existingUid,
          email: adminSlot.email,
          mobile: adminSlot.mobile,
          fullName: adminSlot.fullName,
          role: 'super_admin',
          status: 'active',
          emailVerified: existingCred?.emailVerified ?? false,
          pinActivated: true,
          pinResetRequired: false,
          createdAt: now,
          updatedAt: now,
        };
        db.users.push(user);
      } else {
        user.status = 'active';
        user.pinActivated = true;
        user.pinResetRequired = false;
        user.updatedAt = now;
      }

      db.credentials[existingUid] = {
        uid: existingUid,
        pinHash: hashPin(pin),
        failedAttempts: 0,
        lockedUntil: null,
        resetRequired: false,
        emailVerified: existingCred?.emailVerified ?? false,
        emailVerifyTokenHash: hashToken(verifyToken),
      };

      adminSlot.activated = true;
      adminSlot.activatedUid = existingUid;
      if (adminSlot.slot === 1 && db.settings) {
        db.settings.primaryAdminUid = existingUid;
      }

      appendAudit(
        db,
        { uid: existingUid, fullName: user.fullName, role: 'super_admin' },
        existingCred?.resetRequired ? 'ADMIN_PIN_RESET_ACTIVATED' : 'ADMIN_ACCOUNT_ACTIVATED',
        'users',
        existingUid,
        'activated: false',
        `slot: ${adminSlot.slot}, mobile: ${mobile}`,
        'मोबाईल + ईमेल पडताळणीसह ४-अंकी पिन सेट करून ॲडमिन खाते सक्रिय केले'
      );

      saveDb(db);
      const token = signAuthToken(user);
      res.json({
        token,
        user: buildPublicUser(db, user),
        verificationLink: `/api/auth/verify-email?token=${verifyToken}`,
      });
      return;
    }

    // 2. Check Admin-invited Authorized Staff record (both mobile AND email must match)
    const staffInvite = db.invites.find(
      (inv) =>
        inv.role === 'staff' &&
        normalizeMobile(inv.mobile || '') === mobile &&
        normalizeEmail(inv.email) === email &&
        inv.status !== 'revoked'
    );
    if (staffInvite) {
      const staffUid = staffInvite.claimedUid || genId('staff');
      const existingCred = db.credentials[staffUid];
      if (staffInvite.status === 'claimed' && existingCred && !existingCred.resetRequired) {
        res.status(409).json({
          error: 'हे कर्मचारी खाते आधीच सक्रिय आहे. कृपया मोबाईल व ४-अंकी पिनने लॉगिन करा.',
        });
        return;
      }

      const verifyToken = crypto.randomBytes(24).toString('hex');
      const now = new Date().toISOString();
      let user = db.users.find((u) => u.uid === staffUid);
      if (!user) {
        user = {
          uid: staffUid,
          email: normalizeEmail(staffInvite.email),
          mobile,
          fullName: staffInvite.fullName,
          role: 'staff',
          status: 'active',
          emailVerified: false,
          pinActivated: true,
          pinResetRequired: false,
          createdAt: now,
          updatedAt: now,
        };
        db.users.push(user);
      } else {
        user.pinActivated = true;
        user.pinResetRequired = false;
        user.updatedAt = now;
      }

      db.credentials[staffUid] = {
        uid: staffUid,
        pinHash: hashPin(pin),
        failedAttempts: 0,
        lockedUntil: null,
        resetRequired: false,
        emailVerified: existingCred?.emailVerified ?? false,
        emailVerifyTokenHash: hashToken(verifyToken),
      };

      staffInvite.status = 'claimed';
      staffInvite.claimedUid = staffUid;
      staffInvite.updatedAt = now;

      if (!db.staffPermissions.some((s) => s.userId === staffUid)) {
        db.staffPermissions.push({
          userId: staffUid,
          email: user.email,
          fullName: user.fullName,
          ...(staffInvite.presetPermissions || DEFAULT_STAFF_FLAGS),
          isActive: true,
          updatedBy: staffInvite.createdBy,
          createdAt: now,
          updatedAt: now,
        });
      }

      appendAudit(
        db,
        { uid: staffUid, fullName: user.fullName, role: 'staff' },
        'STAFF_ACCOUNT_ACTIVATED',
        'users',
        staffUid,
        'pending',
        `role: staff, mobile: ${mobile}`,
        'कर्मचारी खाते ४-अंकी पिनसह सक्रिय केले'
      );

      saveDb(db);
      const token = signAuthToken(user);
      res.json({
        token,
        user: buildPublicUser(db, user),
        verificationLink: `/api/auth/verify-email?token=${verifyToken}`,
      });
      return;
    }

    res.status(403).json({
      error: 'मोबाईल क्रमांक व ईमेल पूर्व-अधिकृत ॲडमिन किंवा कर्मचारी नोंदीशी जुळत नाहीत. कोणीही स्वतःहून ॲडमिन बनू शकत नाही.',
    });
  });

  // Admin / Staff Regular Login (Mobile + 4-Digit PIN)
  app.post('/api/auth/admin/login', (req, res) => {
    const db = loadDb();
    const mobile = normalizeMobile(req.body.mobile || '');
    const pin = String(req.body.pin || '');

    if (!isValidMobile(mobile) || !isValidFourDigitPin(pin)) {
      res.status(400).json({ error: 'वैध मोबाईल क्रमांक आणि ४-अंकी पिन प्रविष्ट करा.' });
      return;
    }

    const user = db.users.find(
      (u) => normalizeMobile(u.mobile || '') === mobile && (u.role === 'super_admin' || u.role === 'staff')
    );

    if (!user) {
      // Check if pre-authorized admin hasn't activated yet
      const pendingPreAdmin = db.preAuthorizedAdmins.find((a) => a.mobile === mobile && !a.activated);
      if (pendingPreAdmin) {
        res.status(403).json({
          code: 'ACTIVATION_REQUIRED',
          error: 'हे ॲडमिन खाते प्रथमच सक्रिय करणे आवश्यक आहे. कृपया "प्रथम नोंदणी / पिन सेट करा" टॅब वापरा.',
        });
        return;
      }
      res.status(401).json({ error: 'अवैध मोबाईल क्रमांक किंवा पिन.' });
      return;
    }

    if (user.status !== 'active') {
      res.status(403).json({ error: 'हे ॲडमिन / कर्मचारी खाते निष्क्रिय केले आहे.' });
      return;
    }

    const cred = db.credentials[user.uid];
    if (!cred) {
      res.status(403).json({ code: 'ACTIVATION_REQUIRED', error: 'कृपया प्रथम ४-अंकी पिन सेट करा.' });
      return;
    }

    if (cred.resetRequired) {
      res.status(403).json({
        code: 'PIN_RESET_REQUIRED',
        error: 'ॲडमिनने पिन रीसेट केला आहे. कृपया "प्रथम नोंदणी / नवीन पिन सेट करा" द्वारे नवीन ४-अंकी पिन सेट करा.',
      });
      return;
    }

    if (cred.lockedUntil && Date.now() < cred.lockedUntil) {
      const minsLeft = Math.ceil((cred.lockedUntil - Date.now()) / 60000);
      res.status(423).json({
        code: 'ACCOUNT_LOCKED',
        lockedUntil: cred.lockedUntil,
        error: `अनेक चुकीच्या पिन प्रयत्नांमुळे खाते ${minsLeft} मिनिटांसाठी तात्पुरते लॉक केले आहे.`,
      });
      return;
    }

    if (!verifyPin(pin, cred.pinHash)) {
      cred.failedAttempts += 1;
      if (cred.failedAttempts >= MAX_PIN_ATTEMPTS) {
        cred.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
        appendAudit(
          db,
          { uid: user.uid, fullName: user.fullName, role: user.role },
          'ACCOUNT_PIN_LOCKED',
          'users',
          user.uid,
          'active',
          'locked_15m',
          `${MAX_PIN_ATTEMPTS} चुकीच्या पिन प्रयत्नांमुळे तात्पुरते लॉक`
        );
      }
      saveDb(db);
      const remaining = Math.max(0, MAX_PIN_ATTEMPTS - cred.failedAttempts);
      res.status(remaining > 0 ? 401 : 423).json({
        code: remaining > 0 ? 'INVALID_PIN' : 'ACCOUNT_LOCKED',
        lockedUntil: remaining > 0 ? undefined : cred.lockedUntil,
        error:
          remaining > 0
            ? `चुकीचा ४-अंकी पिन. शिल्लक प्रयत्न: ${remaining}`
            : 'खाते १५ मिनिटांसाठी लॉक केले आहे. मदतीसाठी दुसऱ्या सुपर ॲडमिनशी संपर्क साधा.',
      });
      return;
    }

    cred.failedAttempts = 0;
    cred.lockedUntil = null;
    saveDb(db);

    const token = signAuthToken(user);
    res.json({
      token,
      user: buildPublicUser(db, user),
    });
  });

  // Member First Login Activation (Mobile + Email verified against Admin-created Member + Admin Approval Gate)
  app.post('/api/auth/member/activate', (req, res) => {
    const db = loadDb();
    const mobile = normalizeMobile(req.body.mobile || '');
    const email = normalizeEmail(req.body.email || '');
    const pin = String(req.body.pin || '');
    const confirmPin = String(req.body.confirmPin || '');

    if (!isValidMobile(mobile) || !isValidEmail(email)) {
      res.status(400).json({ error: 'नोंदणीकृत मोबाईल क्रमांक आणि ईमेल पत्ता प्रविष्ट करा.' });
      return;
    }
    if (!isValidFourDigitPin(pin)) {
      res.status(400).json({ error: 'पिन नेमका ४ अंकी असणे आवश्यक आहे.' });
      return;
    }
    if (pin !== confirmPin) {
      res.status(400).json({ error: 'पिन आणि पुष्टी पिन जुळत नाहीत.' });
      return;
    }

    const member = db.members.find(
      (m) => normalizeMobile(m.mobile) === mobile && normalizeEmail(m.email) === email
    );
    if (!member) {
      res.status(404).json({
        error: 'दिलेला मोबाईल क्रमांक व ईमेल कोणत्याही प्रशासक-नोंदणीकृत सदस्याशी जुळत नाहीत.',
      });
      return;
    }
    if (member.status !== 'active') {
      res.status(403).json({ error: 'हे सदस्य खाते निष्क्रिय आहे. कृपया गट प्रमुखांशी संपर्क साधा.' });
      return;
    }

    const existingUid = member.linkedUid && member.linkedUid !== 'unclaimed' ? member.linkedUid : `mem_u_${member.id}`;
    const existingCred = db.credentials[existingUid];
    const existingUser = db.users.find((u) => u.uid === existingUid);

    // If already active and NOT pending PIN reset
    if (member.loginStatus === 'active' && existingCred && !existingCred.resetRequired) {
      res.status(409).json({
        error: 'आपले सदस्य खाते आधीच सक्रिय आहे. कृपया मोबाईल क्रमांक व ४-अंकी पिनने लॉगिन करा.',
      });
      return;
    }

    const wasAlreadyApproved = Boolean(existingUser && existingUser.status === 'active' && existingCred?.resetRequired);
    const verifyToken = crypto.randomBytes(24).toString('hex');
    const now = new Date().toISOString();

    let user = existingUser;
    if (!user) {
      user = {
        uid: existingUid,
        email,
        mobile,
        fullName: member.fullName,
        role: 'member',
        memberId: member.id,
        memberCode: member.memberCode,
        status: 'inactive', // Activated after administrator approval!
        emailVerified: false,
        pinActivated: true,
        pinResetRequired: false,
        createdAt: now,
        updatedAt: now,
      };
      db.users.push(user);
    } else {
      user.email = email;
      user.mobile = mobile;
      user.fullName = member.fullName;
      user.pinActivated = true;
      user.pinResetRequired = false;
      user.updatedAt = now;
    }

    db.credentials[existingUid] = {
      uid: existingUid,
      pinHash: hashPin(pin),
      failedAttempts: 0,
      lockedUntil: null,
      resetRequired: false,
      emailVerified: existingCred?.emailVerified ?? false,
      emailVerifyTokenHash: hashToken(verifyToken),
    };

    member.linkedUid = existingUid;
    if (wasAlreadyApproved) {
      member.loginStatus = 'active';
      member.hasLoginAccount = true;
    } else {
      member.loginStatus = 'pending_approval';
      member.hasLoginAccount = false;

      // Notify all Super Admins that this member needs approval
      db.notifications.unshift({
        id: genId('ntf'),
        targetUid: 'all_admins',
        targetRole: 'all_admins',
        memberId: member.id,
        type: 'member_approval_required',
        title: 'सदस्य लॉगिन मंजुरी प्रलंबित',
        message: `${member.fullName} (${member.memberCode}) यांनी ४-अंकी पिन सेट केला आहे. कृपया सदस्य व्यवस्थापनातून प्रवेश मंजूर करा.`,
        isRead: false,
        createdBy: existingUid,
        createdAt: now,
      });
    }
    member.updatedAt = now;

    appendAudit(
      db,
      { uid: existingUid, fullName: member.fullName, role: 'member' },
      wasAlreadyApproved ? 'MEMBER_PIN_RESET_COMPLETED' : 'MEMBER_FIRST_PIN_SUBMITTED',
      'members',
      member.id,
      '-',
      `loginStatus: ${member.loginStatus}`,
      wasAlreadyApproved ? 'सदस्याने नवीन पिन सेट केला' : 'सदस्याने प्रथमच पिन सेट केला; प्रशासक मंजुरी प्रलंबित'
    );

    saveDb(db);

    if (wasAlreadyApproved) {
      const token = signAuthToken(user);
      res.json({
        status: 'active',
        token,
        user: buildPublicUser(db, user),
        verificationLink: `/api/auth/verify-email?token=${verifyToken}`,
      });
      return;
    }

    res.json({
      status: 'pending_approval',
      verificationLink: `/api/auth/verify-email?token=${verifyToken}`,
      message: 'आपला ४-अंकी पिन सुरक्षितरीत्या जतन झाला आहे. गट प्रमुखांच्या (Admin) मंजुरीनंतर आपला सदस्य प्रवेश सुरू होईल.',
    });
  });

  // Member Regular Login (Mobile + 4-Digit PIN)
  app.post('/api/auth/member/login', (req, res) => {
    const db = loadDb();
    const mobile = normalizeMobile(req.body.mobile || '');
    const pin = String(req.body.pin || '');

    if (!isValidMobile(mobile) || !isValidFourDigitPin(pin)) {
      res.status(400).json({ error: 'वैध मोबाईल क्रमांक आणि ४-अंकी पिन प्रविष्ट करा.' });
      return;
    }

    const member = db.members.find((m) => normalizeMobile(m.mobile) === mobile);
    if (!member) {
      res.status(401).json({ error: 'नोंदणीकृत मोबाईल क्रमांक किंवा पिन चुकीचा आहे.' });
      return;
    }

    if (member.status !== 'active') {
      res.status(403).json({ error: 'हे सदस्य खाते निष्क्रिय केले आहे.' });
      return;
    }

    const user = db.users.find((u) => u.role === 'member' && u.memberId === member.id);
    if (!user || !db.credentials[user.uid]) {
      res.status(403).json({
        code: 'ACTIVATION_REQUIRED',
        error: 'प्रथमच लॉगिन करत असल्यास "प्रथम नोंदणी / पिन सेट करा" वापरून तुमचा ४-अंकी पिन तयार करा.',
      });
      return;
    }

    const cred = db.credentials[user.uid];

    if (cred.resetRequired) {
      res.status(403).json({
        code: 'PIN_RESET_REQUIRED',
        error: 'प्रशासकाने तुमचा पिन रीसेट केला आहे. कृपया "प्रथम नोंदणी / पिन सेट करा" वापरून नवीन ४-अंकी पिन सेट करा.',
      });
      return;
    }

    if (cred.lockedUntil && Date.now() < cred.lockedUntil) {
      const minsLeft = Math.ceil((cred.lockedUntil - Date.now()) / 60000);
      res.status(423).json({
        code: 'ACCOUNT_LOCKED',
        lockedUntil: cred.lockedUntil,
        error: `अनेक चुकीच्या पिन प्रयत्नांमुळे खाते ${minsLeft} मिनिटांसाठी तात्पुरते लॉक केले आहे.`,
      });
      return;
    }

    if (!verifyPin(pin, cred.pinHash)) {
      cred.failedAttempts += 1;
      if (cred.failedAttempts >= MAX_PIN_ATTEMPTS) {
        cred.lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
        appendAudit(
          db,
          { uid: user.uid, fullName: user.fullName, role: 'member' },
          'MEMBER_PIN_LOCKED',
          'members',
          member.id,
          'active',
          'locked_15m',
          `${MAX_PIN_ATTEMPTS} चुकीच्या पिन प्रयत्नांमुळे खाते लॉक`
        );
      }
      saveDb(db);
      const remaining = Math.max(0, MAX_PIN_ATTEMPTS - cred.failedAttempts);
      res.status(remaining > 0 ? 401 : 423).json({
        code: remaining > 0 ? 'INVALID_PIN' : 'ACCOUNT_LOCKED',
        lockedUntil: remaining > 0 ? undefined : cred.lockedUntil,
        error:
          remaining > 0
            ? `चुकीचा ४-अंकी पिन. शिल्लक प्रयत्न: ${remaining}`
            : 'खाते १५ मिनिटांसाठी लॉक केले आहे. प्रशासकाच्या मदतीने पिन रीसेट करा.',
      });
      return;
    }

    if (member.loginStatus === 'pending_approval' || user.status !== 'active') {
      res.status(403).json({
        code: 'PENDING_ADMIN_APPROVAL',
        error: 'तुमचा पिन पडताळला गेला आहे, परंतु प्रशासकाची (Admin) अंतिम प्रवेश मंजुरी अद्याप प्रलंबित आहे.',
      });
      return;
    }

    cred.failedAttempts = 0;
    cred.lockedUntil = null;
    saveDb(db);

    const token = signAuthToken(user);
    res.json({
      token,
      user: buildPublicUser(db, user),
    });
  });

  // Non-OTP Email Verification Link Handler
  app.get('/api/auth/verify-email', (req, res) => {
    const rawToken = String(req.query.token || '').trim();
    if (!rawToken) {
      res.status(400).send('Invalid verification link.');
      return;
    }
    const db = loadDb();
    const tokenHash = hashToken(rawToken);
    const cred = Object.values(db.credentials).find((c) => c.emailVerifyTokenHash === tokenHash);
    if (!cred) {
      res.status(404).send('Verification link expired or already used.');
      return;
    }
    cred.emailVerified = true;
    cred.emailVerifyTokenHash = undefined;
    const user = db.users.find((u) => u.uid === cred.uid);
    if (user) {
      user.emailVerified = true;
      user.updatedAt = new Date().toISOString();
      appendAudit(
        db,
        { uid: user.uid, fullName: user.fullName, role: user.role },
        'EMAIL_VERIFIED_VIA_LINK',
        'users',
        user.uid,
        'emailVerified: false',
        'emailVerified: true',
        'ईमेल पडताळणी लिंकद्वारे ईमेल प्रमाणित'
      );
    }
    saveDb(db);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html><html lang="mr"><head><meta charset="utf-8"><title>बचत (BACHAT) — ईमेल पडताळणी</title></head><body style="font-family:system-ui,sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;"><div style="max-width:420px;background:#1e293b;border:1px solid #334155;border-radius:12px;padding:24px;text-align:center;"><h2 style="color:#34d399;margin-top:0;">ईमेल यशस्वीरित्या पडताळला!</h2><p style="font-size:14px;color:#cbd5e1;">आपला ईमेल पत्ता बचत (BACHAT) प्रणालीत प्रमाणित झाला आहे. आता आपण हा टॅब बंद करून अ‍ॅपवर परत जाऊ शकता.</p></div></body></html>`);
  });

  // Generate fresh email verification link for authenticated user
  app.post('/api/auth/request-email-verification', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const cred = db.credentials[user.uid];
    if (!cred) {
      res.status(400).json({ error: 'खाते सापडले नाही.' });
      return;
    }
    const token = crypto.randomBytes(24).toString('hex');
    cred.emailVerifyTokenHash = hashToken(token);
    saveDb(db);
    res.json({
      verificationLink: `/api/auth/verify-email?token=${token}`,
    });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({
      user: buildPublicUser(db, req.authUser!),
      staffPermissions: req.staffPerm || null,
    });
  });

  // Sensitive operation: Change 4-Digit PIN (Requires Current PIN + Registered Email Verification)
  app.post('/api/auth/change-pin', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const cred = db.credentials[user.uid];
    const currentPin = String(req.body.currentPin || '');
    const email = normalizeEmail(req.body.email || '');
    const newPin = String(req.body.newPin || '');
    const confirmPin = String(req.body.confirmPin || '');

    if (!cred || !verifyPin(currentPin, cred.pinHash)) {
      res.status(401).json({ error: 'सध्याचा ४-अंकी पिन चुकीचा आहे.' });
      return;
    }
    if (email !== normalizeEmail(user.email)) {
      res.status(403).json({ error: 'अतिरिक्त सुरक्षा पडताळणी: नोंदणीकृत ईमेल पत्ता जुळत नाही.' });
      return;
    }
    if (!isValidFourDigitPin(newPin) || newPin !== confirmPin) {
      res.status(400).json({ error: 'नवीन ४-अंकी पिन आणि पुष्टी पिन जुळत नाहीत.' });
      return;
    }
    if (newPin === currentPin) {
      res.status(400).json({ error: 'नवीन पिन जुन्या पिनपेक्षा वेगळा असणे आवश्यक आहे.' });
      return;
    }

    cred.pinHash = hashPin(newPin);
    cred.failedAttempts = 0;
    cred.lockedUntil = null;
    cred.resetRequired = false;

    appendAudit(
      db,
      { uid: user.uid, fullName: user.fullName, role: user.role },
      'USER_PIN_CHANGED',
      'users',
      user.uid,
      'pin: ****',
      'pin: **** (updated)',
      'ईमेल व सध्याच्या पिन पडताळणीनंतर वापरकर्त्याने पिन बदलला'
    );

    saveDb(db);
    res.json({ ok: true, message: 'आपला ४-अंकी पिन यशस्वीरित्या बदलला आहे.' });
  });

  // Admin-Assisted PIN Reset (Unlocks account and flags resetRequired so target must re-verify Mobile + Email + New PIN)
  app.post('/api/auth/admin-reset-pin', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'super_admin_only')) {
      res.status(403).json({ error: 'केवळ सुपर ॲडमिन पिन रीसेट मदतीचे अधिकार वापरू शकतात.' });
      return;
    }
    const db = loadDb();
    const targetUid = String(req.body.targetUid || '').trim();
    const targetMemberId = String(req.body.memberId || '').trim();

    let targetUser = db.users.find((u) => u.uid === targetUid);
    if (!targetUser && targetMemberId) {
      targetUser = db.users.find((u) => u.memberId === targetMemberId);
    }

    if (!targetUser) {
      res.status(404).json({ error: 'लक्ष्य वापरकर्ता खाते अद्याप नोंदवलेले नाही.' });
      return;
    }

    const cred = db.credentials[targetUser.uid];
    if (cred) {
      cred.failedAttempts = 0;
      cred.lockedUntil = null;
      cred.resetRequired = true;
    }
    targetUser.pinResetRequired = true;
    targetUser.pinLockedUntil = null;
    targetUser.updatedAt = new Date().toISOString();

    if (targetUser.memberId) {
      const m = db.members.find((mem) => mem.id === targetUser!.memberId);
      if (m) {
        m.loginStatus = 'pin_reset_required';
        m.updatedAt = new Date().toISOString();
      }
    }

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'ADMIN_ASSISTED_PIN_RESET',
      'users',
      targetUser.uid,
      'pin: active',
      'pinResetRequired: true, lockCleared: true',
      `${targetUser.fullName} साठी प्रशासक-सहाय्यित पिन रीसेट व लॉक मुक्ती`
    );

    saveDb(db);
    res.json({
      ok: true,
      message: `${targetUser.fullName} यांचा पिन रीसेट केला आहे. आता ते नोंदणीकृत मोबाईल व ईमेल वापरून नवीन ४-अंकी पिन सेट करू शकतात.`,
    });
  });

  // ==================== 2. AUTHORIZED STATE ENDPOINT ====================

  app.get('/api/state', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const role = user.role;

    const filterMemberList = (): Member[] => {
      if (role === 'super_admin' || hasPerm(req, 'canViewMembers') || hasPerm(req, 'canRecordSavings')) {
        return db.members;
      }
      if (role === 'member') {
        return db.members.filter((m) => m.id === user.memberId);
      }
      return [];
    };

    const allowedMembers = filterMemberList();
    const allowedMemberIds = new Set(allowedMembers.map((m) => m.id));

    const docs = db.memberDocuments.filter((d) => {
      if (role === 'super_admin') return true;
      if (role === 'member') return d.memberId === user.memberId;
      if (role === 'staff' && hasPerm(req, 'canViewMembers')) return true;
      return false;
    });

    const visibleUsers =
      role === 'super_admin'
        ? db.users.map((u) => buildPublicUser(db, u))
        : [buildPublicUser(db, user)];

    const visibleDues =
      role === 'super_admin' || hasPerm(req, 'canRecordSavings') || hasPerm(req, 'canViewReports')
        ? db.dues
        : role === 'member'
          ? db.dues.filter((d) => d.memberId === user.memberId)
          : [];

    const visibleSavingsTxs =
      role === 'super_admin' || hasPerm(req, 'canRecordSavings') || hasPerm(req, 'canViewReports')
        ? db.savingsTxs
        : role === 'member'
          ? db.savingsTxs.filter((s) => s.memberId === user.memberId)
          : [];

    const visibleLoanApps =
      role === 'super_admin' || hasPerm(req, 'canViewLoans')
        ? db.loanApps
        : role === 'member'
          ? db.loanApps.filter((a) => a.memberId === user.memberId)
          : [];

    const visibleLoans =
      role === 'super_admin' || hasPerm(req, 'canViewLoans') || hasPerm(req, 'canRecordRepayments') || hasPerm(req, 'canViewReports')
        ? db.loans
        : role === 'member'
          ? db.loans.filter((l) => l.memberId === user.memberId)
          : [];

    const visibleSchedules =
      role === 'super_admin' || hasPerm(req, 'canViewLoans') || hasPerm(req, 'canRecordRepayments')
        ? db.schedules
        : role === 'member'
          ? db.schedules.filter((s) => s.memberId === user.memberId)
          : [];

    const visibleRepayments =
      role === 'super_admin' || hasPerm(req, 'canRecordRepayments') || hasPerm(req, 'canViewReports')
        ? db.repayments
        : role === 'member'
          ? db.repayments.filter((r) => r.memberId === user.memberId)
          : [];

    const visibleCashBank =
      role === 'super_admin' || hasPerm(req, 'canViewReports') ? db.cashBankTxs : [];

    const visiblePaymentSubmissions =
      role === 'super_admin' || hasPerm(req, 'canVerifyPayments')
        ? db.memberPaymentSubmissions
        : role === 'member'
          ? db.memberPaymentSubmissions.filter((s) => s.member_id === user.memberId)
          : [];

    const visibleNotifications = db.notifications.filter((n) => {
      if (role === 'super_admin') return true;
      if (role === 'staff') return n.targetRole === 'staff' || n.targetUid === user.uid;
      return n.targetUid === user.uid || (n.memberId && allowedMemberIds.has(n.memberId));
    });

    res.json({
      settings: db.settings,
      preAuthorizedAdmins: role === 'super_admin' ? db.preAuthorizedAdmins : [],
      users: visibleUsers,
      invites: role === 'super_admin' ? db.invites : [],
      staffPermissions: role === 'super_admin' ? db.staffPermissions : req.staffPerm ? [req.staffPerm] : [],
      members: allowedMembers,
      memberDocuments: docs,
      documentAccessLogs: role === 'super_admin' ? db.documentAccessLogs.slice(0, 300) : [],
      dues: visibleDues,
      savingsTxs: visibleSavingsTxs,
      loanApps: visibleLoanApps,
      loans: visibleLoans,
      schedules: visibleSchedules,
      repayments: visibleRepayments,
      cashBankTxs: visibleCashBank,
      memberPaymentSubmissions: visiblePaymentSubmissions,
      notifications: visibleNotifications,
      auditLogs: role === 'super_admin' ? db.auditLogs.slice(0, 400) : [],
    });
  });

  // ==================== 3. MEMBER MANAGEMENT & APPROVAL ====================

  app.post('/api/members', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'canAddMembers')) {
      res.status(403).json({ error: 'नवीन सदस्य नोंदणीचा अधिकार नाही.' });
      return;
    }

    const db = loadDb();
    const fullName = String(req.body.fullName || '').trim();
    const mobile = normalizeMobile(req.body.mobile || '');
    const email = normalizeEmail(req.body.email || '');
    const address = String(req.body.address || '').trim();
    const joiningDate = String(req.body.joiningDate || todayISO()).trim();
    const monthlySavingsPaise = Math.max(0, Math.round(Number(req.body.monthlySavingsPaise) || 0));
    const aadhaarMasked = maskAadhaarNumber(req.body.aadhaarNumber || req.body.aadhaarMasked);

    let memberCode = String(req.body.memberCode || '').trim().toUpperCase();
    if (!memberCode) {
      const nums = db.members.map((m) => parseInt(m.memberCode.replace(/\D/g, ''), 10)).filter((n) => !isNaN(n));
      const max = nums.length > 0 ? Math.max(...nums) : 0;
      memberCode = `BCH${String(max + 1).padStart(3, '0')}`;
    }

    if (!fullName || !isValidMobile(mobile) || !isValidEmail(email)) {
      res.status(400).json({ error: 'पूर्ण नाव, वैध मोबाईल क्रमांक आणि अनिवार्य ईमेल पत्ता आवश्यक आहे.' });
      return;
    }
    if (db.members.some((m) => normalizeMobile(m.mobile) === mobile || normalizeEmail(m.email) === email)) {
      res.status(409).json({ error: 'या मोबाईल क्रमांक किंवा ईमेल पत्त्याचा सदस्य आधीच अस्तित्वात आहे.' });
      return;
    }

    const now = new Date().toISOString();
    const memberId = genId('mem');
    const newMember: Member = {
      id: memberId,
      memberCode,
      fullName,
      mobile,
      email,
      address,
      joiningDate,
      monthlySavingsPaise,
      status: 'active',
      hasLoginAccount: false,
      loginStatus: 'unregistered',
      linkedUid: 'unclaimed',
      aadhaarMasked,
      createdBy: req.authUser!.uid,
      createdAt: now,
      updatedAt: now,
    };

    db.members.push(newMember);
    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'MEMBER_CREATED',
      'members',
      memberId,
      '-',
      `${memberCode} ${fullName} (${mobile})`,
      'नवीन सदस्य केवायसी नोंदणी'
    );

    saveDb(db);
    res.json({ member: newMember });
  });

  app.patch('/api/members/:id', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'canAddMembers')) {
      res.status(403).json({ error: 'सदस्य माहिती संपादित करण्याचा अधिकार नाही.' });
      return;
    }
    const db = loadDb();
    const member = db.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'सदस्य सापडला नाही.' });
      return;
    }

    const prevSummary = `${member.fullName} (${member.status})`;
    if (typeof req.body.fullName === 'string' && req.body.fullName.trim()) {
      member.fullName = req.body.fullName.trim();
    }
    if (typeof req.body.mobile === 'string') {
      const mNorm = normalizeMobile(req.body.mobile);
      if (isValidMobile(mNorm)) member.mobile = mNorm;
    }
    if (typeof req.body.email === 'string') {
      const eNorm = normalizeEmail(req.body.email);
      if (isValidEmail(eNorm)) member.email = eNorm;
    }
    if (typeof req.body.address === 'string') {
      member.address = req.body.address.trim();
    }
    if (typeof req.body.joiningDate === 'string' && req.body.joiningDate.trim()) {
      member.joiningDate = req.body.joiningDate.trim();
    }
    if (req.body.monthlySavingsPaise !== undefined) {
      member.monthlySavingsPaise = Math.max(0, Math.round(Number(req.body.monthlySavingsPaise) || 0));
    }
    if (req.body.aadhaarNumber) {
      member.aadhaarMasked = maskAadhaarNumber(req.body.aadhaarNumber);
    }
    if ((req.body.status === 'active' || req.body.status === 'inactive') && hasPerm(req, 'super_admin_only')) {
      member.status = req.body.status;
      if (member.linkedUid && member.linkedUid !== 'unclaimed') {
        const linkedUser = db.users.find((u) => u.uid === member.linkedUid);
        if (linkedUser) {
          linkedUser.status = req.body.status;
          linkedUser.updatedAt = new Date().toISOString();
        }
      }
    }

    member.updatedAt = new Date().toISOString();

    if (member.linkedUid && member.linkedUid !== 'unclaimed') {
      const linkedUser = db.users.find((u) => u.uid === member.linkedUid);
      if (linkedUser) {
        linkedUser.fullName = member.fullName;
        linkedUser.mobile = member.mobile;
        linkedUser.email = member.email;
        linkedUser.updatedAt = member.updatedAt;
      }
    }

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'MEMBER_UPDATED',
      'members',
      member.id,
      prevSummary,
      `${member.fullName} (${member.status})`,
      'सदस्य माहिती अद्ययावत'
    );

    saveDb(db);
    res.json({ member });
  });

  // Administrator approval after member's first-time PIN setup
  app.post('/api/members/:id/approve-login', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'super_admin_only')) {
      res.status(403).json({ error: 'केवळ सुपर ॲडमिन सदस्य लॉगिन प्रवेश मंजूर करू शकतात.' });
      return;
    }

    const db = loadDb();
    const member = db.members.find((m) => m.id === req.params.id);
    if (!member) {
      res.status(404).json({ error: 'सदस्य सापडला नाही.' });
      return;
    }

    const user = db.users.find((u) => u.memberId === member.id);
    if (!user || !db.credentials[user.uid]) {
      res.status(400).json({ error: 'सदस्याने अद्याप प्रथम लॉगिनमध्ये ४-अंकी पिन तयार केलेला नाही.' });
      return;
    }

    const now = new Date().toISOString();
    user.status = 'active';
    user.updatedAt = now;
    member.hasLoginAccount = true;
    member.loginStatus = 'active';
    member.updatedAt = now;

    db.notifications.unshift({
      id: genId('ntf'),
      targetUid: user.uid,
      targetRole: 'member',
      memberId: member.id,
      type: 'member_login_approved',
      title: 'सदस्य लॉगिन प्रवेश मंजूर झाला!',
      message: `${member.fullName}, तुमचे बचत (BACHAT) खाते प्रशासकाकडून सक्रिय झाले आहे. आता तुम्ही मोबाईल क्रमांक व ४-अंकी पिनने लॉगिन करू शकता.`,
      isRead: false,
      createdBy: req.authUser!.uid,
      createdAt: now,
    });

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'MEMBER_LOGIN_APPROVED',
      'members',
      member.id,
      'pending_approval',
      'active',
      `${member.fullName} यांचा सदस्य प्रवेश मंजूर केला`
    );

    saveDb(db);
    res.json({ member });
  });

  // ==================== 4. PRIVATE KYC DOCUMENT VAULT (NO PUBLIC URLs!) ====================

  app.post('/api/documents/upload', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const memberId = String(req.body.memberId || '').trim();
    const docType = String(req.body.docType || '') as MemberDocType;
    const rawFileName = String(req.body.fileName || 'document').trim();
    const base64Data = String(req.body.base64Data || '').trim();
    const aadhaarMasked = maskAadhaarNumber(req.body.aadhaarNumber);

    const allowedTypes: MemberDocType[] = ['aadhaar', 'pan', 'bank_passbook', 'passport_photo'];
    if (!allowedTypes.includes(docType)) {
      res.status(400).json({ error: 'अवैध कागदपत्र प्रकार.' });
      return;
    }

    const member = db.members.find((m) => m.id === memberId);
    if (!member) {
      res.status(404).json({ error: 'सदस्य सापडला नाही.' });
      return;
    }

    // RBAC: Super Admin, Staff with canAddMembers, or Member updating their own document only
    const allowedToUpload =
      hasPerm(req, 'super_admin_only') ||
      hasPerm(req, 'canAddMembers') ||
      (user.role === 'member' && user.memberId === memberId);

    if (!allowedToUpload) {
      res.status(403).json({ error: 'या सदस्याची कागदपत्रे अपलोड करण्याचा अधिकार नाही.' });
      return;
    }

    const cleanedB64 = base64Data.replace(/^data:[^;]+;base64,/, '');
    if (!cleanedB64) {
      res.status(400).json({ error: 'फाइल डेटा रिकामा आहे.' });
      return;
    }
    const buffer = Buffer.from(cleanedB64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'फाइल आकार १ बाइट ते ५ MB दरम्यान असावा.' });
      return;
    }

    const detected = detectFileSignature(buffer);
    if (!detected) {
      res.status(400).json({ error: 'फक्त वैध PDF, JPG, JPEG किंवा PNG फाइल्स स्वीकारल्या जातात.' });
      return;
    }
    if (docType === 'passport_photo' && detected.mime === 'application/pdf') {
      res.status(400).json({ error: 'पासपोर्ट फोटोसाठी फक्त JPG किंवा PNG प्रतिमा अपलोड करा.' });
      return;
    }

    const docId = genId('doc');
    const safeDiskName = `${docId}${detected.ext}`;
    const resolvedPath = path.resolve(VAULT_DIR, safeDiskName);
    if (!resolvedPath.startsWith(VAULT_DIR + path.sep)) {
      res.status(400).json({ error: 'अवैध फाइल पथ.' });
      return;
    }

    fs.writeFileSync(resolvedPath, buffer, { mode: 0o600 });

    const safeFileName = path.basename(rawFileName).replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 120) || safeDiskName;
    const now = new Date().toISOString();

    const docRecord: MemberDocument = {
      id: docId,
      memberId: member.id,
      memberCode: member.memberCode,
      docType,
      fileName: safeFileName,
      mimeType: detected.mime,
      sizeBytes: buffer.length,
      aadhaarMasked: docType === 'aadhaar' ? aadhaarMasked || member.aadhaarMasked : undefined,
      firebaseStoragePath:
        typeof req.body.firebaseStoragePath === 'string' ? req.body.firebaseStoragePath.slice(0, 240) : undefined,
      uploadedBy: user.uid,
      uploadedAt: now,
    };

    // Replace previous reference for that docType while keeping auditability
    db.memberDocuments = db.memberDocuments.filter(
      (d) => !(d.memberId === member.id && d.docType === docType)
    );
    db.memberDocuments.push(docRecord);

    if (docType === 'passport_photo') member.photoDocId = docId;
    if (docType === 'aadhaar') {
      member.aadhaarDocId = docId;
      if (aadhaarMasked) member.aadhaarMasked = aadhaarMasked;
    }
    if (docType === 'pan') member.panDocId = docId;
    if (docType === 'bank_passbook') member.passbookDocId = docId;
    member.updatedAt = now;

    db.documentAccessLogs.unshift({
      id: genId('dlog'),
      docId,
      memberId: member.id,
      memberCode: member.memberCode,
      docType,
      action: 'upload',
      viewerUid: user.uid,
      viewerName: user.fullName,
      viewerRole: user.role,
      accessedAt: now,
    });

    appendAudit(
      db,
      { uid: user.uid, fullName: user.fullName, role: user.role },
      'KYC_DOCUMENT_UPLOADED',
      'member_documents',
      docId,
      '-',
      `${member.memberCode} ${docType} (${safeFileName})`,
      'खाजगी व्हॉल्टमध्ये केवायसी कागदपत्र जतन केले'
    );

    saveDb(db);
    res.json({ document: docRecord, member });
  });

  app.get('/api/documents/:docId/content', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const docRecord = db.memberDocuments.find((d) => d.id === req.params.docId);
    if (!docRecord) {
      res.status(404).json({ error: 'कागदपत्र आढळले नाही.' });
      return;
    }

    const canAccess =
      user.role === 'super_admin' ||
      (user.role === 'member' && user.memberId === docRecord.memberId) ||
      (user.role === 'staff' && hasPerm(req, 'canViewMembers'));

    if (!canAccess) {
      res.status(403).json({ error: 'हे कागदपत्र पाहण्याचा अधिकार नाही.' });
      return;
    }

    const ext =
      docRecord.mimeType === 'application/pdf'
        ? '.pdf'
        : docRecord.mimeType === 'image/png'
          ? '.png'
          : '.jpg';
    const filePath = path.resolve(VAULT_DIR, `${path.basename(docRecord.id)}${ext}`);
    if (!filePath.startsWith(VAULT_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'व्हॉल्ट फाइल उपलब्ध नाही.' });
      return;
    }

    const isDownload = req.query.download === '1';
    db.documentAccessLogs.unshift({
      id: genId('dlog'),
      docId: docRecord.id,
      memberId: docRecord.memberId,
      memberCode: docRecord.memberCode,
      docType: docRecord.docType,
      action: isDownload ? 'download' : 'view',
      viewerUid: user.uid,
      viewerName: user.fullName,
      viewerRole: user.role,
      accessedAt: new Date().toISOString(),
    });
    saveDb(db);

    res.setHeader('Content-Type', docRecord.mimeType);
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${docRecord.fileName}"`
    );
    res.sendFile(filePath);
  });

  // ==================== 5. STAFF & USER MANAGEMENT ====================

  app.post('/api/staff', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'super_admin_only')) {
      res.status(403).json({ error: 'केवळ सुपर ॲडमिन कर्मचारी खाती तयार करू शकतात.' });
      return;
    }

    const db = loadDb();
    const fullName = String(req.body.fullName || '').trim();
    const mobile = normalizeMobile(req.body.mobile || '');
    const email = normalizeEmail(req.body.email || '');
    const presetPermissions = (req.body.presetPermissions || DEFAULT_STAFF_FLAGS) as StaffPermissionFlags;

    if (!fullName || !isValidMobile(mobile) || !isValidEmail(email)) {
      res.status(400).json({ error: 'पूर्ण नाव, वैध मोबाईल क्रमांक व ईमेल पत्ता आवश्यक आहे.' });
      return;
    }

    // Never allow creating additional super_admins beyond the 2 pre-authorized accounts
    if (db.preAuthorizedAdmins.some((a) => a.mobile === mobile || a.email === email)) {
      res.status(409).json({ error: 'हा मोबाईल किंवा ईमेल आधीच सुपर ॲडमिन म्हणून नोंदवलेला आहे.' });
      return;
    }
    if (db.invites.some((i) => i.email === email && i.status !== 'revoked') || db.users.some((u) => u.mobile === mobile || u.email === email)) {
      res.status(409).json({ error: 'या मोबाईल किंवा ईमेलसाठी खाते आधीच अस्तित्वात आहे.' });
      return;
    }

    const now = new Date().toISOString();
    const inv: AccountInvite = {
      id: genId('inv'),
      email,
      mobile,
      role: 'staff',
      fullName,
      status: 'pending',
      presetPermissions,
      createdBy: req.authUser!.uid,
      createdAt: now,
      updatedAt: now,
    };
    db.invites.unshift(inv);

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'STAFF_INVITED',
      'account_invites',
      inv.id,
      '-',
      `${fullName} (${mobile} / ${email})`,
      'नवीन अधिकृत कर्मचारी नोंदणी; प्रथम लॉगिनमध्ये ४-अंकी पिन सेट करतील'
    );

    saveDb(db);
    res.json({ invite: inv });
  });

  app.post('/api/invites/:id/revoke', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'super_admin_only')) {
      res.status(403).json({ error: 'अधिकार नाकारले.' });
      return;
    }
    const db = loadDb();
    const inv = db.invites.find((i) => i.id === req.params.id || i.email === req.params.id);
    if (!inv) {
      res.status(404).json({ error: 'आमंत्रण सापडले नाही.' });
      return;
    }
    inv.status = 'revoked';
    inv.updatedAt = new Date().toISOString();
    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'INVITE_REVOKED',
      'account_invites',
      inv.id,
      'pending',
      'revoked',
      'कर्मचारी आमंत्रण रद्द केले'
    );
    saveDb(db);
    res.json({ ok: true });
  });

  app.patch('/api/staff/:uid/permissions', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'super_admin_only')) {
      res.status(403).json({ error: 'अधिकार नाकारले.' });
      return;
    }
    const db = loadDb();
    const sp = db.staffPermissions.find((s) => s.userId === req.params.uid);
    if (!sp) {
      res.status(404).json({ error: 'कर्मचारी परवानगी नोंद सापडली नाही.' });
      return;
    }
    const flags = (req.body.flags || {}) as Partial<StaffPermissionFlags>;
    const isActive = typeof req.body.isActive === 'boolean' ? req.body.isActive : sp.isActive;
    Object.assign(sp, {
      canViewMembers: flags.canViewMembers ?? sp.canViewMembers,
      canAddMembers: flags.canAddMembers ?? sp.canAddMembers,
      canRecordSavings: flags.canRecordSavings ?? sp.canRecordSavings,
      canRecordRepayments: flags.canRecordRepayments ?? sp.canRecordRepayments,
      canViewLoans: flags.canViewLoans ?? sp.canViewLoans,
      canApproveLoans: flags.canApproveLoans ?? sp.canApproveLoans,
      canDisburseLoans: flags.canDisburseLoans ?? sp.canDisburseLoans,
      canViewReports: flags.canViewReports ?? sp.canViewReports,
      canExportReports: flags.canExportReports ?? sp.canExportReports,
      canManageSettings: flags.canManageSettings ?? sp.canManageSettings,
      isActive,
      updatedBy: req.authUser!.uid,
      updatedAt: new Date().toISOString(),
    });
    const u = db.users.find((usr) => usr.uid === req.params.uid);
    if (u) {
      u.status = isActive ? 'active' : 'inactive';
      u.updatedAt = new Date().toISOString();
    }
    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'STAFF_PERMISSIONS_UPDATED',
      'staff_permissions',
      sp.userId,
      '-',
      `isActive: ${isActive}`,
      'कर्मचारी परवानग्या अद्ययावत'
    );
    saveDb(db);
    res.json({ staffPermission: sp });
  });

  app.patch('/api/users/:uid/status', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'super_admin_only')) {
      res.status(403).json({ error: 'अधिकार नाकारले.' });
      return;
    }
    const db = loadDb();
    const u = db.users.find((usr) => usr.uid === req.params.uid);
    if (!u) {
      res.status(404).json({ error: 'वापरकर्ता सापडला नाही.' });
      return;
    }
    if (u.uid === req.authUser!.uid && req.body.status === 'inactive') {
      res.status(400).json({ error: 'आपण स्वतःचे ॲडमिन खाते निष्क्रिय करू शकत नाही.' });
      return;
    }
    const nextStatus = req.body.status === 'inactive' ? 'inactive' : 'active';
    const prev = u.status;
    u.status = nextStatus;
    u.updatedAt = new Date().toISOString();
    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'USER_STATUS_CHANGED',
      'users',
      u.uid,
      prev,
      nextStatus,
      'वापरकर्ता खाते स्थिती बदलली'
    );
    saveDb(db);
    res.json({ user: buildPublicUser(db, u) });
  });

  // ==================== 6. SAVINGS MANAGEMENT ====================

  app.post('/api/savings/dues/generate', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'canRecordSavings')) {
      res.status(403).json({ error: 'मासिक बचत देयके तयार करण्याचा अधिकार नाही.' });
      return;
    }
    const db = loadDb();
    const periodKey = String(req.body.periodKey || '').trim();
    const dueDate = String(req.body.dueDate || todayISO()).trim();
    const financialYear = String(req.body.financialYear || getFinancialYearFromISO(dueDate)).trim();
    if (!/^\d{4}-\d{2}$/.test(periodKey)) {
      res.status(400).json({ error: 'अवैध महिना (YYYY-MM आवश्यक).' });
      return;
    }

    const activeMembers = db.members.filter((m) => m.status === 'active');
    const existingKeys = new Set(db.dues.filter((d) => d.periodKey === periodKey).map((d) => d.memberId));
    const missing = activeMembers.filter((m) => !existingKeys.has(m.id));
    if (missing.length === 0) {
      res.json({ count: 0 });
      return;
    }

    const now = new Date().toISOString();
    for (const m of missing) {
      db.dues.push({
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
        createdBy: req.authUser!.uid,
        createdAt: now,
        updatedAt: now,
      });
    }

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'MONTHLY_DUES_GENERATED',
      'monthly_savings_dues',
      periodKey,
      '-',
      `${missing.length} सदस्य देयके तयार`,
      `मासिक बचत निर्मिती (${periodKey})`
    );
    saveDb(db);
    res.json({ count: missing.length });
  });

  app.post('/api/savings/collect', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'canRecordSavings')) {
      res.status(403).json({ error: 'बचत संकलन नोंदवण्याचा अधिकार नाही.' });
      return;
    }
    const db = loadDb();
    const dueId = String(req.body.dueId || '');
    const memberId = String(req.body.memberId || '');
    const amountPaise = Math.round(Number(req.body.amountPaise) || 0);
    const paymentMode = (req.body.paymentMode || 'cash') as PaymentMode;
    const referenceNo = String(req.body.referenceNo || '').trim();
    const paymentDate = String(req.body.paymentDate || todayISO()).trim();
    const remarks = String(req.body.remarks || '').trim();
    const periodKey = String(req.body.periodKey || '').trim();
    const financialYear = String(req.body.financialYear || getFinancialYearFromISO(paymentDate)).trim();

    const member = db.members.find((m) => m.id === memberId);
    const due = db.dues.find((d) => d.id === dueId);
    if (!member || !due || amountPaise <= 0) {
      res.status(400).json({ error: 'अवैध बचत संकलन तपशील.' });
      return;
    }

    const txId = genId('stx');
    const receiptNo = `RCP-S-${Date.now().toString().slice(-6)}`;
    const now = new Date().toISOString();
    const newPaid = due.paidPaise + amountPaise;
    const nextStatus = newPaid >= due.expectedPaise ? 'paid' : newPaid > 0 ? 'partial' : due.status;

    due.paidPaise = newPaid;
    due.status = nextStatus;
    due.updatedAt = now;

    const tx: SavingsTransaction = {
      id: txId,
      memberId: member.id,
      memberCode: member.memberCode,
      memberName: member.fullName,
      ownerUid: member.linkedUid || 'unclaimed',
      dueId: due.id,
      periodKey: periodKey || due.periodKey,
      financialYear,
      amountPaise,
      paymentMode,
      referenceNo,
      paymentDate,
      receiptNo,
      entryType: 'collection',
      remarks,
      recordedBy: req.authUser!.uid,
      createdAt: now,
    };
    db.savingsTxs.unshift(tx);

    db.cashBankTxs.unshift({
      id: genId('cb'),
      txDate: paymentDate,
      financialYear,
      accountType: paymentModeToAccountType(paymentMode),
      category: 'savings_collection',
      direction: 'inflow',
      amountPaise,
      memberId: member.id,
      referenceId: txId,
      particulars: `मासिक बचत संकलन - ${member.fullName} (${due.periodKey})`,
      recordedBy: req.authUser!.uid,
      createdAt: now,
    });

    if (member.linkedUid && member.linkedUid !== 'unclaimed') {
      db.notifications.unshift({
        id: genId('ntf'),
        targetUid: member.linkedUid,
        targetRole: 'member',
        memberId: member.id,
        type: 'savings_received',
        title: 'मासिक बचत जमा झाली',
        message: `${due.periodKey} साठी ${formatINRSimple(amountPaise)} जमा (पावती: ${receiptNo}).`,
        isRead: false,
        createdBy: req.authUser!.uid,
        createdAt: now,
      });
    }

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'SAVINGS_COLLECTED',
      'savings_transactions',
      txId,
      `paid: ${newPaid - amountPaise}`,
      `paid: ${newPaid}, receipt: ${receiptNo}`,
      remarks || 'मासिक बचत संकलन'
    );

    saveDb(db);
    res.json({ receiptNo, tx });
  });

  app.post('/api/savings/reverse', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'super_admin_only')) {
      res.status(403).json({ error: 'केवळ सुपर ॲडमिन उलट नोंद (Reversal) करू शकतात.' });
      return;
    }
    const db = loadDb();
    const tx = db.savingsTxs.find((t) => t.id === req.body.txId);
    const remarks = String(req.body.remarks || '').trim();
    if (!tx) {
      res.status(404).json({ error: 'व्यवहार आढळला नाही.' });
      return;
    }

    const revId = genId('stx_rev');
    const receiptNo = `REV-${tx.receiptNo}`;
    const now = new Date().toISOString();
    const due = db.dues.find((d) => d.id === tx.dueId);
    if (due) {
      const nextPaid = Math.max(0, due.paidPaise - Math.abs(tx.amountPaise));
      due.paidPaise = nextPaid;
      due.status = nextPaid >= due.expectedPaise ? 'paid' : nextPaid > 0 ? 'partial' : due.dueDate < todayISO() ? 'overdue' : 'pending';
      due.updatedAt = now;
    }

    db.savingsTxs.unshift({
      ...tx,
      id: revId,
      amountPaise: -Math.abs(tx.amountPaise),
      paymentDate: todayISO(),
      receiptNo,
      entryType: 'reversal',
      reversedTxId: tx.id,
      remarks: remarks || 'दुरुस्तीसाठी उलट नोंद',
      recordedBy: req.authUser!.uid,
      createdAt: now,
    });

    db.cashBankTxs.unshift({
      id: genId('cb_rev'),
      txDate: todayISO(),
      financialYear: tx.financialYear,
      accountType: paymentModeToAccountType(tx.paymentMode),
      category: 'reversal',
      direction: 'outflow',
      amountPaise: Math.abs(tx.amountPaise),
      memberId: tx.memberId,
      referenceId: revId,
      particulars: `बचत उलट नोंद (${tx.receiptNo}): ${remarks}`,
      recordedBy: req.authUser!.uid,
      createdAt: now,
    });

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'SAVINGS_REVERSED',
      'savings_transactions',
      tx.id,
      `amount: ${tx.amountPaise}`,
      `reversedBy: ${revId}`,
      remarks
    );

    saveDb(db);
    res.json({ ok: true });
  });

  // ==================== 7. LOANS & REPAYMENTS ====================

  app.post('/api/loans/apply', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const memberId = user.role === 'member' ? user.memberId : String(req.body.memberId || '');
    const member = db.members.find((m) => m.id === memberId);
    if (!member) {
      res.status(404).json({ error: 'सदस्य सापडला नाही.' });
      return;
    }

    if (user.role === 'staff' && !hasPerm(req, 'canViewLoans') && !hasPerm(req, 'canAddMembers')) {
      res.status(403).json({ error: 'कर्ज अर्ज नोंदवण्याचा अधिकार नाही.' });
      return;
    }

    const requestedPaise = Math.max(0, Math.round(Number(req.body.requestedPaise) || 0));
    const requestedTenureMonths = Math.max(1, Math.min(360, Math.round(Number(req.body.requestedTenureMonths) || 12)));
    const preferredInterestRate = Math.max(0, Number(req.body.preferredInterestRate) || 12);
    const interestMethod = (['flat', 'reducing', 'custom'].includes(req.body.interestMethod)
      ? req.body.interestMethod
      : 'reducing') as InterestMethod;
    const purpose = String(req.body.purpose || '').trim();
    const remarks = String(req.body.remarks || '').trim();

    if (requestedPaise <= 0 || !purpose) {
      res.status(400).json({ error: 'कर्ज रक्कम व कारण आवश्यक आहे.' });
      return;
    }

    const now = new Date().toISOString();
    const appId = genId('lapp');
    const appNo = `APP-${new Date().getFullYear()}-${String(db.loanApps.length + 1).padStart(3, '0')}`;

    const newApp: LoanApplication = {
      id: appId,
      applicationNo: appNo,
      memberId: member.id,
      memberCode: member.memberCode,
      memberName: member.fullName,
      ownerUid: member.linkedUid || user.uid,
      requestedPaise,
      purpose,
      requestedTenureMonths,
      preferredInterestRate,
      applicationDate: todayISO(),
      remarks,
      status: 'submitted',
      interestMethod,
      createdAt: now,
      updatedAt: now,
    };
    db.loanApps.unshift(newApp);

    db.notifications.unshift({
      id: genId('ntf'),
      targetUid: user.uid,
      targetRole: 'all_admins',
      memberId: member.id,
      type: 'loan_application_submitted',
      title: 'नवीन कर्ज अर्ज सादर',
      message: `${member.fullName} (${member.memberCode}) यांनी ${formatINRSimple(requestedPaise)} कर्जासाठी अर्ज केला आहे.`,
      isRead: false,
      createdBy: user.uid,
      createdAt: now,
    });

    appendAudit(
      db,
      { uid: user.uid, fullName: user.fullName, role: user.role },
      'LOAN_APP_SUBMITTED',
      'loan_applications',
      appId,
      '-',
      `${appNo} ${formatINRSimple(requestedPaise)}`,
      purpose
    );

    saveDb(db);
    res.json({ application: newApp });
  });

  app.post('/api/loans/review', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'canApproveLoans')) {
      res.status(403).json({ error: 'कर्ज अर्ज मंजूर किंवा नामंजूर करण्याचा अधिकार नाही.' });
      return;
    }
    const db = loadDb();
    const appRecord = db.loanApps.find((a) => a.id === req.body.appId);
    if (!appRecord) {
      res.status(404).json({ error: 'कर्ज अर्ज सापडला नाही.' });
      return;
    }
    const status = String(req.body.status || '') as LoanAppStatus;
    if (!['under_review', 'approved', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'अवैध कर्ज पुनरावलोकन स्थिती.' });
      return;
    }

    const prevStatus = appRecord.status;
    appRecord.status = status;
    appRecord.approvedPaise = req.body.approvedPaise !== undefined ? Math.round(Number(req.body.approvedPaise)) : appRecord.requestedPaise;
    appRecord.approvedRate = req.body.approvedRate !== undefined ? Number(req.body.approvedRate) : appRecord.preferredInterestRate;
    appRecord.approvedTenureMonths =
      req.body.approvedTenureMonths !== undefined ? Math.round(Number(req.body.approvedTenureMonths)) : appRecord.requestedTenureMonths;
    appRecord.interestMethod = (req.body.interestMethod || appRecord.interestMethod) as InterestMethod;
    appRecord.reviewedBy = req.authUser!.uid;
    appRecord.reviewRemarks = String(req.body.reviewRemarks || '').trim();
    appRecord.updatedAt = new Date().toISOString();

    if (appRecord.ownerUid && appRecord.ownerUid !== 'unclaimed') {
      db.notifications.unshift({
        id: genId('ntf'),
        targetUid: appRecord.ownerUid,
        targetRole: 'member',
        memberId: appRecord.memberId,
        type: status === 'approved' ? 'loan_approved' : 'loan_rejected',
        title: status === 'approved' ? 'कर्ज अर्ज मंजूर झाला!' : status === 'rejected' ? 'कर्ज अर्ज नामंजूर' : 'कर्ज अर्ज तपासणीत',
        message: `${appRecord.applicationNo}: ${appRecord.reviewRemarks || status}`,
        isRead: false,
        createdBy: req.authUser!.uid,
        createdAt: new Date().toISOString(),
      });
    }

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'LOAN_APP_REVIEWED',
      'loan_applications',
      appRecord.id,
      `status: ${prevStatus}`,
      `status: ${status}, amt: ${appRecord.approvedPaise}`,
      appRecord.reviewRemarks || ''
    );

    saveDb(db);
    res.json({ application: appRecord });
  });

  app.post('/api/loans/disburse', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'canDisburseLoans')) {
      res.status(403).json({ error: 'कर्ज वितरण करण्याचा अधिकार नाही.' });
      return;
    }
    const db = loadDb();
    const appRecord = db.loanApps.find((a) => a.id === req.body.appId);
    if (!appRecord || appRecord.status !== 'approved') {
      res.status(400).json({ error: 'केवळ मंजूर (Approved) झालेले कर्ज वितरित केले जाऊ शकते.' });
      return;
    }

    const principalPaise = Math.round(Number(req.body.principalPaise) || 0);
    const annualInterestRate = Number(req.body.annualInterestRate) || 0;
    const monthlyInterestRate = req.body.monthlyInterestRate !== undefined ? Number(req.body.monthlyInterestRate) : undefined;
    const tenureMonths = Math.max(1, Math.round(Number(req.body.tenureMonths) || 12));
    const interestMethod = (req.body.interestMethod || 'reducing') as InterestMethod;
    const repaymentFrequency = (req.body.repaymentFrequency || 'monthly') as RepaymentFrequency;
    const customEmiPaise = req.body.customEmiPaise !== undefined ? Math.round(Number(req.body.customEmiPaise)) : undefined;
    const disbursementDate = String(req.body.disbursementDate || todayISO()).trim();
    const firstRepaymentDate = String(req.body.firstRepaymentDate || todayISO()).trim();
    const disbursementMode = (req.body.disbursementMode || 'bank_transfer') as PaymentMode;

    const summary = computeFinancialSummary({
      settings: db.settings,
      members: db.members,
      dues: db.dues,
      savingsTxs: db.savingsTxs,
      loanApps: db.loanApps,
      loans: db.loans,
      schedules: db.schedules,
      repayments: db.repayments,
      cashBankTxs: db.cashBankTxs,
      todayISO: todayISO(),
    });

    const accountType = paymentModeToAccountType(disbursementMode);
    const availableInAccount = accountType === 'cash' ? summary.availableCashPaise : summary.availableBankPaise;
    if (principalPaise <= 0 || principalPaise > summary.totalGroupFundsPaise) {
      res.status(400).json({ error: `गटाकडे पुरेसा निधी उपलब्ध नाही! उपलब्ध गट निधी: ${formatINRSimple(summary.totalGroupFundsPaise)}` });
      return;
    }
    if (principalPaise > availableInAccount) {
      res.status(400).json({
        error: `${accountType === 'cash' ? 'रोख शिल्लक' : 'बँक शिल्लक'} अपुरी आहे (${formatINRSimple(availableInAccount)}).`,
      });
      return;
    }

    const calc = calculateLoanSchedule({
      principalPaise,
      annualInterestRate,
      monthlyInterestRate,
      tenureCount: tenureMonths,
      interestMethod,
      repaymentFrequency,
      firstRepaymentDate,
      customEmiPaise,
    });

    const loanId = genId('ln');
    const loanNo = `LN-${new Date().getFullYear()}-${String(db.loans.length + 1).padStart(3, '0')}`;
    const fy = getFinancialYearFromISO(disbursementDate);
    const now = new Date().toISOString();

    const loanObj: Loan = {
      id: loanId,
      loanNo,
      applicationId: appRecord.id,
      memberId: appRecord.memberId,
      memberCode: appRecord.memberCode,
      memberName: appRecord.memberName,
      ownerUid: appRecord.ownerUid,
      financialYear: fy,
      principalPaise,
      annualInterestRate,
      monthlyInterestRate: calc.effectiveMonthlyRate,
      interestMethod,
      tenureMonths,
      repaymentFrequency,
      emiPaise: calc.emiPaise,
      totalInterestPaise: calc.totalInterestPaise,
      totalPayablePaise: calc.totalPayablePaise,
      principalPaidPaise: 0,
      interestPaidPaise: 0,
      outstandingPrincipalPaise: principalPaise,
      outstandingInterestPaise: calc.totalInterestPaise,
      disbursementDate,
      firstRepaymentDate,
      disbursementMode,
      status: 'active',
      disbursedBy: req.authUser!.uid,
      createdAt: now,
      updatedAt: now,
    };

    db.loans.unshift(loanObj);
    appRecord.status = 'disbursed';
    appRecord.updatedAt = now;

    for (const row of calc.schedule) {
      db.schedules.push({
        id: `${loanId}_i${row.installmentNo}`,
        loanId,
        loanNo,
        memberId: appRecord.memberId,
        ownerUid: appRecord.ownerUid,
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
        createdAt: now,
        updatedAt: now,
      });
    }

    db.cashBankTxs.unshift({
      id: genId('cb'),
      txDate: disbursementDate,
      financialYear: fy,
      accountType,
      category: 'loan_disbursement',
      direction: 'outflow',
      amountPaise: principalPaise,
      memberId: appRecord.memberId,
      loanId,
      particulars: `कर्ज वितरण - ${appRecord.memberName} (${loanNo})`,
      recordedBy: req.authUser!.uid,
      createdAt: now,
    });

    if (appRecord.ownerUid && appRecord.ownerUid !== 'unclaimed') {
      db.notifications.unshift({
        id: genId('ntf'),
        targetUid: appRecord.ownerUid,
        targetRole: 'member',
        memberId: appRecord.memberId,
        type: 'loan_disbursed',
        title: 'कर्ज रक्कम वितरित झाली',
        message: `${loanNo} अंतर्गत ${formatINRSimple(principalPaise)} वितरित करण्यात आले आहेत.`,
        isRead: false,
        createdBy: req.authUser!.uid,
        createdAt: now,
      });
    }

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'LOAN_DISBURSED',
      'loans',
      loanId,
      'approved',
      `${loanNo} ${formatINRSimple(principalPaise)}`,
      'कर्ज वितरण व वेळापत्रक निर्मिती'
    );

    saveDb(db);
    res.json({ loanNo, loan: loanObj });
  });

  app.post('/api/loans/repay', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'canRecordRepayments')) {
      res.status(403).json({ error: 'कर्ज परतफेड नोंदवण्याचा अधिकार नाही.' });
      return;
    }
    const db = loadDb();
    const loan = db.loans.find((l) => l.id === req.body.loanId);
    if (!loan) {
      res.status(404).json({ error: 'कर्ज खाते सापडले नाही.' });
      return;
    }

    const amountPaise = Math.round(Number(req.body.amountPaise) || 0);
    const paymentMode = (req.body.paymentMode || 'cash') as PaymentMode;
    const referenceNo = String(req.body.referenceNo || '').trim();
    const paymentDate = String(req.body.paymentDate || todayISO()).trim();
    const repaymentType = (req.body.repaymentType || 'regular') as RepaymentType;
    const remarks = String(req.body.remarks || '').trim();

    const loanSchedules = db.schedules.filter((s) => s.loanId === loan.id);
    const alloc = allocateLoanRepayment(loan, loanSchedules, amountPaise, paymentDate, repaymentType);
    const totalApplied = alloc.principalAllocatedPaise + alloc.interestAllocatedPaise;
    if (totalApplied <= 0) {
      res.status(400).json({ error: 'या कर्जावर कोणतीही देय रक्कम शिल्लक नाही.' });
      return;
    }

    const repId = genId('rep');
    const receiptNo = `RCP-L-${Date.now().toString().slice(-6)}`;
    const fy = getFinancialYearFromISO(paymentDate);
    const accountType = paymentModeToAccountType(paymentMode);
    const now = new Date().toISOString();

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
      paymentMode,
      referenceNo,
      paymentDate,
      receiptNo,
      repaymentType,
      remarks,
      recordedBy: req.authUser!.uid,
      createdAt: now,
    };
    db.repayments.unshift(repObj);

    const prevPrinOut = loan.outstandingPrincipalPaise;
    loan.principalPaidPaise = alloc.newLoanPrincipalPaidPaise;
    loan.interestPaidPaise = alloc.newLoanInterestPaidPaise;
    loan.outstandingPrincipalPaise = alloc.newOutstandingPrincipalPaise;
    loan.outstandingInterestPaise = alloc.newOutstandingInterestPaise;
    loan.status = alloc.newLoanStatus;
    loan.updatedAt = now;

    for (const patch of alloc.updatedSchedulePatches) {
      const sch = db.schedules.find((s) => s.id === patch.id);
      if (sch) {
        sch.principalPaidPaise = patch.principalPaidPaise;
        sch.interestPaidPaise = patch.interestPaidPaise;
        sch.status = patch.status;
        sch.paidDate = patch.paidDate;
        sch.updatedAt = now;
      }
    }

    if (alloc.principalAllocatedPaise > 0) {
      db.cashBankTxs.unshift({
        id: genId('cb_p'),
        txDate: paymentDate,
        financialYear: fy,
        accountType,
        category: 'principal_recovery',
        direction: 'inflow',
        amountPaise: alloc.principalAllocatedPaise,
        memberId: loan.memberId,
        loanId: loan.id,
        referenceId: repId,
        particulars: `मुद्दल वसुली - ${loan.memberName} (${loan.loanNo})`,
        recordedBy: req.authUser!.uid,
        createdAt: now,
      });
    }
    if (alloc.interestAllocatedPaise > 0) {
      db.cashBankTxs.unshift({
        id: genId('cb_i'),
        txDate: paymentDate,
        financialYear: fy,
        accountType,
        category: 'interest_collection',
        direction: 'inflow',
        amountPaise: alloc.interestAllocatedPaise,
        memberId: loan.memberId,
        loanId: loan.id,
        referenceId: repId,
        particulars: `व्याज संकलन - ${loan.memberName} (${loan.loanNo})`,
        recordedBy: req.authUser!.uid,
        createdAt: now,
      });
    }

    if (loan.ownerUid && loan.ownerUid !== 'unclaimed') {
      db.notifications.unshift({
        id: genId('ntf'),
        targetUid: loan.ownerUid,
        targetRole: 'member',
        memberId: loan.memberId,
        type: alloc.newLoanStatus === 'closed' ? 'loan_fully_repaid' : 'loan_repayment_received',
        title: alloc.newLoanStatus === 'closed' ? 'कर्ज पूर्णतः परतफेड झाले!' : 'कर्ज हप्ता प्राप्त झाला',
        message: `${loan.loanNo} साठी ${formatINRSimple(totalApplied)} प्राप्त (पावती: ${receiptNo}).`,
        isRead: false,
        createdBy: req.authUser!.uid,
        createdAt: now,
      });
    }

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'LOAN_REPAYMENT',
      'loan_repayments',
      repId,
      `outPrin: ${prevPrinOut}`,
      `prin: ${alloc.principalAllocatedPaise}, int: ${alloc.interestAllocatedPaise}, status: ${alloc.newLoanStatus}`,
      remarks
    );

    saveDb(db);
    res.json({ receiptNo, repayment: repObj });
  });

  app.post('/api/loans/reverse-repayment', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'super_admin_only')) {
      res.status(403).json({ error: 'केवळ सुपर ॲडमिन परतफेड उलट नोंद करू शकतात.' });
      return;
    }
    const db = loadDb();
    const rep = db.repayments.find((r) => r.id === req.body.repaymentId);
    const loan = rep ? db.loans.find((l) => l.id === rep.loanId) : null;
    const remarks = String(req.body.remarks || '').trim();
    if (!rep || !loan) {
      res.status(404).json({ error: 'परतफेड नोंद सापडली नाही.' });
      return;
    }

    const revId = genId('rep_rev');
    const receiptNo = `REV-${rep.receiptNo}`;
    const now = new Date().toISOString();

    loan.principalPaidPaise = Math.max(0, loan.principalPaidPaise - rep.principalAllocatedPaise);
    loan.interestPaidPaise = Math.max(0, loan.interestPaidPaise - rep.interestAllocatedPaise);
    loan.outstandingPrincipalPaise = Math.min(loan.principalPaise, loan.outstandingPrincipalPaise + rep.principalAllocatedPaise);
    loan.outstandingInterestPaise = Math.min(loan.totalInterestPaise, loan.outstandingInterestPaise + rep.interestAllocatedPaise);
    loan.status = 'active';
    loan.updatedAt = now;

    db.repayments.unshift({
      ...rep,
      id: revId,
      amountPaise: -Math.abs(rep.amountPaise),
      principalAllocatedPaise: -Math.abs(rep.principalAllocatedPaise),
      interestAllocatedPaise: -Math.abs(rep.interestAllocatedPaise),
      paymentDate: todayISO(),
      receiptNo,
      repaymentType: 'reversal',
      reversedRepaymentId: rep.id,
      remarks: remarks || 'दुरुस्तीसाठी उलट नोंद',
      recordedBy: req.authUser!.uid,
      createdAt: now,
    });

    db.cashBankTxs.unshift({
      id: genId('cb_rev'),
      txDate: todayISO(),
      financialYear: rep.financialYear,
      accountType: paymentModeToAccountType(rep.paymentMode),
      category: 'reversal',
      direction: 'outflow',
      amountPaise: Math.abs(rep.amountPaise),
      memberId: rep.memberId,
      loanId: rep.loanId,
      referenceId: revId,
      particulars: `कर्ज परतफेड उलट नोंद - ${rep.receiptNo}: ${remarks}`,
      recordedBy: req.authUser!.uid,
      createdAt: now,
    });

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'REPAYMENT_REVERSED',
      'loan_repayments',
      rep.id,
      `amount: ${rep.amountPaise}`,
      `reversedBy: ${revId}`,
      remarks
    );

    saveDb(db);
    res.json({ ok: true });
  });

  // ==================== 7B. MEMBER PAYMENT SUBMISSION & VERIFICATION ====================

  const savePaymentAttachmentToVault = (
    base64Data: string,
    rawFileName: string
  ): { vaultFileName: string; mimeType: string; cleanFileName: string } => {
    const cleanedB64 = String(base64Data || '').replace(/^data:[^;]+;base64,/, '');
    if (!cleanedB64) {
      throw new Error('फाइल डेटा रिकामा आहे.');
    }
    const buffer = Buffer.from(cleanedB64, 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      throw new Error('फाइल आकार १ बाइट ते ५ MB दरम्यान असावा.');
    }
    const detected = detectFileSignature(buffer);
    if (!detected) {
      throw new Error('फक्त वैध PDF, JPG, JPEG किंवा PNG फाइल्स स्वीकारल्या जातात.');
    }
    const fileId = genId('payatt');
    const vaultFileName = `${fileId}${detected.ext}`;
    const resolvedPath = path.resolve(VAULT_DIR, vaultFileName);
    if (!resolvedPath.startsWith(VAULT_DIR + path.sep)) {
      throw new Error('अवैध फाइल पथ.');
    }
    fs.writeFileSync(resolvedPath, buffer, { mode: 0o600 });
    const cleanFileName =
      path.basename(rawFileName || vaultFileName).replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 120) ||
      vaultFileName;
    return { vaultFileName, mimeType: detected.mime, cleanFileName };
  };

  const evaluatePaymentMismatch = (
    db: BachatDatabase,
    member: Member,
    paymentMonth: string,
    paymentDate: string,
    savingsAmount: number,
    principalAmount: number,
    interestAmount: number,
    loanId?: string
  ): { flag: boolean; note: string; resolvedLoan?: Loan } => {
    const notes: string[] = [];
    let flag = false;

    const existingDue = db.dues.find((d) => d.memberId === member.id && d.periodKey === paymentMonth);
    const remainingSavingsDue = existingDue
      ? Math.max(0, existingDue.expectedPaise - existingDue.paidPaise)
      : member.monthlySavingsPaise;

    if (savingsAmount > 0 && remainingSavingsDue > 0 && savingsAmount < remainingSavingsDue) {
      notes.push(
        `अंशतः बचत (Partial Savings): भरलेली ${formatINRSimple(savingsAmount)} / शिल्लक देय ${formatINRSimple(remainingSavingsDue)}`
      );
    } else if (savingsAmount > 0 && remainingSavingsDue > 0 && savingsAmount > remainingSavingsDue) {
      flag = true;
      notes.push(
        `जास्त बचत (Excess Savings): भरलेली ${formatINRSimple(savingsAmount)} > देय ${formatINRSimple(remainingSavingsDue)}`
      );
    }

    const totalLoanPay = principalAmount + interestAmount;
    let targetLoan: Loan | undefined;
    if (loanId) {
      targetLoan = db.loans.find((l) => l.id === loanId && l.memberId === member.id);
    } else {
      targetLoan =
        db.loans.find((l) => l.memberId === member.id && (l.status === 'active' || l.status === 'overdue')) ||
        db.loans.find((l) => l.memberId === member.id);
    }

    if (totalLoanPay > 0) {
      if (!targetLoan || targetLoan.status === 'closed') {
        flag = true;
        notes.push('सदस्याकडे सक्रिय कर्ज खाते आढळले नाही.');
      } else {
        const totalOutstanding = targetLoan.outstandingPrincipalPaise + targetLoan.outstandingInterestPaise;
        if (totalLoanPay > totalOutstanding) {
          flag = true;
          notes.push(
            `कर्ज रक्कम (${formatINRSimple(totalLoanPay)}) एकूण थकीत शिलकीपेक्षा (${formatINRSimple(totalOutstanding)}) जास्त आहे.`
          );
        } else {
          const loanSchedules = db.schedules.filter((s) => s.loanId === targetLoan!.id);
          const previewAlloc = allocateLoanRepayment(targetLoan, loanSchedules, totalLoanPay, paymentDate, 'partial');
          if (
            Math.abs(previewAlloc.principalAllocatedPaise - principalAmount) > 1 ||
            Math.abs(previewAlloc.interestAllocatedPaise - interestAmount) > 1
          ) {
            flag = true;
            notes.push(
              `मुद्दल/व्याज तफावत (Allocation mismatch): सदस्याने ${formatINRSimple(principalAmount)} मुद्दल + ${formatINRSimple(interestAmount)} व्याज नोंदवले; नियम विभागणी ${formatINRSimple(previewAlloc.principalAllocatedPaise)} मुद्दल + ${formatINRSimple(previewAlloc.interestAllocatedPaise)} व्याज`
            );
          }
        }
      }
    }

    return { flag, note: notes.join(' | '), resolvedLoan: targetLoan };
  };

  const checkDuplicatePayment = (
    db: BachatDatabase,
    params: {
      excludeId?: string;
      member_id: string;
      payment_month: string;
      payment_date: string;
      savings_amount: number;
      principal_amount: number;
      interest_amount: number;
      other_charges: number;
      payment_mode: PaymentMode;
      transaction_id: string;
    }
  ): string | null => {
    const normTxn = params.transaction_id.trim().toLowerCase();
    if (normTxn) {
      const dupSub = db.memberPaymentSubmissions.find(
        (s) =>
          s.id !== params.excludeId &&
          s.status !== 'REJECTED' &&
          s.transaction_id.trim().toLowerCase() === normTxn
      );
      if (dupSub) {
        return `हा ट्रान्झॅक्शन आयडी / UTR क्रमांक आधीच सादर केला आहे (${dupSub.payment_reference_no}). दुहेरी नोंद अनुमत नाही.`;
      }
      const dupSavings = db.savingsTxs.find(
        (tx) => tx.entryType === 'collection' && tx.referenceNo.trim().toLowerCase() === normTxn
      );
      if (dupSavings) {
        return `हा ट्रान्झॅक्शन आयडी / UTR क्रमांक बचत पावती क्र. ${dupSavings.receiptNo} मध्ये आधीच नोंदलेला आहे.`;
      }
      const dupRep = db.repayments.find(
        (r) => r.repaymentType !== 'reversal' && r.referenceNo.trim().toLowerCase() === normTxn
      );
      if (dupRep) {
        return `हा ट्रान्झॅक्शन आयडी / UTR क्रमांक कर्ज परतफेड पावती क्र. ${dupRep.receiptNo} मध्ये आधीच नोंदलेला आहे.`;
      }
    }

    const exactDup = db.memberPaymentSubmissions.find(
      (s) =>
        s.id !== params.excludeId &&
        s.status !== 'REJECTED' &&
        s.member_id === params.member_id &&
        s.payment_month === params.payment_month &&
        s.payment_date === params.payment_date &&
        s.savings_amount === params.savings_amount &&
        s.principal_amount === params.principal_amount &&
        s.interest_amount === params.interest_amount &&
        s.other_charges === params.other_charges &&
        s.payment_mode === params.payment_mode &&
        s.transaction_id.trim().toLowerCase() === normTxn
    );
    if (exactDup) {
      return `हाच पेमेंट तपशील आधीच सादर केला आहे (${exactDup.payment_reference_no}).`;
    }
    return null;
  };

  app.post('/api/payment-submissions', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = loadDb();

    let targetMemberId = String(req.body.member_id || '').trim();
    if (user.role === 'member') {
      if (!user.memberId) {
        res.status(403).json({ error: 'सदस्य खाते जोडलेले नाही.' });
        return;
      }
      if (targetMemberId && targetMemberId !== user.memberId) {
        res.status(403).json({ error: 'इतर सदस्यांसाठी पेमेंट सादर करता येत नाही.' });
        return;
      }
      targetMemberId = user.memberId;
    } else if (user.role !== 'super_admin' && !hasPerm(req, 'canRecordSavings') && !hasPerm(req, 'canVerifyPayments')) {
      res.status(403).json({ error: 'पेमेंट सादर करण्याचा अधिकार नाही.' });
      return;
    }

    const member = db.members.find((m) => m.id === targetMemberId);
    if (!member) {
      res.status(404).json({ error: 'सदस्य नोंद सापडली नाही.' });
      return;
    }

    const payment_month = String(req.body.payment_month || '').trim();
    const payment_date = String(req.body.payment_date || '').trim();
    const payment_mode = String(req.body.payment_mode || '') as PaymentMode;
    const transaction_id = String(req.body.transaction_id || '').trim();
    const remarks = String(req.body.remarks || '').trim().slice(0, 400);
    const loan_id = req.body.loan_id ? String(req.body.loan_id).trim() : undefined;

    const savings_amount = Math.round(Number(req.body.savings_amount) || 0);
    const principal_amount = Math.round(Number(req.body.principal_amount) || 0);
    const interest_amount = Math.round(Number(req.body.interest_amount) || 0);
    const other_charges = Math.round(Number(req.body.other_charges) || 0);

    if (!/^\d{4}-\d{2}$/.test(payment_month) || !/^\d{4}-\d{2}-\d{2}$/.test(payment_date)) {
      res.status(400).json({ error: 'वैध पेमेंट महिना (YYYY-MM) आणि पेमेंट दिनांक आवश्यक आहे.' });
      return;
    }
    if (!['upi', 'bank_transfer', 'cash', 'other'].includes(payment_mode)) {
      res.status(400).json({ error: 'अवैध पेमेंट माध्यम.' });
      return;
    }
    if (savings_amount < 0 || principal_amount < 0 || interest_amount < 0 || other_charges < 0) {
      res.status(400).json({ error: 'रक्कम ऋण (negative) असू शकत नाही.' });
      return;
    }
    const total_amount = savings_amount + principal_amount + interest_amount + other_charges;
    if (total_amount <= 0) {
      res.status(400).json({ error: 'एकूण पेमेंट रक्कम ₹० पेक्षा जास्त असावी.' });
      return;
    }
    if ((payment_mode === 'upi' || payment_mode === 'bank_transfer') && transaction_id.length < 3) {
      res.status(400).json({ error: 'UPI किंवा बँक ट्रान्सफरसाठी वैध ट्रान्झॅक्शन आयडी / UTR क्रमांक आवश्यक आहे.' });
      return;
    }

    const dupMsg = checkDuplicatePayment(db, {
      member_id: member.id,
      payment_month,
      payment_date,
      savings_amount,
      principal_amount,
      interest_amount,
      other_charges,
      payment_mode,
      transaction_id,
    });
    if (dupMsg) {
      res.status(409).json({ error: dupMsg });
      return;
    }

    let attachmentMeta: { vaultFileName: string; mimeType: string; cleanFileName: string } | null = null;
    if (req.body.attachment_base64) {
      try {
        attachmentMeta = savePaymentAttachmentToVault(
          String(req.body.attachment_base64),
          String(req.body.attachment_file_name || 'receipt.jpg')
        );
      } catch (err: unknown) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'अवैध पावती फाइल.' });
        return;
      }
    }

    const mismatch = evaluatePaymentMismatch(
      db,
      member,
      payment_month,
      payment_date,
      savings_amount,
      principal_amount,
      interest_amount,
      loan_id
    );

    const now = new Date().toISOString();
    const submission_id = genId('psub');
    const monthToken = payment_month.replace('-', '');
    const seq = db.memberPaymentSubmissions.filter((s) => s.payment_month === payment_month).length + 1;
    const payment_reference_no = `PAYREF-${monthToken}-${String(seq).padStart(4, '0')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    const submission: MemberPaymentSubmission = {
      id: submission_id,
      submission_id,
      member_id: member.id,
      member_code: member.memberCode,
      member_name: member.fullName,
      payment_month,
      payment_reference_no,
      payment_date,
      savings_amount,
      principal_amount,
      interest_amount,
      other_charges,
      total_amount,
      loan_id: mismatch.resolvedLoan?.id || loan_id,
      loan_no: mismatch.resolvedLoan?.loanNo,
      transaction_id,
      payment_mode,
      attachment_path: attachmentMeta?.vaultFileName,
      attachment_file_name: attachmentMeta?.cleanFileName,
      attachment_mime_type: attachmentMeta?.mimeType,
      remarks,
      status: 'SUBMITTED',
      submitted_at: now,
      submitted_by: user.uid,
      accounting_posted: false,
      allocation_mismatch_flag: mismatch.flag,
      allocation_mismatch_note: mismatch.note || undefined,
      updated_at: now,
    };

    db.memberPaymentSubmissions.unshift(submission);
    db.notifications.unshift({
      id: genId('ntf'),
      targetUid: user.uid,
      targetRole: 'all_admins',
      memberId: member.id,
      type: 'payment_submitted',
      title: 'नवीन सदस्य पेमेंट पडताळणीसाठी प्राप्त',
      message: `${member.fullName} (${member.memberCode}) यांनी ${payment_month} साठी ${formatINRSimple(total_amount)} (${payment_reference_no}) पेमेंट सादर केले आहे.`,
      isRead: false,
      createdBy: user.uid,
      createdAt: now,
    });

    appendAudit(
      db,
      { uid: user.uid, fullName: user.fullName, role: user.role },
      'PAYMENT_SUBMITTED',
      'member_payment_submissions',
      submission_id,
      '-',
      `${payment_reference_no} ${member.memberCode} ${formatINRSimple(total_amount)} (${payment_month})`,
      remarks || 'सदस्याने मासिक पेमेंट तपशील सादर केले'
    );

    saveDb(db);
    res.status(201).json({ submission });
  });

  app.patch('/api/payment-submissions/:id', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = loadDb();
    const sub = db.memberPaymentSubmissions.find((s) => s.id === req.params.id);
    if (!sub) {
      res.status(404).json({ error: 'पेमेंट नोंद सापडली नाही.' });
      return;
    }
    if (user.role !== 'member' || user.memberId !== sub.member_id) {
      res.status(403).json({ error: 'फक्त संबंधित सदस्य प्रलंबित पेमेंटमध्ये बदल करू शकतात.' });
      return;
    }
    if (sub.accounting_posted || (sub.status !== 'SUBMITTED' && sub.status !== 'CORRECTION REQUIRED')) {
      res.status(403).json({ error: 'मंजूर, नाकारलेल्या किंवा पडताळणी सुरू असलेल्या पेमेंटमध्ये बदल करता येत नाहीत.' });
      return;
    }

    const member = db.members.find((m) => m.id === sub.member_id);
    if (!member) {
      res.status(404).json({ error: 'सदस्य नोंद सापडली नाही.' });
      return;
    }

    const payment_month = String(req.body.payment_month ?? sub.payment_month).trim();
    const payment_date = String(req.body.payment_date ?? sub.payment_date).trim();
    const payment_mode = String(req.body.payment_mode ?? sub.payment_mode) as PaymentMode;
    const transaction_id = String(req.body.transaction_id ?? sub.transaction_id).trim();
    const remarks = String(req.body.remarks ?? sub.remarks).trim().slice(0, 400);
    const loan_id = req.body.loan_id !== undefined ? String(req.body.loan_id || '').trim() || undefined : sub.loan_id;

    const savings_amount = Math.round(Number(req.body.savings_amount ?? sub.savings_amount) || 0);
    const principal_amount = Math.round(Number(req.body.principal_amount ?? sub.principal_amount) || 0);
    const interest_amount = Math.round(Number(req.body.interest_amount ?? sub.interest_amount) || 0);
    const other_charges = Math.round(Number(req.body.other_charges ?? sub.other_charges) || 0);

    if (!/^\d{4}-\d{2}$/.test(payment_month) || !/^\d{4}-\d{2}-\d{2}$/.test(payment_date)) {
      res.status(400).json({ error: 'वैध पेमेंट महिना आणि पेमेंट दिनांक आवश्यक आहे.' });
      return;
    }
    if (!['upi', 'bank_transfer', 'cash', 'other'].includes(payment_mode)) {
      res.status(400).json({ error: 'अवैध पेमेंट माध्यम.' });
      return;
    }
    if (savings_amount < 0 || principal_amount < 0 || interest_amount < 0 || other_charges < 0) {
      res.status(400).json({ error: 'रक्कम ऋण असू शकत नाही.' });
      return;
    }
    const total_amount = savings_amount + principal_amount + interest_amount + other_charges;
    if (total_amount <= 0) {
      res.status(400).json({ error: 'एकूण पेमेंट रक्कम ₹० पेक्षा जास्त असावी.' });
      return;
    }
    if ((payment_mode === 'upi' || payment_mode === 'bank_transfer') && transaction_id.length < 3) {
      res.status(400).json({ error: 'UPI किंवा बँक ट्रान्सफरसाठी वैध ट्रान्झॅक्शन आयडी / UTR आवश्यक आहे.' });
      return;
    }

    const dupMsg = checkDuplicatePayment(db, {
      excludeId: sub.id,
      member_id: member.id,
      payment_month,
      payment_date,
      savings_amount,
      principal_amount,
      interest_amount,
      other_charges,
      payment_mode,
      transaction_id,
    });
    if (dupMsg) {
      res.status(409).json({ error: dupMsg });
      return;
    }

    if (req.body.attachment_base64) {
      try {
        const attachmentMeta = savePaymentAttachmentToVault(
          String(req.body.attachment_base64),
          String(req.body.attachment_file_name || 'receipt.jpg')
        );
        sub.attachment_path = attachmentMeta.vaultFileName;
        sub.attachment_file_name = attachmentMeta.cleanFileName;
        sub.attachment_mime_type = attachmentMeta.mimeType;
      } catch (err: unknown) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'अवैध पावती फाइल.' });
        return;
      }
    }

    const mismatch = evaluatePaymentMismatch(
      db,
      member,
      payment_month,
      payment_date,
      savings_amount,
      principal_amount,
      interest_amount,
      loan_id
    );

    const prevSummary = `${sub.status} total: ${sub.total_amount}`;
    const now = new Date().toISOString();
    sub.payment_month = payment_month;
    sub.payment_date = payment_date;
    sub.savings_amount = savings_amount;
    sub.principal_amount = principal_amount;
    sub.interest_amount = interest_amount;
    sub.other_charges = other_charges;
    sub.total_amount = total_amount;
    sub.loan_id = mismatch.resolvedLoan?.id || loan_id;
    sub.loan_no = mismatch.resolvedLoan?.loanNo;
    sub.transaction_id = transaction_id;
    sub.payment_mode = payment_mode;
    sub.remarks = remarks;
    sub.status = 'SUBMITTED';
    sub.rejection_reason = undefined;
    sub.allocation_mismatch_flag = mismatch.flag;
    sub.allocation_mismatch_note = mismatch.note || undefined;
    sub.updated_at = now;

    db.notifications.unshift({
      id: genId('ntf'),
      targetUid: user.uid,
      targetRole: 'all_admins',
      memberId: member.id,
      type: 'payment_resubmitted',
      title: 'सदस्याने पेमेंट दुरुस्त करून पुन्हा सादर केले',
      message: `${member.fullName} (${sub.payment_reference_no}) यांनी ${formatINRSimple(total_amount)} पेमेंट अद्ययावत केले आहे.`,
      isRead: false,
      createdBy: user.uid,
      createdAt: now,
    });

    appendAudit(
      db,
      { uid: user.uid, fullName: user.fullName, role: user.role },
      'PAYMENT_UPDATED_BY_MEMBER',
      'member_payment_submissions',
      sub.id,
      prevSummary,
      `SUBMITTED total: ${total_amount} (${payment_month})`,
      remarks || 'सदस्याने प्रलंबित पेमेंटमध्ये दुरुस्ती केली'
    );

    saveDb(db);
    res.json({ submission: sub });
  });

  app.get('/api/payment-submissions/:id/attachment', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = req.authUser!;
    const sub = db.memberPaymentSubmissions.find((s) => s.id === req.params.id);
    if (!sub || !sub.attachment_path) {
      res.status(404).json({ error: 'पेमेंट पावती / स्क्रीनशॉट आढळला नाही.' });
      return;
    }

    const canAccess =
      user.role === 'super_admin' ||
      (user.role === 'member' && user.memberId === sub.member_id) ||
      (user.role === 'staff' && (hasPerm(req, 'canVerifyPayments') || hasPerm(req, 'canViewMembers')));
    if (!canAccess) {
      res.status(403).json({ error: 'हा पेमेंट स्क्रीनशॉट पाहण्याचा अधिकार नाही.' });
      return;
    }

    const filePath = path.resolve(VAULT_DIR, path.basename(sub.attachment_path));
    if (!filePath.startsWith(VAULT_DIR + path.sep) || !fs.existsSync(filePath)) {
      res.status(404).json({ error: 'फाइल व्हॉल्टमध्ये उपलब्ध नाही.' });
      return;
    }

    const isDownload = req.query.download === '1';
    res.setHeader('Content-Type', sub.attachment_mime_type || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store, private');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${sub.attachment_file_name || sub.attachment_path}"`
    );
    res.sendFile(filePath);
  });

  app.post('/api/payment-submissions/:id/verify', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    if (!hasPerm(req, 'super_admin_only') && !hasPerm(req, 'canVerifyPayments')) {
      res.status(403).json({ error: 'पेमेंट पडताळणी व मंजुरीचा अधिकार नाही.' });
      return;
    }

    const db = loadDb();
    const sub = db.memberPaymentSubmissions.find((s) => s.id === req.params.id);
    if (!sub) {
      res.status(404).json({ error: 'पेमेंट नोंद सापडली नाही.' });
      return;
    }
    if (user.memberId && user.memberId === sub.member_id) {
      res.status(403).json({ error: 'स्वतःचे पेमेंट स्वतः मंजूर करता येत नाही.' });
      return;
    }
    if (sub.accounting_posted || sub.status === 'APPROVED') {
      res.status(409).json({ error: 'हे पेमेंट आधीच मंजूर होऊन खात्यात नोंदवले गेले आहे (Duplicate posting blocked).' });
      return;
    }

    const action = String(req.body.action || '').trim() as PaymentSubmissionStatus;
    if (!['UNDER VERIFICATION', 'APPROVED', 'REJECTED', 'CORRECTION REQUIRED'].includes(action)) {
      res.status(400).json({ error: 'अवैध पडताळणी स्थिती.' });
      return;
    }

    const verification_remarks = String(req.body.verification_remarks || '').trim().slice(0, 400);
    const rejection_reason = String(req.body.rejection_reason || '').trim().slice(0, 400);

    if (action === 'REJECTED' && !rejection_reason) {
      res.status(400).json({ error: 'पेमेंट नाकारण्यासाठी कारण (Rejection Reason) देणे अनिवार्य आहे.' });
      return;
    }
    if (action === 'CORRECTION REQUIRED' && !rejection_reason && !verification_remarks) {
      res.status(400).json({ error: 'दुरुस्तीसाठी कारण किंवा अभिप्राय नमूद करा.' });
      return;
    }

    const member = db.members.find((m) => m.id === sub.member_id);
    if (!member) {
      res.status(404).json({ error: 'संबंधित सदस्य आढळला नाही.' });
      return;
    }

    const now = new Date().toISOString();

    if (action !== 'APPROVED') {
      const prevStatus = sub.status;
      sub.status = action;
      sub.verified_by = user.uid;
      sub.verified_by_name = user.fullName;
      sub.verified_at = now;
      sub.verification_remarks = verification_remarks || sub.verification_remarks;
      sub.rejection_reason = action === 'REJECTED' || action === 'CORRECTION REQUIRED' ? rejection_reason || verification_remarks : undefined;
      sub.updated_at = now;

      if (member.linkedUid && member.linkedUid !== 'unclaimed') {
        const statusTitle =
          action === 'REJECTED'
            ? 'पेमेंट नाकारले गेले'
            : action === 'CORRECTION REQUIRED'
              ? 'पेमेंटमध्ये दुरुस्ती आवश्यक आहे'
              : 'पेमेंट पडताळणी सुरू आहे';
        const statusDetail =
          action === 'REJECTED' || action === 'CORRECTION REQUIRED'
            ? `${sub.payment_reference_no} (${formatINRSimple(sub.total_amount)}): ${sub.rejection_reason}`
            : `${sub.payment_reference_no} (${formatINRSimple(sub.total_amount)}) तपासणीसाठी घेतले आहे.`;
        db.notifications.unshift({
          id: genId('ntf'),
          targetUid: member.linkedUid,
          targetRole: 'member',
          memberId: member.id,
          type: 'payment_status_updated',
          title: statusTitle,
          message: statusDetail,
          isRead: false,
          createdBy: user.uid,
          createdAt: now,
        });
      }

      appendAudit(
        db,
        { uid: user.uid, fullName: user.fullName, role: user.role },
        `PAYMENT_${action.replace(/\s+/g, '_')}`,
        'member_payment_submissions',
        sub.id,
        `status: ${prevStatus}`,
        `status: ${action}`,
        rejection_reason || verification_remarks || statusChangeNote(action)
      );

      saveDb(db);
      res.json({ submission: sub });
      return;
    }

    // APPROVED -> True atomic all-or-nothing financial posting on cloned DB
    const normTxn = sub.transaction_id.trim().toLowerCase();
    if (normTxn) {
      const extDupSavings = db.savingsTxs.find(
        (tx) => tx.entryType === 'collection' && tx.referenceNo.trim().toLowerCase() === normTxn
      );
      const extDupRep = db.repayments.find(
        (r) => r.repaymentType !== 'reversal' && r.referenceNo.trim().toLowerCase() === normTxn
      );
      if (extDupSavings || extDupRep) {
        res.status(409).json({
          error: 'या ट्रान्झॅक्शन आयडीची अधिकृत आर्थिक नोंद आधीच अस्तित्वात आहे. दुहेरी पोस्टिंग नाकारले.',
        });
        return;
      }
    }

    const nextDb = structuredClone(db) as BachatDatabase;
    const nextSub = nextDb.memberPaymentSubmissions.find((s) => s.id === sub.id)!;
    const nextMember = nextDb.members.find((m) => m.id === sub.member_id)!;
    const fy = getFinancialYearFromISO(nextSub.payment_date);
    const accountType = paymentModeToAccountType(nextSub.payment_mode);
    const officialTxnId = genId('otx');
    const officialReceiptNo = `RCP-V-${Date.now().toString().slice(-6)}-${crypto.randomBytes(1).toString('hex').toUpperCase()}`;

    // 1. Monthly Savings Collection Posting
    if (nextSub.savings_amount > 0) {
      let due = nextDb.dues.find((d) => d.memberId === nextMember.id && d.periodKey === nextSub.payment_month);
      if (!due) {
        const dueDay = String(Math.min(28, Math.max(1, nextDb.settings?.collectionDueDay || 10))).padStart(2, '0');
        due = {
          id: `due_${nextMember.id}_${nextSub.payment_month}`,
          memberId: nextMember.id,
          memberCode: nextMember.memberCode,
          memberName: nextMember.fullName,
          ownerUid: nextMember.linkedUid || 'unclaimed',
          financialYear: fy,
          periodKey: nextSub.payment_month,
          dueDate: `${nextSub.payment_month}-${dueDay}`,
          expectedPaise: nextMember.monthlySavingsPaise,
          paidPaise: 0,
          status: 'pending',
          createdBy: user.uid,
          createdAt: now,
          updatedAt: now,
        };
        nextDb.dues.push(due);
      }

      const newPaid = due.paidPaise + nextSub.savings_amount;
      due.paidPaise = newPaid;
      due.status = newPaid >= due.expectedPaise ? 'paid' : newPaid > 0 ? 'partial' : due.status;
      due.updatedAt = now;

      const savingsTxId = genId('stx');
      nextDb.savingsTxs.unshift({
        id: savingsTxId,
        memberId: nextMember.id,
        memberCode: nextMember.memberCode,
        memberName: nextMember.fullName,
        ownerUid: nextMember.linkedUid || 'unclaimed',
        dueId: due.id,
        periodKey: nextSub.payment_month,
        financialYear: fy,
        amountPaise: nextSub.savings_amount,
        paymentMode: nextSub.payment_mode,
        referenceNo: nextSub.transaction_id || nextSub.payment_reference_no,
        paymentDate: nextSub.payment_date,
        receiptNo: officialReceiptNo,
        entryType: 'collection',
        remarks: `पडताळणीकृत सदस्य पेमेंट (${nextSub.payment_reference_no})${nextSub.remarks ? ' - ' + nextSub.remarks : ''}`,
        recordedBy: user.uid,
        createdAt: now,
      });

      nextDb.cashBankTxs.unshift({
        id: genId('cb'),
        txDate: nextSub.payment_date,
        financialYear: fy,
        accountType,
        category: 'savings_collection',
        direction: 'inflow',
        amountPaise: nextSub.savings_amount,
        memberId: nextMember.id,
        referenceId: savingsTxId,
        particulars: `सत्यापित बचत संकलन - ${nextMember.fullName} (${nextSub.payment_month}) [${officialReceiptNo}]`,
        recordedBy: user.uid,
        createdAt: now,
      });

      nextSub.official_savings_tx_id = savingsTxId;
    }

    // 2. Loan Principal & Interest Allocation Posting
    const totalLoanPayment = nextSub.principal_amount + nextSub.interest_amount;
    if (totalLoanPayment > 0) {
      const targetLoan = nextSub.loan_id
        ? nextDb.loans.find((l) => l.id === nextSub.loan_id && l.memberId === nextMember.id)
        : nextDb.loans.find((l) => l.memberId === nextMember.id && (l.status === 'active' || l.status === 'overdue')) ||
          nextDb.loans.find((l) => l.memberId === nextMember.id);

      if (!targetLoan || targetLoan.status === 'closed') {
        res.status(400).json({ error: 'कर्ज परतफेड रक्कम जमा करण्यासाठी सदस्याकडे सक्रिय कर्ज खाते आढळले नाही.' });
        return;
      }

      const maxPayable = targetLoan.outstandingPrincipalPaise + targetLoan.outstandingInterestPaise;
      if (totalLoanPayment > maxPayable) {
        res.status(400).json({
          error: `कर्ज परतफेड रक्कम (${formatINRSimple(totalLoanPayment)}) थकीत कर्जापेक्षा (${formatINRSimple(maxPayable)}) जास्त आहे.`,
        });
        return;
      }

      const loanSchedules = nextDb.schedules.filter((s) => s.loanId === targetLoan.id);
      const alloc = allocateLoanRepayment(targetLoan, loanSchedules, totalLoanPayment, nextSub.payment_date, 'partial');
      const totalApplied = alloc.principalAllocatedPaise + alloc.interestAllocatedPaise;
      if (totalApplied <= 0) {
        res.status(400).json({ error: 'या कर्जावर कोणतीही देय रक्कम शिल्लक नाही.' });
        return;
      }

      if (
        Math.abs(alloc.principalAllocatedPaise - nextSub.principal_amount) > 1 ||
        Math.abs(alloc.interestAllocatedPaise - nextSub.interest_amount) > 1
      ) {
        nextSub.allocation_mismatch_flag = true;
        const ruleNote = `नियमानुसार नोंद: मुद्दल ${formatINRSimple(alloc.principalAllocatedPaise)}, व्याज ${formatINRSimple(alloc.interestAllocatedPaise)}`;
        nextSub.allocation_mismatch_note = nextSub.allocation_mismatch_note
          ? `${nextSub.allocation_mismatch_note} | ${ruleNote}`
          : ruleNote;
      }

      const repId = genId('rep');
      const repType: RepaymentType = alloc.newLoanStatus === 'closed' ? 'early_closure' : 'partial';

      nextDb.repayments.unshift({
        id: repId,
        loanId: targetLoan.id,
        loanNo: targetLoan.loanNo,
        memberId: targetLoan.memberId,
        memberCode: targetLoan.memberCode,
        memberName: targetLoan.memberName,
        ownerUid: targetLoan.ownerUid,
        financialYear: fy,
        amountPaise: totalApplied,
        principalAllocatedPaise: alloc.principalAllocatedPaise,
        interestAllocatedPaise: alloc.interestAllocatedPaise,
        paymentMode: nextSub.payment_mode,
        referenceNo: nextSub.transaction_id || nextSub.payment_reference_no,
        paymentDate: nextSub.payment_date,
        receiptNo: officialReceiptNo,
        repaymentType: repType,
        remarks: `पडताळणीकृत सदस्य पेमेंट (${nextSub.payment_reference_no})`,
        recordedBy: user.uid,
        createdAt: now,
      });

      targetLoan.principalPaidPaise = alloc.newLoanPrincipalPaidPaise;
      targetLoan.interestPaidPaise = alloc.newLoanInterestPaidPaise;
      targetLoan.outstandingPrincipalPaise = alloc.newOutstandingPrincipalPaise;
      targetLoan.outstandingInterestPaise = alloc.newOutstandingInterestPaise;
      targetLoan.status = alloc.newLoanStatus;
      targetLoan.updatedAt = now;

      for (const patch of alloc.updatedSchedulePatches) {
        const sch = nextDb.schedules.find((s) => s.id === patch.id);
        if (sch) {
          sch.principalPaidPaise = patch.principalPaidPaise;
          sch.interestPaidPaise = patch.interestPaidPaise;
          sch.status = patch.status;
          sch.paidDate = patch.paidDate;
          sch.updatedAt = now;
        }
      }

      if (alloc.principalAllocatedPaise > 0) {
        nextDb.cashBankTxs.unshift({
          id: genId('cb_p'),
          txDate: nextSub.payment_date,
          financialYear: fy,
          accountType,
          category: 'principal_recovery',
          direction: 'inflow',
          amountPaise: alloc.principalAllocatedPaise,
          memberId: targetLoan.memberId,
          loanId: targetLoan.id,
          referenceId: repId,
          particulars: `सत्यापित मुद्दल वसुली - ${targetLoan.memberName} (${targetLoan.loanNo}) [${officialReceiptNo}]`,
          recordedBy: user.uid,
          createdAt: now,
        });
      }
      if (alloc.interestAllocatedPaise > 0) {
        nextDb.cashBankTxs.unshift({
          id: genId('cb_i'),
          txDate: nextSub.payment_date,
          financialYear: fy,
          accountType,
          category: 'interest_collection',
          direction: 'inflow',
          amountPaise: alloc.interestAllocatedPaise,
          memberId: targetLoan.memberId,
          loanId: targetLoan.id,
          referenceId: repId,
          particulars: `सत्यापित व्याज संकलन - ${targetLoan.memberName} (${targetLoan.loanNo}) [${officialReceiptNo}]`,
          recordedBy: user.uid,
          createdAt: now,
        });
      }

      nextSub.loan_id = targetLoan.id;
      nextSub.loan_no = targetLoan.loanNo;
      nextSub.official_repayment_id = repId;
    }

    // 3. Other Charges Posting (keeps Cash/Bank ledger reconciled with formulaFundsPaise)
    if (nextSub.other_charges > 0) {
      const cbOtherId = genId('cb_o');
      nextDb.cashBankTxs.unshift({
        id: cbOtherId,
        txDate: nextSub.payment_date,
        financialYear: fy,
        accountType,
        category: 'other_receipt',
        direction: 'inflow',
        amountPaise: nextSub.other_charges,
        memberId: nextMember.id,
        referenceId: nextSub.id,
        particulars: `इतर शुल्क संकलन - ${nextMember.fullName} (${nextSub.payment_month}) [${officialReceiptNo}]`,
        recordedBy: user.uid,
        createdAt: now,
      });
      nextSub.official_other_charge_tx_id = cbOtherId;
    }

    nextSub.status = 'APPROVED';
    nextSub.accounting_posted = true;
    nextSub.verified_by = user.uid;
    nextSub.verified_by_name = user.fullName;
    nextSub.verified_at = now;
    nextSub.verification_remarks = verification_remarks || nextSub.verification_remarks || 'पडताळणी पूर्ण व खात्यात नोंदवले';
    nextSub.rejection_reason = undefined;
    nextSub.official_transaction_id = officialTxnId;
    nextSub.official_receipt_no = officialReceiptNo;
    nextSub.updated_at = now;

    if (nextMember.linkedUid && nextMember.linkedUid !== 'unclaimed') {
      nextDb.notifications.unshift({
        id: genId('ntf'),
        targetUid: nextMember.linkedUid,
        targetRole: 'member',
        memberId: nextMember.id,
        type: 'payment_approved',
        title: 'पेमेंट मंजूर व खात्यात जमा झाले!',
        message: `${nextSub.payment_month} साठी ${formatINRSimple(nextSub.total_amount)} पेमेंट मंजूर झाले आहे (अधिकृत पावती: ${officialReceiptNo}).`,
        isRead: false,
        createdBy: user.uid,
        createdAt: now,
      });
    }

    appendAudit(
      nextDb,
      { uid: user.uid, fullName: user.fullName, role: user.role },
      'PAYMENT_APPROVED_AND_POSTED',
      'member_payment_submissions',
      nextSub.id,
      `status: ${sub.status}, accounting_posted: false`,
      `status: APPROVED, receipt: ${officialReceiptNo}, total: ${formatINRSimple(nextSub.total_amount)}`,
      verification_remarks || 'पेमेंट पडताळणी मंजूर व सर्व खात्यांत अचूक नोंद पूर्ण'
    );

    saveDb(nextDb);
    res.json({ submission: nextSub, receiptNo: officialReceiptNo });
  });

  function statusChangeNote(status: PaymentSubmissionStatus): string {
    if (status === 'UNDER VERIFICATION') return 'पेमेंट पडताळणी अंतर्गत घेतले';
    if (status === 'CORRECTION REQUIRED') return 'पेमेंट दुरुस्तीसाठी परत पाठवले';
    if (status === 'REJECTED') return 'पेमेंट पडताळणीत नाकारले';
    return 'पेमेंट स्थिती अद्ययावत';
  }

  // ==================== 8. ACCOUNTING, SETTINGS, NOTIFICATIONS & BACKUP ====================

  app.post('/api/accounting/manual', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'super_admin_only')) {
      res.status(403).json({ error: 'केवळ सुपर ॲडमिन मॅन्युअल खातेवही नोंद करू शकतात.' });
      return;
    }
    const db = loadDb();
    const txDate = String(req.body.txDate || todayISO()).trim();
    const accountType = req.body.accountType === 'cash' ? 'cash' : 'bank';
    const category = String(req.body.category || 'other_receipt') as CashBankCategory;
    const direction = req.body.direction === 'outflow' ? 'outflow' : 'inflow';
    const amountPaise = Math.max(1, Math.round(Number(req.body.amountPaise) || 0));
    const particulars = String(req.body.particulars || '').trim();
    const id = genId('cb');
    const fy = getFinancialYearFromISO(txDate);
    const now = new Date().toISOString();

    const entry: CashBankTransaction = {
      id,
      txDate,
      financialYear: fy,
      accountType,
      category,
      direction,
      amountPaise,
      particulars,
      recordedBy: req.authUser!.uid,
      createdAt: now,
    };
    db.cashBankTxs.unshift(entry);
    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'CASH_BANK_ENTRY',
      'cash_bank_transactions',
      id,
      '-',
      `${category} ${formatINRSimple(amountPaise)}`,
      particulars
    );
    saveDb(db);
    res.json({ entry });
  });

  app.patch('/api/settings', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'canManageSettings')) {
      res.status(403).json({ error: 'गट सेटिंग्ज बदलण्याचा अधिकार नाही.' });
      return;
    }
    const db = loadDb();
    if (!db.settings) {
      res.status(400).json({ error: 'गट सेटिंग्ज अद्याप सेट नाहीत.' });
      return;
    }
    const prevName = db.settings.groupName;
    const allowedFields: Array<keyof GroupSettings> = [
      'groupName',
      'groupTagline',
      'groupAddress',
      'groupLogoText',
      'financialYear',
      'standardMonthlySavingsPaise',
      'collectionDueDay',
      'defaultInterestRate',
      'defaultInterestMethod',
      'repaymentFrequency',
      'openingCashPaise',
      'openingBankPaise',
    ];
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        (db.settings as unknown as Record<string, unknown>)[key] = req.body[key];
      }
    }
    db.settings.updatedBy = req.authUser!.uid;
    db.settings.updatedAt = new Date().toISOString();

    appendAudit(
      db,
      { uid: req.authUser!.uid, fullName: req.authUser!.fullName, role: req.authUser!.role },
      'SETTINGS_UPDATED',
      'group_settings',
      'config',
      prevName,
      db.settings.groupName,
      'गट सेटिंग्ज अद्ययावत'
    );
    saveDb(db);
    res.json({ settings: db.settings });
  });

  app.post('/api/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const n = db.notifications.find((item) => item.id === req.params.id);
    if (n) {
      const canMark =
        req.authUser!.role === 'super_admin' ||
        n.targetUid === req.authUser!.uid ||
        (req.authUser!.role === 'staff' && n.targetRole === 'staff');
      if (canMark) {
        n.isRead = true;
        saveDb(db);
      }
    }
    res.json({ ok: true });
  });

  app.get('/api/backup', requireAuth, (req: AuthedRequest, res) => {
    if (!hasPerm(req, 'super_admin_only')) {
      res.status(403).json({ error: 'केवळ सुपर ॲडमिन डेटा बॅकअप घेऊ शकतात.' });
      return;
    }
    const db = loadDb();
    res.json({
      exportedAt: new Date().toISOString(),
      app: 'बचत (BACHAT)',
      settings: db.settings,
      members: db.members,
      memberDocuments: db.memberDocuments,
      documentAccessLogs: db.documentAccessLogs,
      monthly_savings_dues: db.dues,
      savings_transactions: db.savingsTxs,
      loan_applications: db.loanApps,
      loans: db.loans,
      repayment_schedules: db.schedules,
      loan_repayments: db.repayments,
      cash_bank_transactions: db.cashBankTxs,
      member_payment_submissions: db.memberPaymentSubmissions,
      audit_logs: db.auditLogs,
    });
  });

  // Catch unknown /api routes with JSON 404 before Vite SPA fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  // ==================== 9. VITE DEV MIDDLEWARE / PRODUCTION STATIC ====================
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: null,
      },
      appType: 'spa',
    });

    // HMR is disabled in this environment; serve a clean no-WebSocket /@vite/client module
    // preserving Vite CSS injection and import.meta.hot hooks without opening a failing WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {
  constructor(err) {
    super();
    this.err = err;
  }
}
if (typeof customElements !== 'undefined' && !customElements.get('vite-error-overlay')) {
  customElements.define('vite-error-overlay', ErrorOverlay);
}
`);
    });

    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`बचत (BACHAT) full-stack server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Bachat server:', err);
  process.exit(1);
});
