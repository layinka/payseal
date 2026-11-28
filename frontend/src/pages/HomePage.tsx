import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  FileSpreadsheet,
  KeyRound,
  Lock,
  MailCheck,
  Repeat,
  ShieldCheck,
  Sparkles,
  Wallet,
} from "lucide-react";

const FAQS = [
  {
    q: "What is Q-Day, and why does it matter for my invoices and payroll?",
    a: "On standard blockchains, anyone can save your encrypted payment notes today and crack them once quantum computers arrive ('Harvest Now, Decrypt Later'). PaySeal locks every invoice, rent split, and pay stub with NIST-standard ML-KEM-1024 + X25519 post-quantum encryption directly in your browser.",
  },
  {
    q: "Can PaySeal servers read my salary, client rates, or private memos?",
    a: "Never. Your browser encrypts sensitive line items and memos before anything leaves your device. Our PostgreSQL backend only stores the encrypted quantum ciphertext, due dates, and email delivery status so we can send invoice notifications and overdue reminders without ever seeing your private data.",
  },
  {
    q: "Can freelancers receive both one-time and recurring payments?",
    a: "Yes! Freelancers can create one-time milestone invoices OR recurring retainers (weekly, bi-weekly, or monthly) that automatically generate fresh cycles and notify clients via email — AND freelancers can also join a client's recurring contractor payroll to track upcoming expected payouts.",
  },
  {
    q: "How do Accountant / Tax Auditor View Keys work?",
    a: "When creating an invoice or payroll run, you can attach an optional quarterly View Key (such as 2026-Q4). Your CPA can log into the Accountant Portal, locally decrypt just that quarter's tax receipts, and export a clean CSV tax summary — without ever touching your wallet or funds.",
  },
  {
    q: "Can one account act as an Employer, Employee, Freelancer, and Accountant?",
    a: "Yes! PaySeal uses a unified wallet-first account. You can invoice freelance clients in the morning, split rent with a friend at lunch, run 1-transaction batch payroll for your startup in the afternoon, and inspect expected payouts from another team — all from one dashboard.",
  },
  {
    q: "What happens if a hacker steals my classical MetaMask private key?",
    a: "Escrowed invoices and key directory updates are protected by QoreChain's native ML-DSA-87 post-quantum verification precompile (pqcVerify at 0x...0a01) plus Scoped EVM Windows. A stolen classical key alone cannot drain escrowed funds.",
  },
];

