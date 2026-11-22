import { useMemo, useState } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import {
  QORECHAIN_REST_ENDPOINTS,
  classifyEvmWindowRejection,
  evmWindowStatus,
  qorechainTestnet,
  toQorAddress,
  type EvmWindowRejection,
} from "@qorechain/evm";
import { useQuery } from "@tanstack/react-query";
import { formatEther, parseUnits, type Address } from "viem";
import { useAccount, useBalance, useBlockNumber, useWriteContract } from "wagmi";
import {
  FEST_TOKENS,
  PAYMENT_CATEGORIES,
  PAYSEAL_CONFIDENTIAL_PAY_ABI,
  PAYSEAL_DEPLOYMENTS,
} from "./contracts/paysealConfig.js";
import {
  createLocalSealKeyPair,
  sealConfidentialPayload,
  tryOpenConfidentialPayload,
  type SealedEnvelopeResult,
} from "./lib/qoresealClient.js";

const REMEDY: Record<EvmWindowRejection, string> = {
  "no-pqc-key": "Your wallet has no registered ML-DSA-87 quantum key yet. Register one first.",
  "no-window": "Your EVM Authorisation Window is closed. Open a scoped window in QoreX or `pnpm window open`.",
  exhausted: "Your EVM window ran out of transactions, blocks, or budget. Open a fresh window.",
  invalid: "The chain refused the window parameters.",
};

const REST_PROXY: Record<number, string | undefined> = Object.fromEntries(
  Object.keys(QORECHAIN_REST_ENDPOINTS).map((id) => [
    Number(id),
    Number(id) === qorechainTestnet.id ? "/lcd-testnet" : "/lcd-mainnet",
  ]),
);

type TabKey = "personal" | "invoice" | "payroll" | "inspector";

