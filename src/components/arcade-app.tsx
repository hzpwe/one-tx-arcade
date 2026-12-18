'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CARTRIDGES, type Cartridge } from '@/lib/cartridges';
import { InspectDrawer } from '@/components/inspect-drawer';
import { Studio } from '@/components/studio';
import {
  b64ToBytes,
  deriveKeypair,
  hexToBytes,
  inspectTransaction,
  mintMemo,
  normalizeTxId,
  rpc,
  type ArcadeKeypair,
  type InspectedTransaction,
} from '@/lib/tx';

const SEED_KEY = 'onetx.mldsa.seed.v1';
const OVERRIDE_KEY = 'onetx.cartridge-overrides.v1';

type ScreenStatus = 'loading' | 'ready' | 'missing' | 'error';
type ActiveId = Cartridge['id'] | 'custom';

interface ChainGame {
  signature: string;
  slot: number;
  inspected: InspectedTransaction;
}

function loadSeed(): Uint8Array {
  const existing = localStorage.getItem(SEED_KEY);
  if (existing && /^[0-9a-f]{64}$/i.test(existing)) return hexToBytes(existing);
  const seed = crypto.getRandomValues(new Uint8Array(32));
  localStorage.setItem(SEED_KEY, [...seed].map((byte) => byte.toString(16).padStart(2, '0')).join(''));
  return seed;
}

