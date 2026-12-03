import type { Metadata } from "next";

import { LegalPage } from "@/features/legal/components/legal-page";

export const metadata: Metadata = {
  title: "Termos de Uso — Ver-o-Preço",
  description:
    "Regras de uso do Ver-o-Preço Marketplace para compradores e vendedores.",
};

const content = (
  <>
    <h2 id="aceitacao">1. Aceitação</h2>
    <p>
      Ao acessar ou usar o Ver-o-Preço, você concorda com estes Termos e com a
      <a href="/privacy">Política de Privacidade</a>. Se não concordar, não use
      a plataforma.
    </p>

    <h2 id="cadastro">2. Cadastro</h2>
    <p>
      É necessário criar uma conta para publicar anúncios, favoritar produtos,
      iniciar conversas e gerenciar seu perfil. Você é responsável pela
      confidencialidade de sua senha e pelas atividades em sua conta.
    </p>

    <h2 id="anuncios">3. Anúncios</h2>
    <p>
      Você pode publicar anúncios de itens usados que esteja autorizado a
      vender. Descreva o item com precisão (condição, preço em BRL,
      localização). O preço é definido inteiramente por você; o Ver-o-Preço{" "}
      <strong>não cobra comissão sobre a venda</strong> (&quot;taxa zero&quot; é
      uma promessa duradoura da plataforma).
    </p>

    <h2 id="proibicoes">4. O que não é permitido</h2>
    <p>
      Produtos ilegais, armas, munições, substâncias controladas, produtos
      falsificados, itens que violem direitos de terceiros, serviços ou qualquer
      coisa fora do escopo de comércio de bens usados próximo. O Ver-o-Preço
      pode recusar ou remover anúncios que violem estes Termos.
    </p>

    <h2 id="negociacao">5. Negociação e contato</h2>
    <p>
      A negociação ocorre dentro do chat da plataforma. Seu e-mail e telefone
      não são expostos no anúncio. Combine encontros presenciais em locais
      públicos e seguros; a entrega, pagamento e conclusão da venda ficam a
      cargo de comprador e vendedor, diretamente entre eles.
    </p>

    <h2 id="escopo">6. Escopo do MVP</h2>
    <p>
      Não há envio, pagamento ou escrow dentro da plataforma no MVP. A compra e
      venda se fecham presencialmente entre as partes.
    </p>

    <h2 id="propriedade">7. Propriedade intelectual</h2>
    <p>
      A marca &quot;Ver-o-Preço&quot;, o layout, o design e o código da
      plataforma são de propriedade do operador. Você concede ao Ver-o-Preço uma
      licença limitada para exibir seus anúncios e mensagens dentro da
      plataforma, exclusivamente para operar o serviço.
    </p>

    <h2 id="isencao">8. Isenção de responsabilidade</h2>
    <p>
      O Ver-o-Preço é um intermediário de encontro entre comprador e vendedor,
      não parte na negociação, não verifica a condição dos itens nem garante a
      conclusão da venda. A utilização da plataforma depende da sua própria
      avaliação das informações e riscos da negociação.
    </p>

    <h2 id="rescisao">9. Rescisão</h2>
    <p>
      Podemos suspender ou excluir contas que violem estes Termos, a qualquer
      momento, sem aviso prévio.
    </p>

    <h2 id="alteracoes-termos">10. Alterações dos Termos</h2>
    <p>
      Podemos atualizar estes Termos. Alterações relevantes serão comunicadas na
      plataforma.
    </p>

    <h2 id="foro">11. Lei e foro</h2>
    <p>
      Estes Termos são regidos pela legislação da República Federativa do
      Brasil. Foro da comarca de Belém, Pará, para eventuais disputas.
    </p>
  </>
);

export default function TermsPage() {
  return (
    <LegalPage
      title="Termos de Uso"
      description="As regras que valem para quem anuncia e para quem compra no Ver-o-Preço."
      content={content}
      updatedAt="3 de dezembro de 2026"
    />
  );
}
