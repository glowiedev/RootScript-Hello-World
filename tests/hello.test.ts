/**
 * Calls the deployed program in a real transaction and prints the signature.
 *
 *     npm run surfpool     (in another terminal)
 *     npm run deploy
 *     npm test
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Instruction,
  type KeyPairSigner,
  type Signature,
  appendTransactionMessageInstructions,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  lamports,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
} from "@solana/kit";
import { MEMO_PROGRAM, RPC_URL, helloInstruction, isReachable, programAddress, rpc } from "../scripts/surfnet.ts";

/** Waits until the transaction is confirmed, and throws if it failed. */
async function confirm(signature: Signature): Promise<void> {
  for (let attempt = 0; attempt < 300; attempt++) {
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const status = value[0];
    if (status?.err) {
      throw new Error(`transaction ${signature} failed`, { cause: status.err });
    }
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`transaction ${signature} was not confirmed within 30 seconds`);
}

/** A new wallet holding 1 SOL to pay the transaction fee with. */
async function fundedWallet(): Promise<KeyPairSigner> {
  const wallet = await generateKeyPairSigner();
  await confirm(await rpc.requestAirdrop(wallet.address, lamports(1_000_000_000n)).send());
  return wallet;
}

async function sendAndConfirm(instructions: Instruction[], payer: KeyPairSigner): Promise<Signature> {
  const { value: latestBlockhash } = await rpc.getLatestBlockhash().send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const transaction = await signTransactionMessageWithSigners(message);
  const signature = getSignatureFromTransaction(transaction);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(transaction), { encoding: "base64" }).send();
  await confirm(signature);
  return signature;
}

test('the program logs "Hello, World"', async () => {
  assert.ok(await isReachable(), `no Surfnet is answering at ${RPC_URL}; start one with: npm run surfpool`);
  const program = await programAddress();
  const deployed = program && (await rpc.getAccountInfo(program, { encoding: "base64" }).send()).value;
  assert.ok(program && deployed?.executable, `the program is not deployed on ${RPC_URL}; run: npm run deploy`);

  const payer = await fundedWallet();
  const signature = await sendAndConfirm([helloInstruction(program)], payer);

  const transaction = await rpc
    .getTransaction(signature, { encoding: "json", maxSupportedTransactionVersion: 0 })
    .send();
  const logs = transaction?.meta?.logMessages ?? [];

  // The program itself logs nothing: it calls the Memo program, which logs
  // the text it was given.
  assert.ok(logs.includes(`Program ${program} invoke [1]`), "the program was not invoked");
  assert.ok(logs.includes(`Program ${MEMO_PROGRAM} invoke [2]`), "the program did not call the Memo program");
  assert.ok(logs.includes('Program log: Memo (len 12): "Hello, World"'), "the memo was not logged");
  assert.ok(logs.includes(`Program ${program} success`), "the program did not succeed");

  console.log(`Program:   ${program}`);
  console.log(`Signature: ${signature}`);
  console.log(logs.join("\n"));
});
