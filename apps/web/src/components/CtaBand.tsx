import { ArrowRightIcon } from './icons';

export function CtaBand() {
  return (
    <section className="px-6 pb-24">
      <div className="relative mx-auto max-w-6xl overflow-hidden rounded-3xl bg-gradient-to-br from-[#2383e2] via-[#6a5bd6] to-[#c14c8a] px-8 py-16 text-center text-white shadow-window">
        <div aria-hidden="true" className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-white/15 blur-2xl" />
        <div aria-hidden="true" className="absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-[#d9730d]/40 blur-3xl" />
        <h2 className="relative text-3xl font-bold tracking-tight md:text-5xl">Turn your next document into a decision.</h2>
        <p className="relative mx-auto mt-4 max-w-xl text-lg text-white/80">
          Upload, extract, understand, audit, and automate. Use the workspace, or do every step with one API call.
        </p>
        <div className="relative mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a
            href="/workspace"
            className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-[15px] font-semibold text-ink-strong transition hover:bg-white/90"
          >
            Upload a document
            <ArrowRightIcon className="h-4 w-4" />
          </a>
          <a
            href="/developer"
            className="inline-flex items-center rounded-lg border border-white/40 px-5 py-2.5 text-[15px] font-medium text-white transition hover:bg-white/10"
          >
            Get an API key
          </a>
        </div>
      </div>
    </section>
  );
}
