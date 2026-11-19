// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.28;

import {IQorePQC} from "./interfaces/IQorePrecompiles.sol";

/**
 * @title PaySealKeyDirectory
 * @notice On-chain directory for QoreSeal ML-KEM-1024 + X25519 Recipient Cards, bound to each user's
 *         registered ML-DSA-87 post-quantum signing key via QoreChain's PQC precompiles.
 * @dev Eliminates off-chain recipient-card distribution friction: any sender can look up a recipient
 *      by EVM address or human-readable handle and encrypt an invoice or pay stub client-side.
 */
contract PaySealKeyDirectory {
    /// @notice QoreChain PQC precompile addresses (lowercase required by Solidity checksum rules).
    address public constant PQC_VERIFY_ADDR = 0x0000000000000000000000000000000000000a01;
    address public constant PQC_KEY_STATUS_ADDR = 0x0000000000000000000000000000000000000a02;
    uint8 public constant ALG_MLDSA87 = 1;

    struct RecipientProfile {
        bytes32 mlkemPubkeyHash;
        bytes32 x25519Pubkey;
        string handle;
        string recipientCardJson;
        uint64 updatedAt;
        bool pqcSignedCard;
        bool active;
    }

    mapping(address => RecipientProfile) private _profiles;
    mapping(bytes32 => address) private _handleToAddress;
    mapping(address => uint256) public nonces;

    event RecipientCardRegistered(
        address indexed account,
        bytes32 indexed mlkemPubkeyHash,
        bytes32 x25519Pubkey,
        string handle,
        bool pqcSignedCard,
        uint64 updatedAt
    );

    event RecipientCardDeactivated(address indexed account);

    error PqcKeyNotRegistered();
    error PqcKeyNotProven();
    error InvalidPqcAlgorithm(uint8 algorithmId);
    error BadPqcSignature();
    error InvalidKeyInput();
    error HandleAlreadyTaken(string handle);
    error HandleTooLong();

    /**
     * @notice Build the exact domain-separated message signed by a user's ML-DSA-87 key when
     *         binding their QoreSeal ML-KEM-1024 + X25519 Recipient Card on-chain.
     */
    function cardBindingMessage(
        address account,
        bytes32 mlkemPubkeyHash,
        bytes32 x25519Pubkey,
        uint256 nonce
    ) public view returns (bytes memory) {
        return
            abi.encodePacked(
                "PAYSEAL_RECIPIENT_CARD_V1|",
                block.chainid,
                "|",
                address(this),
                "|",
                account,
                "|",
                mlkemPubkeyHash,
                "|",
                x25519Pubkey,
                "|",
                nonce
            );
    }

    /**
     * @notice Register or update your QoreSeal ML-KEM-1024 + X25519 Recipient Card on-chain.
     * @param mlkemPubkeyHash SHA3-256 / keccak256 fingerprint of the account's registered ML-KEM-1024 public key.
     * @param x25519Pubkey 32-byte X25519 public key for hybrid ML-KEM-1024 + X25519 encryption.
     * @param handle Optional human-readable handle (e.g., "alice") for easy invoicing.
     * @param recipientCardJson Serialized QoreSeal Recipient Card JSON (for client-side verification).
     * @param mldsaSignature Optional 4,627-byte ML-DSA-87 signature over `cardBindingMessage`.
     *                       If non-empty, verified on-chain via `pqcVerify` (0x...0a01).
     */
    function registerRecipientCard(
        bytes32 mlkemPubkeyHash,
        bytes32 x25519Pubkey,
        string calldata handle,
        string calldata recipientCardJson,
        bytes calldata mldsaSignature
    ) external {
        if (mlkemPubkeyHash == bytes32(0) || x25519Pubkey == bytes32(0)) {
            revert InvalidKeyInput();
        }
        if (bytes(handle).length > 32) {
            revert HandleTooLong();
        }

        // Verify caller has a registered, possession-proven ML-DSA-87 key on QoreChain (0x...0a02)
        (bool registered, uint8 algId, bytes memory pubkey, bool proven) = IQorePQC(PQC_KEY_STATUS_ADDR)
            .pqcKeyStatus(msg.sender);
        if (!registered || pubkey.length == 0) revert PqcKeyNotRegistered();
        if (algId != ALG_MLDSA87) revert InvalidPqcAlgorithm(algId);
        if (!proven) revert PqcKeyNotProven();

        // If an ML-DSA-87 signature is provided, verify it on-chain via pqcVerify (0x...0a01)
        bool signedOnChain = false;
        if (mldsaSignature.length > 0) {
            uint256 currentNonce = nonces[msg.sender];
            bytes memory message = cardBindingMessage(msg.sender, mlkemPubkeyHash, x25519Pubkey, currentNonce);
            bool valid = IQorePQC(PQC_VERIFY_ADDR).pqcVerify(pubkey, mldsaSignature, message);
            if (!valid) revert BadPqcSignature();
            nonces[msg.sender] = currentNonce + 1;
            signedOnChain = true;
        }

        // Release old handle if changing
        string memory oldHandle = _profiles[msg.sender].handle;
        if (bytes(oldHandle).length > 0) {
            bytes32 oldKey = keccak256(bytes(oldHandle));
            if (_handleToAddress[oldKey] == msg.sender) {
                delete _handleToAddress[oldKey];
            }
        }

        // Claim new handle if provided
        if (bytes(handle).length > 0) {
            bytes32 newKey = keccak256(bytes(handle));
            address existing = _handleToAddress[newKey];
            if (existing != address(0) && existing != msg.sender) {
                revert HandleAlreadyTaken(handle);
            }
            _handleToAddress[newKey] = msg.sender;
        }

        _profiles[msg.sender] = RecipientProfile({
            mlkemPubkeyHash: mlkemPubkeyHash,
            x25519Pubkey: x25519Pubkey,
            handle: handle,
            recipientCardJson: recipientCardJson,
            updatedAt: uint64(block.timestamp),
            pqcSignedCard: signedOnChain,
            active: true
        });

        emit RecipientCardRegistered(
            msg.sender,
            mlkemPubkeyHash,
            x25519Pubkey,
            handle,
            signedOnChain,
            uint64(block.timestamp)
        );
    }

    /**
     * @notice Deactivate your recipient card (e.g., before rotating keys).
     */
    function deactivateRecipientCard() external {
        string memory oldHandle = _profiles[msg.sender].handle;
        if (bytes(oldHandle).length > 0) {
            bytes32 oldKey = keccak256(bytes(oldHandle));
            if (_handleToAddress[oldKey] == msg.sender) {
                delete _handleToAddress[oldKey];
            }
        }
        _profiles[msg.sender].active = false;
        emit RecipientCardDeactivated(msg.sender);
    }

    function getRecipientProfile(address account) external view returns (RecipientProfile memory) {
        return _profiles[account];
    }

    function resolveHandle(string calldata handle) external view returns (address) {
        return _handleToAddress[keccak256(bytes(handle))];
    }

    function isHybridAccountReady(address account) external view returns (bool) {
        (bool registered, uint8 algId, bytes memory pubkey, bool proven) = IQorePQC(PQC_KEY_STATUS_ADDR)
            .pqcKeyStatus(account);
        return registered && algId == ALG_MLDSA87 && pubkey.length > 0 && proven;
    }
}
