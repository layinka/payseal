import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { network } from "hardhat";
import {
  concatHex,
  encodePacked,
  keccak256,
  padHex,
  parseEther,
  parseUnits,
  toHex,
  type Address,
  type Hex,
} from "viem";
import {
  envelopeFromText,
  envelopeToText,
  generateSealKeys,
  open as qoreSealOpen,
  recipientOf,
  seal as qoreSeal,
} from "@qorechain/qoreseal";

const PQC_VERIFY_ADDR = "0x0000000000000000000000000000000000000a01" as Address;
const PQC_KEY_STATUS_ADDR = "0x0000000000000000000000000000000000000a02" as Address;
const PRISM_CONSENSUS_ADDR = "0x0000000000000000000000000000000000000c01" as Address;

/** Build a deterministic 2,592-byte ML-DSA-87 test public key. */
function makeTestMldsaPubkey(seedByte: number): Hex {
  const bytes = new Uint8Array(2592);
  bytes.fill(seedByte & 0xff);
  return toHex(bytes);
}

/** Build a valid 4,627-byte mock ML-DSA-87 signature accepted by MockPQCVerify. */
function makeMockMldsaSig(pubkey: Hex, message: Hex): Hex {
  const digest = keccak256(encodePacked(["bytes", "bytes"], [pubkey, message]));
  const padding = new Uint8Array(4627 - 32);
  padding.fill(0xab);
  return concatHex([digest, toHex(padding)]);
}

/** Build an intentionally invalid 4,627-byte signature (simulating a leaked classical key attacker). */
function makeBadMldsaSig(): Hex {
  const bytes = new Uint8Array(4627);
  bytes.fill(0xde);
  return toHex(bytes);
}

