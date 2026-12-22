import type { ReactNode } from 'react';

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'center',
  tone = 'bg-notion-blue-bg text-notion-blue-fg',
}: {
  eyebrow: string;
  title: ReactNode;
  description?: string;
  align?: 'center' | 'left';
  tone?: string;
}) {
  const centered = align === 'center';
  return (
    <div className={centered ? 'mx-auto max-w-2xl text-center' : 'max-w-xl'}>
      <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${tone}`}>{eyebrow}</span>
      <h2 className="mt-4 text-3xl font-bold tracking-tight text-ink-strong md:text-[42px] md:leading-[1.1]">{title}</h2>
      {description ? <p className="mt-4 text-lg leading-8 text-ink-muted">{description}</p> : null}
    </div>
  );
}

export function GradientText({ children }: { children: ReactNode }) {
  return (
    <span className="bg-gradient-to-r from-[#2383e2] via-[#9065b0] to-[#d9730d] bg-clip-text text-transparent">
      {children}
    </span>
  );
}
