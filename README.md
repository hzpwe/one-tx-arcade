# ONE-TX

Playable HTML/JS arcade games that live inside a **single 8 KB post-quantum transaction** on Solana Edgenet. No servers, no IPFS, no smart contract. The game is the Memo.

The screen loads `getTransaction` from `https://edgenet.solana.com`, reads the Memo v1 instruction, and plays that HTML in a sandboxed iframe. The ML-DSA-44 signature is verified in the browser against the transaction message, with the typed-signer address as the FIPS 204 context.

## Run

```bash
npm install
npm run dev
```

`/api/rpc` proxies JSON-RPC to Edgenet so the browser does not hit CORS.

## Mint the three cartridges

`scripts/deploy-cartridges.mjs` minifies `cartridges/*.html`, checks the byte caps, airdrops the deployer if needed, and broadcasts each game as one TxV2 memo. Confirmed signatures are written to `src/lib/cartridges.ts`.

```bash
npm run deploy:cartridges
```

The deployer seed is stored in `data/deployer-seed.hex` and is gitignored. Edgenet prunes history after about 7 days. If a cartridge disappears, the arcade shows that plainly and offers **Re-mint Cartridge On-Chain**. It does not fall back to a local copy.

## Prompt → 4 KB game

The Publish studio can ask xAI for a game. Set the server environment:

```bash
XAI_API_KEY=...
XAI_MODEL=grok-4.20-0309-non-reasoning   # optional, this is the default
```

See `.env.example`. Without a key the route returns a clear error and the rest of the arcade still works.

## Transaction shape

TxV2 (`0x82`), config mask `0x0c` (1,400,000 CU and a 256 KiB loaded-accounts limit), fee payer plus Memo v1, and one ML-DSA-44 typed signature. A memo with no accounts leaves **4,340** UTF-8 bytes inside the 8,192-byte packet. The transaction id is `BLAKE3("solana-tx-message-v1" || message)`.

Keys are `xi = SHA-256("solana-ml-dsa-44-key-derive-v1" || seed32)` then ML-DSA-44 keygen. The address is the System Program PDA for `["typed-signer", 0x01, SHA-256(pubkey)]`.
