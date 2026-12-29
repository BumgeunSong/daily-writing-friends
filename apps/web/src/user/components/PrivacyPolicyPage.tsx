import { ReadingColumn } from '@/shared/ui/reading-column';
import {
  INTRO,
  SECTIONS,
  type Block,
  type Section,
} from '@/user/components/privacyPolicyContent';

function BlockView({ block }: { block: Block }) {
  if (block.kind === 'p') {
    return <p className="text-pretty text-base leading-relaxed text-foreground">{block.text}</p>;
  }
  if (block.kind === 'ul') {
    return (
      <ul className="list-disc space-y-1 pl-5 text-base leading-relaxed text-foreground">
        {block.items.map((item) => (
          <li key={item} className="text-pretty">{item}</li>
        ))}
      </ul>
    );
  }
  return (
    <div className="space-y-2">
      {block.title && <h3 className="text-base font-semibold text-foreground">{block.title}</h3>}
      <dl className="overflow-hidden rounded-lg border border-border/50 bg-card">
        {block.rows.map(([label, value]) => (
          <div
            key={label}
            className="flex flex-col gap-1 border-b border-border/30 px-4 py-3 last:border-b-0 sm:flex-row sm:items-baseline sm:gap-4"
          >
            <dt className="shrink-0 text-sm font-medium text-muted-foreground sm:w-32">{label}</dt>
            <dd className="text-pretty text-base text-foreground">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function SectionView({ section }: { section: Section }) {
  return (
    <section id={section.id} className="scroll-mt-4 space-y-3">
      <h2 className="text-lg font-semibold text-foreground">{section.title}</h2>
      {section.blocks.map((block, index) => (
        <BlockView key={index} block={block} />
      ))}
    </section>
  );
}

/** 개인정보 처리방침 공개 페이지. 내용은 privacyPolicyContent에 있다. */
export default function PrivacyPolicyPage() {
  return (
    <ReadingColumn className="min-h-screen space-y-8 py-8">
      <header className="space-y-3">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">개인정보 처리방침</h1>
        <p className="text-pretty text-base leading-relaxed text-foreground">{INTRO}</p>
      </header>
      {SECTIONS.map((section) => (
        <SectionView key={section.id} section={section} />
      ))}
    </ReadingColumn>
  );
}
