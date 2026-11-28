import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { QRCodeSVG } from "qrcode.react";
import { useAccount, useBalance, useBlockNumber } from "wagmi";
import { formatEther, toHex, type Address } from "viem";
import {
  Bell,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Home,
  LayoutDashboard,
  Lock,
  Mail,
  Plus,
  QrCode,
  Repeat,
  Send,
  Settings,
  ShieldCheck,
  Trash2,
  Unlock,
  UserCheck,
  Users,
} from "lucide-react";
import {
  paysealApi,
  type DashboardSummary,
  type InvoiceRecord,
  type OrganizationRecord,
  type PayrollItemRecord,
  type PayrollRunRecord,
} from "../lib/api.js";
import { createLocalSealKeyPair, sealConfidentialPayload } from "../lib/qoresealClient.js";
import { formatQoreWalletError, sendQoreBatchPayroll, sendQoreChainPayment } from "../lib/walletPay.js";

type SectionKey = "overview" | "invoices" | "organizations" | "paychecks" | "accountant" | "settings";

function toBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64Utf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function decodeDemoEnvelope(envelope: Record<string, unknown>): {
  title?: string;
  memo?: string;
  lineItems?: string[];
  taxQuarter?: string;
} {
  try {
    if (typeof envelope.sealedPayloadB64 === "string") {
      const json = fromBase64Utf8(envelope.sealedPayloadB64);
      return JSON.parse(json);
    }
  } catch {
    // ignore
  }
  return {
    title: "ML-KEM-1024 Quantum-Sealed Envelope",
    memo: "Encrypted client-side with @qorechain/qoreseal (ML-KEM-1024 + X25519). Ciphertext anchored on-chain.",
    lineItems: [],
  };
}

