// SPDX-License-Identifier: Apache-2.0
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/**
 * @title MockPQCVerify
 * @notice Local Hardhat test stand-in injected at 0x0000000000000000000000000000000000000a01.
 * @dev Enforces exact NIST FIPS 204 ML-DSA-87 byte lengths (2,592-byte pubkey, 4,627-byte signature)
 *      and verifies that the first 32 bytes of `signature` equal keccak256(abi.encodePacked(pubkey, message)).
 */
contract MockPQCVerify {
    uint256 public constant MLDSA87_PUBKEY_LEN = 2592;
    uint256 public constant MLDSA87_SIG_LEN = 4627;

    function pqcVerify(
        bytes calldata pubkey,
        bytes calldata signature,
        bytes calldata message
    ) external pure returns (bool valid) {
        if (pubkey.length != MLDSA87_PUBKEY_LEN) return false;
        if (signature.length != MLDSA87_SIG_LEN) return false;
        bytes32 expected = keccak256(abi.encodePacked(pubkey, message));
        bytes32 provided;
        assembly {
            provided := calldataload(signature.offset)
        }
        return provided == expected;
    }
}

/**
 * @title MockPQCKeyStatus
 * @notice Local Hardhat test stand-in injected at 0x0000000000000000000000000000000000000a02.
 */
contract MockPQCKeyStatus {
    struct KeyRecord {
        bool registered;
        uint8 algorithmId;
        bytes pubkey;
        bool possessionProven;
    }

    mapping(address => KeyRecord) private _records;

    function setKeyStatus(
        address account,
        bool registered,
        uint8 algorithmId,
        bytes calldata pubkey,
        bool possessionProven
    ) external {
        _records[account] = KeyRecord({
            registered: registered,
            algorithmId: algorithmId,
            pubkey: pubkey,
            possessionProven: possessionProven
        });
    }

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
        )
    {
        KeyRecord storage rec = _records[account];
        return (rec.registered, rec.algorithmId, rec.pubkey, rec.possessionProven);
    }
}

/**
 * @title MockPRISMConsensus
 * @notice Local Hardhat test stand-in injected at 0x0000000000000000000000000000000000000c01.
 */
contract MockPRISMConsensus {
    function rlConsensusParams()
        external
        pure
        returns (
            uint256 blockTime,
            uint256 baseGasPrice,
            uint256 validatorSetSize,
            uint256 epoch
        )
    {
        return (5000, 100_000_000_000, 100, 7);
    }
}

/**
 * @title MockFestToken
 * @notice Configurable ERC-20 mock for testing FestUSD (6 decimals), FestETH (18), and FestBTC (8) locally.
 */
contract MockFestToken is ERC20 {
    uint8 private immutable _tokenDecimals;

    constructor(
        string memory name_,
        string memory symbol_,
        uint8 decimals_
    ) ERC20(name_, symbol_) {
        _tokenDecimals = decimals_;
    }

    function decimals() public view override returns (uint8) {
        return _tokenDecimals;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