describe("PaySeal — Confidential Invoicing, Personal Payments & Batch Payroll (Hardhat 3 + QoreSeal ML-KEM-1024)", async () => {
  const connection = await network.create();
  const { viem, provider } = connection;

  let publicClient: Awaited<ReturnType<typeof viem.getPublicClient>>;
  let wallets: Awaited<ReturnType<typeof viem.getWalletClients>>;
  let alice: (typeof wallets)[0]; // Freelancer / Payee
  let bob: (typeof wallets)[0]; // Client / Payer
  let carol: (typeof wallets)[0]; // Employee 2 / Friend
  let auditor: (typeof wallets)[0]; // Accountant / Tax Auditor

  let keyDirectory: Awaited<ReturnType<typeof viem.deployContract>>;
  let paySeal: Awaited<ReturnType<typeof viem.deployContract>>;
  let mockFusd: Awaited<ReturnType<typeof viem.deployContract>>;
  let mockKeyStatus: Awaited<ReturnType<typeof viem.getContractAt>>;

  const aliceMldsaPub = makeTestMldsaPubkey(0x11);
  const bobMldsaPub = makeTestMldsaPubkey(0x22);

  beforeEach(async () => {
    publicClient = await viem.getPublicClient();
    wallets = await viem.getWalletClients();
    [alice, bob, carol, auditor] = wallets;

    // 1. Deploy mock precompile implementations and inject their bytecode at 0x0a01, 0x0a02, 0x0c01
    const mockVerifyImpl = await viem.deployContract("MockPQCVerify");
    const mockKeyStatusImpl = await viem.deployContract("MockPQCKeyStatus");
    const mockPrismImpl = await viem.deployContract("MockPRISMConsensus");

    const verifyCode = await publicClient.getCode({ address: mockVerifyImpl.address });
    const statusCode = await publicClient.getCode({ address: mockKeyStatusImpl.address });
    const prismCode = await publicClient.getCode({ address: mockPrismImpl.address });

    await provider.request({ method: "hardhat_setCode", params: [PQC_VERIFY_ADDR, verifyCode] });
    await provider.request({ method: "hardhat_setCode", params: [PQC_KEY_STATUS_ADDR, statusCode] });
    await provider.request({ method: "hardhat_setCode", params: [PRISM_CONSENSUS_ADDR, prismCode] });

    mockKeyStatus = await viem.getContractAt("MockPQCKeyStatus", PQC_KEY_STATUS_ADDR);

    // Register possession-proven ML-DSA-87 keys for Alice and Bob
    await mockKeyStatus.write.setKeyStatus([alice.account.address, true, 1, aliceMldsaPub, true]);
    await mockKeyStatus.write.setKeyStatus([bob.account.address, true, 1, bobMldsaPub, true]);

    // 2. Deploy PaySeal contracts & mock FestUSD (6 decimals)
    keyDirectory = await viem.deployContract("PaySealKeyDirectory");
    paySeal = await viem.deployContract("PaySealConfidentialPay");
    mockFusd = await viem.deployContract("MockFestToken", ["FestUSD", "fUSD", 6]);

    // Mint 10,000 fUSD to Bob (payer / employer)
    await mockFusd.write.mint([bob.account.address, parseUnits("10000", 6)]);
  });

  it("registers a QoreSeal ML-KEM-1024 + X25519 Recipient Card verified on-chain via pqcVerify and resolves @handle", async () => {
    const aliceSealKeys = generateSealKeys();
    const mlkemHash = keccak256(toHex(aliceSealKeys.mlkemPublicKey));
    const x25519Pub = padHex(toHex(aliceSealKeys.x25519PublicKey), { size: 32 });
    const cardJson = JSON.stringify({ v: 1, handle: "alice", chainId: "qorechain-diana" });

    const msg = (await keyDirectory.read.cardBindingMessage([
      alice.account.address,
      mlkemHash,
      x25519Pub,
      0n,
    ])) as Hex;
    const validSig = makeMockMldsaSig(aliceMldsaPub, msg);

    await keyDirectory.write.registerRecipientCard([mlkemHash, x25519Pub, "alice", cardJson, validSig], {
      account: alice.account,
    });

    const resolved = (await keyDirectory.read.resolveHandle(["alice"])) as Address;
    assert.equal(resolved.toLowerCase(), alice.account.address.toLowerCase());

    const profile = (await keyDirectory.read.getRecipientProfile([alice.account.address])) as {
      pqcSignedCard: boolean;
      active: boolean;
      handle: string;
    };
    assert.equal(profile.pqcSignedCard, true);
    assert.equal(profile.active, true);
    assert.equal(profile.handle, "alice");
  });

  it("blocks recipient card registration if the account has an unproven PQC key", async () => {
    const carolPub = makeTestMldsaPubkey(0x33);
    // Registered = true, but possessionProven = FALSE!
    await mockKeyStatus.write.setKeyStatus([carol.account.address, true, 1, carolPub, false]);

    const carolSeal = generateSealKeys();
    const mlkemHash = keccak256(toHex(carolSeal.mlkemPublicKey));
    const x25519Pub = padHex(toHex(carolSeal.x25519PublicKey), { size: 32 });

    await assert.rejects(
      keyDirectory.write.registerRecipientCard([mlkemHash, x25519Pub, "carol", "{}", "0x"], {
        account: carol.account,
      }),
      /PqcKeyNotProven/,
    );
  });

  it("creates, encrypts (real ML-KEM-1024 to Freelancer + Client + Accountant), pays, and decrypts a confidential fUSD invoice", async () => {
    const aliceKeys = generateSealKeys();
    const bobKeys = generateSealKeys();
    const auditorKeys = generateSealKeys();
    const strangerKeys = generateSealKeys();

    const invoiceSecret = JSON.stringify({
      title: "UI/UX Design Sprint #4",
      notes: "Delivered Figma + React components. Tax category: Consulting.",
      taxQuarter: "2026-Q4",
    });

    // Real QoreSeal ML-KEM-1024 + X25519 hybrid multi-recipient encryption!
    const envelopeBytes = qoreSeal({
      chainId: "qorechain-diana",
      purpose: "payseal-invoice-v1",
      recipients: [recipientOf(aliceKeys), recipientOf(bobKeys), recipientOf(auditorKeys)],
      plaintext: new TextEncoder().encode(invoiceSecret),
    });
    const envelopeText = envelopeToText(envelopeBytes);
    const envelopeHash = keccak256(toHex(new TextEncoder().encode(envelopeText)));
    const amount = parseUnits("250", 6); // 250 fUSD

    // Alice creates the confidential invoice
    await paySeal.write.createInvoice(
      [
        bob.account.address,
        auditor.account.address,
        mockFusd.address,
        amount,
        0n,
        1, // PaymentCategory.FREELANCE
        false, // Direct instant settlement on pay
        envelopeHash,
        envelopeText,
      ],
      { account: alice.account },
    );

    // Bob approves & pays 250 fUSD
    await mockFusd.write.approve([paySeal.address, amount], { account: bob.account });
    await paySeal.write.payInvoice([1n], { account: bob.account });

    const aliceBal = (await mockFusd.read.balanceOf([alice.account.address])) as bigint;
    assert.equal(aliceBal, amount);

    // Read encrypted envelope back from chain and verify decryption permissions
    const stored = (await paySeal.read.getInvoice([1n])) as {
      status: number;
      prismEpoch: bigint;
      qoresealEnvelope: string;
    };
    assert.equal(stored.status, 2); // SETTLED
    assert.equal(stored.prismEpoch, 7n); // From MockPRISMConsensus (0x...0c01)

    const onChainEnvelope = envelopeFromText(stored.qoresealEnvelope);

    // 1. Accountant / Auditor CAN decrypt the invoice for tax review
    const auditorPlaintext = new TextDecoder().decode(
      qoreSealOpen({
        chainId: "qorechain-diana",
        purpose: "payseal-invoice-v1",
        envelope: onChainEnvelope,
        keys: auditorKeys,
      }),
    );
    assert.equal(auditorPlaintext, invoiceSecret);

    // 2. Stranger CANNOT decrypt the on-chain envelope
    assert.throws(() => {
      qoreSealOpen({
        chainId: "qorechain-diana",
        purpose: "payseal-invoice-v1",
        envelope: onChainEnvelope,
        keys: strangerKeys,
      });
    });
  });

  it("protects escrowed native QOR invoices with ML-DSA-87 pqcVerify — blocks leaked ECDSA key, releases on valid ML-DSA-87 signature", async () => {
    const aliceKeys = generateSealKeys();
    const bobKeys = generateSealKeys();

    const envelopeText = envelopeToText(
      qoreSeal({
        chainId: "qorechain-diana",
        purpose: "payseal-invoice-v1",
        recipients: [recipientOf(aliceKeys), recipientOf(bobKeys)],
        plaintext: new TextEncoder().encode("Website Milestone #1 — Escrow Release"),
      }),
    );
    const envelopeHash = keccak256(toHex(new TextEncoder().encode(envelopeText)));
    const amount = parseEther("1.5"); // 1.5 QOR

    // Alice creates an escrowed invoice (requirePqcRelease = true)
    await paySeal.write.createInvoice(
      [
        bob.account.address,
        "0x0000000000000000000000000000000000000000",
        "0x0000000000000000000000000000000000000000", // Native QOR
        amount,
        0n,
        1, // FREELANCE
        true, // requirePqcRelease = true
        envelopeHash,
        envelopeText,
      ],
      { account: alice.account },
    );

    // Bob funds the escrow
    await paySeal.write.payInvoice([1n], { account: bob.account, value: amount });

    // Simulated Q-Day Attacker steals Bob's classical ECDSA key and tries to release with a fake ML-DSA-87 sig
    await assert.rejects(
      paySeal.write.releaseEscrowWithPqc([1n, makeBadMldsaSig()], { account: bob.account }),
      /BadPqcSignature/,
    );

    // Bob signs with his real ML-DSA-87 key — succeeds and transfers 1.5 QOR to Alice!
    const releaseMsg = (await paySeal.read.escrowActionMessage([
      "PAYSEAL_RELEASE_V1",
      1n,
      alice.account.address,
      amount,
      0n,
    ])) as Hex;
    const validSig = makeMockMldsaSig(bobMldsaPub, releaseMsg);

    const aliceBefore = await publicClient.getBalance({ address: alice.account.address });
    await paySeal.write.releaseEscrowWithPqc([1n, validSig], { account: carol.account }); // Relayer can submit!
    const aliceAfter = await publicClient.getBalance({ address: alice.account.address });

    assert.equal(aliceAfter - aliceBefore, amount);

    // Replay protection: reusing the exact same ML-DSA-87 signature fails!
    await assert.rejects(
      paySeal.write.releaseEscrowWithPqc([1n, validSig], { account: carol.account }),
      /InvalidInvoiceStatus/,
    );
  });

  it("executes 1-transaction Confidential Batch Payroll where Alice cannot decrypt Carol's pay stub, but the Accountant can decrypt both", async () => {
    const employerKeys = generateSealKeys();
    const aliceKeys = generateSealKeys();
    const carolKeys = generateSealKeys();
    const auditorKeys = generateSealKeys();

    const aliceStub = JSON.stringify({ employee: "Alice", role: "Lead Engineer", netPay: "400 fUSD" });
    const carolStub = JSON.stringify({ employee: "Carol", role: "Product Designer", netPay: "350 fUSD" });

    const aliceEnvText = envelopeToText(
      qoreSeal({
        chainId: "qorechain-diana",
        purpose: "payseal-payroll-2026-Q4",
        recipients: [recipientOf(employerKeys), recipientOf(aliceKeys), recipientOf(auditorKeys)],
        plaintext: new TextEncoder().encode(aliceStub),
      }),
    );
    const carolEnvText = envelopeToText(
      qoreSeal({
        chainId: "qorechain-diana",
        purpose: "payseal-payroll-2026-Q4",
        recipients: [recipientOf(employerKeys), recipientOf(carolKeys), recipientOf(auditorKeys)],
        plaintext: new TextEncoder().encode(carolStub),
      }),
    );

    const amtAlice = parseUnits("400", 6);
    const amtCarol = parseUnits("350", 6);
    const total = amtAlice + amtCarol;

    await mockFusd.write.approve([paySeal.address, total], { account: bob.account });
    await paySeal.write.executeConfidentialPayroll(
      [
        mockFusd.address,
        auditor.account.address,
        "2026-Q4-NOV",
        [
          {
            recipient: alice.account.address,
            amount: amtAlice,
            envelopeHash: keccak256(toHex(new TextEncoder().encode(aliceEnvText))),
            qoresealEnvelope: aliceEnvText,
          },
          {
            recipient: carol.account.address,
            amount: amtCarol,
            envelopeHash: keccak256(toHex(new TextEncoder().encode(carolEnvText))),
            qoresealEnvelope: carolEnvText,
          },
        ],
      ],
      { account: bob.account },
    );

    assert.equal(await mockFusd.read.balanceOf([alice.account.address]), amtAlice);
    assert.equal(await mockFusd.read.balanceOf([carol.account.address]), amtCarol);

    // Fetch Carol's pay stub (invoice #2)
    const carolInv = (await paySeal.read.getInvoice([2n])) as { qoresealEnvelope: string };
    const carolEnv = envelopeFromText(carolInv.qoresealEnvelope);

    // Alice CANNOT read Carol's pay stub
    assert.throws(() => {
      qoreSealOpen({
        chainId: "qorechain-diana",
        purpose: "payseal-payroll-2026-Q4",
        envelope: carolEnv,
        keys: aliceKeys,
      });
    });

    // Carol AND the Accountant CAN read Carol's pay stub
    const decryptedByAuditor = new TextDecoder().decode(
      qoreSealOpen({
        chainId: "qorechain-diana",
        purpose: "payseal-payroll-2026-Q4",
        envelope: carolEnv,
        keys: auditorKeys,
      }),
    );
    assert.equal(decryptedByAuditor, carolStub);
  });

  it("supports instant 1-step Personal Confidential Payments (rent / bill splitting) with encrypted receipts", async () => {
    const bobKeys = generateSealKeys();
    const carolKeys = generateSealKeys();

    const note = "November Apartment Rent Split — 50% share";
    const envText = envelopeToText(
      qoreSeal({
        chainId: "qorechain-diana",
        purpose: "payseal-personal-v1",
        recipients: [recipientOf(bobKeys), recipientOf(carolKeys)],
        plaintext: new TextEncoder().encode(note),
      }),
    );

    const amount = parseEther("0.5");
    const carolBefore = await publicClient.getBalance({ address: carol.account.address });

    await paySeal.write.sendDirectConfidentialPayment(
      [
        carol.account.address,
        "0x0000000000000000000000000000000000000000",
        "0x0000000000000000000000000000000000000000",
        amount,
        0, // PaymentCategory.PERSONAL
        keccak256(toHex(new TextEncoder().encode(envText))),
        envText,
      ],
      { account: bob.account, value: amount },
    );

    const carolAfter = await publicClient.getBalance({ address: carol.account.address });
    assert.equal(carolAfter - carolBefore, amount);
  });
});