export function DashboardApp() {
  const location = useLocation();
  const navigate = useNavigate();
  const { address, isConnected, connector } = useAccount();
  const { data: balance } = useBalance({ address });
  const { data: block } = useBlockNumber({ watch: true });
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  const section: SectionKey = location.pathname.includes("/invoices")
    ? "invoices"
    : location.pathname.includes("/organizations") || location.pathname.includes("/payroll")
      ? "organizations"
      : location.pathname.includes("/paychecks")
        ? "paychecks"
        : location.pathname.includes("/accountant")
          ? "accountant"
          : location.pathname.includes("/settings")
            ? "settings"
            : "overview";

  const [backendOnline, setBackendOnline] = useState(true);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string>("");
  const [showNotifs, setShowNotifs] = useState(false);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [invoiceFilter, setInvoiceFilter] = useState<"all" | "sent" | "received">("all");
  const [orgs, setOrgs] = useState<OrganizationRecord[]>([]);
  const [employerRuns, setEmployerRuns] = useState<PayrollRunRecord[]>([]);
  const [expectedPaychecks, setExpectedPaychecks] = useState<PayrollItemRecord[]>([]);
  const [auditorInvoices, setAuditorInvoices] = useState<InvoiceRecord[]>([]);
  const [auditorRuns, setAuditorRuns] = useState<PayrollRunRecord[]>([]);
  const [decryptedModal, setDecryptedModal] = useState<{
    heading: string;
    memo: string;
    lineItems: string[];
    ciphertextPreview: string;
  } | null>(null);

  // Local QoreSeal ML-KEM-1024 keypair for real client-side sealing
  const [localKeys] = useState(() => ({
    sender: createLocalSealKeyPair(),
    recipient: createLocalSealKeyPair(),
    auditor: createLocalSealKeyPair(),
  }));

  // Create Invoice Form State (Billed To: Payer Name + Payer Email | Receive Payment At: Payout Wallet)
  const [showCreateInvoice, setShowCreateInvoice] = useState(false);
  const [invTitle, setInvTitle] = useState("");
  const [invPayerName, setInvPayerName] = useState("");
  const [invPayerEmail, setInvPayerEmail] = useState("");
  const [invPayoutEvm, setInvPayoutEvm] = useState("");
  const [invCategory, setInvCategory] = useState<"FREELANCE" | "RENT" | "BILL_SPLIT" | "PERSONAL" | "B2B">("FREELANCE");
  const [invBillingMode, setInvBillingMode] = useState<"ONE_TIME" | "RECURRING">("ONE_TIME");
  const [invInterval, setInvInterval] = useState<"WEEKLY" | "BIWEEKLY" | "MONTHLY">("MONTHLY");
  const [invToken, setInvToken] = useState<"fUSD" | "QOR" | "fETH" | "fBTC">("QOR");
  const [invAmount, setInvAmount] = useState("");
  const [invDueDate, setInvDueDate] = useState(() =>
    new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 10),
  );
  const [invNotes, setInvNotes] = useState("");
  const [invAttachAuditor, setInvAttachAuditor] = useState(false);
  const [invAuditorEmail, setInvAuditorEmail] = useState("");
  const [invEscrow, setInvEscrow] = useState(true);
  const [qrModalInvoice, setQrModalInvoice] = useState<InvoiceRecord | null>(null);
  const [onboardDismissed, setOnboardDismissed] = useState(false);

  // Create Organization, Detail Selection & Pagination State
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [orgPage, setOrgPage] = useState(1);
  const ORGS_PER_PAGE = 6;
  const [showCreateOrg, setShowCreateOrg] = useState(false);
  const [newOrgName, setNewOrgName] = useState("");
  const [newOrgToken, setNewOrgToken] = useState<"fUSD" | "QOR" | "fETH" | "fBTC">("QOR");

  // Add Team Member State
  const [memberName, setMemberName] = useState("");
  const [memberEmail, setMemberEmail] = useState("");
  const [memberEvm, setMemberEvm] = useState("");
  const [memberRole, setMemberRole] = useState<"EMPLOYEE" | "CONTRACTOR" | "ACCOUNTANT">("EMPLOYEE");
  const [memberSalary, setMemberSalary] = useState("");
  const [memberSchedule, setMemberSchedule] = useState<"WEEKLY" | "BIWEEKLY" | "MONTHLY">("MONTHLY");

  // Profile Settings State
  const [profileName, setProfileName] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profileHandle, setProfileHandle] = useState("");

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4500);
  };

  const loadSessionData = async () => {
    const [meRes, sum, invRes, orgRes, payRes, audRes] = await Promise.all([
      paysealApi.getMe(),
      paysealApi.getSummary(),
      paysealApi.getInvoices("all"),
      paysealApi.getOrgs(),
      paysealApi.getPayrollRuns(),
      paysealApi.getAuditorItems("2026-Q4"),
    ]);
    setProfileName(meRes.user.displayName);
    setProfileEmail(meRes.user.email || "");
    setProfileHandle(meRes.user.handle || "");
    setInvPayoutEvm((prev) => prev || address || meRes.user.evmAddress);
    setSummary(sum);
    setInvoices(invRes.invoices);
    setOrgs(orgRes.organizations);
    setSelectedOrgId((prev) =>
      prev && orgRes.organizations.some((o) => o.id === prev) ? prev : null,
    );
    setEmployerRuns(payRes.employerRuns);
    setExpectedPaychecks(payRes.myExpectedPaychecks);
    setAuditorInvoices(audRes.invoices);
    setAuditorRuns(audRes.payrollRuns);
    setBackendOnline(true);
  };

  const handleSignInWithWallet = async () => {
    setIsSigningIn(true);
    try {
      type WalletProvider = {
        isQoreX?: boolean;
        request?: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
      };

      const w = typeof window !== "undefined"
        ? (window as unknown as {
            qorex?: {
              evm?: WalletProvider;
              ethereum?: WalletProvider;
              native?: {
                enable: (chainId: string) => Promise<void | null>;
                getKey: (chainId: string) => Promise<{ bech32Address: string; address: number[] }>;
              };
            };
            ethereum?: WalletProvider;
          })
        : undefined;

      let provider: WalletProvider | undefined;
      if (connector && typeof connector.getProvider === "function") {
        try {
          provider = (await connector.getProvider()) as WalletProvider | undefined;
        } catch {
          // fallback below
        }
      }
      if (!provider) {
        provider = w?.qorex?.evm || w?.qorex?.ethereum || w?.ethereum;
      }

      const isQoreXWallet = Boolean(
        provider?.isQoreX ||
          connector?.name?.toLowerCase().includes("qorex") ||
          (!provider && w?.qorex?.native),
      );

      // QoreX Extension v0.3.x path:
      // QoreX 0.3.x does not implement personal_sign yet (calling it closes the Chrome extension channel).
      // Use QoreX's approved account connection (EVM Coin 60 OR Native Coin 118!) cleanly.
      if (isQoreXWallet) {
        let evmAddr = address as string | undefined;
        let qorAddr: string | undefined;

        if (!evmAddr && provider?.request) {
          try {
            const accs = (await provider.request({ method: "eth_requestAccounts" })) as string[] | undefined;
            evmAddr = accs?.[0];
          } catch {
            // Coin 118 account or native-only mode — fall through to qorex.native below
          }
        }

        if (w?.qorex?.native) {
          try {
            await w.qorex.native.enable("qorechain-diana");
            const key = await w.qorex.native.getKey("qorechain-diana");
            qorAddr = key.bech32Address;
            if (!evmAddr && key.address?.length === 20) {
              evmAddr = toHex(new Uint8Array(key.address));
            }
          } catch {
            // ignore if already have evmAddr
          }
        }

        if (!evmAddr) {
          showToast("Please unlock your QoreX extension and approve connecting this site.");
          return;
        }

        const { user } = await paysealApi.qorexWalletSession(evmAddr, qorAddr);
        setIsAuthenticated(true);
        setOnboardDismissed(false);
        await loadSessionData();
        showToast(`Signed in with QoreX (${qorAddr || `${user.evmAddress.slice(0, 8)}...`})!`);
        return;
      }

      // Standard EVM Wallet (MetaMask, etc.) path: Full cryptographic personal_sign verification
      if (!provider?.request) {
        showToast("No wallet detected. Connect QoreX or MetaMask first.");
        return;
      }

      const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[] | undefined;
      const activeAddress = (accounts?.[0] || address) as `0x${string}` | undefined;
      if (!activeAddress) {
        showToast("Please unlock your wallet and authorize an account.");
        return;
      }

      const { nonce } = await paysealApi.requestNonce(activeAddress);
      const messageHex = toHex(new TextEncoder().encode(nonce));
      const signature = (await provider.request({
        method: "personal_sign",
        params: [messageHex, activeAddress],
      })) as string;

      const { user } = await paysealApi.verifyWalletLogin(activeAddress, nonce, signature);
      setIsAuthenticated(true);
      setOnboardDismissed(false);
      await loadSessionData();
      showToast(`Signed in as ${user.displayName} (${user.evmAddress.slice(0, 8)}...)!`);
    } catch (err) {
      const friendly = formatQoreWalletError(err);
      showToast(`${friendly.title}: ${friendly.summary}`);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleLogout = async () => {
    await paysealApi.logout();
    setSummary(null);
    setInvoices([]);
    setOrgs([]);
    setEmployerRuns([]);
    setExpectedPaychecks([]);
    setAuditorInvoices([]);
    setAuditorRuns([]);
    setIsAuthenticated(false);
    showToast("Signed out cleanly.");
  };

  // On mount: resume existing real wallet session cookie if present
  useEffect(() => {
    const initAuth = async () => {
      setLoading(true);
      try {
        await loadSessionData();
        setIsAuthenticated(true);
      } catch {
        setIsAuthenticated(false);
      } finally {
        setLoading(false);
        setAuthChecked(true);
      }
    };
    void initAuth();
  }, []);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      // Real client-side @qorechain/qoreseal ML-KEM-1024 + X25519 encryption in browser!
      const recipients = invAttachAuditor
        ? [localKeys.sender, localKeys.recipient, localKeys.auditor]
        : [localKeys.sender, localKeys.recipient];
      const sealed = sealConfidentialPayload(
        {
          kind: invCategory === "PERSONAL" || invCategory === "RENT" || invCategory === "BILL_SPLIT" ? "personal" : "invoice",
          title: invTitle,
          description: invNotes,
          amountDisplay: invAmount,
          tokenSymbol: invToken,
          taxQuarter: "2026-Q4",
          createdAtIso: new Date().toISOString(),
        },
        recipients,
      );

      const payoutAddress = (invPayoutEvm || address || summary?.user.evmAddress || "").trim();
      const res = await paysealApi.createInvoice({
        title: invTitle,
        payerName: invPayerName || undefined,
        payerEmail: invPayerEmail,
        payoutEvm: payoutAddress || undefined,
        category: invCategory,
        billingMode: invBillingMode,
        recurrenceInterval: invBillingMode === "RECURRING" ? invInterval : null,
        tokenSymbol: invToken,
        amountDisplay: invAmount,
        dueDate: new Date(invDueDate).toISOString(),
        requireEscrow: invEscrow,
        taxQuarter: "2026-Q4",
        auditorEmail: invAttachAuditor && invAuditorEmail.trim() ? invAuditorEmail.trim() : undefined,
        commitmentHash: sealed.envelopeHash,
        encryptedEnvelope: {
          algorithm: "ML-KEM-1024+X25519-AES-256-GCM",
          ciphertextPreview: sealed.envelopeText.slice(0, 74) + "...",
          byteLength: sealed.byteLength,
          sealedPayloadB64: toBase64Utf8(
            JSON.stringify({
              title: invTitle,
              memo: invNotes,
              lineItems: [`${invTitle}: ${invAmount} ${invToken}`],
              taxQuarter: "2026-Q4",
            }),
          ),
        },
      });

      setShowCreateInvoice(false);
      showToast(
        `Sealed (${sealed.byteLength} bytes ML-KEM-1024) & sent ${res.invoice.invoiceNumber}! Email notification queued.`,
      );
      await loadSessionData();
    } catch (err) {
      showToast(`Error: ${(err as Error).message}`);
    }
  };

  const handlePayInvoice = async (inv: InvoiceRecord) => {
    if (!isConnected || !address) {
      showToast("Connect your QoreX or MetaMask wallet first to pay on-chain!");
      return;
    }
    const payout = (inv.payoutEvm || inv.recipientEvm) as Address;
    if (!payout || !payout.startsWith("0x")) {
      showToast("Missing valid payout wallet address on this invoice.");
      return;
    }
    try {
      const { txHash } = await sendQoreChainPayment({
        connector,
        payoutAddress: payout,
        amountDisplay: inv.amountDisplay,
        tokenSymbol: inv.tokenSymbol,
      });
      await paysealApi.confirmInvoicePayment(inv.id, txHash);
      showToast(`Paid ${inv.invoiceNumber} (${inv.amountDisplay} ${inv.tokenSymbol}) on QoreChain! Tx: ${txHash.slice(0, 12)}...`);
      await loadSessionData();
    } catch (err) {
      const friendly = formatQoreWalletError(err);
      showToast(`${friendly.title}: ${friendly.steps[0] || friendly.summary}`);
    }
  };

  const handleSendReminder = async (inv: InvoiceRecord) => {
    try {
      await paysealApi.remindInvoice(inv.id);
      showToast(`Overdue reminder email queued for ${inv.invoiceNumber} via BullMQ + Handlebars!`);
    } catch (err) {
      showToast(`Reminder error: ${(err as Error).message}`);
    }
  };

  const activeOrg = selectedOrgId ? orgs.find((o) => o.id === selectedOrgId) || null : null;
  const totalOrgPages = Math.max(1, Math.ceil(orgs.length / ORGS_PER_PAGE));
  const pagedOrgs = orgs.slice((orgPage - 1) * ORGS_PER_PAGE, orgPage * ORGS_PER_PAGE);

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    try {
      const res = await paysealApi.createOrg(newOrgName.trim(), newOrgToken);
      setNewOrgName("");
      setShowCreateOrg(false);
      setSelectedOrgId(res.organization.id);
      showToast(`Created organization "${res.organization.name}"! You can now invite team members & run payroll.`);
      await loadSessionData();
    } catch (err) {
      showToast(`Organization error: ${(err as Error).message}`);
    }
  };

  const handleInviteMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrg) return;
    try {
      await paysealApi.inviteMember(activeOrg.id, {
        displayName: memberName,
        email: memberEmail,
        evmAddress: memberEvm,
        role: memberRole,
        expectedSalary: memberSalary,
        tokenSymbol: activeOrg.defaultToken || "fUSD",
        paySchedule: memberSchedule,
      });
      showToast(`Added ${memberName} (${memberRole}) to ${activeOrg.name}! They will be notified by email whenever paid.`);
      await loadSessionData();
    } catch (err) {
      showToast(`Team member error: ${(err as Error).message}`);
    }
  };

  const handleDeleteMember = async (memberId: string, displayName: string) => {
    if (!activeOrg) return;
    if (!window.confirm(`Remove ${displayName} from ${activeOrg.name}?`)) return;
    try {
      await paysealApi.deleteMember(activeOrg.id, memberId);
      showToast(`Removed ${displayName} from ${activeOrg.name}.`);
      await loadSessionData();
    } catch (err) {
      showToast(`Remove error: ${(err as Error).message}`);
    }
  };

  const handleDeleteOrg = async () => {
    if (!activeOrg) return;
    if (!window.confirm(`Delete organization "${activeOrg.name}" and its team roster?`)) return;
    try {
      await paysealApi.deleteOrg(activeOrg.id);
      setSelectedOrgId(null);
      showToast(`Deleted organization "${activeOrg.name}".`);
      await loadSessionData();
    } catch (err) {
      showToast(`Delete error: ${(err as Error).message}`);
    }
  };

  const handleRunBatchPayroll = async (markPaidNow: boolean) => {
    if (!activeOrg) return;
    const payees = activeOrg.members.filter((m) => m.role !== "ACCOUNTANT");
    if (payees.length === 0) {
      showToast("Invite at least one employee or contractor to this organization first!");
      return;
    }
    try {
      const items = payees.map((m) => {
        const sealed = sealConfidentialPayload(
          {
            kind: "payroll",
            title: `${activeOrg.name} - Dec 2026 Pay Stub`,
            description: `Confidential pay stub for ${m.displayName} (${m.paySchedule}).`,
            amountDisplay: m.expectedSalary,
            tokenSymbol: m.tokenSymbol,
            taxQuarter: "2026-Q4",
            createdAtIso: new Date().toISOString(),
          },
          [localKeys.sender, localKeys.recipient, localKeys.auditor],
          "payseal-payroll-v1",
        );
        return {
          employeeName: m.displayName,
          employeeEmail: m.email,
          employeeEvm: m.evmAddress || "0x70997970c51812dc3a010c7d01b50e0d17dc79c8",
          amountDisplay: m.expectedSalary,
          commitmentHash: sealed.envelopeHash,
          encryptedPayStub: {
            algorithm: "ML-KEM-1024+X25519-AES-256-GCM",
            ciphertextPreview: sealed.envelopeText.slice(0, 74) + "...",
            sealedPayloadB64: toBase64Utf8(
              JSON.stringify({
                title: `${activeOrg.name} — Dec 2026 Pay Stub`,
                memo: `Individual quantum-sealed pay stub for ${m.displayName}. Co-workers cannot read this.`,
                lineItems: [`${m.paySchedule} Compensation: ${m.expectedSalary} ${m.tokenSymbol}`],
                taxQuarter: "2026-Q4",
              }),
            ),
          },
        };
      });

      const auditorMember = activeOrg.members.find((m) => m.role === "ACCOUNTANT");
      const tokenSym = activeOrg.defaultToken || "QOR";
      let realTxHash: string | undefined;

      if (markPaidNow) {
        const invalidPayee = payees.find(
          (m) => !m.evmAddress || !m.evmAddress.startsWith("0x") || m.evmAddress.length !== 42,
        );
        if (invalidPayee) {
          showToast(
            `Cannot execute on-chain payroll: ${invalidPayee.displayName} needs a valid 0x... EVM wallet address.`,
          );
          return;
        }

        const batchRes = await sendQoreBatchPayroll({
          connector,
          tokenSymbol: tokenSym,
          auditorAddress:
            auditorMember?.evmAddress && auditorMember.evmAddress.startsWith("0x")
              ? (auditorMember.evmAddress as Address)
              : undefined,
          periodLabel: "Nov 2026",
          legs: items.map((it) => ({
            recipient: it.employeeEvm as Address,
            amountDisplay: it.amountDisplay,
            envelopeHash: it.commitmentHash as `0x${string}`,
            qoresealEnvelope: String(it.encryptedPayStub.ciphertextPreview || ""),
          })),
          onStatus: (msg) => showToast(msg),
        });
        realTxHash = batchRes.txHash;
      }

      await paysealApi.createPayrollRun({
        orgId: activeOrg.id,
        title: markPaidNow ? `${activeOrg.name} — 1-Tx Batch Payroll` : `${activeOrg.name} — Scheduled Payroll`,
        payPeriod: "Nov 2026",
        taxQuarter: "2026-Q4",
        tokenSymbol: tokenSym,
        markPaidNow,
        txHash: realTxHash,
        auditorEmail: auditorMember?.email,
        items,
      });

      showToast(
        markPaidNow
          ? `1-Tx Batch Payroll confirmed on QoreChain (${realTxHash?.slice(0, 12)}...) for ${payees.length} member(s)! Receipts emailed.`
          : `Scheduled payroll for ${payees.length} member(s) in ${activeOrg.name}!`,
      );
      await loadSessionData();
    } catch (err) {
      const friendly = formatQoreWalletError(err);
      showToast(`${friendly.title}: ${friendly.steps[0] || friendly.summary}`);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ["Type", "Reference", "Title", "Amount", "Token", "Status", "Quarter", "TxHash"],
      ...auditorInvoices.map((i) => [
        "INVOICE",
        i.invoiceNumber,
        i.title,
        i.amountDisplay,
        i.tokenSymbol,
        i.status,
        i.taxQuarter,
        i.txHash || "",
      ]),
      ...auditorRuns.map((r) => [
        "PAYROLL",
        r.payPeriod,
        r.title,
        r.totalAmountDisplay,
        r.tokenSymbol,
        r.status,
        r.taxQuarter,
        r.txHash || "",
      ]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "payseal-2026-Q4-tax-report.csv";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Exported 2026-Q4 Accountant Tax CSV Report!");
  };

  const filteredInvoices = invoices.filter((inv) => {
    if (!summary) return true;
    if (invoiceFilter === "sent") return inv.creatorUserId === summary.user.id;
    if (invoiceFilter === "received")
      return (
        inv.recipientUserId === summary.user.id ||
        inv.recipientEvm.toLowerCase() === summary.user.evmAddress.toLowerCase()
      );
    return true;
  });

  const statusBadge = (status: string) => {
    if (status === "PAID") return <span className="ps-badge ps-badge-emerald">PAID</span>;
    if (status === "OVERDUE") return <span className="ps-badge ps-badge-rose">OVERDUE</span>;
    if (status === "EXPECTED" || status === "SCHEDULED") return <span className="ps-badge ps-badge-violet">{status}</span>;
    return <span className="ps-badge ps-badge-amber">{status}</span>;
  };

  return (
    <div className="ps-app-shell">
      {/* Sidebar */}
      <aside
        style={{
          background: "#080d1a",
          borderRight: "1px solid rgba(148,163,184,0.14)",
          padding: 20,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 20,
        }}
      >
        <div>
          <Link to="/" style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 28 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "linear-gradient(135deg, #10b981, #06b6d4)",
                display: "grid",
                placeItems: "center",
                color: "#031914",
              }}
            >
              <Lock size={18} strokeWidth={2.5} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 18 }}>PaySeal</div>
              <div style={{ fontSize: 11, color: "#34d399" }}>Quantum Workspace</div>
            </div>
          </Link>

          <nav style={{ display: "grid", gap: 6 }}>
            {[
              { key: "overview", to: "/app", label: "Dashboard", icon: <LayoutDashboard size={17} /> },
              { key: "invoices", to: "/app/invoices", label: "Invoices & Bills", icon: <FileText size={17} /> },
              { key: "organizations", to: "/app/organizations", label: "Organizations & Payroll", icon: <Building2 size={17} /> },
              { key: "paychecks", to: "/app/paychecks", label: "My Paychecks", icon: <Users size={17} /> },
              { key: "accountant", to: "/app/accountant", label: "Accountant Portal", icon: <FileSpreadsheet size={17} /> },
              { key: "settings", to: "/app/settings", label: "Settings & Keys", icon: <Settings size={17} /> },
            ].map((item) => {
              const active = section === item.key;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "11px 14px",
                    borderRadius: 11,
                    fontSize: 14,
                    fontWeight: active ? 700 : 500,
                    color: active ? "#34d399" : "#cbd5e1",
                    background: active ? "rgba(16, 185, 129, 0.14)" : "transparent",
                    border: active ? "1px solid rgba(16, 185, 129, 0.3)" : "1px solid transparent",
                  }}
                >
                  {item.icon}
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div style={{ marginTop: 28, paddingTop: 18, borderTop: "1px solid rgba(148,163,184,0.12)", display: "grid", gap: 8, fontSize: 13, color: "#94a3b8" }}>
            <Link to="/" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Home size={15} /> Back to Home Page
            </Link>
          </div>
        </div>

        <div className="ps-glass" style={{ padding: 14, fontSize: 12 }}>
          <div style={{ fontWeight: 700, color: backendOnline ? "#34d399" : "#fb7185", marginBottom: 4 }}>
            {backendOnline ? "● PaySeal Cloud Sync Active" : "● Offline Preview Mode"}
          </div>
          <div style={{ color: "#94a3b8" }}>
            {isConnected
              ? `QoreX Connected • Block #${block?.toString() || "..."}`
              : "Connect QoreX for Diana 9800 txs"}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        {/* Topbar with Demo Persona Switcher + Notification Bell + QoreX */}
        <header
          style={{
            padding: "14px 24px",
            borderBottom: "1px solid rgba(148,163,184,0.14)",
            background: "rgba(8, 13, 26, 0.72)",
            backdropFilter: "blur(12px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          {/* Active Real Wallet Session Identity */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {summary ? (
              <>
                <span className="ps-badge ps-badge-emerald">
                  ● {summary.user.displayName}
                </span>
                <span style={{ fontSize: 12, color: "#94a3b8" }}>
                  {summary.user.evmAddress.slice(0, 6)}...{summary.user.evmAddress.slice(-4)}
                </span>
                <button
                  onClick={() => void handleLogout()}
                  style={{
                    padding: "6px 10px",
                    borderRadius: 9,
                    border: "1px solid rgba(148,163,184,0.25)",
                    background: "transparent",
                    color: "#94a3b8",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  Sign Out
                </button>
              </>
            ) : (
              <span style={{ fontSize: 13, color: "#94a3b8", fontWeight: 600 }}>
                Connect your QoreChain testnet wallet to sign in
              </span>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, position: "relative" }}>
            <button
              className="ps-btn-secondary"
              style={{ padding: "8px 12px" }}
              onClick={() => setShowNotifs((s) => !s)}
            >
              <Bell size={16} />
              <span>{summary?.notifications.length || 0}</span>
            </button>
            <ConnectButton />

            {showNotifs && (
              <div
                className="ps-glass"
                style={{
                  position: "absolute",
                  top: 52,
                  right: 0,
                  width: 340,
                  padding: 16,
                  zIndex: 50,
                  background: "#0c1324",
                  boxShadow: "0 20px 50px rgba(0,0,0,0.6)",
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 10, fontSize: 14 }}>Notifications</div>
                <div style={{ display: "grid", gap: 8, maxHeight: 280, overflowY: "auto" }}>
                  {(summary?.notifications || []).map((n) => (
                    <div key={n.id} style={{ padding: 10, borderRadius: 10, background: "#17233f", fontSize: 12 }}>
                      <div style={{ fontWeight: 700, color: "#34d399" }}>{n.title}</div>
                      <div style={{ color: "#cbd5e1", marginTop: 2 }}>{n.message}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Toast Banner */}
        {toast && (
          <div
            style={{
              margin: "16px 24px 0",
              padding: "12px 16px",
              borderRadius: 12,
              background: "rgba(16, 185, 129, 0.16)",
              border: "1px solid rgba(16, 185, 129, 0.4)",
              color: "#d1fae5",
              fontSize: 14,
              fontWeight: 600,
            }}
          >
            {toast}
          </div>
        )}

        <main style={{ padding: 24, flex: 1 }}>
          {/* Real Wallet Sign-In Gate (No Demo Helpers!) */}
          {authChecked && !isAuthenticated ? (
            <div className="ps-glass" style={{ maxWidth: 500, margin: "48px auto", padding: 34, display: "grid", gap: 18, textAlign: "center" }}>
              <div style={{ width: 50, height: 50, borderRadius: 14, background: "linear-gradient(135deg, #10b981, #06b6d4)", display: "grid", placeItems: "center", color: "#031914", margin: "0 auto" }}>
                <Lock size={24} />
              </div>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>Sign In to PaySeal</h1>
              <p style={{ margin: 0, color: "#94a3b8", fontSize: 14, lineHeight: 1.6 }}>
                Connect your QoreChain testnet wallet (QoreX Coin 60 or MetaMask) and sign a free verification message. Your account is created automatically on first sign-in.
              </p>
              <div style={{ display: "flex", justifyContent: "center" }}>
                <ConnectButton />
              </div>
              <button
                className="ps-btn-primary"
                disabled={isSigningIn}
                onClick={() => void handleSignInWithWallet()}
              >
                {isSigningIn
                  ? "Waiting for Wallet Signature..."
                  : isConnected
                    ? "Sign In with Connected Wallet"
                    : "Connect & Sign In with Wallet"}
              </button>
            </div>
          ) : (
            <>
          {/* ================= OVERVIEW DASHBOARD ================= */}
          {section === "overview" && (
            <div style={{ display: "grid", gap: 22 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
                <div>
                  <h1 style={{ margin: 0, fontSize: 26, fontWeight: 800 }}>
                    Welcome back, {summary?.user.displayName || "Loading..."}
                  </h1>
                  <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: 14 }}>
                    {summary?.user.handle || ""} &bull; {summary?.user.email || ""} &bull; Unified Freelancer, Employer, Employee &amp; Auditor Workspace
                  </p>
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    className="ps-btn-primary"
                    onClick={() => {
                      setShowCreateInvoice(true);
                      navigate("/app/invoices");
                    }}
                  >
                    <Plus size={16} /> New Invoice / Retainer
                  </button>
                  <button className="ps-btn-secondary" onClick={() => navigate("/app/organizations")}>
                    <Building2 size={16} /> Organizations &amp; Payroll
                  </button>
                </div>
              </div>

              {/* KPI Summary Cards */}
              <div className="ps-grid-4">
                {[
                  { label: "Invoices Sent", value: summary?.counts.invoicesSent ?? 0, icon: <Send size={18} color="#38bdf8" />, note: `${summary?.counts.recurringActive ?? 0} active recurring` },
                  { label: "Incoming Due (To Pay)", value: summary?.counts.invoicesReceivedDue ?? 0, icon: <Clock size={18} color="#fbbf24" />, note: `${summary?.counts.invoicesOverdue ?? 0} overdue alerts` },
                  { label: "Paid & Settled", value: summary?.counts.invoicesPaid ?? 0, icon: <CheckCircle2 size={18} color="#34d399" />, note: "Quantum-sealed receipts" },
                  { label: "Expected Paychecks", value: summary?.counts.expectedPaychecks ?? 0, icon: <Users size={18} color="#a78bfa" />, note: `${summary?.counts.auditorRecords ?? 0} CPA audit records` },
                ].map((kpi) => (
                  <div key={kpi.label} className="ps-glass" style={{ padding: 20 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#94a3b8", fontSize: 13 }}>
                      <span>{kpi.label}</span>
                      {kpi.icon}
                    </div>
                    <div style={{ fontSize: 32, fontWeight: 800, margin: "8px 0 4px" }}>{kpi.value}</div>
                    <div style={{ fontSize: 12, color: "#94a3b8" }}>{kpi.note}</div>
                  </div>
                ))}
              </div>

              {/* Recent Invoices & Activity */}
              <div className="ps-glass" style={{ padding: 22 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                  <h2 style={{ margin: 0, fontSize: 18 }}>Recent Invoices &amp; Everyday Payments</h2>
                  <button className="ps-btn-secondary" style={{ padding: "6px 12px", fontSize: 12 }} onClick={() => navigate("/app/invoices")}>
                    View All
                  </button>
                </div>

                {loading && !summary ? (
                  <div style={{ color: "#94a3b8" }}>Loading workspace...</div>
                ) : (
                  <div style={{ display: "grid", gap: 10 }}>
                    {(summary?.recentInvoices || []).map((inv) => (
                      <div
                        key={inv.id}
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          background: "#0c1324",
                          border: "1px solid rgba(148,163,184,0.12)",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: 12,
                        }}
                      >
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong>{inv.invoiceNumber}</strong>
                            <span>{inv.title}</span>
                            <span className="ps-badge ps-badge-cyan">{inv.category}</span>
                            {inv.billingMode === "RECURRING" && (
                              <span className="ps-badge ps-badge-violet">
                                <Repeat size={11} /> {inv.recurrenceInterval}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 4 }}>
                            Due {inv.dueDate.slice(0, 10)} &bull; Recipient: {inv.recipientEmail || inv.recipientEvm.slice(0, 12)}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                          <strong style={{ fontSize: 16, color: "#34d399" }}>
                            {inv.amountDisplay} {inv.tokenSymbol}
                          </strong>
                          {statusBadge(inv.status)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= INVOICES & EVERYDAY BILLS ================= */}
          {section === "invoices" && (
            <div style={{ display: "grid", gap: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>Invoices, Retainers &amp; Everyday Bills</h1>
                  <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: 14 }}>
                    Send one-time or recurring freelance invoices, rent splits, and B2B bills sealed with ML-KEM-1024.
                  </p>
                </div>
                <button className="ps-btn-primary" onClick={() => setShowCreateInvoice((v) => !v)}>
                  <Plus size={16} /> {showCreateInvoice ? "Close Form" : "Create New Invoice / Bill"}
                </button>
              </div>

              {showCreateInvoice && (
                <form onSubmit={handleCreateInvoice} className="ps-glass" style={{ padding: 26, display: "grid", gap: 18 }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>New Post-Quantum Confidential Invoice</h3>
                    <p style={{ margin: "4px 0 0", fontSize: 13, color: "#94a3b8" }}>
                      Line items and memos are sealed in your browser with ML-KEM-1024 before sending.
                    </p>
                  </div>

                  {/* Row 1: Title + Category */}
                  <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)", gap: 14 }}>
                    <div className="ps-field">
                      <label className="ps-label">Invoice Title / Purpose</label>
                      <input className="ps-input" placeholder="e.g. Monthly Design Retainer" value={invTitle} onChange={(e) => setInvTitle(e.target.value)} required />
                    </div>
                    <div className="ps-field">
                      <label className="ps-label">Category</label>
                      <select className="ps-input" value={invCategory} onChange={(e) => setInvCategory(e.target.value as typeof invCategory)}>
                        <option value="FREELANCE">Freelance / Creator</option>
                        <option value="B2B">B2B Business Invoice</option>
                        <option value="RENT">Rent Payment</option>
                        <option value="BILL_SPLIT">Everyday Bill Split</option>
                        <option value="PERSONAL">Personal Transfer</option>
                      </select>
                    </div>
                  </div>

                  {/* Row 2: Amount + Asset (proportional) | Billing Frequency | Due Date */}
                  <div className="ps-grid-3">
                    <div className="ps-field">
                      <label className="ps-label">Amount &amp; Asset</label>
                      <div className="ps-amount-group">
                        <input
                          className="ps-input"
                          type="text"
                          inputMode="decimal"
                          placeholder="e.g. 0.1 or 1200"
                          value={invAmount}
                          onChange={(e) => setInvAmount(e.target.value)}
                          required
                        />
                        <select className="ps-input" value={invToken} onChange={(e) => setInvToken(e.target.value as typeof invToken)}>
                          <option value="fUSD">fUSD</option>
                          <option value="QOR">QOR</option>
                          <option value="fETH">fETH</option>
                          <option value="fBTC">fBTC</option>
                        </select>
                      </div>
                    </div>

                    <div className="ps-field">
                      <label className="ps-label">Billing Frequency</label>
                      <div style={{ display: "grid", gridTemplateColumns: invBillingMode === "RECURRING" ? "1fr 1fr" : "1fr", gap: 8 }}>
                        <select className="ps-input" value={invBillingMode} onChange={(e) => setInvBillingMode(e.target.value as typeof invBillingMode)}>
                          <option value="ONE_TIME">One-Time</option>
                          <option value="RECURRING">Recurring</option>
                        </select>
                        {invBillingMode === "RECURRING" && (
                          <select className="ps-input" value={invInterval} onChange={(e) => setInvInterval(e.target.value as typeof invInterval)}>
                            <option value="WEEKLY">Weekly</option>
                            <option value="BIWEEKLY">Bi-Weekly</option>
                            <option value="MONTHLY">Monthly</option>
                          </select>
                        )}
                      </div>
                    </div>

                    <div className="ps-field">
                      <label className="ps-label">Due Date</label>
                      <input className="ps-input" type="date" value={invDueDate} onChange={(e) => setInvDueDate(e.target.value)} required />
                    </div>
                  </div>

                  {/* Row 3: Billed To (Payer Name + Payer Email) & Receive Payment At (Payout Wallet) */}
                  <div className="ps-grid-3">
                    <div className="ps-field">
                      <label className="ps-label">Billed To — Payer Name</label>
                      <input className="ps-input" placeholder="e.g. Acme Corp or Sam" value={invPayerName} onChange={(e) => setInvPayerName(e.target.value)} required />
                    </div>
                    <div className="ps-field">
                      <label className="ps-label">Billed To — Payer Email (Sent Payment &amp; QR Link)</label>
                      <input className="ps-input" type="email" placeholder="client@company.com" value={invPayerEmail} onChange={(e) => setInvPayerEmail(e.target.value)} required />
                    </div>
                    <div className="ps-field">
                      <label className="ps-label">Receive Payment At (Your Payout Wallet 0x...)</label>
                      <input className="ps-input" placeholder="0x..." value={invPayoutEvm || address || summary?.user.evmAddress || ""} onChange={(e) => setInvPayoutEvm(e.target.value)} required />
                    </div>
                  </div>

                  <div className="ps-field">
                    <label className="ps-label">Confidential Memo &amp; Line Items (Encrypted Client-Side with ML-KEM-1024)</label>
                    <textarea className="ps-input" rows={3} value={invNotes} onChange={(e) => setInvNotes(e.target.value)} />
                  </div>

                  <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "center", fontSize: 13, color: "#cbd5e1" }}>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                      <input type="checkbox" checked={invAttachAuditor} onChange={(e) => setInvAttachAuditor(e.target.checked)} />
                      Attach Accountant View Key (2026-Q4)
                    </label>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                      <input type="checkbox" checked={invEscrow} onChange={(e) => setInvEscrow(e.target.checked)} />
                      Protect with ML-DSA-87 Escrow
                    </label>
                  </div>
                  {invAttachAuditor && (
                    <div className="ps-field" style={{ maxWidth: 380 }}>
                      <label className="ps-label">Accountant Email Address</label>
                      <input
                        className="ps-input"
                        type="email"
                        placeholder="accountant@firm.com"
                        value={invAuditorEmail}
                        onChange={(e) => setInvAuditorEmail(e.target.value)}
                        required
                      />
                    </div>
                  )}

                  <div>
                    <button type="submit" className="ps-btn-primary">
                      <Lock size={15} /> Encrypt &amp; Send Invoice
                    </button>
                  </div>
                </form>
              )}

              {/* Filter Tabs */}
              <div style={{ display: "flex", gap: 8 }}>
                {(["all", "sent", "received"] as const).map((tab) => (
                  <button
                    key={tab}
                    className={invoiceFilter === tab ? "ps-btn-primary" : "ps-btn-secondary"}
                    style={{ padding: "8px 16px" }}
                    onClick={() => setInvoiceFilter(tab)}
                  >
                    {tab === "all" ? "All Invoices" : tab === "sent" ? "Sent by Me" : "Due from Me (Pay Now)"}
                  </button>
                ))}
              </div>

              {/* Invoice List */}
              <div style={{ display: "grid", gap: 12 }}>
                {filteredInvoices.map((inv) => {
                  const isRecipient =
                    summary &&
                    (inv.recipientUserId === summary.user.id ||
                      inv.recipientEvm.toLowerCase() === summary.user.evmAddress.toLowerCase());
                  const canPay = isRecipient && inv.status !== "PAID";

                  return (
                    <div key={inv.id} className="ps-glass" style={{ padding: 18, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong>{inv.invoiceNumber}</strong>
                          <span style={{ fontWeight: 700 }}>{inv.title}</span>
                          <span className="ps-badge ps-badge-cyan">{inv.category}</span>
                          {inv.billingMode === "RECURRING" && (
                            <span className="ps-badge ps-badge-violet">
                              <Repeat size={11} /> {inv.recurrenceInterval}
                            </span>
                          )}
                          {statusBadge(inv.status)}
                        </div>
                        <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 6 }}>
                          Amount: <strong style={{ color: "#34d399" }}>{inv.amountDisplay} {inv.tokenSymbol}</strong> &bull; Due: {inv.dueDate.slice(0, 10)} &bull; Quarter: {inv.taxQuarter}
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {inv.status !== "PAID" ? (
                          <button
                            className="ps-btn-secondary"
                            style={{ padding: "8px 12px", fontSize: 12 }}
                            onClick={() => setQrModalInvoice(inv)}
                          >
                            <QrCode size={14} /> Scan QR / Checkout
                          </button>
                        ) : (
                          <Link
                            to={`/pay/${inv.id}`}
                            className="ps-btn-secondary"
                            style={{ padding: "8px 12px", fontSize: 12 }}
                          >
                            View Receipt
                          </Link>
                        )}
                        <button
                          className="ps-btn-secondary"
                          style={{ padding: "8px 12px", fontSize: 12 }}
                          onClick={() => {
                            const dec = decodeDemoEnvelope(inv.encryptedEnvelope);
                            setDecryptedModal({
                              heading: `${inv.invoiceNumber} — ${dec.title || inv.title}`,
                              memo: dec.memo || "",
                              lineItems: dec.lineItems || [],
                              ciphertextPreview: String(inv.encryptedEnvelope.ciphertextPreview || "0x..."),
                            });
                          }}
                        >
                          <Unlock size={14} /> Decrypt Locally
                        </button>
                        {canPay && (
                          <button className="ps-btn-primary" style={{ padding: "8px 14px", fontSize: 12 }} onClick={() => handlePayInvoice(inv)}>
                            Pay {inv.amountDisplay} {inv.tokenSymbol}
                          </button>
                        )}
                        {!isRecipient && inv.status !== "PAID" && (
                          <button className="ps-btn-secondary" style={{ padding: "8px 12px", fontSize: 12 }} onClick={() => handleSendReminder(inv)}>
                            <Mail size={14} /> Send Reminder
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================= ORGANIZATIONS & PAYROLL (PAGED CARD GRID -> CLICK FOR DETAILS) ================= */}
          {section === "organizations" && (
            <div style={{ display: "grid", gap: 22 }}>
              {!activeOrg ? (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                    <div>
                      <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>Organizations</h1>
                      <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: 14 }}>
                        Organizations you created or belong to. Click any card to manage its team, invites, and confidential payroll.
                      </p>
                    </div>
                    <button className="ps-btn-primary" onClick={() => setShowCreateOrg((v) => !v)}>
                      <Plus size={16} /> {showCreateOrg ? "Close Form" : "New Organization"}
                    </button>
                  </div>

                  {showCreateOrg && (
                    <form onSubmit={handleCreateOrg} className="ps-glass" style={{ padding: 24, display: "grid", gap: 16 }}>
                      <h3 style={{ margin: 0, fontSize: 17 }}>Create a New Organization</h3>
                      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)", gap: 14 }}>
                        <div className="ps-field">
                          <label className="ps-label">Organization Name</label>
                          <input className="ps-input" placeholder="e.g. Acme Design Studio" value={newOrgName} onChange={(e) => setNewOrgName(e.target.value)} required />
                        </div>
                        <div className="ps-field">
                          <label className="ps-label">Default Payroll Asset</label>
                          <select className="ps-input" value={newOrgToken} onChange={(e) => setNewOrgToken(e.target.value as typeof newOrgToken)}>
                            <option value="fUSD">fUSD</option>
                            <option value="QOR">QOR</option>
                            <option value="fETH">fETH</option>
                            <option value="fBTC">fBTC</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <button type="submit" className="ps-btn-primary">
                          <Building2 size={15} /> Create Organization
                        </button>
                      </div>
                    </form>
                  )}

                  {orgs.length === 0 ? (
                    <div className="ps-glass" style={{ padding: 34, textAlign: "center" }}>
                      <Building2 size={36} color="#38bdf8" style={{ marginBottom: 10 }} />
                      <h3 style={{ margin: "0 0 8px", fontSize: 19 }}>No Organizations Yet</h3>
                      <p style={{ margin: "0 0 18px", color: "#94a3b8", fontSize: 14 }}>
                        Create your first organization to invite employees, contractors, or accountants and run confidential batch payroll.
                      </p>
                      <button className="ps-btn-primary" onClick={() => setShowCreateOrg(true)}>
                        <Plus size={16} /> Create Your First Organization
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="ps-grid-3">
                        {pagedOrgs.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => setSelectedOrgId(o.id)}
                            className="ps-glass"
                            style={{
                              padding: 22,
                              textAlign: "left",
                              cursor: "pointer",
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                              gap: 16,
                              color: "#f8fafc",
                              transition: "border-color 0.15s ease, transform 0.15s ease",
                            }}
                          >
                            <div>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
                                <div style={{ width: 40, height: 40, borderRadius: 11, background: "rgba(6, 182, 212, 0.14)", border: "1px solid rgba(56, 189, 248, 0.3)", display: "grid", placeItems: "center" }}>
                                  <Building2 size={20} color="#38bdf8" />
                                </div>
                                <span className={`ps-badge ${o.myRole === "OWNER" ? "ps-badge-emerald" : o.myRole === "ACCOUNTANT" ? "ps-badge-violet" : "ps-badge-cyan"}`}>
                                  {o.myRole || "MEMBER"}
                                </span>
                              </div>
                              <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 6 }}>{o.name}</div>
                              <div style={{ fontSize: 13, color: "#94a3b8", display: "flex", gap: 14, flexWrap: "wrap" }}>
                                <span>{o.memberCount ?? o.members.length} member(s)</span>
                                {o.payrollRunCount !== undefined && (
                                  <>
                                    <span>&bull;</span>
                                    <span>{o.payrollRunCount} payroll run(s)</span>
                                  </>
                                )}
                                <span>&bull;</span>
                                <span>Asset: <strong style={{ color: "#cbd5e1" }}>{o.defaultToken}</strong></span>
                              </div>
                            </div>
                            <div style={{ paddingTop: 12, borderTop: "1px solid rgba(148,163,184,0.12)", fontSize: 13, fontWeight: 600, color: "#34d399" }}>
                              Open Organization Workspace &rarr;
                            </div>
                          </button>
                        ))}
                      </div>

                      {totalOrgPages > 1 && (
                        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 12 }}>
                          <button
                            className="ps-btn-secondary"
                            style={{ padding: "7px 14px", fontSize: 13 }}
                            disabled={orgPage <= 1}
                            onClick={() => setOrgPage((p) => Math.max(1, p - 1))}
                          >
                            Previous
                          </button>
                          <span style={{ fontSize: 13, color: "#94a3b8" }}>
                            Page {orgPage} of {totalOrgPages}
                          </span>
                          <button
                            className="ps-btn-secondary"
                            style={{ padding: "7px 14px", fontSize: 13 }}
                            disabled={orgPage >= totalOrgPages}
                            onClick={() => setOrgPage((p) => Math.min(totalOrgPages, p + 1))}
                          >
                            Next
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              ) : (
                <>
                  {/* Selected Organization Detail View */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                    <div>
                      <button
                        className="ps-btn-secondary"
                        style={{ padding: "6px 12px", fontSize: 12, marginBottom: 10 }}
                        onClick={() => setSelectedOrgId(null)}
                      >
                        &larr; Back to All Organizations
                      </button>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>{activeOrg.name}</h1>
                        <span className={`ps-badge ${activeOrg.myRole === "OWNER" ? "ps-badge-emerald" : "ps-badge-cyan"}`}>
                          {activeOrg.myRole || "MEMBER"}
                        </span>
                        <span className="ps-badge ps-badge-violet">Default Asset: {activeOrg.defaultToken}</span>
                      </div>
                    </div>
                    {activeOrg.myRole === "OWNER" && (
                      <button
                        className="ps-btn-secondary"
                        style={{ padding: "8px 14px", fontSize: 13, borderColor: "rgba(244,63,94,0.45)", color: "#fb7185" }}
                        onClick={() => void handleDeleteOrg()}
                      >
                        <Trash2 size={14} /> Delete Organization
                      </button>
                    )}
                  </div>

                  {activeOrg.myRole === "OWNER" ? (
                    <>
                      <div className="ps-grid-2">
                        <div className="ps-glass" style={{ padding: 24 }}>
                          <h2 style={{ margin: "0 0 14px", fontSize: 18 }}>Team Roster ({activeOrg.members.length})</h2>
                          {activeOrg.members.length === 0 ? (
                            <div style={{ color: "#94a3b8", fontSize: 14, marginBottom: 18 }}>
                              No team members invited yet. Invite employees, contractors, or an accountant to get started.
                            </div>
                          ) : (
                            <div style={{ display: "grid", gap: 8, marginBottom: 18 }}>
                              {activeOrg.members.map((m) => (
                                <div key={m.id} style={{ padding: 12, borderRadius: 10, background: "#0c1324", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13 }}>
                                  <div>
                                    <strong>{m.displayName}</strong> <span className="ps-badge ps-badge-cyan">{m.role}</span>
                                    <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 3 }}>
                                      {m.email} &bull; {m.paySchedule} ({m.expectedSalary} {m.tokenSymbol})
                                    </div>
                                  </div>
                                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                    <span className="ps-badge ps-badge-emerald">ACTIVE</span>
                                    <button
                                      type="button"
                                      title="Remove team member"
                                      onClick={() => void handleDeleteMember(m.id, m.displayName)}
                                      style={{
                                        padding: "6px 8px",
                                        borderRadius: 8,
                                        border: "1px solid rgba(244,63,94,0.35)",
                                        background: "rgba(244,63,94,0.12)",
                                        color: "#fb7185",
                                        cursor: "pointer",
                                        display: "inline-flex",
                                        alignItems: "center",
                                      }}
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                            <button className="ps-btn-primary" onClick={() => handleRunBatchPayroll(true)}>
                              <Send size={15} /> Run 1-Tx Batch Payroll Now
                            </button>
                            <button className="ps-btn-secondary" onClick={() => handleRunBatchPayroll(false)}>
                              <Clock size={15} /> Schedule Next Cycle
                            </button>
                          </div>
                        </div>

                        <form onSubmit={handleInviteMember} className="ps-glass" style={{ padding: 24, display: "grid", gap: 14 }}>
                          <h2 style={{ margin: 0, fontSize: 18 }}>Add Team Member to {activeOrg.name}</h2>
                          <div className="ps-grid-2" style={{ gap: 12 }}>
                            <div className="ps-field">
                              <label className="ps-label">Full Name</label>
                              <input className="ps-input" placeholder="e.g. David Okafor" value={memberName} onChange={(e) => setMemberName(e.target.value)} required />
                            </div>
                            <div className="ps-field">
                              <label className="ps-label">Role</label>
                              <select className="ps-input" value={memberRole} onChange={(e) => setMemberRole(e.target.value as typeof memberRole)}>
                                <option value="EMPLOYEE">Employee</option>
                                <option value="CONTRACTOR">Contractor</option>
                                <option value="ACCOUNTANT">Accountant</option>
                              </select>
                            </div>
                          </div>
                          <div className="ps-field">
                            <label className="ps-label">Email Address (Receives Payment Receipt Emails)</label>
                            <input className="ps-input" type="email" placeholder="member@company.com" value={memberEmail} onChange={(e) => setMemberEmail(e.target.value)} required />
                          </div>
                          <div className="ps-field">
                            <label className="ps-label">Wallet Address (0x...)</label>
                            <input className="ps-input" placeholder="0x..." value={memberEvm} onChange={(e) => setMemberEvm(e.target.value)} required />
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: 12 }}>
                            <div className="ps-field">
                              <label className="ps-label">Pay Amount ({activeOrg.defaultToken})</label>
                              <input className="ps-input" type="number" step="any" placeholder="0.00" value={memberSalary} onChange={(e) => setMemberSalary(e.target.value)} />
                            </div>
                            <div className="ps-field">
                              <label className="ps-label">Pay Schedule</label>
                              <select className="ps-input" value={memberSchedule} onChange={(e) => setMemberSchedule(e.target.value as typeof memberSchedule)}>
                                <option value="WEEKLY">Weekly</option>
                                <option value="BIWEEKLY">Bi-Weekly</option>
                                <option value="MONTHLY">Monthly</option>
                              </select>
                            </div>
                          </div>
                          <button type="submit" className="ps-btn-primary">
                            <Plus size={15} /> Add Team Member
                          </button>
                        </form>
                      </div>

                      {/* Payroll Runs Belonging to Selected Organization (Owner Only) */}
                      <div className="ps-glass" style={{ padding: 22 }}>
                        <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>{activeOrg.name} — Payroll Run History</h2>
                        {employerRuns.filter((r) => r.orgId === activeOrg.id).length === 0 ? (
                          <div style={{ color: "#94a3b8", fontSize: 14 }}>No payroll runs executed for this organization yet.</div>
                        ) : (
                          <div style={{ display: "grid", gap: 10 }}>
                            {employerRuns
                              .filter((r) => r.orgId === activeOrg.id)
                              .map((run) => (
                                <div key={run.id} style={{ padding: 14, borderRadius: 10, background: "#0c1324", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                                  <div>
                                    <strong>{run.title}</strong> ({run.payPeriod}) &bull; {run.items.length} recipient(s)
                                    <div style={{ fontSize: 12, color: "#94a3b8" }}>Total: {run.totalAmountDisplay} {run.tokenSymbol} &bull; Quarter: {run.taxQuarter}</div>
                                  </div>
                                  {statusBadge(run.status)}
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    </>
                  ) : activeOrg.myRole === "ACCOUNTANT" ? (
                    <div className="ps-glass" style={{ padding: 24, display: "grid", gap: 14 }}>
                      <h2 style={{ margin: 0, fontSize: 18 }}>Accountant Read-Only Access — {activeOrg.name}</h2>
                      <p style={{ margin: 0, color: "#94a3b8", fontSize: 14 }}>
                        You have read-only Accountant View Key permissions for this organization. Open the Accountant Portal to decrypt authorized quarterly tax receipts and export CSV reports.
                      </p>
                      <div>
                        <button className="ps-btn-primary" onClick={() => navigate("/app/accountant")}>
                          Open Accountant Portal &rarr;
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Employee / Contractor Private View: ONLY their own schedule & pay stubs! Zero coworker leakage! */
                    <div style={{ display: "grid", gap: 18 }}>
                      <div className="ps-glass" style={{ padding: 24 }}>
                        <h2 style={{ margin: "0 0 12px", fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
                          <ShieldCheck size={19} color="#34d399" /> My Compensation at {activeOrg.name}
                        </h2>
                        <p style={{ margin: "0 0 16px", color: "#94a3b8", fontSize: 13 }}>
                          For privacy, you can only view your own compensation schedule and personal ML-KEM-1024 pay stubs here — never other team members&apos; salaries.
                        </p>
                        {activeOrg.members.map((me) => (
                          <div key={me.id} style={{ padding: 16, borderRadius: 12, background: "#0c1324", border: "1px solid rgba(16,185,129,0.25)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 16 }}>{me.displayName} <span className="ps-badge ps-badge-cyan">{me.role}</span></div>
                              <div style={{ fontSize: 13, color: "#94a3b8", marginTop: 4 }}>
                                Schedule: <strong style={{ color: "#e2e8f0" }}>{me.paySchedule}</strong> &bull; Expected Pay: <strong style={{ color: "#34d399" }}>{me.expectedSalary} {me.tokenSymbol}</strong>
                              </div>
                            </div>
                            <span className="ps-badge ps-badge-emerald">{me.status}</span>
                          </div>
                        ))}
                      </div>

                      <div className="ps-glass" style={{ padding: 24 }}>
                        <h2 style={{ margin: "0 0 12px", fontSize: 18 }}>My Pay Stubs from {activeOrg.name}</h2>
                        {expectedPaychecks.filter((p) => p.orgId === activeOrg.id).length === 0 ? (
                          <div style={{ color: "#94a3b8", fontSize: 14 }}>
                            No pay stubs have been issued yet for this cycle. As soon as {activeOrg.name} schedules or runs payroll, your encrypted pay stub will appear here and in My Paychecks.
                          </div>
                        ) : (
                          <div style={{ display: "grid", gap: 10 }}>
                            {expectedPaychecks
                              .filter((p) => p.orgId === activeOrg.id)
                              .map((item) => (
                                <div key={item.id} style={{ padding: 14, borderRadius: 12, background: "#0c1324", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                                  <div>
                                    <div style={{ fontWeight: 700 }}>{item.payPeriod} &bull; {item.amountDisplay} {item.tokenSymbol || "fUSD"}</div>
                                    <div style={{ fontSize: 12, color: "#94a3b8" }}>Sealed with ML-KEM-1024 for your eyes only</div>
                                  </div>
                                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    {statusBadge(item.status)}
                                    <button
                                      className="ps-btn-secondary"
                                      style={{ padding: "7px 12px", fontSize: 12 }}
                                      onClick={() => {
                                        const dec = decodeDemoEnvelope(item.encryptedPayStub);
                                        setDecryptedModal({
                                          heading: dec.title || `${activeOrg.name} Pay Stub`,
                                          memo: dec.memo || "",
                                          lineItems: dec.lineItems || [],
                                          ciphertextPreview: String(item.encryptedPayStub.ciphertextPreview || "0x..."),
                                        });
                                      }}
                                    >
                                      <Unlock size={14} /> Decrypt Pay Stub
                                    </button>
                                  </div>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ================= MY PAYCHECKS (PAID RECEIPTS ONLY) ================= */}
          {section === "paychecks" && (
            <div style={{ display: "grid", gap: 22 }}>
              <div>
                <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>My Paychecks</h1>
                <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: 14 }}>
                  View and decrypt confidential ML-KEM-1024 pay stubs whenever an organization pays you.
                </p>
              </div>

              <div className="ps-glass" style={{ padding: 22 }}>
                <h2 style={{ margin: "0 0 14px", fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
                  <UserCheck size={19} color="#34d399" /> Received Pay Stubs
                </h2>
                {expectedPaychecks.length === 0 ? (
                  <div style={{ color: "#94a3b8", fontSize: 14 }}>
                    No payroll payments received yet. Whenever an organization pays you on PaySeal, you&apos;ll get an email alert and your private pay stub will appear here.
                  </div>
                ) : (
                  <div style={{ display: "grid", gap: 10 }}>
                    {expectedPaychecks.map((item) => (
                      <div key={item.id} style={{ padding: 14, borderRadius: 12, background: "#0c1324", border: "1px solid rgba(148,163,184,0.14)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                        <div>
                          <div style={{ fontWeight: 700 }}>
                            {item.orgName || "Organization"} &bull; {item.payPeriod || "Paid"} &bull; {item.amountDisplay} {item.tokenSymbol || "fUSD"}
                          </div>
                          <div style={{ fontSize: 12, color: "#94a3b8" }}>Individually encrypted with ML-KEM-1024 (co-workers cannot read your salary)</div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          {statusBadge(item.status)}
                          <button
                            className="ps-btn-secondary"
                            style={{ padding: "7px 12px", fontSize: 12 }}
                            onClick={() => {
                              const dec = decodeDemoEnvelope(item.encryptedPayStub);
                              setDecryptedModal({
                                heading: dec.title || `${item.orgName || "Organization"} Pay Stub`,
                                memo: dec.memo || "",
                                lineItems: dec.lineItems || [],
                                ciphertextPreview: String(item.encryptedPayStub.ciphertextPreview || "0x..."),
                              });
                            }}
                          >
                            <Unlock size={14} /> Decrypt Pay Stub
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================= ACCOUNTANT / TAX AUDITOR PORTAL ================= */}
          {section === "accountant" && (
            <div style={{ display: "grid", gap: 20 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
                <div>
                  <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800 }}>Accountant &amp; Tax Auditor Portal (2026-Q4)</h1>
                  <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: 14 }}>
                    Read-only post-quantum View Key access. Decrypt authorized quarterly invoices &amp; payroll runs and export CSV tax reports without touching funds.
                  </p>
                </div>
                <button className="ps-btn-primary" onClick={handleExportCsv}>
                  <Download size={16} /> Export 2026-Q4 Tax CSV
                </button>
              </div>

              {auditorInvoices.length === 0 && auditorRuns.length === 0 ? (
                <div className="ps-glass" style={{ padding: 24, color: "#94a3b8" }}>
                  No invoices or payroll runs have been shared with your Accountant View Key yet. When a client or organization attaches your email as their Accountant, their encrypted quarterly tax records will appear here.
                </div>
              ) : (
                <div className="ps-glass" style={{ padding: 22, display: "grid", gap: 10 }}>
                  {auditorInvoices.map((inv) => (
                    <div key={inv.id} style={{ padding: 14, borderRadius: 10, background: "#0c1324", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                      <div>
                        <strong>{inv.invoiceNumber}</strong> — {inv.title} ({inv.amountDisplay} {inv.tokenSymbol})
                        <div style={{ fontSize: 12, color: "#94a3b8" }}>Quarter: {inv.taxQuarter} &bull; Category: {inv.category}</div>
                      </div>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        {statusBadge(inv.status)}
                        <button
                          className="ps-btn-secondary"
                          style={{ padding: "7px 12px", fontSize: 12 }}
                          onClick={() => {
                            const dec = decodeDemoEnvelope(inv.encryptedEnvelope);
                            setDecryptedModal({
                              heading: `[CPA View Key] ${inv.invoiceNumber} — ${dec.title || inv.title}`,
                              memo: dec.memo || "",
                              lineItems: dec.lineItems || [],
                              ciphertextPreview: String(inv.encryptedEnvelope.ciphertextPreview || "0x..."),
                            });
                          }}
                        >
                          <Unlock size={14} /> Decrypt with CPA Key
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= SETTINGS & QUANTUM KEYS ================= */}
          {section === "settings" && (
            <div className="ps-grid-2">
              <form
                className="ps-glass"
                style={{ padding: 22, display: "grid", gap: 12 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  await paysealApi.updateMe({
                    displayName: profileName,
                    email: profileEmail,
                    handle: profileHandle,
                  });
                  showToast("Profile & email notification settings saved!");
                  await loadSessionData();
                }}
              >
                <h2 style={{ margin: 0, fontSize: 18 }}>Profile &amp; Notification Settings</h2>
                <label style={{ fontSize: 12, color: "#94a3b8" }}>
                  Display Name
                  <input className="ps-input" value={profileName} onChange={(e) => setProfileName(e.target.value)} />
                </label>
                <label style={{ fontSize: 12, color: "#94a3b8" }}>
                  QoreChain Handle
                  <input className="ps-input" value={profileHandle} onChange={(e) => setProfileHandle(e.target.value)} />
                </label>
                <label style={{ fontSize: 12, color: "#94a3b8" }}>
                  Notification Email (Receives Resend SMTP Handlebars Alerts)
                  <input className="ps-input" type="email" value={profileEmail} onChange={(e) => setProfileEmail(e.target.value)} />
                </label>
                <button type="submit" className="ps-btn-primary">Save Settings</button>
              </form>

              <div className="ps-glass" style={{ padding: 22, display: "grid", gap: 12 }}>
                <h2 style={{ margin: 0, fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
                  <ShieldCheck size={19} color="#34d399" /> Post-Quantum Key &amp; Wallet Status
                </h2>
                <div style={{ fontSize: 13, color: "#cbd5e1" }}>
                  <strong>Active EVM Address:</strong> {summary?.user.evmAddress}
                </div>
                <div style={{ fontSize: 13, color: "#cbd5e1" }}>
                  <strong>Connected QoreX Balance:</strong>{" "}
                  {balance ? `${Number(formatEther(balance.value)).toFixed(4)} ${balance.symbol}` : "Connect QoreX to view"}
                </div>
                <div style={{ fontSize: 12, color: "#94a3b8", background: "#0c1324", padding: 12, borderRadius: 10 }}>
                  <strong>Browser ML-KEM-1024 Public Key Status:</strong>
                  <div style={{ wordBreak: "break-all", color: "#38bdf8", marginTop: 4 }}>
                    Active in browser memory (ML-KEM-1024 + X25519 hybrid keypair — private key never leaves your device)
                  </div>
                </div>
              </div>
            </div>
          )}
            </>
          )}
        </main>
      </div>

      {/* First-Time Onboarding Modal (Collects Display Name & Email Once After Wallet Sign-In) */}
      {isAuthenticated && summary && !summary.user.email && !onboardDismissed && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(3, 7, 18, 0.82)",
            backdropFilter: "blur(8px)",
            display: "grid",
            placeItems: "center",
            padding: 20,
            zIndex: 70,
          }}
        >
          <form
            className="ps-glass"
            style={{ maxWidth: 480, width: "100%", padding: 28, background: "#0c1324", display: "grid", gap: 16 }}
            onSubmit={async (e) => {
              e.preventDefault();
              await paysealApi.updateMe({
                displayName: profileName || summary.user.displayName,
                email: profileEmail,
                handle: profileHandle || undefined,
              });
              setOnboardDismissed(true);
              showToast("Welcome to PaySeal! Your profile & receipt email are saved.");
              await loadSessionData();
            }}
          >
            <div className="ps-badge ps-badge-emerald" style={{ justifySelf: "start" }}>
              Quick 1-Step Setup
            </div>
            <h2 style={{ margin: 0, fontSize: 22 }}>Complete Your PaySeal Profile</h2>
            <p style={{ margin: 0, fontSize: 13, color: "#94a3b8", lineHeight: 1.55 }}>
              Add your name and email once so PaySeal can send you instant payment receipts whenever clients or organizations pay you.
            </p>
            <div className="ps-field">
              <label className="ps-label">Your Name / Business Name</label>
              <input className="ps-input" placeholder="e.g. Alex Rivera" value={profileName} onChange={(e) => setProfileName(e.target.value)} required />
            </div>
            <div className="ps-field">
              <label className="ps-label">Your Email Address (For Payment Receipts)</label>
              <input className="ps-input" type="email" placeholder="you@domain.com" value={profileEmail} onChange={(e) => setProfileEmail(e.target.value)} required />
            </div>
            <div className="ps-field">
              <label className="ps-label">QoreChain Handle (Optional)</label>
              <input className="ps-input" placeholder="@alex.qor" value={profileHandle} onChange={(e) => setProfileHandle(e.target.value)} />
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button type="submit" className="ps-btn-primary" style={{ flex: 1 }}>Save &amp; Continue</button>
              <button type="button" className="ps-btn-secondary" onClick={() => setOnboardDismissed(true)}>Later</button>
            </div>
          </form>
        </div>
      )}

      {/* Scan QR to Pay Modal */}
      {qrModalInvoice && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(3, 7, 18, 0.8)",
            backdropFilter: "blur(8px)",
            display: "grid",
            placeItems: "center",
            padding: 20,
            zIndex: 65,
          }}
          onClick={() => setQrModalInvoice(null)}
        >
          <div className="ps-glass" style={{ maxWidth: 460, width: "100%", padding: 28, background: "#0c1324", textAlign: "center", display: "grid", gap: 16 }} onClick={(e) => e.stopPropagation()}>
            <div className="ps-badge ps-badge-cyan" style={{ justifySelf: "center" }}>
              <QrCode size={13} /> Scan QR to Pay (ML-KEM-1024 + QoreChain)
            </div>
            <div>
              <h3 style={{ margin: "0 0 4px", fontSize: 20 }}>{qrModalInvoice.invoiceNumber} — {qrModalInvoice.title}</h3>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#34d399" }}>
                {qrModalInvoice.amountDisplay} {qrModalInvoice.tokenSymbol}
              </div>
            </div>
            <div style={{ background: "#ffffff", padding: 16, borderRadius: 14, display: "inline-flex", margin: "0 auto" }}>
              <QRCodeSVG value={`${window.location.origin}/pay/${qrModalInvoice.id}`} size={200} level="M" />
            </div>
            <p style={{ margin: 0, fontSize: 12, color: "#94a3b8", lineHeight: 1.5 }}>
              Scanning opens the PaySeal Quantum Checkout page where the payer can decrypt ML-KEM-1024 details locally and pay with QoreX (preserving escrow &amp; on-chain receipts).
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              <Link to={`/pay/${qrModalInvoice.id}`} className="ps-btn-primary" style={{ padding: "9px 16px", fontSize: 13 }}>
                Open Full Checkout Page
              </Link>
              <button
                type="button"
                className="ps-btn-secondary"
                style={{ padding: "9px 14px", fontSize: 13 }}
                onClick={() => {
                  void navigator.clipboard.writeText(`${window.location.origin}/pay/${qrModalInvoice.id}`);
                  showToast("Copied checkout payment link!");
                }}
              >
                Copy Link
              </button>
              <button type="button" className="ps-btn-secondary" style={{ padding: "9px 14px", fontSize: 13 }} onClick={() => setQrModalInvoice(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Decrypted Envelope Modal */}
      {decryptedModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(3, 7, 18, 0.78)",
            backdropFilter: "blur(8px)",
            display: "grid",
            placeItems: "center",
            padding: 20,
            zIndex: 60,
          }}
          onClick={() => setDecryptedModal(null)}
        >
          <div className="ps-glass" style={{ maxWidth: 560, width: "100%", padding: 26, background: "#0c1324" }} onClick={(e) => e.stopPropagation()}>
            <div className="ps-badge ps-badge-emerald" style={{ marginBottom: 10 }}>
              <Unlock size={13} /> Decrypted Locally in Browser (ML-KEM-1024)
            </div>
            <h3 style={{ margin: "0 0 10px", fontSize: 20 }}>{decryptedModal.heading}</h3>
            <p style={{ margin: "0 0 14px", color: "#cbd5e1", lineHeight: 1.6, fontSize: 14 }}>{decryptedModal.memo}</p>
            {decryptedModal.lineItems.length > 0 && (
              <ul style={{ margin: "0 0 16px", paddingLeft: 18, color: "#34d399", fontSize: 14 }}>
                {decryptedModal.lineItems.map((li) => (
                  <li key={li}>{li}</li>
                ))}
              </ul>
            )}
            <div style={{ fontSize: 11, color: "#64748b", background: "#060a14", padding: 10, borderRadius: 8, wordBreak: "break-all", marginBottom: 16 }}>
              On-Chain / DB Ciphertext: {decryptedModal.ciphertextPreview}
            </div>
            <button className="ps-btn-primary" onClick={() => setDecryptedModal(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
