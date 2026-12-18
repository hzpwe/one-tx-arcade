'use client';

import type { InspectedTransaction } from '@/lib/tx';

export function InspectDrawer({
  open,
  onClose,
  signature,
  slot,
  inspected,
  status,
}: {
  open: boolean;
  onClose: () => void;
  signature: string | null;
  slot: number | null;
  inspected: InspectedTransaction | null;
  status: 'loading' | 'ready' | 'missing' | 'error';
}) {
  if (!open) return null;
  const rows: [string, string][] = [
    ['TX ID', signature || '—'],
    ['SLOT', slot === null ? '—' : String(slot)],
    ['PAYLOAD', inspected ? `${inspected.bytes.toLocaleString('en-US')} / 4,340 B` : '—'],
    ['PACKET', inspected ? `${inspected.packetBytes.toLocaleString('en-US')} B` : '—'],
    ['CU LIMIT', inspected ? inspected.cuLimit.toLocaleString('en-US') : '—'],
    ['ACCOUNTS LIMIT', inspected ? `${inspected.loadedLimit.toLocaleString('en-US')} B` : '—'],
    ['SCHEME', inspected?.scheme === 1 ? 'ML-DSA-44' : inspected ? `0x${inspected.scheme.toString(16)}` : '—'],
    ['BUMP', inspected ? String(inspected.bump) : '—'],
    ['FEE PAYER', inspected?.address || '—'],
    ['VERIFY', status === 'missing' ? 'NOT ON LEDGER' : inspected ? (inspected.verified ? 'PASS' : 'FAIL') : status.toUpperCase()],
  ];
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-[#141414]/30" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-xl flex-col border-l border-[#141414] bg-[#F2F0EB]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#D5D0C6] px-5 py-4">
          <div>
            <p className="font-mono text-[10px] tracking-[0.16em] text-[#6E6A63]">CHAIN DRAWER</p>
            <h2 className="text-lg font-semibold tracking-[0.08em]">INSPECT BYTES</h2>
          </div>
          <button type="button" onClick={onClose} className="border border-[#141414] px-3 py-1.5 font-mono text-[10px] tracking-[0.16em] hover:bg-[#141414] hover:text-[#F2F0EB]">CLOSE</button>
        </div>
        <div className="scroll flex-1 overflow-auto px-5 py-4">
          <dl className="border border-[#D5D0C6]">
            {rows.map(([label, value]) => (
              <div key={label} className="grid grid-cols-[140px_1fr] gap-3 border-b border-[#D5D0C6] px-3 py-2 last:border-b-0">
                <dt className="font-mono text-[10px] tracking-[0.14em] text-[#6E6A63]">{label}</dt>
                <dd className={`break-all font-mono text-[12px] ${label === 'VERIFY' && value === 'PASS' ? 'text-[#FF5500]' : ''}`}>{value}</dd>
              </div>
            ))}
          </dl>
          {inspected && (
            <p className="mt-3 font-mono text-[11px] leading-5 text-[#6E6A63]">{inspected.detail}</p>
          )}
          <div className="mt-4 border border-[#141414] bg-[#0A0A0A]">
            <div className="flex items-center justify-between border-b border-[#141414] px-3 py-2">
              <p className="font-mono text-[10px] tracking-[0.16em] text-[#F2F0EB]">MEMO V1 SOURCE</p>
              <p className="font-mono text-[10px] text-[#6E6A63]">{inspected ? `${inspected.bytes} B` : '—'}</p>
            </div>
            <pre className="max-h-[46vh] overflow-auto whitespace-pre-wrap break-all p-3 font-mono text-[11px] leading-5 text-[#F2F0EB]">
              {inspected?.html || (status === 'missing' ? 'No on-chain payload. Re-mint the cartridge to write a new transaction.' : 'Waiting for the ledger.')}
            </pre>
          </div>
        </div>
      </aside>
    </div>
  );
}