export function App() {
  const { address, chainId, isConnected } = useAccount();
  const { data: balance } = useBalance({ address });
  const { data: block } = useBlockNumber({ watch: true });
  const { writeContractAsync, isPending, error: writeError } = useWriteContract();

  const [activeTab, setActiveTab] = useState<TabKey>("personal");

  // Local client-side QoreSeal ML-KEM-1024 + X25519 keypairs for instant browser encryption & 3-perspective demo
  const [demoKeys] = useState(() => ({
    sender: createLocalSealKeyPair(),
    recipient: createLocalSealKeyPair(),
    auditor: createLocalSealKeyPair(),
    stranger: createLocalSealKeyPair(),
  }));

  // Form states
  const [recipientInput, setRecipientInput] = useState("0x70997970C51812dc3A010C7d01b50e0d17dc79C8");
  const [auditorEnabled, setAuditorEnabled] = useState(true);
  const [tokenIdx, setTokenIdx] = useState(1); // Default fUSD
  const [amountInput, setAmountInput] = useState("125");
  const [categoryIdx, setCategoryIdx] = useState(0);
  const [titleInput, setTitleInput] = useState("November Rent Split / Freelance Milestone");
  const [notesInput, setNotesInput] = useState(
    "50% share for November apartment utilities & internet. Private receipt for tax filing.",
  );
  const [requireEscrow, setRequireEscrow] = useState(true);
  const [taxQuarter, setTaxQuarter] = useState("2026-Q4");
  const [lastSealed, setLastSealed] = useState<SealedEnvelopeResult | null>(null);
  const [inspectorRole, setInspectorRole] = useState<"recipient" | "auditor" | "stranger">("recipient");
  const [statusMessage, setStatusMessage] = useState<string>("");

  const qorAddress = useMemo(() => {
    if (!address) return null;
    try {
      return toQorAddress(address);
    } catch {
      return null;
    }
  }, [address]);

  const restBase = chainId ? REST_PROXY[chainId] : "/lcd-testnet";

  // Live EVM Window Status query
  const windowQuery = useQuery({
    queryKey: ["evm-window", chainId, address],
    queryFn: () => evmWindowStatus({ rest: restBase!, address: address! }),
    enabled: Boolean(isConnected && address && restBase),
    refetchInterval: 10_000,
  });

  // Live QoreSeal ML-KEM-1024 Key Registry query
  const kemQuery = useQuery({
    queryKey: ["kem-key", qorAddress],
    queryFn: async () => {
      const res = await fetch(`${restBase}/qorechain/pqc/v1/kem/${qorAddress}`);
      if (!res.ok) return { found: false };
      return (await res.json()) as { found: boolean; key?: { algorithm_name?: string } };
    },
    enabled: Boolean(qorAddress && restBase),
    refetchInterval: 15_000,
  });

  const selectedToken = FEST_TOKENS[tokenIdx];
  const rejection = writeError ? classifyEvmWindowRejection(writeError) : undefined;

  function handleSealPreview(kind: "personal" | "invoice" | "payroll") {
    const recipients = auditorEnabled
      ? [demoKeys.sender, demoKeys.recipient, demoKeys.auditor]
      : [demoKeys.sender, demoKeys.recipient];

    const sealed = sealConfidentialPayload(
      {
        kind,
        title: titleInput,
        description: notesInput,
        amountDisplay: amountInput,
        tokenSymbol: selectedToken.symbol,
        taxQuarter: auditorEnabled ? taxQuarter : undefined,
        createdAtIso: new Date().toISOString(),
      },
      recipients,
      kind === "payroll" ? `payseal-payroll-${taxQuarter}` : "payseal-invoice-v1",
    );
    setLastSealed(sealed);
    setStatusMessage(
      `Encrypted client-side with ML-KEM-1024 + X25519 (${sealed.byteLength.toLocaleString()} bytes, ${sealed.recipientCount} recipients).`,
    );
    return sealed;
  }

  async function handleSubmitOnChain(kind: "personal" | "invoice") {
    const sealed = handleSealPreview(kind);
    if (!isConnected || !address) {
      setStatusMessage("Sealed in browser! Connect QoreX / MetaMask on Diana Testnet (9800) to broadcast on-chain.");
      return;
    }
    if (PAYSEAL_DEPLOYMENTS.PaySealConfidentialPay === "0x0000000000000000000000000000000000000000") {
      setStatusMessage(
        "Envelope sealed! Deploy PaySeal contracts with `pnpm run deploy:testnet` and run `pnpm run export:frontend` to enable live contract writes.",
      );
      return;
    }

    const parsedAmount = parseUnits(amountInput || "0", selectedToken.decimals);
    const auditorAddr = auditorEnabled
      ? ("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" as Address)
      : ("0x0000000000000000000000000000000000000000" as Address);

    if (kind === "personal") {
      const hash = await writeContractAsync({
        address: PAYSEAL_DEPLOYMENTS.PaySealConfidentialPay,
        abi: PAYSEAL_CONFIDENTIAL_PAY_ABI,
        functionName: "sendDirectConfidentialPayment",
        args: [
          recipientInput as Address,
          auditorAddr,
          selectedToken.address,
          parsedAmount,
          categoryIdx,
          sealed.envelopeHash,
          sealed.envelopeText,
        ],
        value: selectedToken.isNative ? parsedAmount : 0n,
      });
      setStatusMessage(`Confidential payment broadcast on QoreChain Diana! Tx: ${hash}`);
    } else {
      const hash = await writeContractAsync({
        address: PAYSEAL_DEPLOYMENTS.PaySealConfidentialPay,
        abi: PAYSEAL_CONFIDENTIAL_PAY_ABI,
        functionName: "createInvoice",
        args: [
          recipientInput as Address,
          auditorAddr,
          selectedToken.address,
          parsedAmount,
          0n,
          categoryIdx,
          requireEscrow,
          sealed.envelopeHash,
          sealed.envelopeText,
        ],
      });
      setStatusMessage(`Confidential invoice created on QoreChain Diana! Tx: ${hash}`);
    }
  }

  const inspectionResult = useMemo(() => {
    if (!lastSealed) return null;
    const keyToUse =
      inspectorRole === "recipient"
        ? demoKeys.recipient
        : inspectorRole === "auditor"
          ? demoKeys.auditor
          : demoKeys.stranger;
    return tryOpenConfidentialPayload(lastSealed.envelopeText, keyToUse, "payseal-invoice-v1");
  }, [lastSealed, inspectorRole, demoKeys]);

  return (
    <div className="container">
      <header className="topbar">
        <div className="brand">
          <div className="brand-badge">PS</div>
          <div>
            <h1 style={{ margin: 0, fontSize: 20 }}>PaySeal</h1>
            <div style={{ fontSize: 13, color: "var(--muted)" }}>
              Post-Quantum Confidential Invoicing, Payroll &amp; Everyday Payments on QoreChain
            </div>
          </div>
        </div>
        <ConnectButton />
      </header>

      <section className="status-strip">
        <div className="stat-card">
          <div className="stat-label">Network &amp; Latest Block</div>
          <div className="stat-value">
            Diana Testnet (9800) • #{block?.toString() ?? "..."}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Connected Account (0x / qor1)</div>
          <div className="stat-value">
            {isConnected && address
              ? `${address.slice(0, 10)}...${address.slice(-6)} (${balance ? `${Number(formatEther(balance.value)).toFixed(3)} QOR` : "..."})`
              : "Not connected (Browser Encryption Sandbox Active)"}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Scoped EVM Window</div>
          <div className="stat-value">
            {!isConnected
              ? "Connect wallet to inspect"
              : windowQuery.data?.found && windowQuery.data.live
                ? `Live (${windowQuery.data.remainingTxs.toString()} txs, ${windowQuery.data.remainingBlocks.toString()} blocks left)`
                : "Closed — open via QoreX or `pnpm window open`"}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">QoreSeal ML-KEM-1024 Key</div>
          <div className="stat-value">
            {!isConnected
              ? "Local Browser Key Ready"
              : kemQuery.data?.found
                ? "Registered On-Chain (ML-KEM-1024)"
                : "Not registered yet (`pnpm window register-kem`)"}
          </div>
        </div>
      </section>

      <nav className="tabs">
        <button
          type="button"
          className={`tab-btn ${activeTab === "personal" ? "active" : ""}`}
          onClick={() => setActiveTab("personal")}
        >
          1. Everyday Personal &amp; Bill Split
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === "invoice" ? "active" : ""}`}
          onClick={() => setActiveTab("invoice")}
        >
          2. Freelancer &amp; Business Invoicing
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === "payroll" ? "active" : ""}`}
          onClick={() => setActiveTab("payroll")}
        >
          3. Confidential Batch Payroll
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === "inspector" ? "active" : ""}`}
          onClick={() => setActiveTab("inspector")}
        >
          4. 3-Perspective Privacy Inspector
        </button>
      </nav>

      <div className="grid-2">
        <section className="card">
          <h2>
            {activeTab === "personal" && "Send a Private Payment (Rent, Split Bills, Tips)"}
            {activeTab === "invoice" && "Create a Quantum-Sealed Invoice"}
            {activeTab === "payroll" && "Run 1-Click Confidential Team Payroll"}
            {activeTab === "inspector" && "Test Quantum Encryption Live"}
          </h2>

          <p style={{ color: "var(--muted)", fontSize: 14, marginTop: -6, marginBottom: 18 }}>
            Your memo, line items, and tax notes are encrypted right inside your browser with{" "}
            <strong>ML-KEM-1024 + X25519</strong> before anything touches QoreChain. Nobody else—not even a
            future quantum computer—can read them.
          </p>

          <div className="field">
            <label>Recipient Address (0x...) or @handle</label>
            <input value={recipientInput} onChange={(e) => setRecipientInput(e.target.value)} />
          </div>

          <div className="grid-2" style={{ gap: 12 }}>
            <div className="field">
              <label>Token</label>
              <select value={tokenIdx} onChange={(e) => setTokenIdx(Number(e.target.value))}>
                {FEST_TOKENS.map((t, i) => (
                  <option key={t.symbol} value={i}>
                    {t.symbol} — {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Amount ({selectedToken.symbol})</label>
              <input value={amountInput} onChange={(e) => setAmountInput(e.target.value)} />
            </div>
          </div>

          <div className="field">
            <label>Payment Category</label>
            <select value={categoryIdx} onChange={(e) => setCategoryIdx(Number(e.target.value))}>
              {PAYMENT_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Private Title (Encrypted — Hidden from Public)</label>
            <input value={titleInput} onChange={(e) => setTitleInput(e.target.value)} />
          </div>

          <div className="field">
            <label>Private Notes / Deliverables / Tax Details (Encrypted)</label>
            <textarea rows={3} value={notesInput} onChange={(e) => setNotesInput(e.target.value)} />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 18 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={auditorEnabled}
                onChange={(e) => setAuditorEnabled(e.target.checked)}
              />
              Attach Optional Accountant / Tax Auditor View Key ({taxQuarter})
            </label>
            {auditorEnabled && (
              <input
                style={{ width: 160, background: "var(--panel-2)", border: "1px solid var(--border)", color: "var(--text)", padding: "6px 10px", borderRadius: 8 }}
                value={taxQuarter}
                onChange={(e) => setTaxQuarter(e.target.value)}
                placeholder="e.g. 2026-Q4"
              />
            )}
            {activeTab === "invoice" && (
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={requireEscrow}
                  onChange={(e) => setRequireEscrow(e.target.checked)}
                />
                Protect Funds in Quantum Escrow (Requires ML-DSA-87 <code>pqcVerify</code> to release)
              </label>
            )}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <button
              type="button"
              className="btn-primary"
              disabled={isPending}
              onClick={() =>
                activeTab === "invoice"
                  ? void handleSubmitOnChain("invoice")
                  : activeTab === "personal"
                    ? void handleSubmitOnChain("personal")
                    : void handleSealPreview(activeTab === "payroll" ? "payroll" : "invoice")
              }
            >
              {isPending ? "Broadcasting..." : "Seal with ML-KEM-1024 & Submit"}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => handleSealPreview(activeTab === "payroll" ? "payroll" : "invoice")}
            >
              Seal Locally Only (Free Preview)
            </button>
          </div>

          {statusMessage && (
            <p style={{ marginTop: 14, fontSize: 13, color: "var(--teal)" }}>{statusMessage}</p>
          )}
          {writeError && (
            <p style={{ marginTop: 10, fontSize: 13, color: "var(--danger)" }}>
              Transaction refused: {rejection ? REMEDY[rejection] : writeError.message}
            </p>
          )}
        </section>

        <section className="card">
          <h3>3-Perspective Quantum Privacy Inspector</h3>
          <p style={{ color: "var(--muted)", fontSize: 14 }}>
            Switch between who is looking at the blockchain to prove that only authorized keys can read the
            payment details.
          </p>

          <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
            <button
              type="button"
              className={`btn-secondary ${inspectorRole === "recipient" ? "active" : ""}`}
              style={inspectorRole === "recipient" ? { borderColor: "var(--teal)", color: "var(--teal)" } : {}}
              onClick={() => setInspectorRole("recipient")}
            >
              Payee / Employee View
            </button>
            <button
              type="button"
              className={`btn-secondary ${inspectorRole === "auditor" ? "active" : ""}`}
              style={inspectorRole === "auditor" ? { borderColor: "var(--accent)", color: "#c4b5fd" } : {}}
              onClick={() => setInspectorRole("auditor")}
            >
              Accountant / Tax Auditor View
            </button>
            <button
              type="button"
              className={`btn-secondary ${inspectorRole === "stranger" ? "active" : ""}`}
              style={inspectorRole === "stranger" ? { borderColor: "var(--danger)", color: "#f87171" } : {}}
              onClick={() => setInspectorRole("stranger")}
            >
              Public / Quantum Attacker View
            </button>
          </div>

          {!lastSealed ? (
            <div style={{ padding: 20, border: "1px dashed var(--border)", borderRadius: 12, color: "var(--muted)" }}>
              Click <strong>"Seal Locally Only (Free Preview)"</strong> on the left to generate a real{" "}
              <code>qoreseal:</code> ML-KEM-1024 + X25519 envelope in your browser and inspect it here.
            </div>
          ) : (
            <div>
              <div style={{ marginBottom: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
                <span className="pill pill-purple">ML-KEM-1024 + X25519 Hybrid</span>
                <span className="pill pill-green">{lastSealed.byteLength.toLocaleString()} bytes</span>
                <span className="pill pill-green">{lastSealed.recipientCount} Recipients</span>
              </div>

              <div className="stat-label" style={{ marginBottom: 6 }}>
                What Is Stored Publicly On-Chain (Ciphertext Only):
              </div>
              <div className="mono-box" style={{ marginBottom: 16 }}>
                {lastSealed.envelopeText}
              </div>

              <div className="stat-label" style={{ marginBottom: 6 }}>
                Decryption Result for Selected Role:
              </div>
              {inspectionResult?.ok ? (
                <div
                  style={{
                    background: "rgba(20, 184, 166, 0.1)",
                    border: "1px solid rgba(20, 184, 166, 0.4)",
                    borderRadius: 12,
                    padding: 14,
                  }}
                >
                  <div className="pill pill-green" style={{ marginBottom: 8 }}>
                    DECRYPTED SUCCESSFULLY
                  </div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{inspectionResult.payload.title}</div>
                  <div style={{ fontSize: 14, marginTop: 6 }}>{inspectionResult.payload.description}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>
                    Amount: {inspectionResult.payload.amountDisplay} {inspectionResult.payload.tokenSymbol}
                    {inspectionResult.payload.taxQuarter
                      ? ` • Tax Quarter: ${inspectionResult.payload.taxQuarter}`
                      : ""}
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    background: "rgba(239, 68, 68, 0.1)",
                    border: "1px solid rgba(239, 68, 68, 0.4)",
                    borderRadius: 12,
                    padding: 14,
                  }}
                >
                  <div className="pill pill-red" style={{ marginBottom: 8 }}>
                    ACCESS DENIED — QUANTUM ENVELOPE LOCKED
                  </div>
                  <div style={{ fontSize: 13, color: "#fca5a5" }}>
                    {inspectorRole === "auditor" && !auditorEnabled
                      ? "Auditor View Key was NOT attached to this payment, so the accountant cannot read it."
                      : `Decryption blocked by QoreSeal ML-KEM-1024: ${inspectionResult?.error ?? "NOT_A_RECIPIENT"}`}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