function readOverrides(): Partial<Record<Cartridge['id'], string>> {
  try {
    const parsed = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || '{}') as Partial<Record<Cartridge['id'], string>>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function formatKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function shortId(id: string): string {
  if (id.length < 12) return id;
  return `${id.slice(0, 4)}…${id.slice(-4)}`;
}

async function fetchChainGame(signature: string): Promise<ChainGame | null> {
  const result = await rpc<{
    slot: number;
    transaction: [string, string];
  } | null>('/api/rpc', 'getTransaction', [signature, {
    encoding: 'base64',
    commitment: 'confirmed',
    maxSupportedTransactionVersion: 2,
  }]);
  if (!result) return null;
  return {
    signature,
    slot: result.slot,
    inspected: inspectTransaction(b64ToBytes(result.transaction[0])),
  };
}

export function ArcadeApp() {
  const [booted, setBooted] = useState(false);
  const [online, setOnline] = useState(false);
  const [slot, setSlot] = useState<number | null>(null);
  const [active, setActive] = useState<ActiveId>('invaders');
  const [customSig, setCustomSig] = useState<string | null>(null);
  const [overrides, setOverrides] = useState<Partial<Record<Cartridge['id'], string>>>({});
  const [loadInput, setLoadInput] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<ScreenStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [game, setGame] = useState<ChainGame | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [frameKey, setFrameKey] = useState(0);
  const [studio, setStudio] = useState(false);
  const [inspect, setInspect] = useState(false);
  const [wallet, setWallet] = useState<ArcadeKeypair | null>(null);
  const [mintNote, setMintNote] = useState<string | null>(null);
  const [copied, setCopied] = useState<'id' | 'link' | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tx = params.get('tx')?.trim();
    const stored = readOverrides();
    setOverrides(stored);
    if (tx) {
      const known = CARTRIDGES.find((cartridge) => cartridge.signature === tx || stored[cartridge.id] === tx);
      if (known) setActive(known.id);
      else {
        setCustomSig(tx);
        setActive('custom');
      }
    }
    try {
      setWallet(deriveKeypair(loadSeed()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Key derivation failed');
    }
    setBooted(true);
  }, []);

  useEffect(() => {
    let stop = false;
    async function tick() {
      try {
        const next = await rpc<number>('/api/rpc', 'getSlot', [{ commitment: 'processed' }]);
        if (!stop) {
          setSlot(next);
          setOnline(true);
        }
      } catch {
        if (!stop) setOnline(false);
      }
    }
    void tick();
    const id = window.setInterval(() => void tick(), 4000);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setStudio(false);
        setInspect(false);
      }
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) {
        event.preventDefault();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const signature = useMemo(() => {
    if (active === 'custom') return customSig;
    return overrides[active] || CARTRIDGES.find((cartridge) => cartridge.id === active)?.signature || null;
  }, [active, customSig, overrides]);

  useEffect(() => {
    if (!booted || !signature) return;
    const url = new URL(window.location.href);
    url.searchParams.set('tx', signature);
    window.history.replaceState(null, '', url);
  }, [booted, signature]);

  useEffect(() => {
    if (!booted || !signature) return;
    let cancel = false;
    setStatus('loading');
    setError(null);
    fetchChainGame(signature)
      .then((loaded) => {
        if (cancel) return;
        if (!loaded) {
          setGame(null);
          setStatus('missing');
          return;
        }
        if (!loaded.inspected.html) {
          setGame(loaded);
          setStatus('error');
          setError('This transaction has no Memo v1 payload.');
          return;
        }
        setGame(loaded);
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (cancel) return;
        setGame(null);
        setStatus('error');
        setError(err instanceof Error ? err.message : 'Ledger read failed');
      });
    return () => {
      cancel = true;
    };
  }, [booted, signature, reloadKey]);

  const activeCartridge = CARTRIDGES.find((cartridge) => cartridge.id === active) ?? null;

  const openCartridge = (id: Cartridge['id']) => {
    setActive(id);
    setStudio(false);
    setInspect(false);
  };

  const openStudio = () => {
    setStudio(true);
    setInspect(false);
  };

  const submitLoad = (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const next = normalizeTxId(loadInput);
      const known = CARTRIDGES.find((cartridge) => cartridge.signature === next || overrides[cartridge.id] === next);
      if (known) setActive(known.id);
      else {
        setCustomSig(next);
        setActive('custom');
      }
      setLoadError(null);
      setStudio(false);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unrecognized transaction id');
    }
  };

  const copy = async (kind: 'id' | 'link') => {
    if (!signature) return;
    const value = kind === 'id' ? signature : `${window.location.origin}/?tx=${signature}`;
    await navigator.clipboard.writeText(value);
    setCopied(kind);
    window.setTimeout(() => setCopied(null), 1400);
  };

  const fullscreen = () => {
    const node = document.querySelector('.monitor');
    if (!node) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void node.requestFullscreen();
  };

  const remint = useCallback(async () => {
    if (!wallet || !activeCartridge) return;
    setMintNote('Re-minting cartridge…');
    setStatus('loading');
    try {
      const minted = await mintMemo({
        endpoint: '/api/rpc',
        keypair: wallet,
        memo: activeCartridge.html,
        onStatus: setMintNote,
      });
      const next = { ...overrides, [activeCartridge.id]: minted.signature };
      setOverrides(next);
      localStorage.setItem(OVERRIDE_KEY, JSON.stringify(next));
      setMintNote(null);
      setReloadKey((value) => value + 1);
    } catch (err) {
      setStatus('missing');
      setMintNote(err instanceof Error ? err.message : 'Re-mint failed');
    }
  }, [activeCartridge, overrides, wallet]);

  const onMinted = (nextSignature: string) => {
    setCustomSig(nextSignature);
    setActive('custom');
    setStudio(false);
    setMintNote(null);
  };

  const replaceWallet = (next: ArcadeKeypair) => {
    localStorage.setItem(SEED_KEY, [...next.seed].map((byte) => byte.toString(16).padStart(2, '0')).join(''));
    setWallet(next);
  };

  const payload = status === 'ready' && game ? game.inspected.bytes : null;
  const verified = status === 'ready' && !!game?.inspected.verified;

  return (
    <div className="mx-auto min-h-screen max-w-[1120px] px-4 pb-16 pt-4 md:px-8 md:pt-6">
      <header className="border-b border-[#D5D0C6] pb-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h1 className="text-[22px] font-semibold tracking-tight">ONE-TX</h1>
              <p className="font-mono text-[11px] tracking-[0.08em] text-[#6E6A63]">
                4 KB SINGLE-TX ARCADE · SOLANA EDGENET · 8 KB · ML-DSA-44
              </p>
            </div>
            <p className="mt-2 flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-[#6E6A63]">
              <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-[#FF5500] led-live shadow-[0_0_0_3px_rgba(255,85,0,0.15)]' : 'bg-[#6E6A63]'}`} />
              {online ? `EDGENET LIVE · SLOT #${slot ?? '—'}` : 'EDGENET OFFLINE'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <nav className="flex items-center gap-5 text-[14px]">
              <button type="button" className={!studio && !inspect ? 'underline underline-offset-8' : ''} onClick={() => { setStudio(false); setInspect(false); }}>Arcade</button>
              <button type="button" className={studio ? 'underline underline-offset-8' : ''} onClick={openStudio}>Publish</button>
              <button type="button" className={inspect ? 'underline underline-offset-8' : ''} onClick={() => { setInspect(true); setStudio(false); }}>Inspect</button>
              <a
                href="https://github.com/hzpwe/one-tx-arcade"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub"
                title="GitHub"
                className="inline-flex items-center text-[#141414] hover:text-[#FF5500]"
              >
                <svg viewBox="0 0 16 16" width="17" height="17" fill="currentColor" aria-hidden="true">
                  <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 2-.27c.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
                </svg>
              </a>
            </nav>
            <button type="button" onClick={openStudio} className="inline-flex items-center gap-2 rounded-[6px] bg-[#FF5500] px-4 py-2 text-[12px] font-semibold tracking-[0.14em] text-white hover:bg-[#e64d00]">
              DEPLOY 4 KB GAME <span aria-hidden>▶</span>
            </button>
          </div>
        </div>
        <form onSubmit={submitLoad} className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor="load-tx" className="font-mono text-[10px] tracking-[0.16em] text-[#6E6A63]">LOAD TX ID</label>
          <input
            id="load-tx"
            value={loadInput}
            onChange={(event) => setLoadInput(event.target.value)}
            placeholder="Edgenet signature or /?tx= link"
            spellCheck={false}
            className="h-9 w-full border border-[#D5D0C6] bg-white px-3 font-mono text-[12px] outline-none placeholder:text-[#6E6A63] focus:border-[#141414] sm:max-w-md"
          />
          <button type="submit" className="h-9 border border-[#141414] px-3 font-mono text-[10px] tracking-[0.16em] hover:bg-[#141414] hover:text-[#F2F0EB]">OPEN</button>
          {loadError && <p className="font-mono text-[11px] text-[#B42318]">{loadError}</p>}
        </form>
      </header>

      <section className="mt-6 rounded-[32px] border border-[#D5D0C6] bg-[#E7E4DC] p-3 md:p-4">
        <div className="monitor rounded-[22px] bg-[#0A0A0A] p-3 md:p-4">
          <div className="viewport relative aspect-[16/10] overflow-hidden bg-[#0A0A0A]">
            {status === 'ready' && game?.inspected.html && (
              <iframe
                key={`${game.signature}-${frameKey}`}
                title={activeCartridge ? `${activeCartridge.name} from Edgenet` : 'Game from Edgenet'}
                sandbox="allow-scripts"
                srcDoc={game.inspected.html}
                className="absolute inset-0 h-full w-full border-0"
              />
            )}
            {status === 'loading' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0A0A0A]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#FF5500] led-live" />
                <p className="font-mono text-[11px] tracking-[0.18em] text-[#F2F0EB]">{mintNote || 'READING LEDGER'}</p>
              </div>
            )}
            {status === 'missing' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#0A0A0A] px-6 text-center">
                <p className="font-mono text-[11px] tracking-[0.16em] text-[#FF5500]">NOT ON THIS LEDGER</p>
                <p className="max-w-md text-sm leading-6 text-[#F2F0EB]">
                  Edgenet keeps transactions for about 7 days. This cartridge is not in the current ledger, so the screen stays empty instead of playing a local copy.
                </p>
                {mintNote && <p className="font-mono text-[11px] text-[#F2F0EB]">{mintNote}</p>}
                {activeCartridge && (
                  <button type="button" onClick={() => void remint()} disabled={!wallet} className="bg-[#FF5500] px-4 py-2 text-[12px] font-semibold tracking-[0.12em] text-white disabled:opacity-50">
                    Re-mint Cartridge On-Chain
                  </button>
                )}
              </div>
            )}
            {status === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0A0A0A] px-6 text-center">
                <p className="font-mono text-[11px] tracking-[0.16em] text-[#FF5500]">LEDGER READ FAILED</p>
                <p className="max-w-md text-sm text-[#F2F0EB]">{error}</p>
                <button type="button" onClick={() => setReloadKey((value) => value + 1)} className="border border-[#F2F0EB] px-3 py-2 font-mono text-[10px] tracking-[0.14em] text-[#F2F0EB]">RETRY</button>
              </div>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1">
          <div className="flex flex-wrap gap-2">
            <HwButton onClick={() => setFrameKey((value) => value + 1)}>RESTART</HwButton>
            <HwButton onClick={fullscreen}>FULLSCREEN</HwButton>
            <HwButton onClick={() => setInspect(true)}>INSPECT BYTES</HwButton>
          </div>
          <p className="font-mono text-[11px] tracking-[0.08em] text-[#6E6A63]">← → / WASD · SPACE</p>
        </div>
      </section>

      <section className="mt-5 flex flex-col gap-3 border-y border-[#D5D0C6] py-4 md:flex-row md:items-center md:justify-between">
        <p className="font-mono text-[11px] leading-5 tracking-[0.04em] text-[#6E6A63]">
          <span className="text-[#141414]">100% On-Chain</span>
          <Sep />
          <span className="text-[#141414]">Zero Servers</span>
          <Sep />
          <span>{payload === null ? '— / 4,340 B Payload' : `${payload.toLocaleString('en-US')} / 4,340 B Payload`}</span>
          <Sep />
          <span>8 KB TxV2</span>
          <Sep />
          <span className={verified ? 'text-[#FF5500]' : 'text-[#141414]'}>
            {verified ? 'ML-DSA-44 Verified' : status === 'loading' ? 'ML-DSA-44 Checking' : 'ML-DSA-44 Unverified'}
          </span>
        </p>
        <div className="flex flex-wrap gap-4">
          <button type="button" onClick={() => void copy('id')} disabled={!signature} className="inline-flex items-center gap-1.5 font-mono text-[11px] tracking-wide text-[#FF5500] disabled:opacity-40">
            {copied === 'id' ? 'Copied' : 'Copy Tx ID'} <CopyIcon />
          </button>
          <button type="button" onClick={() => void copy('link')} disabled={!signature} className="inline-flex items-center gap-1.5 font-mono text-[11px] tracking-wide text-[#FF5500] disabled:opacity-40">
            {copied === 'link' ? 'Copied' : 'Copy Share Link'} <CopyIcon />
          </button>
        </div>
      </section>

      <section className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {CARTRIDGES.map((cartridge) => {
          const on = active === cartridge.id && !studio;
          return (
            <button
              key={cartridge.id}
              type="button"
              onClick={() => openCartridge(cartridge.id)}
              className={`relative flex min-h-[112px] flex-col justify-between bg-[#F7F6F2] px-4 py-3 text-left ${on ? 'border border-[#FF5500]' : 'border border-[#D5D0C6] hover:border-[#141414]'}`}
            >
              {on && <span className="absolute left-0 top-0 h-3 w-[3px] bg-[#FF5500]" />}
              <span>
                <span className="block font-mono text-[11px] text-[#6E6A63]">{cartridge.index}</span>
                <span className="mt-1 block text-[18px] font-semibold tracking-[0.08em]">{cartridge.name}</span>
              </span>
              <span className="mt-3 flex items-center gap-2 font-mono text-[11px] text-[#6E6A63]">
                {formatKb(cartridge.bytes)}
                {on && <span className="h-1.5 w-1.5 rounded-full bg-[#FF5500]" />}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={openStudio}
          className={`relative flex min-h-[112px] flex-col justify-between bg-[#F7F6F2] px-4 py-3 text-left ${studio || active === 'custom' ? 'border border-[#FF5500]' : 'border border-[#D5D0C6] hover:border-[#141414]'}`}
        >
          {(studio || active === 'custom') && <span className="absolute left-0 top-0 h-3 w-[3px] bg-[#FF5500]" />}
          <span>
            <span className="block font-mono text-[11px] text-[#6E6A63]">+</span>
            <span className="mt-1 block text-[18px] font-semibold tracking-[0.08em]">UPLOAD</span>
          </span>
          <span className="mt-3 flex items-center gap-2 font-mono text-[11px] text-[#6E6A63]">
            4 KB
            {(studio || active === 'custom') && <span className="h-1.5 w-1.5 rounded-full bg-[#FF5500]" />}
          </span>
        </button>
      </section>

      {active === 'custom' && signature && (
        <p className="mt-3 font-mono text-[11px] tracking-wide text-[#6E6A63]">CUSTOM TX {shortId(signature)}</p>
      )}

      <div className="mt-8 flex justify-center">
        <button type="button" onClick={openStudio} className="inline-flex items-center gap-3 rounded-[6px] bg-[#FF5500] px-8 py-3 text-[13px] font-semibold tracking-[0.16em] text-white hover:bg-[#e64d00]">
          DEPLOY 4 KB GAME <span aria-hidden>▶</span>
        </button>
      </div>

      <Studio open={studio} onClose={() => setStudio(false)} wallet={wallet} onWallet={replaceWallet} onMinted={onMinted} />
      <InspectDrawer
        open={inspect}
        onClose={() => setInspect(false)}
        signature={signature}
        slot={game?.slot ?? null}
        inspected={game?.inspected ?? null}
        status={status}
      />
    </div>
  );
}

function Sep() {
  return <span className="px-1.5">·</span>;
}

function HwButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="border border-[#141414] bg-[#E7E4DC] px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] hover:bg-[#141414] hover:text-[#F2F0EB]">
      {children}
    </button>
  );
}

function CopyIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden className="inline-block">
      <rect x="3.5" y="3.5" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M1.5 8.5V1.5H8.5" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}
