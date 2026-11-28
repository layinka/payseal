# PaySeal Upgrade Plan: First-Time Onboarding, Payer-Focused Invoices & Post-Quantum Scan-QR-to-Pay

> **Scope:** Upgrade **PaySeal** (`d:\Crypto\QoreChain\payseal`) so that:
> 1. New users provide their **Display Name & Email** once during first-time onboarding (right after QoreX Sign-In).
> 2. The **Create Invoice** form cleanly asks for the **Payer (Client / Person Paying)** — never confusing the issuer with the recipient!
> 3. Every invoice includes a **Scan QR to Pay** experience (both in the Dashboard and on a dedicated public `/pay/:invoiceId` checkout page) that keeps **100% of QoreChain's post-quantum benefits** (`ML-KEM-1024` encryption, `ML-DSA-87` escrow via `0x...0a01`, PRISM stamping via `0x...0C01`, and Accountant View Keys).

---

## 1. Plain-English Overview of What Changes

### A. First-Time User Onboarding (Collect Email & Name Once)
- When someone signs in with **QoreX / MetaMask** for the very first time, their wallet address is verified immediately, and if they don't have an email saved yet, a clean **1-step Onboarding Modal** pops up:
  - **Display Name** (e.g., *"Alex Rivera"*)
  - **Email Address** (so PaySeal can email you whenever a client pays your invoice or an organization pays your salary!)
  - **Optional `@handle`** (e.g., `@alex.qor`)
- Once saved (`PATCH /api/me`), you never have to re-enter your own payout email or wallet on any invoice form — PaySeal automatically sets **you** as the **Payee (Recipient of Funds)**.

### B. Cleaner, Payer-Focused Invoice Creation Form
Previously, the form asked for a *"Recipient Wallet / Recipient Email"*, which was confusing because the person *creating* the invoice is actually the one *receiving* the money!

The updated form uses unmistakable, everyday language:
- **Billed To / Payer (Who Should Pay This Invoice):**
  - **Payer Name** (e.g., *"Nebula Quantum Labs"* or *"Sam — Roommate"*)
  - **Payer Email (Required)** — BullMQ + Resend immediately emails the payer with the invoice summary, due date, and a direct **View & Pay / Scan QR** link (`/pay/:invoiceId`). *(No Payer Wallet Address needed — whoever opens the link or scans the QR code simply pays with whatever QoreChain wallet they choose!)*
- **Receive Payment At (Your Payout Wallet):**
  - **Payout Wallet Address (`0x...`, Required)** — **automatically pre-filled with your currently connected QoreChain wallet address** (and editable if you want this invoice paid to a different treasury/savings wallet!).
- **Proportional Form Layout (Per Our UI Standard):**
  - `Invoice Title` (wide) + `Category` (`Freelance`, `B2B`, `Rent`, `Bill Split`, `Personal`)
  - `Amount` (wide) + `Asset` (`fUSD`, `QOR`, `fETH`, `fBTC` compact) | `Billing Frequency` (`One-Time` or `Recurring: Weekly / Bi-Weekly / Monthly`) | `Due Date`
  - `Payer Name` + `Payer Email` | `Receive Payment At (Payout Wallet 0x...)`
  - `Confidential Memo & Line Items` (encrypted client-side with `ML-KEM-1024`)
  - Optional toggles: `Attach Accountant View Key (2026-Q4)` and `Protect with ML-DSA-87 Escrow`

---

## 2. Scan QR to Pay — Keeping 100% of QoreChain's Post-Quantum Benefits!

A naive crypto QR code only encodes a raw wallet address (`ethereum:0x...`), which would bypass our smart contract, lose `ML-KEM-1024` receipt encryption, and lose `ML-DSA-87` escrow protection!

To keep **every QoreChain advantage intact**, PaySeal's **Scan QR to Pay** modal & dedicated `/pay/:invoiceId` checkout page will offer **Two Smart QR Modes** (powered by the MIT-licensed `qrcode.react` SVG library):

1. **Quantum Checkout QR (Default — Full QoreChain Features!):**
   - Encodes the direct PaySeal Checkout URL: `http://<host>/pay/<invoiceId>`
   - **How it works:** The payer scans the QR code on their phone (or clicks the link in their email) → opens the crisp mobile-ready `/pay/:invoiceId` checkout page → connects **QoreX** → locally decrypts the `ML-KEM-1024` invoice line items → pays directly through **`PaySealConfidentialPay.sol`** on Diana Testnet (`9800`)!
   - **Benefits Preserved:**
     - `ML-KEM-1024` encrypted receipt commitment hash anchored on-chain
     - Optional `ML-DSA-87` quantum escrow (`pqcVerify` at `0x...0a01`)
     - Live PRISM consensus epoch stamp (`0x...0C01`)
     - Quarterly Accountant View Key remains verifiable
     - Automatic BullMQ payment confirmation emails to both Payer & Payee!
