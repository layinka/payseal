// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IQorePQC, IQoreConsensus} from "./interfaces/IQorePrecompiles.sol";

/**
 * @title PaySealConfidentialPay
 * @notice Post-Quantum Confidential Invoicing, Everyday Personal Payments & Batch Payroll on QoreChain EVM.
 * @dev Supports native QOR (token == address(0)) and any ERC-20 (fUSD, fETH, fBTC).
 *      Every invoice, receipt, or pay stub carries a client-side QoreSeal ML-KEM-1024 + X25519
 *      multi-recipient ciphertext envelope (`qoreseal:...`) sealed to [Payer, Payee, OptionalAuditor].
 *      Escrowed invoice releases and refunds are protected by on-chain ML-DSA-87 signature verification
 *      via QoreChain's `pqcVerify` (0x...0a01) and `pqcKeyStatus` (0x...0a02) precompiles.
 */
contract PaySealConfidentialPay is ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public constant PQC_VERIFY_ADDR = 0x0000000000000000000000000000000000000a01;
    address public constant PQC_KEY_STATUS_ADDR = 0x0000000000000000000000000000000000000a02;
    address public constant PRISM_CONSENSUS_ADDR = 0x0000000000000000000000000000000000000C01;
    uint8 public constant ALG_MLDSA87 = 1;

    enum PaymentCategory {
        PERSONAL,         // Rent, bill splitting, family remittance, P2P
        FREELANCE,        // Creator sponsorships, gig/contractor invoices
        BUSINESS_INVOICE, // B2B vendor & supplier invoices
        PAYROLL,          // Team salary & contributor disbursements
        GRANT_BOUNTY      // Grants, scholarships & hackathon bounties
    }

    enum InvoiceStatus {
        OPEN,      // Created, awaiting payment
        ESCROWED,  // Paid into quantum-locked escrow, awaiting ML-DSA-87 release
        SETTLED,   // Paid out to payee
        REFUNDED,  // Returned to payer via ML-DSA-87 approval
        CANCELLED  // Cancelled by creator before payment
    }

    struct Invoice {
        uint256 id;
        address creator;         // Payee (who gets paid)
        address payer;           // Specific payer, or address(0) for an open payment link
        address auditor;         // Optional Accountant / Tax / Compliance View-Key address
        address token;           // address(0) for native QOR, or ERC-20 address (fUSD, fETH, fBTC)
        uint256 amount;
        uint64 createdAt;
        uint64 dueDate;
        uint256 prismEpoch;
        PaymentCategory category;
        InvoiceStatus status;
        bool requirePqcRelease;  // If true, payment enters escrow until ML-DSA-87 pqcVerify releases it
        bytes32 envelopeHash;    // keccak256 of the qoreseal envelope for tamper detection
        string qoresealEnvelope; // "qoreseal:..." ML-KEM-1024 ciphertext (safe to store on-chain)
    }

    struct PayrollLeg {
        address recipient;
        uint256 amount;
        bytes32 envelopeHash;
        string qoresealEnvelope;
    }

    struct PayrollRun {
        uint256 runId;
        address employer;
        address auditor;
        address token;
        uint256 totalAmount;
        uint256 recipientCount;
        uint64 executedAt;
        uint256 prismEpoch;
        string periodLabel; // e.g., "2026-Q4-NOV" (public label; actual pay stubs are encrypted)
    }

    uint256 public nextInvoiceId = 1;
    uint256 public nextPayrollRunId = 1;

    mapping(uint256 => Invoice) private _invoices;
    mapping(address => uint256[]) private _createdInvoices;
    mapping(address => uint256[]) private _receivedInvoices;
    mapping(address => uint256[]) private _auditorInvoices;
    mapping(address => uint256) public pqcNonces;

    mapping(uint256 => PayrollRun) private _payrollRuns;
    mapping(address => uint256[]) private _employerPayrollRuns;

    event InvoiceCreated(
        uint256 indexed invoiceId,
        address indexed creator,
        address indexed payer,
        address auditor,
        address token,
        uint256 amount,
        PaymentCategory category,
        bool requirePqcRelease,
        bytes32 envelopeHash
    );

    event InvoicePaid(
        uint256 indexed invoiceId,
        address indexed payer,
        address indexed creator,
        uint256 amount,
        InvoiceStatus newStatus
    );

    event EscrowReleasedWithPqc(
        uint256 indexed invoiceId,
        address indexed payer,
        address indexed creator,
        uint256 amount,
        uint256 nonce
    );

    event EscrowRefundedWithPqc(
        uint256 indexed invoiceId,
        address indexed payer,
        uint256 amount,
        uint256 nonce
    );

    event InvoiceCancelled(uint256 indexed invoiceId, address indexed creator);

    event DirectConfidentialPayment(
        uint256 indexed invoiceId,
        address indexed payer,
        address indexed recipient,
        address auditor,
        address token,
        uint256 amount,
        PaymentCategory category,
        bytes32 envelopeHash
    );

    event ConfidentialPayrollExecuted(
        uint256 indexed runId,
        address indexed employer,
        address indexed auditor,
        address token,
        uint256 totalAmount,
        uint256 recipientCount,
        string periodLabel,
        uint256 prismEpoch
    );

    event ConfidentialPayStubIssued(
        uint256 indexed runId,
        uint256 indexed invoiceId,
        address indexed recipient,
        uint256 amount,
        bytes32 envelopeHash
    );

    error InvalidAmount();
    error InvalidRecipient();
    error EmptyEnvelope();
    error EnvelopeHashMismatch();
    error InvoiceNotFound();
    error InvalidInvoiceStatus(InvoiceStatus current);
    error UnauthorizedPayer();
    error UnauthorizedCaller();
    error IncorrectNativeValue(uint256 expected, uint256 actual);
    error NativeTransferFailed();
    error PqcKeyNotRegistered();
    error PqcKeyNotProven();
    error InvalidPqcAlgorithm(uint8 algorithmId);
    error BadPqcSignature();
    error EmptyPayrollBatch();

    /**
     * @notice Safely read the active PRISM consensus epoch from 0x...0c01 (falls back to 0 if inactive).
     */
    function _readPrismEpoch() internal view returns (uint256 epoch) {
        (bool ok, bytes memory ret) = PRISM_CONSENSUS_ADDR.staticcall(
            abi.encodeWithSelector(IQoreConsensus.rlConsensusParams.selector)
        );
        if (ok && ret.length >= 128) {
            (, , , epoch) = abi.decode(ret, (uint256, uint256, uint256, uint256));
        }
    }

    /**
     * @notice Verify an ML-DSA-87 post-quantum signature on-chain against `signer`'s live registered key.
     * @dev Checks 0x...0a02 (pqcKeyStatus: registered && algorithmId == 1 && possessionProven)
     *      and 0x...0a01 (pqcVerify) without storing any 2,592-byte public key in EVM storage.
     */
    function _verifyPqcSignature(
        address signer,
        bytes memory message,
        bytes calldata mldsaSignature
    ) internal view {
        (bool registered, uint8 algId, bytes memory pubkey, bool proven) = IQorePQC(PQC_KEY_STATUS_ADDR)
            .pqcKeyStatus(signer);
        if (!registered || pubkey.length == 0) revert PqcKeyNotRegistered();
        if (algId != ALG_MLDSA87) revert InvalidPqcAlgorithm(algId);
        if (!proven) revert PqcKeyNotProven();

        bool valid = IQorePQC(PQC_VERIFY_ADDR).pqcVerify(pubkey, mldsaSignature, message);
        if (!valid) revert BadPqcSignature();
    }

    /**
     * @notice Build the exact domain-separated message signed by a payer's ML-DSA-87 key to release
     *         or refund a quantum-locked escrowed invoice.
     */
    function escrowActionMessage(
        string memory actionTag,
        uint256 invoiceId,
        address recipient,
        uint256 amount,
        uint256 nonce
    ) public view returns (bytes memory) {
        return
            abi.encodePacked(
                "qorechain-msg-v1|qorechain-diana|",
                actionTag,
                "|",
                block.chainid,
                "|",
                address(this),
                "|",
                invoiceId,
                "|",
                recipient,
                "|",
                amount,
                "|",
                nonce
            );
    }

    /**
     * @notice Create a confidential invoice (works for freelancers, personal bills, rent, or B2B).
     * @param payer Designated payer address, or address(0) to allow anyone with the link to pay.
     * @param auditor Optional Accountant / Tax / Compliance View-Key address.
     * @param token address(0) for native QOR, or ERC-20 token address (e.g., fUSD, fETH, fBTC).
     * @param amount Amount in wei (QOR) or token base units.
     * @param dueDate Optional Unix timestamp due date (0 if none).
     * @param category Payment category (PERSONAL, FREELANCE, BUSINESS_INVOICE, PAYROLL, GRANT_BOUNTY).
     * @param requirePqcRelease If true, funds stay in quantum-locked escrow until ML-DSA-87 release.
     * @param envelopeHash keccak256(bytes(qoresealEnvelope)).
     * @param qoresealEnvelope Client-side ML-KEM-1024 encrypted envelope ("qoreseal:...").
     */
    function createInvoice(
        address payer,
        address auditor,
        address token,
        uint256 amount,
        uint64 dueDate,
        PaymentCategory category,
        bool requirePqcRelease,
        bytes32 envelopeHash,
        string calldata qoresealEnvelope
    ) external returns (uint256 invoiceId) {
        if (amount == 0) revert InvalidAmount();
        if (bytes(qoresealEnvelope).length == 0) revert EmptyEnvelope();
        if (keccak256(bytes(qoresealEnvelope)) != envelopeHash) revert EnvelopeHashMismatch();

        invoiceId = nextInvoiceId++;
        uint256 epoch = _readPrismEpoch();

        _invoices[invoiceId] = Invoice({
            id: invoiceId,
            creator: msg.sender,
            payer: payer,
            auditor: auditor,
            token: token,
            amount: amount,
            createdAt: uint64(block.timestamp),
            dueDate: dueDate,
            prismEpoch: epoch,
            category: category,
            status: InvoiceStatus.OPEN,
            requirePqcRelease: requirePqcRelease,
            envelopeHash: envelopeHash,
            qoresealEnvelope: qoresealEnvelope
        });

        _createdInvoices[msg.sender].push(invoiceId);
        if (payer != address(0)) {
            _receivedInvoices[payer].push(invoiceId);
        }
        if (auditor != address(0)) {
            _auditorInvoices[auditor].push(invoiceId);
        }

        emit InvoiceCreated(
            invoiceId,
            msg.sender,
            payer,
            auditor,
            token,
            amount,
            category,
            requirePqcRelease,
            envelopeHash
        );
    }

    /**
     * @notice Pay an open confidential invoice in native QOR or ERC-20 (fUSD, fETH, fBTC).
     */
    function payInvoice(uint256 invoiceId) external payable nonReentrant {
        Invoice storage inv = _invoices[invoiceId];
        if (inv.id == 0) revert InvoiceNotFound();
        if (inv.status != InvoiceStatus.OPEN) revert InvalidInvoiceStatus(inv.status);
        if (inv.payer != address(0) && inv.payer != msg.sender) revert UnauthorizedPayer();

        if (inv.payer == address(0)) {
            inv.payer = msg.sender;
            _receivedInvoices[msg.sender].push(invoiceId);
        }

        // Update state BEFORE external calls (Checks-Effects-Interactions)
        InvoiceStatus nextStatus = inv.requirePqcRelease ? InvoiceStatus.ESCROWED : InvoiceStatus.SETTLED;
        inv.status = nextStatus;

        if (inv.token == address(0)) {
            if (msg.value != inv.amount) revert IncorrectNativeValue(inv.amount, msg.value);
            if (!inv.requirePqcRelease) {
                (bool ok, ) = payable(inv.creator).call{value: inv.amount}("");
                if (!ok) revert NativeTransferFailed();
            }
        } else {
            if (msg.value != 0) revert IncorrectNativeValue(0, msg.value);
            if (inv.requirePqcRelease) {
                IERC20(inv.token).safeTransferFrom(msg.sender, address(this), inv.amount);
            } else {
                IERC20(inv.token).safeTransferFrom(msg.sender, inv.creator, inv.amount);
            }
        }

        emit InvoicePaid(invoiceId, msg.sender, inv.creator, inv.amount, nextStatus);
    }

    /**
     * @notice Release a quantum-escrowed invoice to the payee using the payer's ML-DSA-87 signature.
     * @dev Anyone (payer, payee, or relayer) may submit the signed release — security comes from
     *      the on-chain ML-DSA-87 signature verified by `pqcVerify` (0x...0a01), NOT `msg.sender`.
     */
    function releaseEscrowWithPqc(
        uint256 invoiceId,
        bytes calldata mldsaSignature
    ) external nonReentrant {
        Invoice storage inv = _invoices[invoiceId];
        if (inv.id == 0) revert InvoiceNotFound();
        if (inv.status != InvoiceStatus.ESCROWED) revert InvalidInvoiceStatus(inv.status);

        uint256 nonce = pqcNonces[inv.payer];
        bytes memory message = escrowActionMessage("PAYSEAL_RELEASE_V1", invoiceId, inv.creator, inv.amount, nonce);
        _verifyPqcSignature(inv.payer, message, mldsaSignature);

        // Effects before interactions
        pqcNonces[inv.payer] = nonce + 1;
        inv.status = InvoiceStatus.SETTLED;

        if (inv.token == address(0)) {
            (bool ok, ) = payable(inv.creator).call{value: inv.amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            IERC20(inv.token).safeTransfer(inv.creator, inv.amount);
        }

        emit EscrowReleasedWithPqc(invoiceId, inv.payer, inv.creator, inv.amount, nonce);
    }

    /**
     * @notice Refund a quantum-escrowed invoice back to the payer with the creator's ML-DSA-87 consent.
     */
    function refundEscrowWithPqc(
        uint256 invoiceId,
        bytes calldata mldsaSignature
    ) external nonReentrant {
        Invoice storage inv = _invoices[invoiceId];
        if (inv.id == 0) revert InvoiceNotFound();
        if (inv.status != InvoiceStatus.ESCROWED) revert InvalidInvoiceStatus(inv.status);

        uint256 nonce = pqcNonces[inv.creator];
        bytes memory message = escrowActionMessage("PAYSEAL_REFUND_V1", invoiceId, inv.payer, inv.amount, nonce);
        _verifyPqcSignature(inv.creator, message, mldsaSignature);

        pqcNonces[inv.creator] = nonce + 1;
        inv.status = InvoiceStatus.REFUNDED;

        if (inv.token == address(0)) {
            (bool ok, ) = payable(inv.payer).call{value: inv.amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            IERC20(inv.token).safeTransfer(inv.payer, inv.amount);
        }

        emit EscrowRefundedWithPqc(invoiceId, inv.payer, inv.amount, nonce);
    }

    /**
     * @notice Cancel an unpaid open invoice.
     */
    function cancelInvoice(uint256 invoiceId) external {
        Invoice storage inv = _invoices[invoiceId];
        if (inv.id == 0) revert InvoiceNotFound();
        if (inv.creator != msg.sender) revert UnauthorizedCaller();
        if (inv.status != InvoiceStatus.OPEN) revert InvalidInvoiceStatus(inv.status);
        inv.status = InvoiceStatus.CANCELLED;
        emit InvoiceCancelled(invoiceId, msg.sender);
    }

    /**
     * @notice Instant 1-step confidential payment for everyday use (rent, bill splitting, tips, remittances).
     *         Transfers funds immediately and anchors the ML-KEM-1024 encrypted receipt on-chain.
     */
    function sendDirectConfidentialPayment(
        address recipient,
        address auditor,
        address token,
        uint256 amount,
        PaymentCategory category,
        bytes32 envelopeHash,
        string calldata qoresealEnvelope
    ) external payable nonReentrant returns (uint256 invoiceId) {
        if (recipient == address(0)) revert InvalidRecipient();
        if (amount == 0) revert InvalidAmount();
        if (bytes(qoresealEnvelope).length == 0) revert EmptyEnvelope();
        if (keccak256(bytes(qoresealEnvelope)) != envelopeHash) revert EnvelopeHashMismatch();

        invoiceId = nextInvoiceId++;
        uint256 epoch = _readPrismEpoch();

        _invoices[invoiceId] = Invoice({
            id: invoiceId,
            creator: recipient,
            payer: msg.sender,
            auditor: auditor,
            token: token,
            amount: amount,
            createdAt: uint64(block.timestamp),
            dueDate: uint64(block.timestamp),
            prismEpoch: epoch,
            category: category,
            status: InvoiceStatus.SETTLED,
            requirePqcRelease: false,
            envelopeHash: envelopeHash,
            qoresealEnvelope: qoresealEnvelope
        });

        _createdInvoices[recipient].push(invoiceId);
        _receivedInvoices[msg.sender].push(invoiceId);
        if (auditor != address(0)) {
            _auditorInvoices[auditor].push(invoiceId);
        }

        if (token == address(0)) {
            if (msg.value != amount) revert IncorrectNativeValue(amount, msg.value);
            (bool ok, ) = payable(recipient).call{value: amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            if (msg.value != 0) revert IncorrectNativeValue(0, msg.value);
            IERC20(token).safeTransferFrom(msg.sender, recipient, amount);
        }

        emit DirectConfidentialPayment(
            invoiceId,
            msg.sender,
            recipient,
            auditor,
            token,
            amount,
            category,
            envelopeHash
        );
    }

    /**
     * @notice Execute a confidential batch payroll or contributor grant payout in 1 transaction.
     *         Each recipient receives their payout + an individually ML-KEM-1024 encrypted pay stub.
     */
    function executeConfidentialPayroll(
        address token,
        address auditor,
        string calldata periodLabel,
        PayrollLeg[] calldata legs
    ) external payable nonReentrant returns (uint256 runId) {
        uint256 len = legs.length;
        if (len == 0) revert EmptyPayrollBatch();

        uint256 totalAmount = 0;
        for (uint256 i = 0; i < len; i++) {
            if (legs[i].recipient == address(0)) revert InvalidRecipient();
            if (legs[i].amount == 0) revert InvalidAmount();
            if (bytes(legs[i].qoresealEnvelope).length == 0) revert EmptyEnvelope();
            if (keccak256(bytes(legs[i].qoresealEnvelope)) != legs[i].envelopeHash) {
                revert EnvelopeHashMismatch();
            }
            totalAmount += legs[i].amount;
        }

        if (token == address(0)) {
            if (msg.value != totalAmount) revert IncorrectNativeValue(totalAmount, msg.value);
        } else {
            if (msg.value != 0) revert IncorrectNativeValue(0, msg.value);
        }

        runId = nextPayrollRunId++;
        uint256 epoch = _readPrismEpoch();

        _payrollRuns[runId] = PayrollRun({
            runId: runId,
            employer: msg.sender,
            auditor: auditor,
            token: token,
            totalAmount: totalAmount,
            recipientCount: len,
            executedAt: uint64(block.timestamp),
            prismEpoch: epoch,
            periodLabel: periodLabel
        });
        _employerPayrollRuns[msg.sender].push(runId);

        for (uint256 i = 0; i < len; i++) {
            PayrollLeg calldata leg = legs[i];
            uint256 invoiceId = nextInvoiceId++;

            _invoices[invoiceId] = Invoice({
                id: invoiceId,
                creator: leg.recipient,
                payer: msg.sender,
                auditor: auditor,
                token: token,
                amount: leg.amount,
                createdAt: uint64(block.timestamp),
                dueDate: uint64(block.timestamp),
                prismEpoch: epoch,
                category: PaymentCategory.PAYROLL,
                status: InvoiceStatus.SETTLED,
                requirePqcRelease: false,
                envelopeHash: leg.envelopeHash,
                qoresealEnvelope: leg.qoresealEnvelope
            });

            _createdInvoices[leg.recipient].push(invoiceId);
            _receivedInvoices[msg.sender].push(invoiceId);
            if (auditor != address(0)) {
                _auditorInvoices[auditor].push(invoiceId);
            }

            if (token == address(0)) {
                (bool ok, ) = payable(leg.recipient).call{value: leg.amount}("");
                if (!ok) revert NativeTransferFailed();
            } else {
                IERC20(token).safeTransferFrom(msg.sender, leg.recipient, leg.amount);
            }

            emit ConfidentialPayStubIssued(runId, invoiceId, leg.recipient, leg.amount, leg.envelopeHash);
        }

        emit ConfidentialPayrollExecuted(
            runId,
            msg.sender,
            auditor,
            token,
            totalAmount,
            len,
            periodLabel,
            epoch
        );
    }

    // ─── View Helpers ────────────────────────────────────────────────────────────

    function getInvoice(uint256 invoiceId) external view returns (Invoice memory) {
        return _invoices[invoiceId];
    }

    function getCreatedInvoiceIds(address creator) external view returns (uint256[] memory) {
        return _createdInvoices[creator];
    }

    function getReceivedInvoiceIds(address payer) external view returns (uint256[] memory) {
        return _receivedInvoices[payer];
    }

    function getAuditorInvoiceIds(address auditor) external view returns (uint256[] memory) {
        return _auditorInvoices[auditor];
    }

    function getPayrollRun(uint256 runId) external view returns (PayrollRun memory) {
        return _payrollRuns[runId];
    }

    function getEmployerPayrollRunIds(address employer) external view returns (uint256[] memory) {
        return _employerPayrollRuns[employer];
    }
}
