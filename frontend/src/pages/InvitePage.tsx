import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useAccount, useSignMessage } from "wagmi";
import { Building2, CheckCircle2, Lock, LogOut, ShieldCheck } from "lucide-react";
import { paysealApi, type InvitePreview, type PaySealUser } from "../lib/api.js";

export function InvitePage() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const { address, isConnected, connector } = useAccount();
  const { signMessageAsync, isPending: isSigning } = useSignMessage();

  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [currentUser, setCurrentUser] = useState<PaySealUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const loadInvite = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await paysealApi.getInvite(token);
      setInvite(res.invite);
      setCurrentUser(res.currentUser);
    } catch (err) {
      setError((err as Error).message || "Invitation link is invalid or expired.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) void loadInvite();
  }, [token]);

  const handleSignInAndAccept = async () => {
    if (!address) {
      setError("Please connect your wallet first.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      // Ensure MetaMask / QoreX has explicitly authorized the active account for signing
      let activeAddress: `0x${string}` = address;
      if (connector) {
        const provider = (await connector.getProvider()) as
          | { request?: (args: { method: string; params?: unknown[] }) => Promise<unknown> }
          | undefined;
        if (provider?.request) {
          const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[] | undefined;
          if (accounts && accounts[0]) {
            activeAddress = accounts[0] as `0x${string}`;
          }
        }
      }

      // 1. Authenticate with wallet (creates a brand-new account automatically if first time!)
      const { nonce } = await paysealApi.requestNonce(activeAddress);
      const signature = await signMessageAsync({ account: activeAddress, message: nonce });
      await paysealApi.verifyWalletLogin(activeAddress, nonce, signature);

      // 2. Accept the organization invitation as this newly authenticated wallet
      await paysealApi.acceptInvite(token);
      navigate("/app/paychecks", { replace: true });
    } catch (err) {
      setError((err as Error).message || "Failed to sign in and accept invitation.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptAsCurrent = async () => {
    setSubmitting(true);
    setError("");
    try {
      await paysealApi.acceptInvite(token);
      navigate("/app/paychecks", { replace: true });
    } catch (err) {
      setError((err as Error).message || "Failed to accept invitation.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await paysealApi.logout();
    setCurrentUser(null);
  };

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24 }}>
      <div className="ps-glass" style={{ maxWidth: 540, width: "100%", padding: 32, display: "grid", gap: 20 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Link to="/" style={{ display: "flex", alignItems: "center", gap: 10 }}>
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
            <span style={{ fontWeight: 800, fontSize: 19 }}>PaySeal</span>
          </Link>
          <span className="ps-badge ps-badge-emerald">
            <ShieldCheck size={13} /> Post-Quantum Payroll
          </span>
        </div>

        {loading ? (
          <div style={{ color: "#94a3b8", padding: "20px 0" }}>Loading your invitation...</div>
        ) : !invite ? (
          <div style={{ display: "grid", gap: 14 }}>
            <h2 style={{ margin: 0, color: "#fb7185" }}>Invitation Not Found</h2>
            <p style={{ margin: 0, color: "#94a3b8", fontSize: 14 }}>{error}</p>
            <Link to="/" className="ps-btn-secondary">Return to Home</Link>
          </div>
        ) : (
          <>
            <div>
              <div className="ps-badge ps-badge-cyan" style={{ marginBottom: 10 }}>
                <Building2 size={13} /> Team Invitation
              </div>
              <h1 style={{ margin: "0 0 8px", fontSize: 24, fontWeight: 800 }}>
                Join {invite.orgName}
              </h1>
              <p style={{ margin: 0, color: "#94a3b8", fontSize: 14, lineHeight: 1.6 }}>
                <strong style={{ color: "#f8fafc" }}>{invite.inviterName}</strong> invited{" "}
                <strong style={{ color: "#f8fafc" }}>{invite.invitedName}</strong> ({invite.invitedEmail}) to join{" "}
                <strong style={{ color: "#f8fafc" }}>{invite.orgName}</strong> on PaySeal.
              </p>
            </div>

            <div style={{ padding: 16, borderRadius: 12, background: "#060b17", border: "1px solid rgba(148,163,184,0.22)", display: "grid", gap: 8, fontSize: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#94a3b8" }}>Role</span>
                <strong>{invite.role}</strong>
              </div>
              {invite.role !== "ACCOUNTANT" && (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#94a3b8" }}>Expected Compensation</span>
                    <strong style={{ color: "#34d399" }}>
                      {invite.expectedSalary} {invite.tokenSymbol}
                    </strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "#94a3b8" }}>Pay Schedule</span>
                    <strong>{invite.paySchedule}</strong>
                  </div>
                </>
              )}
            </div>

            {error && (
              <div style={{ padding: 12, borderRadius: 10, background: "rgba(244,63,94,0.16)", border: "1px solid rgba(244,63,94,0.4)", color: "#fecdd3", fontSize: 13 }}>
                {error}
              </div>
            )}

            {currentUser ? (
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ padding: 14, borderRadius: 12, background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.3)", fontSize: 13 }}>
                  Currently signed in as <strong>{currentUser.displayName}</strong> ({currentUser.evmAddress.slice(0, 8)}...{currentUser.evmAddress.slice(-4)}).
                </div>
                <button className="ps-btn-primary" disabled={submitting} onClick={handleAcceptAsCurrent}>
                  <CheckCircle2 size={16} /> {submitting ? "Accepting..." : `Accept & Join ${invite.orgName}`}
                </button>
                <button className="ps-btn-secondary" onClick={handleSignOut}>
                  <LogOut size={15} /> Not you? Sign Out &amp; Connect Your Own QoreX Wallet
                </button>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 14 }}>
                <div style={{ fontSize: 13, color: "#cbd5e1" }}>
                  <strong>Step 1:</strong> Connect your QoreX wallet (no password needed — your account is created automatically on first sign-in).
                </div>
                <div>
                  <ConnectButton />
                </div>
                <div style={{ fontSize: 13, color: "#cbd5e1" }}>
                  <strong>Step 2:</strong> Sign a free verification message to link your wallet and join {invite.orgName}.
                </div>
                <button
                  className="ps-btn-primary"
                  disabled={!isConnected || isSigning || submitting}
                  onClick={handleSignInAndAccept}
                >
                  <CheckCircle2 size={16} />{" "}
                  {isSigning || submitting
                    ? "Signing in QoreX..."
                    : isConnected
                      ? `Sign In with QoreX & Join ${invite.orgName}`
                      : "Connect QoreX Wallet Above First"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
