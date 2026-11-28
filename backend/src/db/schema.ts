import {
  pgTable,
  uuid,
  text,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    evmAddress: text("evm_address").notNull(),
    qorAddress: text("qor_address"),
    displayName: text("display_name").notNull(),
    handle: text("handle"),
    email: text("email"),
    qoreSealPubKey: text("qoreseal_pubkey"),
    pqcVerified: boolean("pqc_verified").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("users_evm_address_idx").on(table.evmAddress)],
);

export const authNonces = pgTable("auth_nonces", {
  id: uuid("id").defaultRandom().primaryKey(),
  evmAddress: text("evm_address").notNull(),
  nonce: text("nonce").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const organizations = pgTable("organizations", {
  id: uuid("id").defaultRandom().primaryKey(),
  ownerUserId: uuid("owner_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  defaultToken: text("default_token").notNull().default("fUSD"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const orgMembers = pgTable("org_members", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  displayName: text("display_name").notNull(),
  email: text("email").notNull(),
  evmAddress: text("evm_address"),
  role: text("role").notNull().default("EMPLOYEE"), // EMPLOYEE | CONTRACTOR | ACCOUNTANT
  expectedSalary: text("expected_salary").notNull().default("0"),
  tokenSymbol: text("token_symbol").notNull().default("fUSD"),
  paySchedule: text("pay_schedule").notNull().default("MONTHLY"), // WEEKLY | BIWEEKLY | MONTHLY
  status: text("status").notNull().default("ACTIVE"), // ACTIVE
  inviteToken: text("invite_token").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const invoices = pgTable("invoices", {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceNumber: text("invoice_number").notNull(),
  creatorUserId: uuid("creator_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  recipientUserId: uuid("recipient_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  payerName: text("payer_name"),
  recipientEmail: text("recipient_email"),
  recipientEvm: text("recipient_evm").notNull().default(""),
  payoutEvm: text("payout_evm"),
  title: text("title").notNull(),
  category: text("category").notNull().default("FREELANCE"), // PERSONAL | FREELANCE | RENT | BILL_SPLIT | B2B
  billingMode: text("billing_mode").notNull().default("ONE_TIME"), // ONE_TIME | RECURRING
  recurrenceInterval: text("recurrence_interval"), // WEEKLY | BIWEEKLY | MONTHLY | null
  nextRecurrenceAt: timestamp("next_recurrence_at", { withTimezone: true }),
  parentInvoiceId: uuid("parent_invoice_id"),
  tokenSymbol: text("token_symbol").notNull().default("fUSD"),
  amountDisplay: text("amount_display").notNull(),
  dueDate: timestamp("due_date", { withTimezone: true }).notNull(),
  status: text("status").notNull().default("SENT"), // DRAFT | SENT | ESCROWED | PAID | OVERDUE | CANCELLED
  requireEscrow: boolean("require_escrow").notNull().default(false),
  taxQuarter: text("tax_quarter").notNull().default("2026-Q4"),
  auditorUserId: uuid("auditor_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  // Zero-Knowledge: stores ONLY client-side ML-KEM-1024 + X25519 ciphertext envelope (never plaintext notes!)
  encryptedEnvelope: jsonb("encrypted_envelope").$type<Record<string, unknown>>().notNull(),
  commitmentHash: text("commitment_hash").notNull(),
  onChainPaymentId: text("on_chain_payment_id"),
  txHash: text("tx_hash"),
  lastReminderAt: timestamp("last_reminder_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const payrollRuns = pgTable("payroll_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  orgId: uuid("org_id")
    .notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  employerUserId: uuid("employer_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  payPeriod: text("pay_period").notNull(),
  taxQuarter: text("tax_quarter").notNull().default("2026-Q4"),
  tokenSymbol: text("token_symbol").notNull().default("fUSD"),
  totalAmountDisplay: text("total_amount_display").notNull(),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }).defaultNow().notNull(),
  status: text("status").notNull().default("SCHEDULED"), // SCHEDULED | PAID
  auditorUserId: uuid("auditor_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  txHash: text("tx_hash"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const payrollItems = pgTable("payroll_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  payrollRunId: uuid("payroll_run_id")
    .notNull()
    .references(() => payrollRuns.id, { onDelete: "cascade" }),
  memberId: uuid("member_id").references(() => orgMembers.id, { onDelete: "set null" }),
  employeeUserId: uuid("employee_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  employeeName: text("employee_name").notNull(),
  employeeEmail: text("employee_email").notNull(),
  employeeEvm: text("employee_evm").notNull(),
  amountDisplay: text("amount_display").notNull(),
  status: text("status").notNull().default("EXPECTED"), // EXPECTED | PAID
  // Individually ML-KEM-1024 encrypted per employee (co-workers cannot read each other's salary!)
  encryptedPayStub: jsonb("encrypted_pay_stub").$type<Record<string, unknown>>().notNull(),
  commitmentHash: text("commitment_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  message: text("message").notNull(),
  linkPath: text("link_path").notNull().default("/app"),
  readAt: timestamp("read_at", { withTimezone: true }),
  emailJobId: text("email_job_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
