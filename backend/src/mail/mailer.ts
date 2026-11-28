import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Handlebars from "handlebars";
import nodemailer from "nodemailer";
import { env } from "../config.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = path.resolve(__dirname, "templates");

export type EmailTemplateName =
  | "invoice-sent"
  | "invoice-reminder"
  | "payment-received"
  | "team-invite"
  | "payroll-paid"
  | "auditor-access";

const compiledCache = new Map<string, Handlebars.TemplateDelegate>();

function getCompiledTemplate(name: string): Handlebars.TemplateDelegate {
  const cached = compiledCache.get(name);
  if (cached) return cached;
  const raw = fs.readFileSync(path.join(TEMPLATES_DIR, `${name}.hbs`), "utf8");
  const fn = Handlebars.compile(raw);
  compiledCache.set(name, fn);
  return fn;
}

export function renderEmailHtml(
  templateName: EmailTemplateName,
  context: Record<string, unknown>,
): string {
  const bodyTemplate = getCompiledTemplate(templateName);
  const layoutTemplate = getCompiledTemplate("layout");
  const bodyHtml = bodyTemplate({
    ...context,
    appBaseUrl: env.appBaseUrl,
    year: new Date().getFullYear(),
  });
  return layoutTemplate({
    ...context,
    body: bodyHtml,
    appBaseUrl: env.appBaseUrl,
    year: new Date().getFullYear(),
  });
}

let transporter: nodemailer.Transporter | null = null;

function getTransporter(): nodemailer.Transporter | null {
  if (!env.smtp.pass) return null;
  if (!transporter) {
    // Resend SMTP Mode: smtp.resend.com, port 465 (TLS), user: "resend", pass: RESEND_API_KEY
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return transporter;
}

export async function sendTemplatedEmail(params: {
  to: string;
  subject: string;
  template: EmailTemplateName;
  context: Record<string, unknown>;
}) {
  const html = renderEmailHtml(params.template, params.context);
  const client = getTransporter();

  if (!client) {
    // Safe local preview mode when RESEND_API_KEY is not set yet
    console.log(
      `[PaySeal Mail Preview] To: ${params.to} | Subject: ${params.subject} | Template: ${params.template} (Set RESEND_API_KEY in backend/.env for live Resend SMTP delivery)`,
    );
    return {
      mode: "preview" as const,
      messageId: `preview-${Date.now()}`,
      htmlLength: html.length,
    };
  }

  const info = await client.sendMail({
    from: env.smtp.from,
    to: params.to,
    subject: params.subject,
    html,
  });

  return {
    mode: "resend-smtp" as const,
    messageId: info.messageId,
    htmlLength: html.length,
  };
}
