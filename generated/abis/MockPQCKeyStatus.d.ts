export type Abi_MockPQCKeyStatus = [
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "account",
        "type": "address"
      }
    ],
    "name": "pqcKeyStatus",
    "outputs": [
      {
        "internalType": "bool",
        "name": "registered",
        "type": "bool"
      },
      {
        "internalType": "uint8",
        "name": "algorithmId",
        "type": "uint8"
      },
      {
        "internalType": "bytes",
        "name": "pubkey",
        "type": "bytes"
      },
      {
        "internalType": "bool",
        "name": "possessionProven",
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
        "name": "account",
        "type": "address"
      },
      {
        "internalType": "bool",
        "name": "registered",
        "type": "bool"
      },
      {
        "internalType": "uint8",
        "name": "algorithmId",
        "type": "uint8"
      },
      {
        "internalType": "bytes",
        "name": "pubkey",
        "type": "bytes"
      },
      {
        "internalType": "bool",
        "name": "possessionProven",
        "type": "bool"
      }
    ],
    "name": "setKeyStatus",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
];
export declare const Abi_MockPQCKeyStatus: Abi_MockPQCKeyStatus;
