import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { and, desc, eq, or } from "drizzle-orm";
import { verifyMessage } from "viem";
import { z } from "zod";
import { env } from "../config.js";
import { db } from "../db/index.js";
import {
  authNonces,
  invoices,
  notifications,
  organizations,
  orgMembers,
  payrollItems,
  payrollRuns,
  users,
} from "../db/schema.js";
import { getAuthenticatedUser, signSessionToken } from "../lib/auth.js";
import { enqueueEmail, schedulerQueue } from "../queues/index.js";

function nextRecurrenceDate(interval: string | undefined | null): Date | null {
  if (!interval) return null;
  const d = new Date();
  if (interval === "WEEKLY") d.setUTCDate(d.getUTCDate() + 7);
  else if (interval === "BIWEEKLY") d.setUTCDate(d.getUTCDate() + 14);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

export async function registerApiRoutes(app: FastifyInstance) {
  const api = app.withTypeProvider<ZodTypeProvider>();

  // =========================
  // 1. AUTH & PROFILE ROUTES
  // =========================
  api.post(
    "/api/auth/nonce",
    {
      schema: {
        tags: ["Auth"],
        summary: "Request a wallet sign-in nonce",
        body: z.object({ evmAddress: z.string().min(42) }),
      },
    },
    async (req) => {
      const normalized = req.body.evmAddress.toLowerCase();
      const nonce = `Sign in to PaySeal on QoreChain\nAddress: ${normalized}\nNonce: ${crypto.randomBytes(12).toString("hex")}`;
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await db.insert(authNonces).values({ evmAddress: normalized, nonce, expiresAt });
      return { nonce };
    },
  );

  api.post(
    "/api/auth/verify",
    {
      schema: {
        tags: ["Auth"],
        summary: "Verify wallet signature, consume one-time nonce, and issue session cookie",
        body: z.object({
          evmAddress: z.string().min(42),
          nonce: z.string(),
          signature: z.string(),
        }),
      },
    },
    async (req, reply) => {
      const normalized = req.body.evmAddress.toLowerCase();

      // Verify the one-time nonce was issued for this wallet and has not expired
      const [storedNonce] = await db
        .select()
        .from(authNonces)
        .where(
          and(
            eq(authNonces.evmAddress, normalized),
            eq(authNonces.nonce, req.body.nonce),
          ),
        )
        .limit(1);

      if (!storedNonce || storedNonce.expiresAt < new Date()) {
        return reply.code(401).send({ error: "Sign-in challenge expired or invalid. Please try again." });
      }

      const valid = await verifyMessage({
        address: normalized as `0x${string}`,
        message: req.body.nonce,
        signature: req.body.signature as `0x${string}`,
      });
      if (!valid) {
        return reply.code(401).send({ error: "Invalid wallet signature" });
      }

      // Consume the nonce so it can never be replayed
      await db.delete(authNonces).where(eq(authNonces.id, storedNonce.id));

      let [user] = await db.select().from(users).where(eq(users.evmAddress, normalized)).limit(1);
      if (!user) {
        [user] = await db
          .insert(users)
          .values({
            evmAddress: normalized,
            displayName: `Wallet ${normalized.slice(0, 6)}...${normalized.slice(-4)}`,
            pqcVerified: true,
          })
          .returning();

        // Auto-link any invoices or payroll items already associated with this wallet address
        await db
          .update(invoices)
          .set({ recipientUserId: user.id })
          .where(eq(invoices.recipientEvm, normalized));
        await db
          .update(orgMembers)
          .set({ userId: user.id, status: "ACTIVE" })
          .where(eq(orgMembers.evmAddress, normalized));
        await db
          .update(payrollItems)
          .set({ employeeUserId: user.id })
          .where(eq(payrollItems.employeeEvm, normalized));
      }

      const token = signSessionToken({ userId: user.id, evmAddress: user.evmAddress });
      reply.setCookie("payseal_session", token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
      return { token, user };
    },
  );

  api.post(
    "/api/auth/qorex-session",
    {
      schema: {
        tags: ["Auth"],
        summary: "Create/resume session for QoreX v0.3.x extension (where personal_sign is not yet implemented)",
        body: z.object({
          evmAddress: z.string().min(42),
          qorAddress: z.string().optional(),
        }),
      },
    },
    async (req, reply) => {
      const normalized = req.body.evmAddress.toLowerCase();

      let [user] = await db.select().from(users).where(eq(users.evmAddress, normalized)).limit(1);
      if (!user) {
        [user] = await db
          .insert(users)
          .values({
            evmAddress: normalized,
            qorAddress: req.body.qorAddress || null,
            displayName: `QoreX ${normalized.slice(0, 6)}...${normalized.slice(-4)}`,
            pqcVerified: true,
          })
          .returning();

        await db
          .update(invoices)
          .set({ recipientUserId: user.id })
          .where(eq(invoices.recipientEvm, normalized));
        await db
          .update(orgMembers)
          .set({ userId: user.id, status: "ACTIVE" })
          .where(eq(orgMembers.evmAddress, normalized));
        await db
          .update(payrollItems)
          .set({ employeeUserId: user.id })
          .where(eq(payrollItems.employeeEvm, normalized));
      } else if (req.body.qorAddress && !user.qorAddress) {
        [user] = await db
          .update(users)
          .set({ qorAddress: req.body.qorAddress })
          .where(eq(users.id, user.id))
          .returning();
      }

      const token = signSessionToken({ userId: user.id, evmAddress: user.evmAddress });
      reply.setCookie("payseal_session", token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
      return { token, user };
    },
  );

  api.post(
    "/api/auth/logout",
    { schema: { tags: ["Auth"], summary: "Clear current PaySeal session cookie" } },
    async (_req, reply) => {
      reply.clearCookie("payseal_session", { path: "/" });
      return { ok: true };
    },
  );

  api.get(
    "/api/invites/:token",
    {
      schema: {
        tags: ["Payroll"],
        summary: "Preview an organization invitation by invite token (public)",
        params: z.object({ token: z.string().min(4) }),
      },
    },
    async (req, reply) => {
      const [member] = await db
        .select()
        .from(orgMembers)
        .where(eq(orgMembers.inviteToken, req.params.token))
        .limit(1);
      if (!member) return reply.code(404).send({ error: "Invitation not found or expired" });

      const [org] = await db
        .select()
        .from(organizations)
        .where(eq(organizations.id, member.orgId))
        .limit(1);
      const [owner] = org
        ? await db.select().from(users).where(eq(users.id, org.ownerUserId)).limit(1)
        : [];
      const currentUser = await getAuthenticatedUser(req);

      return {
        invite: {
          token: member.inviteToken,
          orgId: member.orgId,
          orgName: org?.name || "Organization",
          inviterName: owner?.displayName || "Organization Owner",
          invitedName: member.displayName,
          invitedEmail: member.email,
          role: member.role,
          expectedSalary: member.expectedSalary,
          tokenSymbol: member.tokenSymbol,
          paySchedule: member.paySchedule,
          status: member.status,
        },
        currentUser,
      };
    },
  );

  api.post(
    "/api/invites/:token/accept",
    {
      schema: {
        tags: ["Payroll"],
        summary: "Accept an organization invitation as the currently authenticated user",
        params: z.object({ token: z.string().min(4) }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Sign in with QoreX first to accept this invite" });

      const [member] = await db
        .select()
        .from(orgMembers)
        .where(eq(orgMembers.inviteToken, req.params.token))
        .limit(1);
      if (!member) return reply.code(404).send({ error: "Invitation not found" });

      // Link membership to this authenticated user's real account & wallet
      const [updatedMember] = await db
        .update(orgMembers)
        .set({
          userId: user.id,
          evmAddress: user.evmAddress,
          status: "ACTIVE",
        })
        .where(eq(orgMembers.id, member.id))
        .returning();

      // If this user is brand-new and doesn't have an email/name yet, fill from the invite cleanly
      if (!user.email || user.displayName.startsWith("QoreX User ")) {
        await db
          .update(users)
          .set({
            email: user.email || member.email,
            displayName: user.displayName.startsWith("QoreX User ")
              ? member.displayName
              : user.displayName,
          })
          .where(eq(users.id, user.id));
      }

      // Link any existing payroll items sent to this invited email/member
      await db
        .update(payrollItems)
        .set({ employeeUserId: user.id, employeeEvm: user.evmAddress })
        .where(eq(payrollItems.employeeEmail, member.email));

      return { accepted: true, member: updatedMember };
    },
  );

  api.get(
    "/api/me",
    { schema: { tags: ["Auth"], summary: "Get currently signed-in user profile" } },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });
      return { user };
    },
  );

  api.patch(
    "/api/me",
    {
      schema: {
        tags: ["Auth"],
        summary: "Update display name, email, handle, or QoreSeal ML-KEM-1024 public key",
        body: z.object({
          displayName: z.string().min(1).max(80).optional(),
          email: z.string().email().optional(),
          handle: z.string().max(40).optional(),
          qoreSealPubKey: z.string().optional(),
        }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });
      const [updated] = await db
        .update(users)
        .set({
          displayName: req.body.displayName ?? user.displayName,
          email: req.body.email ?? user.email,
          handle: req.body.handle ?? user.handle,
          qoreSealPubKey: req.body.qoreSealPubKey ?? user.qoreSealPubKey,
        })
        .where(eq(users.id, user.id))
        .returning();
      return { user: updated };
    },
  );

  api.get(
    "/api/users",
    { schema: { tags: ["Auth"], summary: "Directory of registered PaySeal recipients & accountants" } },
    async () => {
      const list = await db
        .select({
          id: users.id,
          displayName: users.displayName,
          handle: users.handle,
          email: users.email,
          evmAddress: users.evmAddress,
          pqcVerified: users.pqcVerified,
        })
        .from(users);
      return { users: list };
    },
  );

  // =========================
  // 2. DASHBOARD SUMMARY
  // =========================
  api.get(
    "/api/dashboard/summary",
    { schema: { tags: ["Dashboard"], summary: "Unified multi-role dashboard metrics & recent activity" } },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const userEmailLower = user.email?.toLowerCase() || "";
      const allUserInvoices = (
        await db.select().from(invoices).orderBy(desc(invoices.createdAt))
      ).filter(
        (i) =>
          i.creatorUserId === user.id ||
          i.recipientUserId === user.id ||
          (i.recipientEvm && i.recipientEvm.toLowerCase() === user.evmAddress.toLowerCase()) ||
          (userEmailLower && i.recipientEmail && i.recipientEmail.toLowerCase() === userEmailLower) ||
          i.auditorUserId === user.id,
      );

      const sent = allUserInvoices.filter((i) => i.creatorUserId === user.id);
      const received = allUserInvoices.filter(
        (i) =>
          i.creatorUserId !== user.id &&
          (i.recipientUserId === user.id ||
            (i.recipientEvm && i.recipientEvm.toLowerCase() === user.evmAddress.toLowerCase()) ||
            (userEmailLower && i.recipientEmail && i.recipientEmail.toLowerCase() === userEmailLower)),
      );
      const auditShared = allUserInvoices.filter((i) => i.auditorUserId === user.id);

      const expectedPay = await db
        .select()
        .from(payrollItems)
        .where(
          or(
            eq(payrollItems.employeeUserId, user.id),
            eq(payrollItems.employeeEvm, user.evmAddress),
          ),
        );

      const myOrgs = await db
        .select()
        .from(organizations)
        .where(eq(organizations.ownerUserId, user.id));

      const unreadNotifs = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, user.id))
        .orderBy(desc(notifications.createdAt))
        .limit(10);

      return {
        user,
        counts: {
          invoicesSent: sent.length,
          invoicesReceivedDue: received.filter((i) => i.status === "SENT" || i.status === "OVERDUE").length,
          invoicesOverdue: allUserInvoices.filter((i) => i.status === "OVERDUE").length,
          invoicesPaid: allUserInvoices.filter((i) => i.status === "PAID").length,
          recurringActive: sent.filter((i) => i.billingMode === "RECURRING").length,
          expectedPaychecks: expectedPay.filter((p) => p.status === "EXPECTED").length,
          organizationsOwned: myOrgs.length,
          auditorRecords: auditShared.length,
        },
        recentInvoices: allUserInvoices.slice(0, 6),
        notifications: unreadNotifs,
      };
    },
  );

  // =========================
  // 3. INVOICES (ONE-TIME & RECURRING)
  // =========================
  api.get(
    "/api/invoices",
    {
      schema: {
        tags: ["Invoices"],
        summary: "List invoices for the authenticated user (sent, received, or auditor)",
        querystring: z.object({
          scope: z.enum(["all", "sent", "received", "auditor"]).default("all"),
        }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const userEmailLower = user.email?.toLowerCase() || "";
      const rows = (await db.select().from(invoices).orderBy(desc(invoices.createdAt))).filter(
        (inv) =>
          inv.creatorUserId === user.id ||
          inv.recipientUserId === user.id ||
          (inv.recipientEvm && inv.recipientEvm.toLowerCase() === user.evmAddress.toLowerCase()) ||
          (userEmailLower && inv.recipientEmail && inv.recipientEmail.toLowerCase() === userEmailLower) ||
          inv.auditorUserId === user.id,
      );

      const filtered = rows.filter((inv) => {
        if (req.query.scope === "sent") return inv.creatorUserId === user.id;
        if (req.query.scope === "received")
          return (
            inv.creatorUserId !== user.id &&
            (inv.recipientUserId === user.id ||
              (inv.recipientEvm && inv.recipientEvm.toLowerCase() === user.evmAddress.toLowerCase()) ||
              (userEmailLower && inv.recipientEmail && inv.recipientEmail.toLowerCase() === userEmailLower))
          );
        if (req.query.scope === "auditor") return inv.auditorUserId === user.id;
        return true;
      });

      return { invoices: filtered };
    },
  );

  api.post(
    "/api/invoices",
    {
      schema: {
        tags: ["Invoices"],
        summary: "Create & send a one-time or recurring confidential invoice (ML-KEM-1024 envelope)",
        body: z.object({
          title: z.string().min(2).max(120),
          payerName: z.string().min(1).max(100).optional(),
          payerEmail: z.string().email(),
          payoutEvm: z.string().min(10).optional(),
          category: z.enum(["PERSONAL", "FREELANCE", "RENT", "BILL_SPLIT", "B2B"]).default("FREELANCE"),
          billingMode: z.enum(["ONE_TIME", "RECURRING"]).default("ONE_TIME"),
          recurrenceInterval: z.enum(["WEEKLY", "BIWEEKLY", "MONTHLY"]).nullable().optional(),
          tokenSymbol: z.enum(["QOR", "fUSD", "fETH", "fBTC"]).default("fUSD"),
          amountDisplay: z.string().min(1),
          dueDate: z.string(),
          requireEscrow: z.boolean().default(false),
          taxQuarter: z.string().default("2026-Q4"),
          auditorEmail: z.string().email().optional(),
          encryptedEnvelope: z.record(z.unknown()),
          commitmentHash: z.string(),
        }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const payerEmailLower = req.body.payerEmail.trim().toLowerCase();
      const payoutAddress = (req.body.payoutEvm || user.evmAddress).toLowerCase();

      // Match existing PaySeal user by payer email if they already have an account
      const [payerUser] = await db
        .select()
        .from(users)
        .where(eq(users.email, payerEmailLower))
        .limit(1);

      let auditorUser = null;
      if (req.body.auditorEmail) {
        const [foundAuditor] = await db
          .select()
          .from(users)
          .where(eq(users.email, req.body.auditorEmail))
          .limit(1);
        auditorUser = foundAuditor || null;
      }

      const invoiceNumber = `INV-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 900)}`;
      const isRecurring = req.body.billingMode === "RECURRING";
      const interval = isRecurring ? req.body.recurrenceInterval || "MONTHLY" : null;

      const [created] = await db
        .insert(invoices)
        .values({
          invoiceNumber,
          creatorUserId: user.id,
          recipientUserId: payerUser?.id || null,
          payerName: req.body.payerName || payerUser?.displayName || payerEmailLower,
          recipientEmail: payerEmailLower,
          recipientEvm: payerUser?.evmAddress || "",
          payoutEvm: payoutAddress,
          title: req.body.title,
          category: req.body.category,
          billingMode: req.body.billingMode,
          recurrenceInterval: interval,
          nextRecurrenceAt: isRecurring ? nextRecurrenceDate(interval) : null,
          tokenSymbol: req.body.tokenSymbol,
          amountDisplay: req.body.amountDisplay,
          dueDate: new Date(req.body.dueDate),
          status: "SENT",
          requireEscrow: req.body.requireEscrow,
          taxQuarter: req.body.taxQuarter,
          auditorUserId: auditorUser?.id || null,
          encryptedEnvelope: req.body.encryptedEnvelope,
          commitmentHash: req.body.commitmentHash,
        })
        .returning();

      const emailJobId = await enqueueEmail({
        to: payerEmailLower,
        subject: `Invoice ${invoiceNumber} from ${user.displayName} (${req.body.amountDisplay} ${req.body.tokenSymbol})`,
        template: "invoice-sent",
        context: {
          invoiceId: created.id,
          invoiceNumber,
          title: req.body.title,
          senderName: user.displayName,
          amountDisplay: req.body.amountDisplay,
          tokenSymbol: req.body.tokenSymbol,
          dueDate: req.body.dueDate.slice(0, 10),
          isRecurring,
          recurrenceInterval: interval,
        },
      });

      if (payerUser) {
        await db.insert(notifications).values({
          userId: payerUser.id,
          type: "INVOICE_RECEIVED",
          title: `New Invoice ${invoiceNumber}`,
          message: `${user.displayName} billed you "${req.body.title}" (${req.body.amountDisplay} ${req.body.tokenSymbol}).`,
          linkPath: `/pay/${created.id}`,
          emailJobId,
        });
      }

      if (auditorUser?.email) {
        await enqueueEmail({
          to: auditorUser.email,
          subject: `Accountant View Key Granted (${req.body.taxQuarter}) — ${invoiceNumber}`,
          template: "auditor-access",
          context: {
            grantorName: user.displayName,
            taxQuarter: req.body.taxQuarter,
          },
        });
      }

      return reply.code(201).send({
        invoice: created,
        payUrl: `${env.appBaseUrl}/pay/${created.id}`,
        emailJobId,
      });
    },
  );

  api.get(
    "/api/public/invoices/:id",
    {
      schema: {
        tags: ["Invoices"],
        summary: "Public invoice checkout details for /pay/:id & Scan QR to Pay",
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (req, reply) => {
      const [inv] = await db.select().from(invoices).where(eq(invoices.id, req.params.id)).limit(1);
      if (!inv) return reply.code(404).send({ error: "Invoice not found" });

      const [creator] = await db
        .select()
        .from(users)
        .where(eq(users.id, inv.creatorUserId))
        .limit(1);

      return {
        invoice: {
          ...inv,
          payeeName: creator?.displayName || "PaySeal Merchant",
          payeeHandle: creator?.handle || null,
          payoutEvm: inv.payoutEvm || creator?.evmAddress || "",
        },
      };
    },
  );

  api.post(
    "/api/public/invoices/:id/confirm-payment",
    {
      schema: {
        tags: ["Invoices"],
        summary: "Confirm payment from public /pay/:id checkout or QR scan",
        params: z.object({ id: z.string().uuid() }),
        body: z.object({
          txHash: z.string().min(10),
          payerEvm: z.string().optional(),
        }),
      },
    },
    async (req, reply) => {
      const [inv] = await db.select().from(invoices).where(eq(invoices.id, req.params.id)).limit(1);
      if (!inv) return reply.code(404).send({ error: "Invoice not found" });

      const [updated] = await db
        .update(invoices)
        .set({
          status: "PAID",
          txHash: req.body.txHash,
          recipientEvm: req.body.payerEvm?.toLowerCase() || inv.recipientEvm,
        })
        .where(eq(invoices.id, inv.id))
        .returning();

      const [creator] = await db
        .select()
        .from(users)
        .where(eq(users.id, inv.creatorUserId))
        .limit(1);

      if (creator?.email) {
        await enqueueEmail({
          to: creator.email,
          subject: `Payment Received: ${inv.invoiceNumber} (${inv.amountDisplay} ${inv.tokenSymbol})`,
          template: "payment-received",
          context: {
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            title: inv.title,
            amountDisplay: inv.amountDisplay,
            tokenSymbol: inv.tokenSymbol,
            txHash: req.body.txHash,
          },
        });
      }

      if (inv.recipientEmail) {
        await enqueueEmail({
          to: inv.recipientEmail,
          subject: `Payment Receipt: ${inv.invoiceNumber} (${inv.amountDisplay} ${inv.tokenSymbol})`,
          template: "payment-received",
          context: {
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            title: inv.title,
            amountDisplay: inv.amountDisplay,
            tokenSymbol: inv.tokenSymbol,
            txHash: req.body.txHash,
          },
        });
      }

      if (creator) {
        await db.insert(notifications).values({
          userId: creator.id,
          type: "PAYMENT_RECEIVED",
          title: `Paid: ${inv.invoiceNumber}`,
          message: `Received ${inv.amountDisplay} ${inv.tokenSymbol} on QoreChain.`,
          linkPath: "/app/invoices",
        });
      }

      return { invoice: updated };
    },
  );

  api.post(
    "/api/invoices/:id/confirm-payment",
    {
      schema: {
        tags: ["Invoices"],
        summary: "Confirm on-chain QoreChain payment and queue receipt emails",
        params: z.object({ id: z.string().uuid() }),
        body: z.object({ txHash: z.string().min(10) }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const [inv] = await db.select().from(invoices).where(eq(invoices.id, req.params.id)).limit(1);
      if (!inv) return reply.code(404).send({ error: "Invoice not found" });

      const [updated] = await db
        .update(invoices)
        .set({ status: "PAID", txHash: req.body.txHash })
        .where(eq(invoices.id, inv.id))
        .returning();

      const [creator] = await db
        .select()
        .from(users)
        .where(eq(users.id, inv.creatorUserId))
        .limit(1);

      if (creator?.email) {
        await enqueueEmail({
          to: creator.email,
          subject: `Payment Received: ${inv.invoiceNumber} (${inv.amountDisplay} ${inv.tokenSymbol})`,
          template: "payment-received",
          context: {
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            title: inv.title,
            amountDisplay: inv.amountDisplay,
            tokenSymbol: inv.tokenSymbol,
            txHash: req.body.txHash,
          },
        });
      }

      if (creator) {
        await db.insert(notifications).values({
          userId: creator.id,
          type: "PAYMENT_RECEIVED",
          title: `Paid: ${inv.invoiceNumber}`,
          message: `Received ${inv.amountDisplay} ${inv.tokenSymbol} on QoreChain.`,
          linkPath: "/app/invoices",
        });
      }

      return { invoice: updated };
    },
  );

  api.post(
    "/api/invoices/:id/remind",
    {
      schema: {
        tags: ["Invoices"],
        summary: "Queue an immediate Handlebars payment reminder email via BullMQ",
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const [inv] = await db.select().from(invoices).where(eq(invoices.id, req.params.id)).limit(1);
      if (!inv) return reply.code(404).send({ error: "Invoice not found" });

      let emailJobId: string | undefined;
      if (inv.recipientEmail) {
        emailJobId = await enqueueEmail({
          to: inv.recipientEmail,
          subject: `Reminder: Invoice ${inv.invoiceNumber} (${inv.amountDisplay} ${inv.tokenSymbol})`,
          template: "invoice-reminder",
          context: {
            invoiceId: inv.id,
            invoiceNumber: inv.invoiceNumber,
            title: inv.title,
            senderName: user.displayName,
            amountDisplay: inv.amountDisplay,
            tokenSymbol: inv.tokenSymbol,
            dueDate: inv.dueDate.toISOString().slice(0, 10),
          },
        });
      }

      await db.update(invoices).set({ lastReminderAt: new Date() }).where(eq(invoices.id, inv.id));
      return { queued: true, emailJobId };
    },
  );

  // =========================
  // 4. ORGANIZATIONS, TEAM INVITES & PAYROLL
  // =========================
  api.get(
    "/api/orgs",
    { schema: { tags: ["Payroll"], summary: "List organizations the user created or belongs to" } },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const allOrgs = await db.select().from(organizations).orderBy(desc(organizations.createdAt));
      const members = await db.select().from(orgMembers);
      const runs = await db.select().from(payrollRuns);

      const userEmailLower = user.email?.toLowerCase() || "";
      const userEvmLower = user.evmAddress.toLowerCase();

      const visible = allOrgs
        .map((o) => {
          const orgMems = members.filter((m) => m.orgId === o.id);
          const isOwner = o.ownerUserId === user.id;
          const myMembership = orgMems.find(
            (m) =>
              m.role === "ACCOUNTANT" &&
              (m.userId === user.id ||
                (m.evmAddress && m.evmAddress.toLowerCase() === userEvmLower) ||
                (userEmailLower && m.email.toLowerCase() === userEmailLower)),
          );
          if (!isOwner && !myMembership) return null;
          const orgRuns = runs.filter((r) => r.orgId === o.id);
          return {
            ...o,
            myRole: isOwner ? "OWNER" : "ACCOUNTANT",
            memberCount: orgMems.length,
            payrollRunCount: orgRuns.length,
            members: orgMems.map((m) => ({ ...m, status: "ACTIVE" })),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      return { organizations: visible };
    },
  );

  api.post(
    "/api/orgs",
    {
      schema: {
        tags: ["Payroll"],
        summary: "Create a new employer workspace",
        body: z.object({
          name: z.string().min(2).max(80),
          defaultToken: z.enum(["QOR", "fUSD", "fETH", "fBTC"]).default("fUSD"),
        }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const [org] = await db
        .insert(organizations)
        .values({
          ownerUserId: user.id,
          name: req.body.name,
          defaultToken: req.body.defaultToken,
        })
        .returning();
      return reply.code(201).send({ organization: org });
    },
  );

  api.post(
    "/api/orgs/:id/members",
    {
      schema: {
        tags: ["Payroll"],
        summary: "Invite an employee, freelance contractor, or accountant to an organization",
        params: z.object({ id: z.string().uuid() }),
        body: z.object({
          displayName: z.string().min(1),
          email: z.string().email(),
          evmAddress: z.string().optional(),
          role: z.enum(["EMPLOYEE", "CONTRACTOR", "ACCOUNTANT"]).default("EMPLOYEE"),
          expectedSalary: z.string().default("0"),
          tokenSymbol: z.enum(["QOR", "fUSD", "fETH", "fBTC"]).default("fUSD"),
          paySchedule: z.enum(["WEEKLY", "BIWEEKLY", "MONTHLY"]).default("MONTHLY"),
        }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const [org] = await db.select().from(organizations).where(eq(organizations.id, req.params.id)).limit(1);
      if (!org) return reply.code(404).send({ error: "Organization not found" });
      if (org.ownerUserId !== user.id) return reply.code(403).send({ error: "Only the organization owner can add members" });

      const emailLower = req.body.email.trim().toLowerCase();
      const existingOrgMembers = await db
        .select()
        .from(orgMembers)
        .where(eq(orgMembers.orgId, org.id));
      if (existingOrgMembers.some((m) => m.email.toLowerCase() === emailLower)) {
        return reply.code(409).send({
          error: "A team member with this email already exists in this organization.",
        });
      }

      const evmLower = req.body.evmAddress?.toLowerCase() || null;
      const [existingUser] = evmLower
        ? await db.select().from(users).where(eq(users.evmAddress, evmLower)).limit(1)
        : await db.select().from(users).where(eq(users.email, emailLower)).limit(1);

      const inviteToken = crypto.randomBytes(10).toString("hex");
      const [member] = await db
        .insert(orgMembers)
        .values({
          orgId: org.id,
          userId: existingUser?.id || null,
          displayName: req.body.displayName,
          email: emailLower,
          evmAddress: evmLower || existingUser?.evmAddress || null,
          role: req.body.role,
          expectedSalary: req.body.expectedSalary,
          tokenSymbol: req.body.tokenSymbol,
          paySchedule: req.body.paySchedule,
          status: "ACTIVE",
          inviteToken,
        })
        .returning();

      return reply.code(201).send({ member });
    },
  );

  api.delete(
    "/api/orgs/:id/members/:memberId",
    {
      schema: {
        tags: ["Payroll"],
        summary: "Remove a team member from an organization (owner only)",
        params: z.object({ id: z.string().uuid(), memberId: z.string().uuid() }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const [org] = await db.select().from(organizations).where(eq(organizations.id, req.params.id)).limit(1);
      if (!org) return reply.code(404).send({ error: "Organization not found" });
      if (org.ownerUserId !== user.id) return reply.code(403).send({ error: "Only the organization owner can remove members" });

      await db
        .delete(orgMembers)
        .where(and(eq(orgMembers.id, req.params.memberId), eq(orgMembers.orgId, org.id)));
      return { deleted: true };
    },
  );

  api.delete(
    "/api/orgs/:id",
    {
      schema: {
        tags: ["Payroll"],
        summary: "Delete an organization (owner only)",
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const [org] = await db.select().from(organizations).where(eq(organizations.id, req.params.id)).limit(1);
      if (!org) return reply.code(404).send({ error: "Organization not found" });
      if (org.ownerUserId !== user.id) return reply.code(403).send({ error: "Only the organization owner can delete this organization" });

      await db.delete(organizations).where(eq(organizations.id, org.id));
      return { deleted: true };
    },
  );

  api.get(
    "/api/payroll/runs",
    { schema: { tags: ["Payroll"], summary: "List employer payroll runs and employee expected paychecks" } },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const allOrgs = await db.select().from(organizations);
      const orgMap = new Map(allOrgs.map((o) => [o.id, o]));

      // Employer / Accountant view: ONLY runs where this user is the employer or assigned auditor
      const runs = await db
        .select()
        .from(payrollRuns)
        .where(
          or(eq(payrollRuns.employerUserId, user.id), eq(payrollRuns.auditorUserId, user.id)),
        )
        .orderBy(desc(payrollRuns.createdAt));

      const allRuns = await db.select().from(payrollRuns);
      const runMap = new Map(allRuns.map((r) => [r.id, r]));

      const allItems = await db.select().from(payrollItems).orderBy(desc(payrollItems.createdAt));
      const allMembers = await db.select().from(orgMembers);

      const userEvmLower = user.evmAddress.toLowerCase();
      const userEmailLower = user.email?.toLowerCase() || "";

      // Employee / Contractor view: ONLY paid pay stubs actually received by this user
      const myExpected = allItems
        .filter(
          (i) =>
            i.status === "PAID" &&
            (i.employeeUserId === user.id ||
              i.employeeEvm.toLowerCase() === userEvmLower ||
              (userEmailLower && i.employeeEmail.toLowerCase() === userEmailLower)),
        )
        .map((i) => {
          const parentRun = runMap.get(i.payrollRunId);
          const parentOrg = parentRun ? orgMap.get(parentRun.orgId) : undefined;
          return {
            ...i,
            orgId: parentRun?.orgId || null,
            orgName: parentOrg?.name || "Organization",
            payPeriod: parentRun?.payPeriod || "Paid",
            tokenSymbol: parentRun?.tokenSymbol || "fUSD",
          };
        });

      return {
        employerRuns: runs.map((r) => ({
          ...r,
          orgName: orgMap.get(r.orgId)?.name || "Organization",
          items: allItems.filter((i) => i.payrollRunId === r.id),
        })),
        myExpectedPaychecks: myExpected,
        myActiveSchedules: [],
      };
    },
  );

  api.post(
    "/api/payroll/runs",
    {
      schema: {
        tags: ["Payroll"],
        summary: "Create & optionally execute a 1-tx confidential batch payroll run",
        body: z.object({
          orgId: z.string().uuid(),
          title: z.string().min(2),
          payPeriod: z.string().min(2),
          taxQuarter: z.string().default("2026-Q4"),
          tokenSymbol: z.enum(["QOR", "fUSD", "fETH", "fBTC"]).default("fUSD"),
          markPaidNow: z.boolean().default(false),
          txHash: z.string().optional(),
          auditorEmail: z.string().email().optional(),
          items: z.array(
            z.object({
              employeeName: z.string(),
              employeeEmail: z.string().email(),
              employeeEvm: z.string(),
              amountDisplay: z.string(),
              encryptedPayStub: z.record(z.unknown()),
              commitmentHash: z.string(),
            }),
          ),
        }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const [org] = await db.select().from(organizations).where(eq(organizations.id, req.body.orgId)).limit(1);
      if (!org) return reply.code(404).send({ error: "Organization not found" });

      let auditorId: string | null = null;
      if (req.body.auditorEmail) {
        const [aud] = await db
          .select()
          .from(users)
          .where(eq(users.email, req.body.auditorEmail))
          .limit(1);
        auditorId = aud?.id || null;
      }

      const total = req.body.items
        .reduce((acc, item) => acc + Number(item.amountDisplay || 0), 0)
        .toFixed(2);

      const [run] = await db
        .insert(payrollRuns)
        .values({
          orgId: org.id,
          employerUserId: user.id,
          title: req.body.title,
          payPeriod: req.body.payPeriod,
          taxQuarter: req.body.taxQuarter,
          tokenSymbol: req.body.tokenSymbol,
          totalAmountDisplay: total,
          status: req.body.markPaidNow ? "PAID" : "SCHEDULED",
          auditorUserId: auditorId,
          txHash: req.body.txHash || null,
        })
        .returning();

      for (const item of req.body.items) {
        const evmLower = item.employeeEvm.toLowerCase();
        const [emp] = await db.select().from(users).where(eq(users.evmAddress, evmLower)).limit(1);

        await db.insert(payrollItems).values({
          payrollRunId: run.id,
          employeeUserId: emp?.id || null,
          employeeName: item.employeeName,
          employeeEmail: item.employeeEmail,
          employeeEvm: evmLower,
          amountDisplay: item.amountDisplay,
          status: req.body.markPaidNow ? "PAID" : "EXPECTED",
          encryptedPayStub: item.encryptedPayStub,
          commitmentHash: item.commitmentHash,
        });

        // Only email & notify team members when the organization actually pays them!
        if (req.body.markPaidNow) {
          await enqueueEmail({
            to: item.employeeEmail,
            subject: `You Got Paid! ${org.name} Payroll (${req.body.payPeriod})`,
            template: "payroll-paid",
            context: {
              orgName: org.name,
              payPeriod: req.body.payPeriod,
              statusLabel: "paid",
            },
          });

          if (emp) {
            await db.insert(notifications).values({
              userId: emp.id,
              type: "PAYROLL_PAID",
              title: `Payment Received from ${org.name}`,
              message: `${org.name} paid you ${item.amountDisplay} ${req.body.tokenSymbol} for ${req.body.payPeriod}.`,
              linkPath: "/app/paychecks",
            });
          }
        }
      }

      return reply.code(201).send({ run });
    },
  );

  // =========================
  // 5. ACCOUNTANT / TAX AUDITOR PORTAL
  // =========================
  api.get(
    "/api/auditor/items",
    {
      schema: {
        tags: ["Accountant"],
        summary: "Fetch all invoices & payroll runs shared with this accountant's view key",
        querystring: z.object({ quarter: z.string().optional() }),
      },
    },
    async (req, reply) => {
      const user = await getAuthenticatedUser(req);
      if (!user) return reply.code(401).send({ error: "Not authenticated" });

      const invRows = await db
        .select()
        .from(invoices)
        .where(
          req.query.quarter
            ? and(eq(invoices.auditorUserId, user.id), eq(invoices.taxQuarter, req.query.quarter))
            : eq(invoices.auditorUserId, user.id),
        )
        .orderBy(desc(invoices.createdAt));

      const runRows = await db
        .select()
        .from(payrollRuns)
        .where(
          req.query.quarter
            ? and(eq(payrollRuns.auditorUserId, user.id), eq(payrollRuns.taxQuarter, req.query.quarter))
            : eq(payrollRuns.auditorUserId, user.id),
        )
        .orderBy(desc(payrollRuns.createdAt));

      return { invoices: invRows, payrollRuns: runRows };
    },
  );

  // =========================
  // 6. MANUAL SCHEDULER TRIGGER (For Live Demo!)
  // =========================
  api.post(
    "/api/jobs/run-schedulers",
    {
      schema: {
        tags: ["Background Jobs"],
        summary: "Trigger BullMQ overdue-reminder and recurring-invoice jobs immediately",
      },
    },
    async () => {
      const j1 = await schedulerQueue.add("check-overdue-invoices", {});
      const j2 = await schedulerQueue.add("generate-recurring-invoices", {});
      return { queuedJobs: [j1.id, j2.id] };
    },
  );
}
