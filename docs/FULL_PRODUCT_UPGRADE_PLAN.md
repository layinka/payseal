# PaySeal Full Product Upgrade Plan — From Proof of Concept to Production SaaS

> **Goal:** Upgrade **PaySeal** (`d:\Crypto\QoreChain\payseal`) into a polished, launch-ready post-quantum fintech product with a real marketing Home Page, a full multi-role Dashboard (Personal, Freelancer, Employer, Employee, and Accountant), and a production **Node 24 + TypeScript + Fastify + Drizzle ORM + PostgreSQL + BullMQ + Handlebars + Resend SMTP** backend — while keeping 100% of our existing Hardhat 3 smart contracts and `@qorechain/qoreseal` client-side quantum encryption intact!

---

## 1. Plain-English Overview: Why Adding a Real Backend Makes PaySeal 10x Better

Using browser-only `IndexedDB` works for a single computer, but it breaks down the moment two different people interact:
- If an employer creates a payroll run or a freelancer sends an invoice, the recipient on another laptop wouldn't see it or receive an email alert.
- Overdue invoice reminders couldn't run automatically in the background.

By adding a clean **Zero-Knowledge Notification & Workflow Backend**, PaySeal works like a real fintech app (like Stripe Invoicing + Deel Payroll), **without ever sacrificing privacy**:
- **Zero-Knowledge Rule (Crucial!):** Your browser encrypts every invoice memo, line item, and salary slip with **`@qorechain/qoreseal` (`ML-KEM-1024 + X25519`)** *before* anything leaves your device.
- **What the Backend Stores:** Only the **encrypted quantum ciphertext**, routing metadata (who sent it, who receives it, due date, status like `SENT` / `ESCROWED` / `PAID` / `OVERDUE`, and on-chain `txHash`), and user profiles/notification preferences. Even if someone hacked the database or waited for Q-Day, they would only see unreadable quantum-encrypted blobs!
- **What the Backend Automates:** Instant email alerts when you get an invoice, get paid, or get invited to a team's payroll; automatic background overdue reminders; and clean multi-user dashboards across devices.

---

## 2. Full Architecture & Tech Stack

### A. Smart Contracts (Already Built & Verified — Kept Intact!)
- **Stack:** Solidity `0.8.28`, Hardhat 3, `hardhat-deploy` v2 (`rocketh`), TypeScript, OpenZeppelin v5.
- **Contracts:** `PaySealKeyDirectory.sol` + `PaySealConfidentialPay.sol` (Diana Testnet `9800`).
- **Precompiles:** `pqcVerify` (`0x...0a01`), `pqcKeyStatus` (`0x...0a02`), `PRISM Consensus` (`0x...0C01`).

### B. Backend (`d:\Crypto\QoreChain\payseal\backend`)
- **Runtime & Language:** **Node 24** + **TypeScript** (`tsx` for dev, `tsc` for build).
- **Web Framework:** **Fastify 5** with **`fastify-type-provider-zod`** (strict request/response validation + automatic OpenAPI 3.1 schema generation).
- **Interactive API Docs:** **`@fastify/swagger`** + **`@scalar/fastify-api-reference`** serving a sleek **Scalar UI** at `http://localhost:4000/docs`.
- **Database & ORM:** **PostgreSQL 16** + **Drizzle ORM** (`drizzle-orm` + `postgres` driver + `drizzle-kit` migrations).
- **Background Jobs & Queue UI:** **BullMQ** + **Redis 7** + **`@bull-board/fastify`** serving a live **BullMQ Queue Dashboard** at `http://localhost:4000/admin/queues`.
- **Emails & Templating:** **Handlebars** (`.hbs` templates with a shared branded HTML layout) sent via **Nodemailer in Resend SMTP mode** (`host: smtp.resend.com`, `port: 465`, `user: resend`, `pass: RESEND_API_KEY`) — with an automatic **safe local console/preview fallback** when `RESEND_API_KEY` is not yet configured so local demos never crash!
- **One-Command Local Infrastructure:** `docker-compose.yml` spinning up PostgreSQL 16 + Redis 7 in seconds.

### C. Frontend (`d:\Crypto\QoreChain\payseal\frontend`)
- **Stack:** React 18, TypeScript, Vite, **React Router**, **Wagmi v2**, **Viem**, **RainbowKit**, **QoreX**, **`@qorechain/qoreseal`**, **Lucide Icons**, and custom high-resolution visual assets (`public/images/`).
- **Design Language:** Modern quantum-fintech aesthetic — deep obsidian/navy surfaces, crisp emerald/cyan/violet accents, glassmorphic cards, clear status badges, smooth responsive layout, and zero clutter.

