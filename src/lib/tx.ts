import { ml_dsa44 } from '@noble/post-quantum/ml-dsa.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { blake3 } from '@noble/hashes/blake3.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import bs58 from 'bs58';

export const EDGENET_RPC = 'https://edgenet.solana.com';
export const MEMO_V1_B58 = 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo';
export const MAX_MEMO_BYTES = 4340;
export const MAX_TX_BYTES = 8192;
export const CU_LIMIT = 1_400_000;
export const LOADED_ACCOUNTS_LIMIT = 256 * 1024;

const MEMO_V1 = new Uint8Array(bs58.decode(MEMO_V1_B58));
const SYSTEM = new Uint8Array(32);
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });
const TX_PREFIX = textEncoder.encode('solana-tx-message-v1');
const DERIVE_PREFIX = textEncoder.encode('solana-ml-dsa-44-key-derive-v1');
const PDA_LABEL = textEncoder.encode('ProgramDerivedAddress');
const TYPED_SIGNER = textEncoder.encode('typed-signer');

export interface ArcadeKeypair {
  seed: Uint8Array;
  publicKey: Uint8Array;
  secretKey: Uint8Array;
  address: Uint8Array;
  bump: number;
}

export interface ParsedInstruction {
  programIndex: number;
  accounts: number[];
  data: Uint8Array;
}

export interface InspectedTransaction {
  message: Uint8Array;
  scheme: number;
  bump: number;
  publicKey: Uint8Array;
  signature: Uint8Array;
  addresses: Uint8Array[];
  instructions: ParsedInstruction[];
  html: string | null;
  bytes: number;
  packetBytes: number;
  verified: boolean;
  detail: string;
  address: string;
  cuLimit: number;
  loadedLimit: number;
}

export function utf8(value: string): Uint8Array {
  return textEncoder.encode(value);
}

export function memoByteLength(value: string): number {
  return utf8(value).length;
}

