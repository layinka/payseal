export interface PaySealUser {
  id: string;
  evmAddress: string;
  qorAddress?: string | null;
  displayName: string;
  handle?: string | null;
  email?: string | null;
  qoreSealPubKey?: string | null;
  pqcVerified: boolean;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  creatorUserId: string;
  recipientUserId?: string | null;
  payerName?: string | null;
  recipientEmail?: string | null;
  recipientEvm: string;
  payoutEvm?: string | null;
  payeeName?: string;
  payeeHandle?: string | null;
  title: string;
  category: "PERSONAL" | "FREELANCE" | "RENT" | "BILL_SPLIT" | "B2B";
  billingMode: "ONE_TIME" | "RECURRING";
  recurrenceInterval?: "WEEKLY" | "BIWEEKLY" | "MONTHLY" | null;
  nextRecurrenceAt?: string | null;
  tokenSymbol: "QOR" | "fUSD" | "fETH" | "fBTC";
  amountDisplay: string;
  dueDate: string;
  status: "DRAFT" | "SENT" | "ESCROWED" | "PAID" | "OVERDUE" | "CANCELLED";
  requireEscrow: boolean;
  taxQuarter: string;
  auditorUserId?: string | null;
  encryptedEnvelope: Record<string, unknown>;
  commitmentHash: string;
  txHash?: string | null;
  createdAt: string;
}

export interface PayrollItemRecord {
  id: string;
  payrollRunId: string;
  orgId?: string | null;
  orgName?: string;
  payPeriod?: string;
  tokenSymbol?: string;
  employeeName: string;
  employeeEmail: string;
  employeeEvm: string;
  amountDisplay: string;
  status: "EXPECTED" | "PAID";
  encryptedPayStub: Record<string, unknown>;
  commitmentHash: string;
}

export interface ExpectedScheduleRecord {
  id: string;
  orgId: string;
  orgName: string;
  role: string;
  expectedSalary: string;
  tokenSymbol: string;
  paySchedule: string;
  status: string;
}

export interface PayrollRunRecord {
  id: string;
  orgId: string;
  title: string;
  payPeriod: string;
  taxQuarter: string;
  tokenSymbol: string;
  totalAmountDisplay: string;
  status: "SCHEDULED" | "PAID";
  txHash?: string | null;
  createdAt: string;
  items: PayrollItemRecord[];
}

export interface OrgMemberRecord {
  id: string;
  displayName: string;
  email: string;
  evmAddress?: string | null;
  role: "EMPLOYEE" | "CONTRACTOR" | "ACCOUNTANT";
  expectedSalary: string;
  tokenSymbol: string;
  paySchedule: "WEEKLY" | "BIWEEKLY" | "MONTHLY";
  status: "INVITED" | "ACTIVE";
}

export interface OrganizationRecord {
  id: string;
  name: string;
  defaultToken: string;
  myRole?: "OWNER" | "EMPLOYEE" | "CONTRACTOR" | "ACCOUNTANT";
  memberCount?: number;
  payrollRunCount?: number;
  createdAt?: string;
  members: OrgMemberRecord[];
}

export interface NotificationRecord {
  id: string;
  type: string;
  title: string;
  message: string;
  linkPath: string;
  createdAt: string;
}

