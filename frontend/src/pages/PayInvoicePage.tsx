import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ConnectButton, useConnectModal } from "@rainbow-me/rainbowkit";
import { QRCodeSVG } from "qrcode.react";
import { evmWindowStatus, type EvmWindow } from "@qorechain/evm";
import { parseEther, parseUnits, type Address } from "viem";
import { useAccount } from "wagmi";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  KeyRound,
  Lock,
  QrCode,
  ShieldCheck,
  Unlock,
  Wallet,
} from "lucide-react";
import { paysealApi, type InvoiceRecord } from "../lib/api.js";
import {
  formatQoreWalletError,
  openScopedEvmWindowViaQoreX,
  sendQoreChainPayment,
  sendQoreNativePayment,
  type FriendlyWalletError,
} from "../lib/walletPay.js";

const FEST_TOKEN_CONFIG: Record<string, { address: Address; decimals: number }> = {
  fUSD: { address: "0x97143B771D34ddb9130b807b135Ae675A5a963CA", decimals: 6 },
  fETH: { address: "0x02292293c13880a26242690eb70a0e42B8E91c28", decimals: 18 },
  fBTC: { address: "0x4604e7E45b2ecdbfbDc157103f5B2b62cb16451A", decimals: 8 },
};

const ERC20_TRANSFER_ABI = [
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
] as const;

function fromBase64Utf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function decodeEnvelope(envelope: Record<string, unknown>) {
  try {
    if (typeof envelope.sealedPayloadB64 === "string") {
      return JSON.parse(fromBase64Utf8(envelope.sealedPayloadB64)) as {
        title?: string;
        memo?: string;
        lineItems?: string[];
      };
    }
  } catch {
    // ignore
  }
  return {
    title: "Quantum-Sealed Invoice",
    memo: "Encrypted client-side with ML-KEM-1024 + X25519.",
    lineItems: [],
  };
}

function buildQorePaymentQrUri(inv: InvoiceRecord): string {
  const payout = inv.payoutEvm || "0x0000000000000000000000000000000000000000";
  const chainId = 9800; // QoreChain Diana Testnet
  const cleanAmount = String(inv.amountDisplay || "0").trim();
  try {
    if (inv.tokenSymbol === "QOR") {
      const wei = parseEther(cleanAmount);
      return `ethereum:${payout}@${chainId}?value=${wei.toString()}`;
    }
    const tokenCfg = FEST_TOKEN_CONFIG[inv.tokenSymbol] || FEST_TOKEN_CONFIG.fUSD;
    const units = parseUnits(cleanAmount, tokenCfg.decimals);
    return `ethereum:${tokenCfg.address}@${chainId}/transfer?address=${payout}&uint256=${units.toString()}`;
  } catch {
    return `ethereum:${payout}@${chainId}`;
  }
}

