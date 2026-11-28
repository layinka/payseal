import { Queue, Worker } from "bullmq";
import { and, eq, lte } from "drizzle-orm";
import { env } from "../config.js";
import { db } from "../db/index.js";
import { invoices, notifications, users } from "../db/schema.js";
import { sendTemplatedEmail, type EmailTemplateName } from "../mail/mailer.js";

export interface EmailJobData {
  to: string;
  subject: string;
  template: EmailTemplateName;
  context: Record<string, unknown>;
}

function parseRedisConnection(urlStr: string) {
  const parsed = new URL(urlStr);
  return {
    host: parsed.hostname || "127.0.0.1",
    port: Number(parsed.port || 6379),
    password: parsed.password || undefined,
    maxRetriesPerRequest: null,
  };
}

export const redisConnection = parseRedisConnection(env.redisUrl);

export const emailQueue = new Queue<EmailJobData>("payseal-emails", {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 3000 },
    removeOnComplete: { count: 200 },
    removeOnFail: { count: 200 },
  },
});

export const schedulerQueue = new Queue("payseal-scheduler", {
  connection: redisConnection,
  defaultJobOptions: {
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 100 },
  },
});

export async function enqueueEmail(job: EmailJobData): Promise<string | undefined> {
  const added = await emailQueue.add(job.template, job);
  return added.id;
}

function advanceDate(base: Date, interval: string | null): Date {
  const next = new Date(base.getTime());
  if (interval === "WEEKLY") {
    next.setUTCDate(next.getUTCDate() + 7);
  } else if (interval === "BIWEEKLY") {
    next.setUTCDate(next.getUTCDate() + 14);
  } else {
    next.setUTCMonth(next.getUTCMonth() + 1);
  }
  return next;
}

export function startQueueWorkers() {
  const emailWorker = new Worker<EmailJobData>(
    "payseal-emails",
    async (job) => {
      return sendTemplatedEmail(job.data);
    },
    { connection: redisConnection, concurrency: 5 },
  );

  emailWorker.on("failed", (job, err) => {
    console.error(`[BullMQ] Email job ${job?.id} failed:`, err.message);
  });

  const schedulerWorker = new Worker(
    "payseal-scheduler",
    async (job) => {
      const now = new Date();

      if (job.name === "check-overdue-invoices") {
        const dueList = await db
          .select()
          .from(invoices)
          .where(and(eq(invoices.status, "SENT"), lte(invoices.dueDate, now)));

        let reminded = 0;
        for (const inv of dueList) {
          await db
            .update(invoices)
            .set({ status: "OVERDUE", lastReminderAt: now })
            .where(eq(invoices.id, inv.id));

          const [creator] = await db
            .select()
            .from(users)
            .where(eq(users.id, inv.creatorUserId))
            .limit(1);

          if (inv.recipientEmail) {
            await enqueueEmail({
              to: inv.recipientEmail,
              subject: `Overdue Reminder: Invoice ${inv.invoiceNumber} (${inv.amountDisplay} ${inv.tokenSymbol})`,
              template: "invoice-reminder",
              context: {
                invoiceId: inv.id,
                invoiceNumber: inv.invoiceNumber,
                title: inv.title,
                senderName: creator?.displayName || "PaySeal User",
                amountDisplay: inv.amountDisplay,
                tokenSymbol: inv.tokenSymbol,
                dueDate: inv.dueDate.toISOString().slice(0, 10),
              },
            });
          }

          if (inv.recipientUserId) {
            await db.insert(notifications).values({
              userId: inv.recipientUserId,
              type: "INVOICE_OVERDUE",
              title: `Invoice ${inv.invoiceNumber} is Overdue`,
              message: `${inv.title} (${inv.amountDisplay} ${inv.tokenSymbol}) is past due.`,
              linkPath: "/app/invoices",
            });
          }
          reminded += 1;
        }
        return { checkedAt: now.toISOString(), overdueMarkedAndReminded: reminded };
      }

      if (job.name === "generate-recurring-invoices") {
        const recurringDue = await db
          .select()
          .from(invoices)
          .where(
            and(
              eq(invoices.billingMode, "RECURRING"),
              lte(invoices.nextRecurrenceAt, now),
            ),
          );

        let spawned = 0;
        for (const parent of recurringDue) {
          const nextDue = advanceDate(now, parent.recurrenceInterval);
          const cycleNumber = `${parent.invoiceNumber}-R${Math.floor(now.getTime() / 1000) % 1000}`;

          const [created] = await db
            .insert(invoices)
            .values({
              invoiceNumber: cycleNumber,
              creatorUserId: parent.creatorUserId,
              recipientUserId: parent.recipientUserId,
              recipientEmail: parent.recipientEmail,
              recipientEvm: parent.recipientEvm,
              title: `${parent.title} (Recurring Cycle)`,
              category: parent.category,
              billingMode: "ONE_TIME",
              parentInvoiceId: parent.id,
              tokenSymbol: parent.tokenSymbol,
              amountDisplay: parent.amountDisplay,
              dueDate: nextDue,
              status: "SENT",
              requireEscrow: parent.requireEscrow,
              taxQuarter: parent.taxQuarter,
              auditorUserId: parent.auditorUserId,
              encryptedEnvelope: parent.encryptedEnvelope,
              commitmentHash: parent.commitmentHash,
            })
            .returning();

          await db
            .update(invoices)
            .set({ nextRecurrenceAt: nextDue })
            .where(eq(invoices.id, parent.id));

          if (parent.recipientEmail && created) {
            const [creator] = await db
              .select()
              .from(users)
              .where(eq(users.id, parent.creatorUserId))
              .limit(1);

            await enqueueEmail({
              to: parent.recipientEmail,
              subject: `Recurring Invoice ${created.invoiceNumber} — ${created.amountDisplay} ${created.tokenSymbol}`,
              template: "invoice-sent",
              context: {
                invoiceId: created.id,
                invoiceNumber: created.invoiceNumber,
                title: created.title,
                senderName: creator?.displayName || "PaySeal Freelancer",
                amountDisplay: created.amountDisplay,
                tokenSymbol: created.tokenSymbol,
                dueDate: nextDue.toISOString().slice(0, 10),
                isRecurring: true,
                recurrenceInterval: parent.recurrenceInterval || "MONTHLY",
              },
            });
          }
          spawned += 1;
        }
        return { checkedAt: now.toISOString(), recurringSpawned: spawned };
      }

      return { skipped: true };
    },
    { connection: redisConnection, concurrency: 2 },
  );

  // Register repeatable background jobs (every 15 minutes for overdue & hourly for recurring)
  void schedulerQueue.upsertJobScheduler(
    "payseal-overdue-cron",
    { every: 15 * 60 * 1000 },
    { name: "check-overdue-invoices", data: {} },
  );
  void schedulerQueue.upsertJobScheduler(
    "payseal-recurring-cron",
    { every: 60 * 60 * 1000 },
    { name: "generate-recurring-invoices", data: {} },
  );

  return { emailWorker, schedulerWorker };
}
