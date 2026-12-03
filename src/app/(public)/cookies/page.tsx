import type { Metadata } from "next";

import { LegalPage } from "@/features/legal/components/legal-page";

export const metadata: Metadata = {
  title: "Política de Cookies — Ver-o-Preço",
  description: "Como o Ver-o-Preço utiliza cookies e tecnologias semelhantes.",
};

const content = (
  <>
    <h2 id="o-que-sao">1. O que são cookies</h2>
    <p>
      Pequenos arquivos de texto armazenados no seu navegador quando você visita
      o Ver-o-Preço, usados para lembrar preferências, manter a sessão e
      entender como o site é usado.
    </p>

    <h2 id="cookies-usados">2. Cookies que usamos</h2>
    <ul>
      <li>
        <strong>Essenciais:</strong> autenticação, sessão e funcionamento básico
        do marketplace. Sem eles, algumas partes do site não funcionam.
      </li>
      <li>
        <strong>Preferências:</strong> lembrar sua cidade/região, tema e filtros
        de busca para facilitar a próxima visita. Isso pode ser feito com
        armazenamento local, em vez de cookies.
      </li>
      <li>
        <strong>Analytics:</strong> não usamos cookies próprios para
        rastreamento comportamental ou criação de perfis de navegação neste
        documento.
      </li>
      <li>
        <strong>Marketing:</strong> não usamos cookies de rastreamento
        publicitário de terceiros.
      </li>
    </ul>

    <h2 id="controle">3. Como controlar</h2>
    <p>
      Você pode aceitar, rejeitar ou excluir cookies pelas configurações do seu
      navegador. Desativar cookies essenciais pode impedir login e uso de partes
      da plataforma.
    </p>

    <h2 id="terceiros">4. Terceiros</h2>
    <p>
      O Ver-o-Preço utiliza Supabase para autenticação, banco de dados e
      armazenamento de imagens. Esses serviços podem definir cookies
      estritamente operacionais, sem uso para rastreamento publicitário pelo
      Ver-o-Preço.
    </p>

    <h2 id="alteracoes-cookies">5. Alterações</h2>
    <p>Podemos atualizar esta política. Consulte-a periodicamente.</p>
  </>
);

export default function CookiesPage() {
  return (
    <LegalPage
      title="Política de Cookies"
      description="Quais cookies o Ver-o-Preço utiliza, para que servem e como você pode controlá-los."
      content={content}
      updatedAt="3 de dezembro de 2026"
    />
  );
}
