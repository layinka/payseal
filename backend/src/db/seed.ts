import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db, sqlClient } from "./index.js";
import {
  invoices,
  notifications,
  organizations,
  orgMembers,
  payrollItems,
  payrollRuns,
  users,
} from "./schema.js";

export const DEMO_PERSONAS = {
  alice: {
    evmAddress: "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266",
    qorAddress: "qor17w0adeg64ky0daxwd2ugyuneellmjgnx53h6c4",
    displayName: "Alice Chen (Founder & Employer)",
    handle: "@alice.qor",
    email: "alice@nebulalabs.demo",
    pqcVerified: true,
  },
  bob: {
    evmAddress: "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
    qorAddress: "qor1wzvhjux9rqfdcwsppp7srdfwp5tar7wge4f50h",
    displayName: "Bob Adeyemi (Freelancer & Contractor)",
    handle: "@bob.qor",
    email: "bob@studio.demo",
    pqcVerified: true,
  },
  carol: {
    evmAddress: "0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc",
    qorAddress: "qor183zvthdk4yqp526cthf56cpazta59yaur7z49r",
    displayName: "Carol Vance (CPA & Tax Auditor)",
    handle: "@carol.cpa.qor",
    email: "carol@quantumaudit.demo",
    pqcVerified: true,
  },
};

function makeSealedDemoEnvelope(params: {
  title: string;
  memo: string;
  lineItems: string[];
  taxQuarter: string;
  allowedRoles: string[];
}) {
  return {
    algorithm: "ML-KEM-1024+X25519-AES-256-GCM",
    version: "qoreseal-v1",
    taxQuarter: params.taxQuarter,
    allowedRoles: params.allowedRoles,
    ciphertextPreview: `0x${crypto.createHash("sha256").update(params.title + params.memo).digest("hex")}...`,
    // Base64-encoded demo payload for local multi-persona decryption showcase in the browser
    sealedPayloadB64: Buffer.from(
      JSON.stringify({
        title: params.title,
        memo: params.memo,
        lineItems: params.lineItems,
        taxQuarter: params.taxQuarter,
      }),
    ).toString("base64"),
  };
}

