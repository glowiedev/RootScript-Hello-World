/**
 * What the deploy script and the test share: where the Surfnet is, which
 * address the program lives at, and how to call it.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import {
  AccountRole,
  type Address,
  type Instruction,
  address,
  createKeyPairSignerFromBytes,
  createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpc,
  getAddressEncoder,
} from "@solana/kit";

/** The Surfnet's JSON-RPC endpoint. Set RPC_URL to use another one. */
export const RPC_URL = process.env.RPC_URL ?? "http://127.0.0.1:8899";

export const rpc = createSolanaRpc(RPC_URL);

/** The program that main.rootscript imports and calls. */
export const MEMO_PROGRAM = address("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");

/**
 * The feature gate for sBPFv3, the bytecode version RootBit emits. A Surfnet
 * only runs the program when this is active (`npm run surfpool` passes it).
 */
export const SBPF_V3_FEATURE = address("5cC3foj77CWun58pC51ebHFUWavHWKarWyR5UUik7dnC");

const PROGRAM_KEYPAIR = new URL("../keys/hello-keypair.json", import.meta.url);

/** The program's address, or null if `npm run deploy` has never been run. */
export async function programAddress(): Promise<Address | null> {
  let json: string;
  try {
    json = await readFile(PROGRAM_KEYPAIR, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
  const signer = await createKeyPairSignerFromBytes(new Uint8Array(JSON.parse(json)));
  return signer.address;
}

/**
 * The program's address, creating its keypair on the first call. The keypair
 * is kept in keys/ (in the Solana CLI's format) so that every later deploy
 * goes to the same address.
 */
export async function programAddressOrNew(): Promise<Address> {
  const existing = await programAddress();
  if (existing) return existing;
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const signer = await createKeyPairSignerFromPrivateKeyBytes(secret);
  const keypair = [...secret, ...getAddressEncoder().encode(signer.address)];
  await mkdir(new URL(".", PROGRAM_KEYPAIR), { recursive: true });
  await writeFile(PROGRAM_KEYPAIR, JSON.stringify(keypair), { mode: 0o600 });
  return signer.address;
}

/**
 * The instruction that runs the program. It takes no data and one account:
 * the Memo program, which RootBit needs passed in to be able to call it.
 */
export function helloInstruction(program: Address): Instruction {
  return {
    programAddress: program,
    accounts: [{ address: MEMO_PROGRAM, role: AccountRole.READONLY }],
    data: new Uint8Array(),
  };
}

/** Whether a Surfnet (or any Solana RPC) answers at RPC_URL. */
export async function isReachable(): Promise<boolean> {
  try {
    await rpc.getHealth().send();
    return true;
  } catch {
    return false;
  }
}

/**
 * Calls one of Surfpool's `surfnet_*` cheatcodes, which the standard Solana
 * RPC client does not know about.
 */
export async function cheatcode(method: `surfnet_${string}`, params: unknown[]): Promise<unknown> {
  const response = await fetch(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const reply = (await response.json()) as { result?: unknown; error?: { message: string } };
  if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
  return reply.result;
}
