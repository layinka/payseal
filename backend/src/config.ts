export const env = {
  port: Number(process.env.PORT || 4000),
  host: process.env.HOST || "0.0.0.0",
  appBaseUrl: process.env.APP_BASE_URL || "http://localhost:5173",
  databaseUrl:
    process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/payseal",
  redisUrl: process.env.REDIS_URL || "redis://localhost:6379",
  sessionSecret:
    process.env.SESSION_SECRET || "payseal-dev-secret-change-in-production-32chars",
  allowDemoAuth: (process.env.ALLOW_DEMO_AUTH || "true") === "true",
  smtp: {
    host: process.env.SMTP_HOST || "smtp.resend.com",
    port: Number(process.env.SMTP_PORT || 465),
    // Port 465 uses implicit TLS (secure: true); ports 587 / 2587 use STARTTLS (secure: false)
    secure:
      process.env.SMTP_SECURE !== undefined
        ? process.env.SMTP_SECURE === "true" && Number(process.env.SMTP_PORT || 465) === 465
        : Number(process.env.SMTP_PORT || 465) === 465,
    user: process.env.SMTP_USER || "resend",
    pass: process.env.RESEND_API_KEY || "",
    from: process.env.MAIL_FROM || "PaySeal <notifications@payseal.app>",
  },
};
