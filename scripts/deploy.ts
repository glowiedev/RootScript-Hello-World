/**
 * Deploys build/main.so to the Surfnet. `npm run deploy` builds it first.
 *
 * The program is written with Surfpool's `surfnet_writeProgram` cheatcode
 * instead of `solana program deploy`: RootBit emits sBPFv3, and the Solana
 * CLI refuses that ELF before it sends anything.
 */
import { readFile } from "node:fs/promises";
import { inspect } from "node:util";
import {
  type Address,
  type Blockhash,
  address,
  appendTransactionMessageInstruction,
  compileTransaction,
  createTransactionMessage,
  generateKeyPairSigner,
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
} from "@solana/kit";
import {
  MEMO_PROGRAM,
  RPC_URL,
  SBPF_V3_FEATURE,
  cheatcode,
  helloInstruction,
  isReachable,
  programAddressOrNew,
  rpc,
} from "./surfnet.ts";

const UPGRADEABLE_LOADER = address("BPFLoaderUpgradeab1e11111111111111111111111");

function fail(message: string): never {
  console.error(`\nDeploy failed: ${message}`);
  process.exit(1);
}

/** Runs the program without committing anything and returns what happened. */
async function dryRun(program: Address): Promise<{ logs: readonly string[]; error: unknown }> {
  const payer = (await generateKeyPairSigner()).address;
  // The Surfnet replaces this with a recent blockhash (replaceRecentBlockhash).
  const lifetime = { blockhash: "11111111111111111111111111111111" as Blockhash, lastValidBlockHeight: 0n };
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(lifetime, m),
    (m) => appendTransactionMessageInstruction(helloInstruction(program), m),
  );
  await cheatcode("surfnet_setAccount", [payer, { lamports: 1_000_000_000 }]);
  const { value } = await rpc
    .simulateTransaction(getBase64EncodedWireTransaction(compileTransaction(message)), {
      encoding: "base64",
      sigVerify: false,
      replaceRecentBlockhash: true,
    })
    .send();
  return { logs: value.logs ?? [], error: value.err };
}

const elf = await readFile(new URL("../build/main.so", import.meta.url));

if (!(await isReachable())) {
  fail(`no Surfnet is answering at ${RPC_URL}. Start one in another terminal with: npm run surfpool`);
}

const program = await programAddressOrNew();

// surfnet_writeProgram writes into the existing program data and never
// shrinks it, so start from nothing. Otherwise the end of a larger earlier
// build would be left behind this one.
const [programData] = await getProgramDerivedAddress({
  programAddress: UPGRADEABLE_LOADER,
  seeds: [getAddressEncoder().encode(program)],
});
await cheatcode("surfnet_resetAccount", [programData]);
await cheatcode("surfnet_writeProgram", [program, elf.toString("hex"), 0]);

// Surfpool reports success even when it could not load the program, and then
// runs a placeholder that does nothing in its place. So check it really runs.
const { logs, error } = await dryRun(program);
if (!logs.some((line) => line.startsWith(`Program ${MEMO_PROGRAM} invoke`))) {
  fail(
    `the program was written to ${program} but does not run: a dry run never reached the Memo program.\n` +
      `The usual cause is a Surfnet started without sBPFv3, which RootBit programs need. Restart it with\n` +
      `\`npm run surfpool\`, or pass \`--feature ${SBPF_V3_FEATURE}\` to \`surfpool start\`.\n` +
      (error ? `\nThe dry run failed with: ${inspect(error)}` : "") +
      (logs.length ? `\nThe dry run logged:\n  ${logs.join("\n  ")}` : ""),
  );
}

console.log(`\nDeployed build/main.so (${elf.length} bytes) to ${RPC_URL}`);
console.log(`Program: ${program}`);