export function HomePage() {
  const navigate = useNavigate();
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div style={{ minHeight: "100vh", color: "#f8fafc" }}>
      {/* Sticky Top Navbar */}
      <nav
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          background: "rgba(6, 10, 20, 0.82)",
          backdropFilter: "blur(16px)",
          borderBottom: "1px solid rgba(148, 163, 184, 0.14)",
        }}
      >
        <div
          className="ps-container"
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            height: 72,
            gap: 16,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 11,
                background: "linear-gradient(135deg, #10b981, #06b6d4)",
                display: "grid",
                placeItems: "center",
                color: "#031914",
              }}
            >
              <Lock size={20} strokeWidth={2.5} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: 19, letterSpacing: "-0.02em" }}>PaySeal</div>
              <div style={{ fontSize: 11, color: "#34d399", fontWeight: 600 }}>QoreChain Post-Quantum</div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 24, fontSize: 14, color: "#cbd5e1" }}>
            <a href="#use-cases">Use Cases</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#security">Security</a>
            <a href="#faq">FAQ</a>
            <button className="ps-btn-primary" onClick={() => navigate("/app")}>
              Launch App <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section style={{ padding: "68px 0 56px" }}>
        <div
          className="ps-container"
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: 40,
            alignItems: "center",
          }}
        >
          <div>
            <div className="ps-badge ps-badge-emerald" style={{ marginBottom: 18 }}>
              <Sparkles size={14} /> Built on QoreChain Diana Testnet (v3.2.8)
            </div>
            <h1
              style={{
                margin: "0 0 18px",
                fontSize: "clamp(34px, 4.8vw, 54px)",
                lineHeight: 1.08,
                letterSpacing: "-0.03em",
                fontWeight: 800,
              }}
            >
              Confidential Invoicing, Payroll &amp; Everyday Payments —{" "}
              <span
                style={{
                  background: "linear-gradient(135deg, #34d399, #38bdf8, #a78bfa)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                Safe Beyond Q-Day.
              </span>
            </h1>
            <p style={{ margin: "0 0 28px", fontSize: 17, lineHeight: 1.65, color: "#94a3b8" }}>
              Send one-time or recurring freelance invoices, split everyday rent &amp; bills, and pay
              global teams in one transaction. Every receipt and pay stub is sealed in your browser
              with <strong style={{ color: "#e2e8f0" }}>ML-KEM-1024</strong> post-quantum encryption
              and optional <strong style={{ color: "#e2e8f0" }}>Accountant View Keys</strong>.
            </p>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginBottom: 28 }}>
              <button className="ps-btn-primary" onClick={() => navigate("/app")}>
                Open PaySeal Dashboard <ArrowRight size={16} />
              </button>
              <a className="ps-btn-secondary" href="#how-it-works">
                See How It Works
              </a>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 16, fontSize: 13, color: "#cbd5e1" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={15} color="#10b981" /> Zero Plaintext Servers
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={15} color="#06b6d4" /> Automated Email Reminders
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={15} color="#8b5cf6" /> ML-DSA-87 Escrow Lock
              </span>
            </div>
          </div>

          <div
            className="ps-glass"
            style={{
              padding: 12,
              boxShadow: "0 24px 64px rgba(6, 182, 212, 0.18)",
              borderColor: "rgba(56, 189, 248, 0.25)",
            }}
          >
            <img
              src="/images/hero-vault.jpg"
              alt="PaySeal Post-Quantum Invoicing & Payroll Vault"
              style={{ width: "100%", borderRadius: 12, display: "block" }}
            />
          </div>
        </div>
      </section>

      {/* Metrics Bar */}
      <section style={{ padding: "12px 0 48px" }}>
        <div className="ps-container">
          <div className="ps-grid-4">
            {[
              { label: "Quantum Encryption", value: "ML-KEM-1024", sub: "NIST FIPS 203 + X25519 Hybrid", color: "#34d399" },
              { label: "Escrow Protection", value: "ML-DSA-87", sub: "Verified on-chain via 0x...0a01", color: "#38bdf8" },
              { label: "Team Payroll", value: "1-Tx Batch", sub: "Private pay stub per employee", color: "#a78bfa" },
              { label: "Smart Alerts", value: "Instant Email", sub: "Auto overdue & recurring alerts", color: "#fbbf24" },
            ].map((stat) => (
              <div key={stat.label} className="ps-glass" style={{ padding: 20 }}>
                <div style={{ fontSize: 12, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  {stat.label}
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, color: stat.color, margin: "6px 0 4px" }}>
                  {stat.value}
                </div>
                <div style={{ fontSize: 13, color: "#cbd5e1" }}>{stat.sub}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Use Cases */}
      <section id="use-cases" style={{ padding: "56px 0" }}>
        <div className="ps-container">
          <div style={{ textAlign: "center", maxWidth: 680, margin: "0 auto 40px" }}>
            <div className="ps-badge ps-badge-cyan" style={{ marginBottom: 12 }}>Built for Everyone</div>
            <h2 style={{ margin: "0 0 12px", fontSize: 34, fontWeight: 800 }}>
              One Unified Account. Every Payment Workflow.
            </h2>
            <p style={{ margin: 0, color: "#94a3b8", fontSize: 16 }}>
              No rigid role walls. Every user can send invoices, pay incoming bills, run company
              payroll, track expected paychecks, or audit quarterly tax receipts.
            </p>
          </div>

          <div className="ps-grid-4">
            {[
              {
                icon: <Briefcase size={22} color="#34d399" />,
                title: "Freelancers & Creators",
                badge: "One-Time & Recurring",
                desc: "Bill clients for single milestones or set up weekly/monthly retainers. Clients get instant email alerts, pay in 1 click, and automated reminders nudge overdue bills.",
              },
              {
                icon: <Wallet size={22} color="#38bdf8" />,
                title: "Everyday Rent & Bill Splits",
                badge: "Private Personal Pay",
                desc: "Split apartment rent, group dinners, or studio utilities in QOR or fUSD without broadcasting your personal payment notes on a public ledger forever.",
              },
              {
                icon: <Building2 size={22} color="#a78bfa" />,
                title: "Companies & Global Teams",
                badge: "1-Tx Batch Payroll",
                desc: "Invite employees & contractors, show them expected upcoming payouts, and execute batch payroll where coworkers can never see each other's salary.",
              },
              {
                icon: <FileSpreadsheet size={22} color="#fbbf24" />,
                title: "Accountants & Tax Auditors",
                badge: "Read-Only View Keys",
                desc: "Attach a quarterly View Key (e.g., 2026-Q4) so your CPA can locally decrypt tax receipts and export a clean CSV report — with zero access to your funds.",
              },
            ].map((card) => (
              <div key={card.title} className="ps-glass" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ width: 44, height: 44, borderRadius: 12, background: "rgba(15, 23, 42, 0.9)", border: "1px solid rgba(148,163,184,0.2)", display: "grid", placeItems: "center" }}>
                    {card.icon}
                  </div>
                  <span className="ps-badge ps-badge-emerald">{card.badge}</span>
                </div>
                <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{card.title}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: "#94a3b8" }}>{card.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" style={{ padding: "56px 0" }}>
        <div className="ps-container">
          <div style={{ textAlign: "center", maxWidth: 640, margin: "0 auto 40px" }}>
            <div className="ps-badge ps-badge-violet" style={{ marginBottom: 12 }}>How It Works</div>
            <h2 style={{ margin: "0 0 12px", fontSize: 34, fontWeight: 800 }}>
              Quantum Privacy in Three Simple Steps
            </h2>
          </div>

          <div className="ps-grid-3">
            {[
              {
                step: "01",
                icon: <KeyRound size={22} color="#34d399" />,
                title: "Connect QoreX & Seal Key",
                desc: "Sign in with your QoreX wallet, register your ML-KEM-1024 Recipient Card on-chain, and add your notification email.",
              },
              {
                step: "02",
                icon: <Repeat size={22} color="#38bdf8" />,
                title: "Create Invoice or Batch Payroll",
                desc: "Your browser encrypts memos & pay stubs locally before saving the ciphertext and emailing the recipient automatically.",
              },
              {
                step: "03",
                icon: <MailCheck size={22} color="#a78bfa" />,
                title: "Decrypt, Pay & Export Taxes",
                desc: "Recipients view & pay in 1 click on QoreChain Diana Testnet, while authorized accountants decrypt quarterly receipts cleanly.",
              },
            ].map((item) => (
              <div key={item.step} className="ps-glass" style={{ padding: 26 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
                  <span style={{ fontSize: 28, fontWeight: 800, color: "rgba(148,163,184,0.35)" }}>{item.step}</span>
                  {item.icon}
                </div>
                <h3 style={{ margin: "0 0 8px", fontSize: 19, fontWeight: 700 }}>{item.title}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: "#94a3b8" }}>{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security Architecture Showcase */}
      <section id="security" style={{ padding: "56px 0" }}>
        <div
          className="ps-container ps-glass"
          style={{
            padding: 36,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: 32,
            alignItems: "center",
          }}
        >
          <div>
            <div className="ps-badge ps-badge-emerald" style={{ marginBottom: 12 }}>
              <ShieldCheck size={14} /> Zero-Knowledge Architecture
            </div>
            <h2 style={{ margin: "0 0 14px", fontSize: 30, fontWeight: 800 }}>
              Three Separate Keys. Zero Plaintext on Any Server.
            </h2>
            <p style={{ margin: "0 0 18px", color: "#94a3b8", lineHeight: 1.65 }}>
              Every PaySeal envelope is encrypted client-side with{" "}
              <strong style={{ color: "#e2e8f0" }}>@qorechain/qoreseal</strong>. Even if an attacker
              copies the blockchain AND compromises the database, they only see post-quantum
              ciphertext that resists quantum computers.
            </p>
            <ul style={{ margin: 0, paddingLeft: 18, color: "#cbd5e1", display: "grid", gap: 8, fontSize: 14 }}>
              <li>Sender &amp; Recipient decrypt full line items directly in the browser.</li>
              <li>Optional Accountant View Key unlocks only the chosen tax quarter.</li>
              <li>Public observers and co-workers on the same payroll run see zero salary data.</li>
              <li>Escrow releases verified on-chain via QoreChain <code>pqcVerify (0x...0a01)</code>.</li>
            </ul>
          </div>
          <div>
            <img
              src="/images/security-shield.jpg"
              alt="Three Glass Post-Quantum Keys"
              style={{ width: "100%", borderRadius: 14, display: "block" }}
            />
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" style={{ padding: "56px 0" }}>
        <div className="ps-container" style={{ maxWidth: 860 }}>
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <div className="ps-badge ps-badge-cyan" style={{ marginBottom: 10 }}>FAQ</div>
            <h2 style={{ margin: 0, fontSize: 32, fontWeight: 800 }}>Frequently Asked Questions</h2>
          </div>

          <div style={{ display: "grid", gap: 12 }}>
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="ps-glass" style={{ overflow: "hidden" }}>
                  <button
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    style={{
                      width: "100%",
                      padding: "18px 22px",
                      background: "transparent",
                      border: "none",
                      color: "#f8fafc",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      cursor: "pointer",
                      fontSize: 16,
                      fontWeight: 700,
                      textAlign: "left",
                    }}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      size={18}
                      style={{
                        transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                        transition: "transform 0.2s ease",
                        flexShrink: 0,
                      }}
                    />
                  </button>
                  {isOpen && (
                    <div style={{ padding: "0 22px 20px", color: "#94a3b8", fontSize: 14, lineHeight: 1.65 }}>
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final CTA + Footer */}
      <section style={{ padding: "40px 0 64px" }}>
        <div className="ps-container">
          <div
            className="ps-glass"
            style={{
              padding: "40px 28px",
              textAlign: "center",
              background: "linear-gradient(135deg, rgba(16,185,129,0.16), rgba(6,182,212,0.12), rgba(139,92,246,0.16))",
              borderColor: "rgba(16, 185, 129, 0.35)",
            }}
          >
            <h2 style={{ margin: "0 0 12px", fontSize: 30, fontWeight: 800 }}>
              Ready to Future-Proof Your Invoices &amp; Payroll?
            </h2>
            <p style={{ margin: "0 0 24px", color: "#cbd5e1", fontSize: 15 }}>
              Connect your QoreChain testnet wallet, send post-quantum ML-KEM-1024 invoices and
              batch payroll, and verify every transaction on QoreChain Diana Testnet.
            </p>
            <div style={{ display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
              <button className="ps-btn-primary" onClick={() => navigate("/app")}>
                Launch PaySeal App <ArrowRight size={16} />
              </button>
              <a className="ps-btn-secondary" href="#faq">
                Read Frequently Asked Questions
              </a>
            </div>
          </div>

          <footer
            style={{
              marginTop: 40,
              paddingTop: 24,
              borderTop: "1px solid rgba(148,163,184,0.14)",
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
              fontSize: 13,
              color: "#64748b",
            }}
          >
            <div>PaySeal &bull; Post-Quantum Confidential Invoicing &amp; Payroll on QoreChain</div>
            <div>Apache-2.0 Open Source &bull; Built for #BuildBeforeQDay</div>
          </footer>
        </div>
      </section>
    </div>
  );
}