---

## 3. Gaps We Identified & Filled In

1. **Unified Multi-Role Account (No Rigid Role Lock-In):**
   - Every user signs in with their wallet (QoreX / EVM wallet signature via `POST /api/auth/nonce` + `POST /api/auth/verify` → HTTP-only JWT cookie) and sets a display name, optional `@handle`, email address (for notifications), and their `ML-KEM-1024` QoreSeal public key.
   - From **one single account**, any user can simultaneously be:
     - **A Sender / Freelancer / Landlord / Friend** (create invoices, split everyday bills, request rent).
     - **A Recipient / Client** (view incoming invoices due, decrypt details locally, pay in 1 click on-chain).
     - **An Employer** (create a Team, invite employees by email/wallet, schedule & run 1-tx confidential batch payroll, attach quarterly Accountant View Keys).
     - **An Employee** (see invited teams, expected upcoming paychecks, and decrypt personal pay stubs privately).
     - **An Accountant / Tax Auditor** (see only the invoices/payroll runs shared with their View Key, decrypt locally, and export a clean CSV / printable Tax Report).
2. **Inviting People Who Haven't Signed Up Yet (`PENDING_INVITE`):**
   - An employer can invite an employee (or send an invoice to a client) using their email + wallet address even before that person has ever visited PaySeal.
   - BullMQ immediately sends them a branded Handlebars invite email with a direct link. The moment they connect their wallet on PaySeal, their pending invites and incoming invoices automatically appear on their dashboard!
3. **Automated Overdue Reminders (BullMQ Repeatable Job):**
   - A scheduled BullMQ job scans for `SENT` invoices past `dueDate`, marks them `OVERDUE`, and queues a polite Handlebars reminder email (plus a manual **"Send Reminder"** button on every unpaid invoice!).
4. **Demo Persona Switcher (For Smooth 3-Minute Video Recording):**
   - For recording the hackathon demo video cleanly (without constantly switching browser profiles), we include a clean **"Demo Persona Switcher"** option (or multi-account login) alongside real QoreX wallet login, so you can jump seamlessly from **Employer (Alice)** → **Employee/Client (Bob)** → **Accountant (Carol)** and watch the live notifications, dashboard counts, and `ML-KEM-1024` decryption update in real time!
5. **Security & Compliance Guarantees:**
   - No plaintext secrets in PostgreSQL (only `ML-KEM-1024` ciphertext + commitment hashes).
   - Helmet/CORS/rate-limiting on Fastify, strict Zod validation, parameterized Drizzle queries, and XSS-safe plain-text rendering in React.

---

## 4. Database Schema Design (PostgreSQL + Drizzle ORM)

| Table | Purpose (In Plain English) | Key Columns |
| :--- | :--- | :--- |
| `users` | Every PaySeal user (unified across all roles) | `id`, `evmAddress` (unique), `qorAddress`, `displayName`, `handle`, `email`, `qoreSealPubKey` (ML-KEM-1024), `pqcVerified`, `createdAt` |
| `auth_nonces` | Short-lived wallet sign-in challenges | `evmAddress`, `nonce`, `expiresAt` |
| `organizations` | Employer workspaces / teams | `id`, `ownerUserId`, `name`, `defaultToken`, `createdAt` |
| `org_members` | Employees & invited Accountants in a team | `id`, `orgId`, `userId` (nullable until accepted), `email`, `evmAddress`, `role` (`EMPLOYEE` \| `ACCOUNTANT`), `expectedSalary`, `tokenSymbol`, `paySchedule`, `status` (`INVITED` \| `ACTIVE`), `inviteToken` |
| `invoices` | Freelance invoices (one-time & recurring retainers), everyday bills, rent, direct requests | `id`, `invoiceNumber`, `creatorUserId`, `recipientUserId`, `recipientEmail`, `recipientEvm`, `category` (`PERSONAL` \| `FREELANCE` \| `RENT` \| `BILL_SPLIT` \| `B2B`), `billingMode` (`ONE_TIME` \| `RECURRING`), `recurrenceInterval` (`WEEKLY` \| `BIWEEKLY` \| `MONTHLY` \| `null`), `nextRecurrenceAt`, `tokenSymbol`, `amountDisplay`, `dueDate`, `status` (`DRAFT` \| `SENT` \| `ESCROWED` \| `PAID` \| `OVERDUE` \| `CANCELLED`), `requireEscrow`, `taxQuarter`, `auditorUserId`, `encryptedEnvelope` (JSONB ML-KEM-1024 ciphertext), `commitmentHash`, `onChainPaymentId`, `txHash`, `lastReminderAt`, `createdAt` |
| `payroll_runs` | 1-tx batch payroll runs created by an employer | `id`, `orgId`, `employerUserId`, `title`, `payPeriod`, `taxQuarter`, `tokenSymbol`, `totalAmountDisplay`, `status` (`SCHEDULED` \| `PROCESSING` \| `PAID`), `auditorUserId`, `txHash`, `createdAt` |
| `payroll_items` | Individual employee pay stubs inside a payroll run | `id`, `payrollRunId`, `memberId`, `employeeUserId`, `employeeEmail`, `employeeEvm`, `amountDisplay`, `status` (`EXPECTED` \| `PAID`), `encryptedPayStub` (JSONB — readable ONLY by that employee, employer & optional auditor!), `commitmentHash` |
| `notifications` | In-app notification bell + email delivery log | `id`, `userId`, `type`, `title`, `message`, `linkPath`, `readAt`, `emailJobId`, `createdAt` |

