# RootScript Hello World
Uses RootScript to create a Solana Program that logs "Hello, World"

```rootscript
program hello
import memo from "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"
memo.addMemo("Hello, World")
accept
```

That is the whole program, [`src/main.rootscript`](src/main.rootscript). It calls the Memo program, which logs the text it is given.

`npm run deploy` takes it from source to a running program on a local [Surfpool](https://github.com/solana-foundation/surfpool) network:

| Step | Done by | Produces |
|---|---|---|
| 1. Transpile RootScript to RootBit | `rootscript compile` | `build/main.root` |
| 2. Compile RootBit to a Solana program | `rootbit` | `build/main.so` |
| 3. Deploy to the local RPC | [`scripts/deploy.ts`](scripts/deploy.ts) | the program, running on the Surfnet |

`npm test` then calls the program in a transaction and prints the signature.

## Requirements

| Tool | Used for | Install |
|---|---|---|
| Node.js 24 or later | the npm scripts; it runs the TypeScript directly | [nodejs.org](https://nodejs.org) |
| Python 3.10 or later | the virtual environment RootBit is installed in | |
| `rootscript` | step 1 | `cargo install --path crates/rootscript-cli` in a checkout of [RootScript](https://github.com/glowiedev/RootScript), which needs [Rust](https://rustup.rs) |
| `surfpool` | the local network | `curl -sL https://run.surfpool.run/ \| bash` |

Tested with Node.js 24.3.0, Python 3.14.8, RootScript 0.1.0, RootBit 3.4.0 and Surfpool 1.4.0 on macOS.

## Setup

```sh
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt    # RootBit, into .venv
npm install
```

## Run

Start the local network and leave it running:

```sh
npm run surfpool
```

Then, in a second terminal:

```sh
npm run deploy
npm test
```

`npm run deploy` ends with the address the program was deployed to:

```text
Compiled src/main.rootscript -> build/main.root
build/main.so 688 bytes

Deployed build/main.so (688 bytes) to http://127.0.0.1:8899
Program: FCQHQvVciKKdnDEKc9K85TkPfN5KdrZ9nFGjkmXfmYiq
```

`npm test` prints the signature of the transaction that called it, and what was logged:

```text
Program:   FCQHQvVciKKdnDEKc9K85TkPfN5KdrZ9nFGjkmXfmYiq
Signature: GUY1usS3atafHdEs2ZFC7YW2oKTCX1mkfbAZ7wbk5AV2Aw8SDSXguwdbbXjtAs6ZJmAFomTjXcM2894mmMcW7JT
Program FCQHQvVciKKdnDEKc9K85TkPfN5KdrZ9nFGjkmXfmYiq invoke [1]
Program MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr invoke [2]
Program log: Memo (len 12): "Hello, World"
Program MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr consumed 5935 of 198998 compute units
Program MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr success
Program FCQHQvVciKKdnDEKc9K85TkPfN5KdrZ9nFGjkmXfmYiq consumed 6940 of 200000 compute units
Program FCQHQvVciKKdnDEKc9K85TkPfN5KdrZ9nFGjkmXfmYiq success
✔ the program logs "Hello, World" (771.3385ms)
```

Your address and signature will differ. With the Solana CLI installed, `solana confirm -v <signature> --url http://127.0.0.1:8899` shows the whole transaction.

## Commands

| Command | Does |
|---|---|
| `npm run surfpool` | Starts the Surfnet on `http://127.0.0.1:8899`, with sBPFv3 enabled. |
| `npm run deploy` | Builds, then deploys `build/main.so` to the Surfnet. |
| `npm test` | Calls the deployed program and prints the signature. |
| `npm run build` | Steps 1 and 2 only: `npm run transpile`, then `npm run compile`. |
| `npm run typecheck` | Type checks the TypeScript in `scripts/` and `tests/`. |

Arguments after `--` go to `surfpool start`, for example `npm run surfpool -- --no-tui`.

To use another address, start Surfpool on it and set `RPC_URL` for the other commands:

```sh
npm run surfpool -- --port 9000 --ws-port 9001
RPC_URL=http://127.0.0.1:9000 npm run deploy
RPC_URL=http://127.0.0.1:9000 npm test
```

## Layout

```text
├── src/main.rootscript    the program
├── idls/memo.json         IDL of the Memo program, read by `rootscript compile`
├── scripts/
│   ├── deploy.ts          step 3
│   └── surfnet.ts         RPC address, program address and instruction, shared with the test
├── tests/hello.test.ts    calls the program and prints the signature
├── requirements.txt       pins RootBit
├── build/                 generated: main.root and main.so
├── keys/                  generated: hello-keypair.json, the program's address
└── .venv/                 Python virtual environment holding RootBit
```

`build/`, `keys/`, `.venv/`, `node_modules/` and Surfpool's `.surfpool/` logs are in `.gitignore`.

## Good to know

**Surfpool has to be started with sBPFv3 enabled.** RootBit emits sBPFv3 bytecode, which Surfpool 1.4.0 only runs with `--feature 5cC3foj77CWun58pC51ebHFUWavHWKarWyR5UUik7dnC`. `npm run surfpool` passes it. Without it Surfpool still accepts the program, then runs a placeholder that does nothing in its place: transactions succeed and nothing is logged. `npm run deploy` checks for this with a dry run and fails if the program never reaches the Memo program.

**The deploy uses a Surfpool cheatcode.** `solana program deploy` (3.1.5) rejects RootBit's ELF before it sends anything, with or without `--skip-feature-verify`, so `scripts/deploy.ts` writes the program with the `surfnet_writeProgram` RPC method instead. That works on a Surfnet only.

**The program keeps its address.** The first deploy creates `keys/hello-keypair.json` and later deploys reuse it. Delete the file to deploy to a new address.

**A Surfnet keeps its state in memory.** After restarting Surfpool, run `npm run deploy` again.

**The Surfnet forks mainnet.** It fetches accounts from mainnet the first time they are used, which needs a network connection. The Memo program is also built into Surfpool, so this project works with `npm run surfpool -- --offline` too.

**Calling the program.** It takes no instruction data and exactly one account, the Memo program: on Solana a program can only call a program that was passed to it. `helloInstruction` in [`scripts/surfnet.ts`](scripts/surfnet.ts) builds that instruction.

## Changing the program

Edit `src/main.rootscript`, then run `npm run deploy` and `npm test`. The test and the deploy's dry run are written for this program: the test expects the exact text `Hello, World`, and both expect a call to the Memo program. Update them along with it.

To call another program, put its IDL in `idls/` and `import` it. The guides under [Learn more](#learn-more) cover the rest.

## Learn more

* [RootScript](https://github.com/glowiedev/RootScript): the language this program is written in. Its README shows what RootScript adds to RootBit, and its [language guide](https://github.com/glowiedev/RootScript/blob/master/LANGUAGE.md) covers imports, program calls, accounts and arguments.
* [RootBit language guide](https://github.com/SrMessiSOL/rootbit/blob/main/LANGUAGE.md): the language RootScript compiles to, for everything else a program can do.