export interface DashboardSummary {
  user: PaySealUser;
  counts: {
    invoicesSent: number;
    invoicesReceivedDue: number;
    invoicesOverdue: number;
    invoicesPaid: number;
    recurringActive: number;
    expectedPaychecks: number;
    organizationsOwned: number;
    auditorRecords: number;
  };
  recentInvoices: InvoiceRecord[];
  notifications: NotificationRecord[];
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const hasBody = init?.body !== undefined;
  const res = await fetch(path, {
    credentials: "include",
    headers: {
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
    ...init,
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export interface InvitePreview {
  token: string;
  orgId: string;
  orgName: string;
  inviterName: string;
  invitedName: string;
  invitedEmail: string;
  role: string;
  expectedSalary: string;
  tokenSymbol: string;
  paySchedule: string;
  status: string;
}

export const paysealApi = {
  requestNonce: (evmAddress: string) =>
    apiFetch<{ nonce: string }>("/api/auth/nonce", {
      method: "POST",
      body: JSON.stringify({ evmAddress }),
    }),
  verifyWalletLogin: (evmAddress: string, nonce: string, signature: string) =>
    apiFetch<{ token: string; user: PaySealUser }>("/api/auth/verify", {
      method: "POST",
      body: JSON.stringify({ evmAddress, nonce, signature }),
    }),
  qorexWalletSession: (evmAddress: string, qorAddress?: string) =>
    apiFetch<{ token: string; user: PaySealUser }>("/api/auth/qorex-session", {
      method: "POST",
      body: JSON.stringify({ evmAddress, qorAddress }),
    }),
  logout: () =>
    apiFetch<{ ok: boolean }>("/api/auth/logout", {
      method: "POST",
      body: JSON.stringify({}),
    }),
  getInvite: (token: string) =>
    apiFetch<{ invite: InvitePreview; currentUser: PaySealUser | null }>(`/api/invites/${token}`),
  acceptInvite: (token: string) =>
    apiFetch<{ accepted: boolean; member: OrgMemberRecord }>(`/api/invites/${token}/accept`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  getMe: () => apiFetch<{ user: PaySealUser }>("/api/me"),
  updateMe: (body: Partial<PaySealUser>) =>
    apiFetch<{ user: PaySealUser }>("/api/me", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  getUsers: () => apiFetch<{ users: PaySealUser[] }>("/api/users"),
  getSummary: () => apiFetch<DashboardSummary>("/api/dashboard/summary"),
  getInvoices: (scope: "all" | "sent" | "received" | "auditor" = "all") =>
    apiFetch<{ invoices: InvoiceRecord[] }>(`/api/invoices?scope=${scope}`),
  createInvoice: (body: Record<string, unknown>) =>
    apiFetch<{ invoice: InvoiceRecord; payUrl?: string; emailJobId?: string }>("/api/invoices", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getPublicInvoice: (id: string) =>
    apiFetch<{ invoice: InvoiceRecord }>(`/api/public/invoices/${id}`),
  confirmPublicInvoicePayment: (id: string, txHash: string, payerEvm?: string) =>
    apiFetch<{ invoice: InvoiceRecord }>(`/api/public/invoices/${id}/confirm-payment`, {
      method: "POST",
      body: JSON.stringify({ txHash, payerEvm }),
    }),
  confirmInvoicePayment: (id: string, txHash: string) =>
    apiFetch<{ invoice: InvoiceRecord }>(`/api/invoices/${id}/confirm-payment`, {
      method: "POST",
      body: JSON.stringify({ txHash }),
    }),
  remindInvoice: (id: string) =>
    apiFetch<{ queued: boolean; emailJobId?: string }>(`/api/invoices/${id}/remind`, {
      method: "POST",
      body: JSON.stringify({}),
    }),
  getOrgs: () => apiFetch<{ organizations: OrganizationRecord[] }>("/api/orgs"),
  createOrg: (name: string, defaultToken: string) =>
    apiFetch<{ organization: OrganizationRecord }>("/api/orgs", {
      method: "POST",
      body: JSON.stringify({ name, defaultToken }),
    }),
  inviteMember: (orgId: string, body: Record<string, unknown>) =>
    apiFetch<{ member: OrgMemberRecord; inviteUrl?: string }>(`/api/orgs/${orgId}/members`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteMember: (orgId: string, memberId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/orgs/${orgId}/members/${memberId}`, {
      method: "DELETE",
    }),
  deleteOrg: (orgId: string) =>
    apiFetch<{ deleted: boolean }>(`/api/orgs/${orgId}`, {
      method: "DELETE",
    }),
  getPayrollRuns: () =>
    apiFetch<{
      employerRuns: PayrollRunRecord[];
      myExpectedPaychecks: PayrollItemRecord[];
      myActiveSchedules: ExpectedScheduleRecord[];
    }>("/api/payroll/runs"),
  createPayrollRun: (body: Record<string, unknown>) =>
    apiFetch<{ run: PayrollRunRecord }>("/api/payroll/runs", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getAuditorItems: (quarter?: string) =>
    apiFetch<{ invoices: InvoiceRecord[]; payrollRuns: PayrollRunRecord[] }>(
      quarter ? `/api/auditor/items?quarter=${encodeURIComponent(quarter)}` : "/api/auditor/items",
    ),
  runSchedulersNow: () =>
    apiFetch<{ queuedJobs: string[] }>("/api/jobs/run-schedulers", {
      method: "POST",
      body: JSON.stringify({}),
    }),
};