---

## 5. Backend API Endpoints (Fastify + Auto OpenAPI + Scalar UI)

- **System & Docs:**
  - `GET /health` — Server, Postgres, and Redis health check
  - `GET /docs` — **Scalar UI** interactive OpenAPI 3.1 documentation
  - `GET /admin/queues` — **Bull Board** live BullMQ queue monitor
- **Auth & Profile:**
  - `POST /api/auth/nonce` — Request a wallet sign-in challenge
  - `POST /api/auth/verify` — Verify wallet signature & issue session cookie/JWT (plus dev/demo quick-login endpoint guarded by `ALLOW_DEMO_AUTH=true`)
  - `GET /api/me` & `PATCH /api/me` — Get/update profile (display name, email, `@handle`, `ML-KEM-1024` public key)
- **Dashboard Summary:**
  - `GET /api/dashboard/summary` — Unified counts: invoices sent, invoices received & due, overdue count, total paid, upcoming expected paychecks (as employee), team payroll runs (as employer), and shared audit items (as accountant) + recent activity feed!
- **Invoices & Everyday Payments:**
  - `GET /api/invoices` (filter by `scope=sent|received|auditor|all`, `status`, `category`)
  - `POST /api/invoices` — Create & send an invoice/bill-split (saves encrypted envelope + queues Handlebars email via BullMQ!)
  - `GET /api/invoices/:id` — View invoice & encrypted envelope
  - `POST /api/invoices/:id/confirm-payment` — Record on-chain `txHash` + mark `PAID` + queue receipt emails
  - `POST /api/invoices/:id/remind` — Enqueue an overdue/due reminder email immediately
- **Organizations, Employees & Payroll:**
  - `GET /api/orgs` & `POST /api/orgs` — Create/list employer workspaces
  - `POST /api/orgs/:id/members` — Invite an employee or accountant (queues Handlebars invite email!)
  - `POST /api/invites/:token/accept` — Accept a team/accountant invite
  - `GET /api/payroll/runs` & `POST /api/payroll/runs` — Create & execute 1-tx batch payroll (stores per-employee encrypted pay stubs + queues "Paycheck Received / Scheduled" emails!)
  - `GET /api/payroll/my-expected` — Employee view of expected upcoming payments & paid pay stubs!
- **Accountant / Tax Auditor Portal:**
  - `GET /api/auditor/items?quarter=2026-Q4` — Fetch all invoices & payroll items where the user is the designated accountant, ready for client-side decryption & CSV tax export.

---

## 6. Background Email Engine (BullMQ + Handlebars + Resend SMTP)

Six polished, responsive **Handlebars (`.hbs`)** email templates sharing a branded `layout.hbs` header/footer:
1. `invoice-sent.hbs` — *"New Confidential Invoice #INV-104 from @alice.qor — Due Nov 30"* (with direct "View & Pay" button)
2. `invoice-reminder.hbs` — *"Reminder: Invoice #INV-104 is Overdue"* (sent automatically by BullMQ cron or manual nudge)
3. `payment-received.hbs` — *"Payment Confirmed on QoreChain (125 fUSD)"* (with Diana Explorer link)
4. `team-invite.hbs` — *"You've Been Invited to Join Acme Labs Payroll on PaySeal"*
5. `payroll-paid.hbs` — *"Your November Pay Stub Is Ready (Quantum-Encrypted)"*
6. `auditor-access.hbs` — *"Quarterly Tax View Key Granted (2026-Q4)"*

