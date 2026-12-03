import Link from "next/link";
import { FileText } from "lucide-react";

import { Button } from "@/components/ui/button";

type LegalPageProps = {
  title: string;
  description: string;
  content: React.ReactNode;
  updatedAt: string;
};

/**
 * Página de documento legal publicado.
 *
 * Renderiza o título, descrição curta e o corpo do documento jurídico
 * aprovado, com um botão de retorno para a página inicial.
 */
export function LegalPage({
  title,
  description,
  content,
  updatedAt,
}: LegalPageProps) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-start px-4 py-16 sm:py-20">
      <span
        aria-hidden="true"
        className="flex size-12 items-center justify-center rounded-xl bg-primary-muted text-primary"
      >
        <FileText className="size-6" />
      </span>

      <h1 className="mt-6 text-balance text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
        {title}
      </h1>

      <p className="mt-4 text-pretty text-base leading-relaxed text-muted-foreground">
        {description}
      </p>

      <p className="mt-3 text-sm text-muted-foreground">
        Última atualização: {updatedAt}
      </p>

      <section
        className="mt-8 w-full text-sm leading-relaxed text-foreground [&_h2:not(:first-child)]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-foreground [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4"
        aria-label={title}
      >
        {content}
      </section>

      <Button asChild variant="outline" className="mt-10">
        <Link href="/">Voltar para a página inicial</Link>
      </Button>
    </main>
  );
}