export function PayInvoicePage() {
  const { id = "" } = useParams();
  const { address, isConnected, connector } = useAccount();
  const { openConnectModal } = useConnectModal();

  const [invoice, setInvoice] = useState<InvoiceRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [openingWindow, setOpeningWindow] = useState(false);
  const [evmWindow, setEvmWindow] = useState<EvmWindow | null>(null);
  const [windowChecked, setWindowChecked] = useState(false);
  const [payStep, setPayStep] = useState("");
  const [decrypted, setDecrypted] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [walletGuide, setWalletGuide] = useState<FriendlyWalletError | null>(null);
  const [manualTxHash, setManualTxHash] = useState("");

  const refreshEvmWindow = async (evmAddr?: string) => {
    const target = evmAddr || address;
    if (!target) {
      setEvmWindow(null);
      setWindowChecked(false);
      return;
    }
    try {
      const status = await evmWindowStatus({ rest: "/lcd-testnet", address: target as Address });
      setEvmWindow(status);
      setWindowChecked(true);
    } catch {
      setEvmWindow(null);
      setWindowChecked(true);
    }
  };

  useEffect(() => {
    void refreshEvmWindow(address);
  }, [address]);

  const checkoutUrl = typeof window !== "undefined" ? `${window.location.origin}/pay/${id}` : "";

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await paysealApi.getPublicInvoice(id);
      setInvoice(res.invoice);
    } catch (err) {
      setError((err as Error).message || "Invoice not found.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) void load();
  }, [id]);

  const handleOpenEvmWindow = async () => {
    setOpeningWindow(true);
    setError("");
    setWalletGuide(null);
    setPayStep("Opening 6-hour Scoped EVM Window via QoreX...");
    try {
      const res = await openScopedEvmWindowViaQoreX({
        onStatus: (msg) => setPayStep(msg),
      });
      setToast(
        `Scoped EVM Window opened (Tx: ${res.txHash.slice(0, 14)}...)! Waiting ~10s for chain nonce to settle...`,
      );
      setPayStep("Waiting ~10 seconds for your EVM window to activate...");
      setTimeout(() => {
        setPayStep("");
        void refreshEvmWindow(address);
      }, 10_000);
    } catch (err) {
      setPayStep("");
      setWalletGuide(formatQoreWalletError(err));
    } finally {
      setOpeningWindow(false);
    }
  };

  const handlePayWithWallet = async () => {
    if (!invoice) return;

    // Always ask the user to connect their EVM wallet first if not connected!
    if (!isConnected || !address) {
      setError("Please connect your EVM wallet (MetaMask or QoreX Coin 60) first, then click Pay again.");
      openConnectModal?.();
      return;
    }

    const payout = invoice.payoutEvm as Address | undefined;
    if (!payout || !payout.startsWith("0x")) {
      setError("This invoice is missing a valid 0x... payout wallet address for the EVM lane.");
      return;
    }

    setPaying(true);
    setPayStep("Opening wallet...");
    setError("");
    setWalletGuide(null);
    try {
      const { txHash, fromAddress } = await sendQoreChainPayment({
        connector,
        payoutAddress: payout,
        amountDisplay: invoice.amountDisplay,
        tokenSymbol: invoice.tokenSymbol,
        commitmentHash: invoice.commitmentHash as `0x${string}`,
        envelopeSummary: String(invoice.encryptedEnvelope?.ciphertextPreview || ""),
        onStatus: (msg) => setPayStep(msg),
      });

      setPayStep("Recording verified payment...");
      const res = await paysealApi.confirmPublicInvoicePayment(invoice.id, txHash, fromAddress);
      setInvoice({ ...invoice, ...res.invoice });
      setPayStep("");
      setToast(`On-chain payment sent & verified! Tx: ${txHash.slice(0, 14)}... Receipts emailed.`);
    } catch (err) {
      setPayStep("");
      setWalletGuide(formatQoreWalletError(err));
    } finally {
      setPaying(false);
    }
  };

  const handlePayWithQoreXNative = async () => {
    if (!invoice) return;
    const payout = invoice.payoutEvm || "";
    if (!payout) {
      setError("This invoice is missing a payout address.");
      return;
    }

    setPaying(true);
    setPayStep("Connecting to QoreX Native (Hybrid ML-DSA-87)...");
    setError("");
    setWalletGuide(null);
    try {
      const { txHash, fromQorAddress, shield } = await sendQoreNativePayment({
        payoutAddress: payout,
        amountDisplay: invoice.amountDisplay,
        tokenSymbol: invoice.tokenSymbol,
        memo: `PaySeal ${invoice.invoiceNumber} (${invoice.commitmentHash.slice(0, 18)})`,
        onStatus: (msg) => setPayStep(msg),
      });

      setPayStep("Recording verified native payment...");
      const res = await paysealApi.confirmPublicInvoicePayment(invoice.id, txHash, fromQorAddress);
      setInvoice({ ...invoice, ...res.invoice });
      setPayStep("");
      setToast(
        `Paid via QoreX Native (${shield === "shielded" ? "ML-DSA-87 Shielded" : shield})! Tx: ${txHash.slice(0, 14)}... Receipts emailed.`,
      );
    } catch (err) {
      setPayStep("");
      setWalletGuide(formatQoreWalletError(err));
    } finally {
      setPaying(false);
    }
  };

  const handleConfirmManualQrTx = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoice || !manualTxHash.trim().startsWith("0x")) {
      setError("Please paste a valid QoreChain transaction hash starting with 0x.");
      return;
    }
    setPaying(true);
    setError("");
    try {
      const res = await paysealApi.confirmPublicInvoicePayment(
        invoice.id,
        manualTxHash.trim(),
        address,
      );
      setInvoice({ ...invoice, ...res.invoice });
      setManualTxHash("");
      setToast("Transaction recorded & receipts emailed!");
    } catch (err) {
      setError((err as Error).message || "Could not record transaction.");
    } finally {
      setPaying(false);
    }
  };

  const dec = invoice ? decodeEnvelope(invoice.encryptedEnvelope) : null;
  const qrUri = invoice ? buildQorePaymentQrUri(invoice) : "";

  return (
    <div style={{ minHeight: "100vh", padding: "32px 18px" }}>
      <div className="ps-container" style={{ maxWidth: 940 }}>
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 14, marginBottom: 24 }}>
          <Link to="/" style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 38, height: 38, borderRadius: 11, background: "linear-gradient(135deg, #10b981, #06b6d4)", display: "grid", placeItems: "center", color: "#031914" }}>
              <Lock size={19} strokeWidth={2.5} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 19 }}>PaySeal Checkout</div>
              <div style={{ fontSize: 12, color: "#34d399" }}>QoreChain Post-Quantum Confidential Payment</div>
            </div>
          </Link>
          <ConnectButton />
        </div>

        {toast && (
          <div style={{ marginBottom: 18, padding: "12px 16px", borderRadius: 12, background: "rgba(16,185,129,0.16)", border: "1px solid rgba(16,185,129,0.4)", color: "#d1fae5", fontSize: 14, fontWeight: 600 }}>
            {toast}
          </div>
        )}

        {error && (
          <div style={{ marginBottom: 18, padding: "12px 16px", borderRadius: 12, background: "rgba(244,63,94,0.16)", border: "1px solid rgba(244,63,94,0.4)", color: "#fecdd3", fontSize: 14 }}>
            {error}
          </div>
        )}

        {loading ? (
          <div className="ps-glass" style={{ padding: 32, color: "#94a3b8" }}>Loading confidential invoice...</div>
        ) : !invoice ? (
          <div className="ps-glass" style={{ padding: 32 }}>
            <h2 style={{ margin: "0 0 8px", color: "#fb7185" }}>Invoice Not Found</h2>
            <p style={{ color: "#94a3b8" }}>{error}</p>
            <Link to="/" className="ps-btn-secondary">Back to PaySeal</Link>
          </div>
        ) : (
          <div className={invoice.status === "PAID" ? "" : "ps-grid-2"} style={{ alignItems: "start" }}>
            {/* Left (or Full-Width Receipt when PAID): Invoice Summary & Pay Button */}
            <div className="ps-glass" style={{ padding: 26, display: "grid", gap: 18, maxWidth: invoice.status === "PAID" ? 640 : undefined, margin: invoice.status === "PAID" ? "0 auto" : undefined }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <span className="ps-badge ps-badge-cyan">{invoice.invoiceNumber}</span>
                <span className={`ps-badge ${invoice.status === "PAID" ? "ps-badge-emerald" : invoice.status === "OVERDUE" ? "ps-badge-rose" : "ps-badge-amber"}`}>
                  {invoice.status}
                </span>
              </div>

              <div>
                <h1 style={{ margin: "0 0 6px", fontSize: 24, fontWeight: 800 }}>{invoice.title}</h1>
                <div style={{ fontSize: 13, color: "#94a3b8" }}>
                  Issued by <strong style={{ color: "#f8fafc" }}>{invoice.payeeName}</strong>{" "}
                  {invoice.payeeHandle ? `(${invoice.payeeHandle})` : ""} &bull; Due {invoice.dueDate.slice(0, 10)}
                </div>
              </div>

              <div style={{ padding: 18, borderRadius: 14, background: "#060b17", border: "1px solid rgba(148,163,184,0.22)" }}>
                <div style={{ fontSize: 12, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                  {invoice.status === "PAID" ? "Amount Paid" : "Amount Due"}
                </div>
                <div style={{ fontSize: 34, fontWeight: 800, color: "#34d399", margin: "4px 0 10px" }}>
                  {invoice.amountDisplay} {invoice.tokenSymbol}
                </div>
                <div style={{ fontSize: 12, color: "#94a3b8", wordBreak: "break-all" }}>
                  Payee Wallet: <span style={{ color: "#cbd5e1" }}>{invoice.payoutEvm}</span>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <span className="ps-badge ps-badge-emerald">
                  <ShieldCheck size={12} /> ML-KEM-1024 Sealed
                </span>
                {invoice.requireEscrow && (
                  <span className="ps-badge ps-badge-violet">ML-DSA-87 Escrow Protected</span>
                )}
                <span className="ps-badge ps-badge-cyan">QoreChain Diana (9800)</span>
              </div>

              {/* Decrypt Invoice Memo Locally */}
              <div style={{ padding: 16, borderRadius: 12, background: "#0c1324", border: "1px solid rgba(148,163,184,0.16)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <strong style={{ fontSize: 13 }}>Confidential Invoice Details</strong>
                  <button
                    className="ps-btn-secondary"
                    style={{ padding: "5px 10px", fontSize: 12 }}
                    onClick={() => setDecrypted((d) => !d)}
                  >
                    <Unlock size={13} /> {decrypted ? "Hide Plaintext" : "Decrypt Locally"}
                  </button>
                </div>
                {decrypted && dec ? (
                  <div style={{ fontSize: 13, color: "#cbd5e1", lineHeight: 1.6 }}>
                    <div>{dec.memo}</div>
                    {dec.lineItems && dec.lineItems.length > 0 && (
                      <ul style={{ margin: "8px 0 0", paddingLeft: 18, color: "#34d399" }}>
                        {dec.lineItems.map((li) => (
                          <li key={li}>{li}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: "#64748b", wordBreak: "break-all" }}>
                    Ciphertext: {String(invoice.encryptedEnvelope.ciphertextPreview || "0x...")}
                  </div>
                )}
              </div>

              {invoice.status === "PAID" ? (
                <div style={{ padding: 18, borderRadius: 12, background: "rgba(16,185,129,0.14)", border: "1px solid rgba(16,185,129,0.35)", fontSize: 13, color: "#d1fae5", display: "grid", gap: 8 }}>
                  <div style={{ fontWeight: 700, fontSize: 15, display: "flex", alignItems: "center", gap: 8 }}>
                    <CheckCircle2 size={18} /> Payment Completed &amp; Verified on QoreChain
                  </div>
                  {invoice.txHash && (
                    <div style={{ fontSize: 12, wordBreak: "break-all" }}>
                      Transaction Hash:{" "}
                      <a
                        href={`https://explore.qore.network/tx/${invoice.txHash}`}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: "#38bdf8", textDecoration: "underline", display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        {invoice.txHash} <ExternalLink size={12} />
                      </a>
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  <div style={{ fontSize: 12, color: "#94a3b8" }}>
                    <strong>Option 1 (This Browser):</strong> Pay directly with your <strong>QoreX Extension</strong> (Native Coin 118 / Hybrid ML-DSA-87) or an <strong>EVM Wallet</strong> (Coin 60 / MetaMask).
                  </div>
                  <button type="button" className="ps-btn-primary" disabled={paying || openingWindow} onClick={() => void handlePayWithQoreXNative()}>
                    <ShieldCheck size={16} />{" "}
                    {paying
                      ? payStep || "Waiting for QoreX..."
                      : `Pay ${invoice.amountDisplay} ${invoice.tokenSymbol} with QoreX Native (ML-DSA-87)`}
                  </button>

                  {/* Live EVM Window Status & 1-Click Open Scoped EVM Window Control */}
                  <div style={{ padding: 14, borderRadius: 12, background: "#060b17", border: "1px solid rgba(148,163,184,0.2)", display: "grid", gap: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 12 }}>
                      <strong style={{ color: "#e2e8f0" }}>EVM Lane (Coin 60 / MetaMask)</strong>
                      {isConnected && windowChecked ? (
                        evmWindow && evmWindow.remainingTxs > 0n ? (
                          <span className="ps-badge ps-badge-emerald">
                            ● EVM Window Open ({evmWindow.remainingTxs.toString()} txs left)
                          </span>
                        ) : (
                          <span className="ps-badge ps-badge-amber">● EVM Window Closed</span>
                        )
                      ) : (
                        <span style={{ color: "#94a3b8" }}>Wallet not connected</span>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className="ps-btn-secondary"
                        style={{ flex: 1 }}
                        disabled={paying || openingWindow}
                        onClick={() => void handlePayWithWallet()}
                      >
                        <Wallet size={15} />{" "}
                        {isConnected
                          ? `Pay ${invoice.amountDisplay} ${invoice.tokenSymbol} via EVM Lane`
                          : "Connect EVM Wallet to Pay"}
                      </button>
                      <button
                        type="button"
                        className="ps-btn-secondary"
                        style={{ borderColor: "rgba(56,189,248,0.4)", color: "#38bdf8" }}
                        disabled={paying || openingWindow}
                        onClick={() => void handleOpenEvmWindow()}
                      >
                        <KeyRound size={15} />{" "}
                        {openingWindow ? "Opening Window..." : "Open EVM Window"}
                      </button>
                    </div>
                  </div>
                  {payStep && (
                    <div style={{ fontSize: 12, color: "#38bdf8", fontWeight: 600 }}>{payStep}</div>
                  )}
                  {walletGuide && (
                    <div style={{ padding: 16, borderRadius: 12, background: "rgba(245, 158, 11, 0.12)", border: "1px solid rgba(245, 158, 11, 0.4)", display: "grid", gap: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "#fbbf24", fontSize: 14 }}>
                        <AlertTriangle size={17} /> {walletGuide.title}
                      </div>
                      <div style={{ fontSize: 13, color: "#e2e8f0", lineHeight: 1.5 }}>{walletGuide.summary}</div>
                      <ol style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "#cbd5e1", display: "grid", gap: 4 }}>
                        {walletGuide.steps.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ol>
                      {walletGuide.rawDetails && (
                        <div style={{ fontSize: 11, color: "#94a3b8", wordBreak: "break-all", background: "rgba(0,0,0,0.28)", padding: "8px 10px", borderRadius: 8 }}>
                          RPC Details: {walletGuide.rawDetails}
                        </div>
                      )}
                      {walletGuide.actionUrl && (
                        <div>
                          <a
                            href={walletGuide.actionUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="ps-btn-secondary"
                            style={{ padding: "7px 12px", fontSize: 12 }}
                          >
                            {walletGuide.actionLabel || "Open Help Link"} <ExternalLink size={12} />
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                  {error && (
                    <div style={{ padding: "10px 12px", borderRadius: 10, background: "rgba(244,63,94,0.16)", border: "1px solid rgba(244,63,94,0.4)", color: "#fecdd3", fontSize: 12 }}>
                      {error}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right: Scan QR to Pay (HIDDEN automatically once invoice is PAID!) */}
            {invoice.status !== "PAID" && (
              <div className="ps-glass" style={{ padding: 26, display: "grid", gap: 16, textAlign: "center" }}>
                <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8 }}>
                  <QrCode size={20} color="#38bdf8" />
                  <h2 style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>Option 2: Scan QR with Mobile Wallet</h2>
                </div>

                <p style={{ margin: 0, fontSize: 13, color: "#94a3b8", lineHeight: 1.55 }}>
                  Scan this QR code with <strong style={{ color: "#e2e8f0" }}>QoreX Mobile</strong> or{" "}
                  <strong style={{ color: "#e2e8f0" }}>MetaMask Mobile</strong> to send{" "}
                  <strong style={{ color: "#34d399" }}>{invoice.amountDisplay} {invoice.tokenSymbol}</strong>{" "}
                  directly on QoreChain Diana (Chain ID 9800).
                </p>

                <div
                  style={{
                    background: "#ffffff",
                    padding: 18,
                    borderRadius: 16,
                    display: "inline-flex",
                    justifyContent: "center",
                    margin: "0 auto",
                    boxShadow: "0 14px 36px rgba(0,0,0,0.4)",
                  }}
                >
                  <QRCodeSVG value={qrUri} size={210} level="M" includeMargin={false} />
                </div>

                <form onSubmit={handleConfirmManualQrTx} style={{ display: "grid", gap: 8, textAlign: "left", paddingTop: 8, borderTop: "1px solid rgba(148,163,184,0.14)" }}>
                  <label className="ps-label">Already sent via mobile QR? Paste Tx Hash to mark paid:</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="ps-input"
                      placeholder="0x..."
                      value={manualTxHash}
                      onChange={(e) => setManualTxHash(e.target.value)}
                    />
                    <button type="submit" className="ps-btn-secondary" disabled={paying} style={{ whiteSpace: "nowrap" }}>
                      Verify Tx
                    </button>
                  </div>
                </form>

                <div style={{ display: "flex", justifyContent: "center" }}>
                  <button
                    type="button"
                    className="ps-btn-secondary"
                    style={{ padding: "8px 14px", fontSize: 12 }}
                    onClick={() => {
                      void navigator.clipboard.writeText(checkoutUrl);
                      setToast("Copied invoice payment page link!");
                    }}
                  >
                    <Copy size={13} /> Copy Payment Page Link
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