---

## 7. Frontend Pages & User Experience (`frontend/src/`)

1. **Public Marketing Home Page (`/`):**
   - Sticky Navigation Bar + Hero Section with custom quantum-fintech artwork (`public/images/hero-vault.jpg`)
   - **Use-Case Cards** (Freelancers, Everyday Rent & Bill Split, Companies & Payroll, Accountants & Auditors)
   - **"How It Works" 3-Step Visual Guide** with icons & custom visuals
   - **Security & Post-Quantum Comparison Strip** (Why `ML-KEM-1024` + `ML-DSA-87` beats classical Web3 payments)
   - **Interactive FAQ Accordion** + **Final CTA Section** + **Footer**
2. **Authenticated App Shell (`/app/*`)** *(persistent sidebar, notification bell, QoreX ConnectButton, Diana Testnet status, and optional Demo Persona Switcher)*:
   - **`/app` — Overview Dashboard:** KPI summary cards (Invoices Sent, Pending to Pay, Overdue Alerts, Paid Volume, Expected Paychecks), Quick Action buttons (`+ New Invoice`, `+ Everyday Bill Split`, `+ Run Batch Payroll`), and Recent Activity feed.
   - **`/app/invoices` — Invoices & Incoming Bills:** Tabs for `Sent by Me`, `Due from Me (Pay Now)`, and `Create New` (supports Freelance, B2B, Rent, Bill Split, Personal; optional Escrow & Accountant View Key; client-side `ML-KEM-1024` decrypt modal & 1-click on-chain Pay button!).
   - **`/app/payroll` — Employer Payroll & Employee Paychecks:**
     - **Employer Tab:** Manage Team, Invite Employees/Accountants, create Scheduled or Instant 1-Tx Batch Payroll (encrypting each employee's pay stub individually!).
     - **Employee Tab ("My Expected Payments"):** See upcoming scheduled paychecks and decrypt past pay stubs locally!
   - **`/app/accountant` — Accountant & Tax Auditor Portal:** Filter by Tax Quarter (`2026-Q4`), decrypt authorized invoices & payroll runs locally, and export a clean CSV Tax Summary.
   - **`/app/settings` — Profile, QoreSeal Key & Scoped EVM Window:** Manage email notifications, `@handle`, `ML-KEM-1024` Recipient Card registration, and live QoreChain EVM Window status.

---

## 8. Step-by-Step Implementation Roadmap

1. **Phase 1 — Visual Assets & Docker Infrastructure:**
   - Generate custom high-resolution artwork for the Home Page (`hero-vault.jpg`, `workflow-banner.jpg`) using `image-generator`.
   - Create `payseal/docker-compose.yml` (PostgreSQL 16 + Redis 7) and `payseal/backend/.env.example`.
2. **Phase 2 — Production Fastify + Drizzle + BullMQ + Handlebars Backend (`payseal/backend/`):**
   - Set up `package.json`, `tsconfig.json`, Drizzle schema (`src/db/schema.ts`), DB client, and seed script (with realistic demo Employer, Freelancer/Employee, and Accountant personas!).
   - Build BullMQ email queue + worker + repeatable overdue-reminder scheduler + Nodemailer Resend SMTP transport + all 6 Handlebars `.hbs` templates + Bull Board UI (`/admin/queues`).
   - Build Fastify 5 routes with Zod OpenAPI annotations + Scalar UI (`/docs`) + wallet auth.
   - Verify TypeScript build (`pnpm run build`) and live startup.
3. **Phase 3 — Full Marketing Home Page & Multi-Role SaaS Dashboard (`payseal/frontend/`):**
   - Add `react-router-dom` and an API client (`src/lib/api.ts`) connecting cleanly to the Fastify backend.
   - Build the polished Marketing Home Page (`/`) with rich colors, Lucide icons, custom images, How It Works, Use Cases, and FAQ accordion.
   - Build the full `/app/*` Dashboard (Overview, Invoices & Incoming Pay, Employer/Employee Payroll, Accountant Portal, Settings, Notification Bell, and Demo Persona Switcher) wired to both the Fastify API and our Wagmi/QoreX smart contracts.
   - Verify `tsc --noEmit && vite build` passes cleanly with zero errors.
4. **Phase 4 — Update Submission Docs & 3-Minute Demo Video Script:**
   - Update `payseal/README.md`, `payseal/SUBMISSION.md` (with the new multi-user video storyboard!), and `payseal/AI_USAGE.md`.
   - Commit cleanly to git!