export function concat(...parts: Uint8Array[]): Uint8Array {
  const len = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(len);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]+$/.test(clean) || clean.length % 2 !== 0) {
    throw new Error('Expected a hex string');
  }
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export function bytesToB64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function b64ToBytes(value: string): Uint8Array {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function u32le(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
}

function u16le(value: number): Uint8Array {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
}

function isOnCurve(bytes: Uint8Array): boolean {
  try {
    ed25519.Point.fromBytes(bytes);
    return true;
  } catch {
    return false;
  }
}

export function typedSignerAddress(publicKey: Uint8Array, bump: number): Uint8Array | null {
  const address = sha256(concat(
    TYPED_SIGNER,
    Uint8Array.of(0x01),
    sha256(publicKey),
    Uint8Array.of(bump),
    SYSTEM,
    PDA_LABEL,
  ));
  return isOnCurve(address) ? null : address;
}

export function findTypedSignerAddress(publicKey: Uint8Array): { address: Uint8Array; bump: number } {
  for (let bump = 255; bump >= 0; bump--) {
    const address = typedSignerAddress(publicKey, bump);
    if (address) return { address, bump };
  }
  throw new Error('No off-curve ML-DSA-44 address');
}

export function deriveKeypair(seed: Uint8Array): ArcadeKeypair {
  if (seed.length !== 32) throw new Error('ML-DSA-44 seed must be 32 bytes');
  const xi = sha256(concat(DERIVE_PREFIX, seed));
  const generated = ml_dsa44.keygen(xi);
  const found = findTypedSignerAddress(generated.publicKey);
  return {
    seed,
    publicKey: generated.publicKey,
    secretKey: generated.secretKey,
    address: found.address,
    bump: found.bump,
  };
}

export function transactionId(message: Uint8Array): string {
  return bytesToHex(blake3(concat(TX_PREFIX, message)));
}

export function normalizeTxId(input: string): string {
  let value = input.trim();
  const fromUrl = value.match(/[?&]tx=([^&#]+)/i);
  if (fromUrl) value = decodeURIComponent(fromUrl[1]);
  value = value.replace(/^0x/i, '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(value)) return value.toLowerCase();
  try {
    const decoded = new Uint8Array(bs58.decode(value));
    if (decoded.length === 64 && decoded.subarray(32).every((byte) => byte === 0xff)) {
      return bytesToHex(decoded.subarray(0, 32));
    }
  } catch {
    // Not base58. The message below covers both failures.
  }
  throw new Error('Paste a 64-character Edgenet transaction id or its base58 index key.');
}

export function buildMemoMessage(opts: {
  address: Uint8Array;
  blockhash: Uint8Array;
  memo: string;
  cuLimit?: number;
  loadedLimit?: number;
}): Uint8Array {
  const data = utf8(opts.memo);
  if (data.length > MAX_MEMO_BYTES) {
    throw new Error(`Memo is ${data.length} bytes. The limit is ${MAX_MEMO_BYTES}.`);
  }
  if (opts.blockhash.length !== 32) throw new Error('Blockhash must be 32 bytes');
  if (opts.address.length !== 32) throw new Error('Address must be 32 bytes');
  return concat(
    Uint8Array.of(0x82, 1, 0, 1),
    u32le(0x0c),
    opts.blockhash,
    Uint8Array.of(1, 2),
    opts.address,
    MEMO_V1,
    u32le(opts.cuLimit ?? CU_LIMIT),
    u32le(opts.loadedLimit ?? LOADED_ACCOUNTS_LIMIT),
    Uint8Array.of(1, 0),
    u16le(data.length),
    data,
  );
}

export function signTransaction(message: Uint8Array, keypair: ArcadeKeypair): Uint8Array {
  const signature = ml_dsa44.sign(message, keypair.secretKey, { context: keypair.address });
  if (signature.length !== 2420) throw new Error('Unexpected ML-DSA-44 signature length');
  const tx = concat(message, Uint8Array.of(0x01, keypair.bump), keypair.publicKey, signature);
  if (tx.length > MAX_TX_BYTES) throw new Error(`Transaction is ${tx.length} bytes. The packet limit is ${MAX_TX_BYTES}.`);
  return tx;
}

class Reader {
  private offset = 0;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  get position(): number {
    return this.offset;
  }

  u8(): number {
    if (this.offset >= this.bytes.length) throw new Error('Transaction is truncated');
    return this.bytes[this.offset++];
  }

  u16(): number {
    return this.u8() | (this.u8() << 8);
  }

  u32(): number {
    return (this.u8() | (this.u8() << 8) | (this.u8() << 16) | (this.u8() << 24)) >>> 0;
  }

  take(length: number): Uint8Array {
    const slice = this.bytes.subarray(this.offset, this.offset + length);
    if (slice.length !== length) throw new Error('Transaction is truncated');
    this.offset += length;
    const copy = new Uint8Array(slice.length);
    copy.set(slice);
    return copy;
  }
}

export function inspectTransaction(raw: Uint8Array): InspectedTransaction {
  const reader = new Reader(raw);
  const version = reader.u8();
  if (version !== 0x82) throw new Error('Not a TxV2 transaction');
  const required = reader.u8();
  reader.u8();
  reader.u8();
  const mask = reader.u32();
  reader.take(32);
  const numInstructions = reader.u8();
  const numAddresses = reader.u8();
  const addresses: Uint8Array[] = [];
  for (let i = 0; i < numAddresses; i++) addresses.push(reader.take(32));
  let bits = mask;
  let pop = 0;
  while (bits) {
    pop += bits & 1;
    bits >>>= 1;
  }
  const configs: number[] = [];
  for (let i = 0; i < pop; i++) configs.push(reader.u32());
  const headers: { programIndex: number; accounts: number; data: number }[] = [];
  for (let i = 0; i < numInstructions; i++) {
    headers.push({ programIndex: reader.u8(), accounts: reader.u8(), data: reader.u16() });
  }
  const instructions: ParsedInstruction[] = headers.map((header) => {
    const accounts: number[] = [];
    for (let i = 0; i < header.accounts; i++) accounts.push(reader.u8());
    return { programIndex: header.programIndex, accounts, data: reader.take(header.data) };
  });
  const message = new Uint8Array(reader.position);
  message.set(raw.subarray(0, reader.position));
  const scheme = reader.u8();
  let bump = 0;
  let publicKey = new Uint8Array();
  let signature = new Uint8Array();
  if (scheme === 0x01) {
    bump = reader.u8();
    publicKey = reader.take(1312) as Uint8Array<ArrayBuffer>;
    signature = reader.take(2420) as Uint8Array<ArrayBuffer>;
  } else if (scheme === 0x00) {
    signature = reader.take(64) as Uint8Array<ArrayBuffer>;
  } else {
    throw new Error(`Unknown signature scheme 0x${scheme.toString(16)}`);
  }
  if (reader.position !== raw.length) throw new Error('Transaction has trailing bytes');

  let html: string | null = null;
  for (const instruction of instructions) {
    const program = addresses[instruction.programIndex];
    if (program && bytesEqual(program, MEMO_V1)) {
      try {
        html = textDecoder.decode(instruction.data);
      } catch {
        html = null;
      }
    }
  }

  let verified = false;
  let detail = 'ML-DSA-44 signature rejected';
  if (scheme !== 0x01 || required < 1) {
    detail = 'This transaction is not signed by an ML-DSA-44 fee payer';
  } else {
    const derived = typedSignerAddress(publicKey, bump);
    const fee = addresses[0];
    if (!derived || !fee || !bytesEqual(derived, fee)) {
      detail = 'Typed signer address does not match the fee payer';
    } else if (ml_dsa44.verify(signature, message, publicKey, { context: fee })) {
      verified = true;
      detail = 'ML-DSA-44 signature matches the transaction message and fee-payer address';
    }
  }

  return {
    message,
    scheme,
    bump,
    publicKey,
    signature,
    addresses,
    instructions,
    html,
    bytes: html ? utf8(html).length : 0,
    packetBytes: raw.length,
    verified,
    detail,
    address: addresses[0] ? bs58.encode(addresses[0]) : '',
    cuLimit: configs[0] ?? 0,
    loadedLimit: configs[1] ?? 0,
  };
}

interface RpcError {
  message?: string;
  data?: unknown;
}

interface RpcEnvelope<T> {
  result?: T;
  error?: RpcError;
}

export async function rpc<T>(endpoint: string, method: string, params: unknown[]): Promise<T> {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const payload = (await response.json()) as RpcEnvelope<T>;
  if (!response.ok || payload.error) {
    const message = payload.error?.message || `RPC ${method} failed (${response.status})`;
    throw new Error(message);
  }
  return payload.result as T;
}

function lamportsOf(result: { value: number } | number): number {
  return typeof result === 'number' ? result : result.value;
}

export async function mintMemo(opts: {
  endpoint: string;
  keypair: ArcadeKeypair;
  memo: string;
  onStatus?: (status: string) => void;
}): Promise<{ signature: string; slot: number }> {
  const { endpoint, keypair, memo, onStatus } = opts;
  const bytes = memoByteLength(memo);
  if (bytes > MAX_MEMO_BYTES) {
    throw new Error(`Game is ${bytes} bytes. Minting stops at ${MAX_MEMO_BYTES}.`);
  }
  const address = bs58.encode(keypair.address);
  onStatus?.('Checking Edgenet balance…');
  let balance = lamportsOf(await rpc<{ value: number } | number>(endpoint, 'getBalance', [address, { commitment: 'confirmed' }]));
  if (balance < 10_000) {
    onStatus?.('Requesting Edgenet airdrop…');
    await rpc<string>(endpoint, 'requestAirdrop', [address, 1_000_000_000]);
    onStatus?.('Waiting for airdrop…');
    for (let attempt = 0; attempt < 40; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      balance = lamportsOf(await rpc<{ value: number } | number>(endpoint, 'getBalance', [address, { commitment: 'confirmed' }]));
      if (balance >= 10_000) break;
    }
    if (balance < 10_000) throw new Error('Edgenet airdrop did not land. Try minting again in a moment.');
  }

  onStatus?.('Fetching blockhash…');
  const latest = await rpc<{ value: { blockhash: string } }>(endpoint, 'getLatestBlockhash', [{ commitment: 'confirmed' }]);
  const blockhash = new Uint8Array(bs58.decode(latest.value.blockhash));
  const message = buildMemoMessage({ address: keypair.address, blockhash, memo });
  onStatus?.('Signing ML-DSA-44…');
  await new Promise((resolve) => setTimeout(resolve, 20));
  const raw = signTransaction(message, keypair);
  const local = inspectTransaction(raw);
  if (!local.verified || local.html !== memo) {
    throw new Error('Local ML-DSA-44 verification failed before broadcast');
  }
  const signature = transactionId(message);
  onStatus?.('Broadcasting TxV2…');
  const sent = await rpc<string>(endpoint, 'sendTransaction', [bytesToB64(raw), {
    encoding: 'base64',
    skipPreflight: false,
    preflightCommitment: 'confirmed',
    maxRetries: 5,
  }]);
  if (sent !== signature) {
    throw new Error('Edgenet returned a different transaction id');
  }

  onStatus?.('Confirming…');
  for (let attempt = 0; attempt < 40; attempt++) {
    const fetched = await rpc<{
      slot: number;
      meta: { err: unknown } | null;
      transaction: [string, string];
    } | null>(endpoint, 'getTransaction', [signature, {
      encoding: 'base64',
      commitment: 'confirmed',
      maxSupportedTransactionVersion: 2,
    }]);
    if (fetched) {
      if (fetched.meta?.err) throw new Error(`Transaction failed on Edgenet: ${JSON.stringify(fetched.meta.err)}`);
      const inspected = inspectTransaction(b64ToBytes(fetched.transaction[0]));
      if (!inspected.verified) throw new Error('Confirmed transaction failed ML-DSA-44 verification');
      if (inspected.html !== memo) throw new Error('Confirmed memo does not match the game byte-for-byte');
      onStatus?.('Verified on-chain');
      return { signature, slot: fetched.slot };
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Transaction was not confirmed. Check Edgenet and try again.');
}
