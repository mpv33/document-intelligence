const DOC_TYPES = [
  'Invoices',
  'Contracts',
  'Resumes',
  'Receipts',
  'Bank statements',
  'Purchase orders',
  'NDAs',
  'Offer letters',
  'ID documents',
  'Proof of address',
  'Scanned forms',
  'Board minutes',
];

export function StatsBand() {
  return (
    <section aria-label="Supported document types" className="border-y border-surface-line bg-surface-soft">
      <div className="relative overflow-hidden py-4 [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]">
        <div className="animate-marquee flex w-max gap-3">
          {[...DOC_TYPES, ...DOC_TYPES].map((doc, i) => (
            <span
              key={`${doc}-${i}`}
              aria-hidden={i >= DOC_TYPES.length}
              className="inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-surface-line bg-white px-3.5 py-1.5 text-[13px] font-medium text-ink"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-ink-ghost" />
              {doc}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
