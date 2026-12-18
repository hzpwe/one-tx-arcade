'use client';

import { useEffect, useMemo, useState } from 'react';
import { STARTER_GAME } from '@/lib/starter';
import {
  bytesToHex,
  deriveKeypair,
  hexToBytes,
  MAX_MEMO_BYTES,
  memoByteLength,
  mintMemo,
  rpc,
  type ArcadeKeypair,
} from '@/lib/tx';
import bs58 from 'bs58';

const IDEAS = [
  { label: 'Flappy', prompt: 'cyberpunk flappy bird with lasers, one button, tap or space' },
  { label: 'Breakout', prompt: 'breakout with orange bricks, a white ball, and a bottom paddle' },
  { label: 'Bullet Hell', prompt: 'one-screen bullet hell, dodge orange fire with WASD, auto-shoot' },
  { label: 'Dungeon Runner', prompt: 'one-button dungeon runner, jump pits and spikes, grab coins' },
];

export function Studio({
  open,
  onClose,
  wallet,
  onWallet,
  onMinted,
}: {
  open: boolean;
  onClose: () => void;
  wallet: ArcadeKeypair | null;
  onWallet: (wallet: ArcadeKeypair) => void;
  onMinted: (signature: string) => void;
}) {
  const [code, setCode] = useState(STARTER_GAME);
  const [preview, setPreview] = useState(STARTER_GAME);
  const [prompt, setPrompt] = useState('');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [minting, setMinting] = useState(false);
  const [log, setLog] = useState<string[]>([]);
  const [mintError, setMintError] = useState<string | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [seedDraft, setSeedDraft] = useState('');
  const [showKey, setShowKey] = useState(false);

  const bytes = useMemo(() => memoByteLength(code), [code]);
  const over = bytes > MAX_MEMO_BYTES;

  useEffect(() => {
    const timer = window.setTimeout(() => setPreview(code), 220);
    return () => window.clearTimeout(timer);
  }, [code]);

  useEffect(() => {
    if (!open || !wallet) return;
    let cancel = false;
    rpc<{ value: number } | number>('/api/rpc', 'getBalance', [bs58.encode(wallet.address), { commitment: 'confirmed' }])
      .then((result) => {
        if (!cancel) setBalance(typeof result === 'number' ? result : result.value);
      })
      .catch(() => {
        if (!cancel) setBalance(null);
      });
    return () => {
      cancel = true;
    };
  }, [open, wallet]);

  if (!open) return null;

  async function generate() {
    const idea = prompt.trim();
    if (!idea || generating) return;
    setGenerating(true);
    setGenError(null);
    try {
      const response = await fetch('/api/generate-game', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: idea }),
      });
      const payload = (await response.json()) as { html?: string; error?: string };
      if (!response.ok || !payload.html) throw new Error(payload.error || 'Generation failed');
      setCode(payload.html);
      setPreview(payload.html);
    } catch (error) {
      setGenError(error instanceof Error ? error.message : 'Generation failed');
    } finally {
      setGenerating(false);
    }
  }

  async function mint() {
    if (!wallet || over || minting || bytes === 0) return;
    setMinting(true);
    setMintError(null);
    setLog([]);
    try {
      const minted = await mintMemo({
        endpoint: '/api/rpc',
        keypair: wallet,
        memo: code,
        onStatus: (status) => setLog((lines) => [...lines, status]),
      });
      onMinted(minted.signature);
    } catch (error) {
      setMintError(error instanceof Error ? error.message : 'Mint failed');
    } finally {
      setMinting(false);
    }
  }

  function importSeed() {
    try {
      const seed = hexToBytes(seedDraft.trim());
      if (seed.length !== 32) throw new Error('Seed must be 32 bytes / 64 hex chars');
      onWallet(deriveKeypair(seed));
      setSeedDraft('');
      setShowKey(false);
    } catch (error) {
      setMintError(error instanceof Error ? error.message : 'Could not import seed');
    }
  }

  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-auto bg-[#141414]/35 p-3 md:p-6">
      <div className="flex w-full max-w-6xl flex-col border border-[#141414] bg-[#F2F0EB]">
        <div className="flex items-start justify-between gap-4 border-b border-[#D5D0C6] px-4 py-4 md:px-6">
          <div>
            <p className="font-mono text-[10px] tracking-[0.16em] text-[#6E6A63]">STUDIO</p>
            <h2 className="text-xl font-semibold tracking-tight">Deploy Your 4 KB Game</h2>
            <p className="mt-1 max-w-xl text-sm text-[#6E6A63]">One Memo v1 payload. One ML-DSA-44 TxV2. No program deploy.</p>
          </div>
          <button type="button" onClick={onClose} className="border border-[#141414] px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] hover:bg-[#141414] hover:text-[#F2F0EB]">CLOSE</button>
        </div>

        <div className="border-b border-[#D5D0C6] px-4 py-4 md:px-6">
          <div className="flex flex-col gap-2 md:flex-row">
            <label className="sr-only" htmlFor="game-prompt">Describe your 4 KB game</label>
            <input
              id="game-prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void generate();
                }
              }}
              placeholder="Describe your 4 KB game..."
              className="h-11 w-full border border-[#D5D0C6] bg-white px-3 text-sm outline-none placeholder:text-[#6E6A63] focus:border-[#141414]"
            />
            <button
              type="button"
              onClick={() => void generate()}
              disabled={generating || !prompt.trim()}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 bg-[#FF5500] px-4 text-[12px] font-semibold tracking-[0.14em] text-white disabled:cursor-not-allowed"
            >
              {generating && <span className="h-1.5 w-1.5 rounded-full bg-white led-live" />}
              {generating ? 'GENERATING' : 'GENERATE 4 KB'}
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {IDEAS.map((idea) => (
              <button
                key={idea.label}
                type="button"
                onClick={() => setPrompt(idea.prompt)}
                className="border border-[#D5D0C6] bg-white px-3 py-1.5 font-mono text-[10px] tracking-[0.12em] text-[#141414] hover:border-[#141414]"
              >
                {idea.label}
              </button>
            ))}
          </div>
          {genError && <p className="mt-3 font-mono text-[12px] leading-5 text-[#B42318]">{genError}</p>}
        </div>

        <div className="grid gap-4 px-4 py-4 md:grid-cols-2 md:px-6">
          <div className="flex min-h-[320px] flex-col border border-[#141414] bg-[#0A0A0A]">
            <div className="flex items-center justify-between border-b border-[#141414] px-3 py-2">
              <p className="font-mono text-[10px] tracking-[0.16em] text-[#F2F0EB]">HTML / JS</p>
              <p className={`font-mono text-[11px] ${over ? 'text-[#B42318]' : 'text-[#FF5500]'}`}>
                {bytes.toLocaleString('en-US')} / 4,340 B
              </p>
            </div>
            <textarea
              value={code}
              onChange={(event) => setCode(event.target.value)}
              spellCheck={false}
              aria-label="Game source"
              className="min-h-[280px] flex-1 resize-none bg-[#0A0A0A] p-3 font-mono text-[12px] leading-5 text-[#F2F0EB] outline-none"
            />
          </div>
          <div className="flex flex-col border border-[#141414] bg-[#0A0A0A]">
            <div className="flex items-center justify-between border-b border-[#141414] px-3 py-2">
              <p className="font-mono text-[10px] tracking-[0.16em] text-[#F2F0EB]">LIVE PREVIEW</p>
              <p className="font-mono text-[10px] text-[#6E6A63]">NOT ON-CHAIN YET</p>
            </div>
            <div className="relative aspect-[16/10] w-full">
              <iframe title="Studio preview" sandbox="allow-scripts" srcDoc={preview} className="absolute inset-0 h-full w-full border-0" />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-4 border-t border-[#D5D0C6] px-4 py-4 md:flex-row md:items-end md:justify-between md:px-6">
          <div className="font-mono text-[11px] leading-5 text-[#6E6A63]">
            <p>{wallet ? `KEY ${bs58.encode(wallet.address).slice(0, 6)}…${bs58.encode(wallet.address).slice(-4)} · BUMP ${wallet.bump}` : 'DERIVING ML-DSA-44 KEY…'}</p>
            <p>{balance === null ? 'BALANCE —' : `BALANCE ${(balance / 1_000_000_000).toFixed(4)} SOL`}</p>
            <button type="button" onClick={() => setShowKey((value) => !value)} className="mt-1 tracking-[0.08em] text-[#141414] underline underline-offset-4">
              {showKey ? 'HIDE SEED' : 'EXPORT / IMPORT SEED'}
            </button>
            {showKey && wallet && (
              <div className="mt-2 max-w-lg">
                <p className="break-all text-[#141414]">{bytesToHex(wallet.seed)}</p>
                <div className="mt-2 flex gap-2">
                  <input
                    value={seedDraft}
                    onChange={(event) => setSeedDraft(event.target.value)}
                    placeholder="Import 64 hex chars"
                    className="h-8 w-full border border-[#D5D0C6] bg-white px-2 text-[11px] outline-none"
                  />
                  <button type="button" onClick={importSeed} className="border border-[#141414] px-2">IMPORT</button>
                </div>
              </div>
            )}
            {log.length > 0 && (
              <ol className="mt-2 text-[#141414]">
                {log.map((line) => <li key={line}>{line}</li>)}
              </ol>
            )}
            {mintError && <p className="mt-2 text-[#B42318]">{mintError}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setCode(STARTER_GAME); setPreview(STARTER_GAME); }} className="h-11 border border-[#141414] px-4 font-mono text-[10px] tracking-[0.14em]">
              STARTER
            </button>
            <button
              type="button"
              onClick={() => void mint()}
              disabled={!wallet || over || minting || bytes === 0}
              className="h-11 bg-[#FF5500] px-5 text-[12px] font-semibold tracking-[0.14em] text-white disabled:opacity-50"
            >
              {minting ? 'MINTING…' : 'MINT & DEPLOY IN 1 TX'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