2. **Direct Wallet Transfer QR (EIP-681 Instant Scan):**
   - One-click toggle right above the QR code switches to a standard **EIP-681 QoreChain URI** (`ethereum:<payeeEvm>@9800?value=...` for QOR, or ERC-20 `transfer` URI for `fUSD`/`fETH`/`fBTC`) for wallets that prefer direct scan-and-send, with a **"Paste Tx Hash / Mark Paid"** button right below so the receipt still syncs cleanly!

---

## 3. Exact Technical Changes Required

### Backend (`payseal/backend/`)
1. **Schema (`src/db/schema.ts`):**
   - Add `payerName: text("payer_name")` and `payoutEvm: text("payout_evm")` to `invoices` (keeping existing columns intact for backward compatibility).
   - `recipientEmail` stores the **Payer's email** (who gets notified to pay); `payoutEvm` stores the **Payee's payout wallet address** where the funds should be sent!
2. **Routes (`src/routes/api.ts`):**
   - Update `POST /api/invoices` to accept `payerName`, `payerEmail` (required), and `payoutEvm` (defaults to the creator's connected wallet address), and send the `invoice-sent` email with the direct checkout link `{{appBaseUrl}}/pay/{{invoiceId}}`.
   - Also match `GET /api/invoices?scope=received` by the logged-in user's **email** (so when a payer logs in with the email the invoice was billed to, it shows up automatically under **Due from Me**!).
   - Add **Public Invoice Checkout Endpoint `GET /api/public/invoices/:id`**:
     - Returns safe checkout metadata (`invoiceNumber`, `title`, `payeeName`, `payoutEvm`, `payerName`, `amountDisplay`, `tokenSymbol`, `dueDate`, `status`, `requireEscrow`, `category`, `billingMode`, `commitmentHash`, `encryptedEnvelope`) so `/pay/:invoiceId` works even before the payer logs in!
   - Update `POST /api/invoices/:id/confirm-payment` so a payer on `/pay/:invoiceId` can confirm payment with their wallet + `txHash` (even if they weren't previously signed up!), immediately emailing receipts to both Payer and Payee.
3. **Email Template (`src/mail/templates/invoice-sent.hbs`):**
   - Point the **"View & Pay Invoice (or Scan QR)"** CTA button straight to `{{appBaseUrl}}/pay/{{invoiceId}}`.

### Frontend (`payseal/frontend/`)
1. **Install `qrcode.react`** (free, MIT open-source SVG QR generator).
2. **First-Time Onboarding Modal (`DashboardApp.tsx`):**
   - Shown automatically when an authenticated real user has no `email` set yet (can be completed in 10 seconds, updates `PATCH /api/me`).
3. **Updated Create Invoice Form (`DashboardApp.tsx`):**
   - Clean **Billed To** inputs (`Payer Name` + `Payer Email`) and **Receive Payment At (`Payout Wallet 0x...`)** auto-filled from the user's currently connected QoreChain wallet address (and editable if they want to receive funds elsewhere!).
4. **QR Pay Modal + Dedicated Public Checkout Page (`src/pages/PayInvoicePage.tsx` at `/pay/:id`):**
   - Accessible both by clicking **"Show QR / Pay"** on any unpaid invoice card in `/app/invoices` AND directly via `/pay/:id` from email or QR scan.
   - Displays crisp SVG QR code (with white quiet-zone framing so phone cameras scan it effortlessly!), **Quantum Checkout QR / Direct EIP-681 QR** toggle, **Copy Payment Link**, **Decrypt Invoice Details Locally**, and **Pay Now with QoreX**.

---

## 4. Verification Checklist
1. Push updated Drizzle schema (`pnpm run backend:db:push`).
2. Verify `pnpm run typecheck` passes in both `backend` and `frontend`.
3. Verify `pnpm run build` passes in `frontend`.
4. Test end-to-end: Sign in as new QoreX user → complete 1-step email onboarding → create an invoice billed to a client's email (no wallet needed!) → open the **QR Pay Modal** and `/pay/:id` checkout page → verify both QR modes render sharply and payment confirms cleanly!
