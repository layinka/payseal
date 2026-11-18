// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.28;

/**
 * @title IQorePQC
 * @notice Interface for QoreChain's built-in Post-Quantum Cryptography EVM precompiles.
 * @dev Precompile addresses MUST be written in lowercase in Solidity to satisfy checksum rules:
 *      - PQC Verify:     0x0000000000000000000000000000000000000a01
 *      - PQC Key Status: 0x0000000000000000000000000000000000000a02
 */
interface IQorePQC {
    /// @notice Verify an ML-DSA-87 (NIST FIPS 204 / Dilithium-5) signature on-chain.
    /// @param pubkey The 2,592-byte ML-DSA-87 public key.
    /// @param signature The 4,627-byte ML-DSA-87 signature.
    /// @param message The exact signed message bytes.
    /// @return valid True if the post-quantum signature is valid.
    function pqcVerify(
        bytes calldata pubkey,
        bytes calldata signature,
        bytes calldata message
    ) external view returns (bool valid);

    /// @notice Check if an account has a registered and possession-proven PQC key on QoreChain.
    /// @param account The 20-byte EVM address of the account.
    /// @return registered True if a PQC key is registered for this account.
    /// @return algorithmId The PQC algorithm identifier (1 = ML-DSA-87).
    /// @return pubkey The registered 2,592-byte public key (empty if not registered).
    /// @return possessionProven True ONLY if the key was registered with a verified proof of possession.
    function pqcKeyStatus(
        address account
    )
        external
        view
        returns (
            bool registered,
            uint8 algorithmId,
            bytes memory pubkey,
            bool possessionProven
        );
}

/**
 * @title IQoreConsensus
 * @notice Interface for QoreChain's PRISM Consensus Parameters precompile (0x...0c01).
 */
interface IQoreConsensus {
    /// @notice Read live PRISM consensus parameters.
    function rlConsensusParams()
        external
        view
        returns (
            uint256 blockTime,
            uint256 baseGasPrice,
            uint256 validatorSetSize,
            uint256 epoch
        );
}
