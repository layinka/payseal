export type Abi_PaySealKeyDirectory = [
  {
    "inputs": [],
    "name": "BadPqcSignature",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "string",
        "name": "handle",
        "type": "string"
      }
    ],
    "name": "HandleAlreadyTaken",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "HandleTooLong",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidKeyInput",
    "type": "error"
  },
  {
    "inputs": [
      {
        "internalType": "uint8",
        "name": "algorithmId",
        "type": "uint8"
      }
    ],
    "name": "InvalidPqcAlgorithm",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "PqcKeyNotProven",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "PqcKeyNotRegistered",
    "type": "error"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "account",
        "type": "address"
      }
    ],
    "name": "RecipientCardDeactivated",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "account",
        "type": "address"
      },
      {
        "indexed": true,
        "internalType": "bytes32",
        "name": "mlkemPubkeyHash",
        "type": "bytes32"
      },
      {
        "indexed": false,
        "internalType": "bytes32",
        "name": "x25519Pubkey",
        "type": "bytes32"
      },
      {
        "indexed": false,
        "internalType": "string",
        "name": "handle",
        "type": "string"
      },
      {
        "indexed": false,
        "internalType": "bool",
        "name": "pqcSignedCard",
        "type": "bool"
      },
      {
        "indexed": false,
        "internalType": "uint64",
        "name": "updatedAt",
        "type": "uint64"
      }
    ],
    "name": "RecipientCardRegistered",
    "type": "event"
  },
  {
    "inputs": [],
    "name": "ALG_MLDSA87",
    "outputs": [
      {
        "internalType": "uint8",
        "name": "",
        "type": "uint8"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "PQC_KEY_STATUS_ADDR",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "PQC_VERIFY_ADDR",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      },
      {
        "internalType": "bytes32",
        "name": "mlkemPubkeyHash",
        "type": "bytes32"
      },
      {
        "internalType": "bytes32",
        "name": "x25519Pubkey",
        "type": "bytes32"
      },
      {
        "internalType": "uint256",
        "name": "nonce",
        "type": "uint256"
      }
    ],
    "name": "cardBindingMessage",
    "outputs": [
      {
        "internalType": "bytes",
        "name": "",
        "type": "bytes"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "deactivateRecipientCard",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      }
    ],
    "name": "getRecipientProfile",
    "outputs": [
      {
        "components": [
          {
            "internalType": "bytes32",
            "name": "mlkemPubkeyHash",
            "type": "bytes32"
          },
          {
            "internalType": "bytes32",
            "name": "x25519Pubkey",
            "type": "bytes32"
          },
          {
            "internalType": "string",
            "name": "handle",
            "type": "string"
          },
          {
            "internalType": "string",
            "name": "recipientCardJson",
            "type": "string"
          },
          {
            "internalType": "uint64",
            "name": "updatedAt",
            "type": "uint64"
          },
          {
            "internalType": "bool",
            "name": "pqcSignedCard",
            "type": "bool"
          },
          {
            "internalType": "bool",
            "name": "active",
            "type": "bool"
          }
        ],
        "internalType": "struct PaySealKeyDirectory.RecipientProfile",
        "name": "",
        "type": "tuple"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      }
    ],
    "name": "isHybridAccountReady",
    "outputs": [
      {
        "internalType": "bool",
        "name": "",
        "type": "bool"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "name": "nonces",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "bytes32",
        "name": "mlkemPubkeyHash",
        "type": "bytes32"
      },
      {
        "internalType": "bytes32",
        "name": "x25519Pubkey",
        "type": "bytes32"
      },
      {
        "internalType": "string",
        "name": "handle",
        "type": "string"
      },
      {
        "internalType": "string",
        "name": "recipientCardJson",
        "type": "string"
      },
      {
        "internalType": "bytes",
        "name": "mldsaSignature",
        "type": "bytes"
      }
    ],
    "name": "registerRecipientCard",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "string",
        "name": "handle",
        "type": "string"
      }
    ],
    "name": "resolveHandle",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  }
];
export declare const Abi_PaySealKeyDirectory: Abi_PaySealKeyDirectory;