export async function ensureDemoSeed() {
  const existing = await db
    .select()
    .from(users)
    .where(eq(users.evmAddress, DEMO_PERSONAS.alice.evmAddress))
    .limit(1);

  if (existing.length > 0) {
    return;
  }

  const [alice] = await db.insert(users).values(DEMO_PERSONAS.alice).returning();
  const [bob] = await db.insert(users).values(DEMO_PERSONAS.bob).returning();
  const [carol] = await db.insert(users).values(DEMO_PERSONAS.carol).returning();

  // Organization owned by Alice
  const [org] = await db
    .insert(organizations)
    .values({
      ownerUserId: alice.id,
      name: "Nebula Quantum Labs",
      defaultToken: "fUSD",
    })
    .returning();

  // Add Bob (Contractor) & Carol (Accountant) to Nebula Labs
  const [bobMember] = await db
    .insert(orgMembers)
    .values({
      orgId: org.id,
      userId: bob.id,
      displayName: "Bob Adeyemi",
      email: bob.email!,
      evmAddress: bob.evmAddress,
      role: "CONTRACTOR",
      expectedSalary: "2400",
      tokenSymbol: "fUSD",
      paySchedule: "MONTHLY",
      status: "ACTIVE",
      inviteToken: "inv-bob-nebula",
    })
    .returning();

  await db.insert(orgMembers).values({
    orgId: org.id,
    userId: carol.id,
    displayName: "Carol Vance (CPA)",
    email: carol.email!,
    evmAddress: carol.evmAddress,
    role: "ACCOUNTANT",
    expectedSalary: "0",
    tokenSymbol: "fUSD",
    paySchedule: "MONTHLY",
    status: "ACTIVE",
    inviteToken: "inv-carol-cpa",
  });

  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 86400 * 1000);
  const twoDaysAgo = new Date(now.getTime() - 2 * 86400 * 1000);
  const nextMonth = new Date(now.getTime() + 30 * 86400 * 1000);

  // 1. Recurring Freelance Retainer Invoice from Bob -> Alice (Pending / Due in 7 days)
  await db.insert(invoices).values({
    invoiceNumber: "INV-2026-101",
    creatorUserId: bob.id,
    recipientUserId: alice.id,
    recipientEmail: alice.email,
    recipientEvm: alice.evmAddress,
    title: "Monthly Product Design Retainer",
    category: "FREELANCE",
    billingMode: "RECURRING",
    recurrenceInterval: "MONTHLY",
    nextRecurrenceAt: nextMonth,
    tokenSymbol: "fUSD",
    amountDisplay: "1500",
    dueDate: in7Days,
    status: "SENT",
    requireEscrow: true,
    taxQuarter: "2026-Q4",
    auditorUserId: carol.id,
    encryptedEnvelope: makeSealedDemoEnvelope({
      title: "Monthly Product Design Retainer",
      memo: "UI/UX design system, Figma handoff & QoreX mobile checkout flows for November.",
      lineItems: ["Design System Sprint: 1,000 fUSD", "Mobile Checkout Prototypes: 500 fUSD"],
      taxQuarter: "2026-Q4",
      allowedRoles: ["sender", "recipient", "auditor"],
    }),
    commitmentHash: `0x${crypto.randomBytes(32).toString("hex")}`,
  });

  // 2. Overdue One-Time Freelance Invoice from Bob -> Alice
  await db.insert(invoices).values({
    invoiceNumber: "INV-2026-098",
    creatorUserId: bob.id,
    recipientUserId: alice.id,
    recipientEmail: alice.email,
    recipientEvm: alice.evmAddress,
    title: "Smart Contract Landing Page Audit",
    category: "FREELANCE",
    billingMode: "ONE_TIME",
    tokenSymbol: "fUSD",
    amountDisplay: "450",
    dueDate: twoDaysAgo,
    status: "OVERDUE",
    requireEscrow: false,
    taxQuarter: "2026-Q4",
    auditorUserId: carol.id,
    encryptedEnvelope: makeSealedDemoEnvelope({
      title: "Smart Contract Landing Page Audit",
      memo: "Accessibility review + conversion copywriting for launch page.",
      lineItems: ["UX Audit & Copy: 450 fUSD"],
      taxQuarter: "2026-Q4",
      allowedRoles: ["sender", "recipient", "auditor"],
    }),
    commitmentHash: `0x${crypto.randomBytes(32).toString("hex")}`,
  });

  // 3. Everyday Rent Split (Paid!) from Alice -> Bob
  await db.insert(invoices).values({
    invoiceNumber: "BILL-2026-044",
    creatorUserId: alice.id,
    recipientUserId: bob.id,
    recipientEmail: bob.email,
    recipientEvm: bob.evmAddress,
    title: "Co-Working Studio Rent Split (Nov)",
    category: "RENT",
    billingMode: "RECURRING",
    recurrenceInterval: "MONTHLY",
    nextRecurrenceAt: nextMonth,
    tokenSymbol: "fUSD",
    amountDisplay: "320",
    dueDate: twoDaysAgo,
    status: "PAID",
    requireEscrow: false,
    taxQuarter: "2026-Q4",
    auditorUserId: carol.id,
    encryptedEnvelope: makeSealedDemoEnvelope({
      title: "Co-Working Studio Rent Split (Nov)",
      memo: "50% studio desk & fiber internet share. Paid on QoreChain Diana Testnet.",
      lineItems: ["Desk Share: 280 fUSD", "Fiber Internet: 40 fUSD"],
      taxQuarter: "2026-Q4",
      allowedRoles: ["sender", "recipient", "auditor"],
    }),
    commitmentHash: `0x${crypto.randomBytes(32).toString("hex")}`,
    txHash: "0x9d52472628d8a992952fa114a2e67489a5624203c0b0b10e4c2127322e5efbea",
  });

  // 4. Scheduled Payroll Run (Employer: Alice -> Employee: Bob, Auditor: Carol)
  const [run] = await db
    .insert(payrollRuns)
    .values({
      orgId: org.id,
      employerUserId: alice.id,
      title: "November Core Team Payroll",
      payPeriod: "Nov 2026",
      taxQuarter: "2026-Q4",
      tokenSymbol: "fUSD",
      totalAmountDisplay: "2400",
      scheduledFor: in7Days,
      status: "SCHEDULED",
      auditorUserId: carol.id,
    })
    .returning();

  await db.insert(payrollItems).values({
    payrollRunId: run.id,
    memberId: bobMember.id,
    employeeUserId: bob.id,
    employeeName: "Bob Adeyemi",
    employeeEmail: bob.email!,
    employeeEvm: bob.evmAddress,
    amountDisplay: "2400",
    status: "EXPECTED",
    encryptedPayStub: makeSealedDemoEnvelope({
      title: "Nebula Quantum Labs — Nov 2026 Pay Stub",
      memo: "Base Contractor Retainer: 2,200 fUSD + Q4 Performance Bonus: 200 fUSD. Confidential to Bob & Carol CPA.",
      lineItems: ["Base Retainer: 2,200 fUSD", "Bonus: 200 fUSD"],
      taxQuarter: "2026-Q4",
      allowedRoles: ["employer", "employee", "auditor"],
    }),
    commitmentHash: `0x${crypto.randomBytes(32).toString("hex")}`,
  });

  await db.insert(notifications).values([
    {
      userId: alice.id,
      type: "INVOICE_RECEIVED",
      title: "New Recurring Invoice INV-2026-101",
      message: "Bob Adeyemi sent a monthly retainer invoice for 1,500 fUSD.",
      linkPath: "/app/invoices",
    },
    {
      userId: bob.id,
      type: "PAYROLL_SCHEDULED",
      title: "Expected Paycheck: 2,400 fUSD",
      message: "Nebula Quantum Labs scheduled November Core Team Payroll.",
      linkPath: "/app/payroll",
    },
    {
      userId: carol.id,
      type: "AUDITOR_ACCESS",
      title: "2026-Q4 Accountant View Key Active",
      message: "You have read-only quantum decrypt access to 3 invoices & 1 payroll run.",
      linkPath: "/app/accountant",
    },
  ]);

  console.log("[PaySeal Seed] Demo personas (Alice, Bob, Carol), invoices & payroll seeded.");
}

// Allow running directly via `pnpm run db:seed`
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("seed.ts")) {
  ensureDemoSeed()
    .then(async () => {
      await sqlClient.end();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error(err);
      await sqlClient.end();
      process.exit(1);
    });
}
