import type { Metadata } from "next";

import { LegalPage } from "@/features/legal/components/legal-page";

export const metadata: Metadata = {
  title: "Política de Privacidade — Ver-o-Preço",
  description:
    "Como o Ver-o-Preço trata os dados de quem compra e vende no marketplace regional do Pará.",
};

const content = (
  <>
    <h2 id="quem-somos">1. Quem somos</h2>
    <p>
      O Ver-o-Preço é um marketplace regional do Pará que conecta compradores e
      vendedores de itens usados próximos, sem comissão sobre a venda.
    </p>

    <h2 id="dados-coletados">2. Dados que coletamos</h2>
    <ul>
      <li>
        <strong>Cadastro:</strong> nome de exibição, e-mail e senha (armazenada
        com hash, nunca em texto puro).
      </li>
      <li>
        <strong>Perfil opcional:</strong> avatar, telefone e localização
        (município e bairro), usados para mostrar anúncios próximos e permitir a
        negociação pelo chat da plataforma.
      </li>
      <li>
        <strong>Anúncios:</strong> título, descrição, preço, categoria,
        condição, localização e imagens que você escolher publicar.
      </li>
      <li>
        <strong>Conversas:</strong> mensagens trocadas pelo chat interno da
        plataforma (texto e imagens armazenados privadamente).
      </li>
      <li>
        <strong>Dados de uso:</strong> cookies, preferências e dados técnicos de
        segurança necessários ao funcionamento da plataforma. Consulte a{" "}
        <a href="/cookies">Política de Cookies</a>.
      </li>
    </ul>

    <h2 id="uso-dados">3. Para que usamos seus dados</h2>
    <p>
      Operar o marketplace (autenticação, publicação e gestão de anúncios),
      viabilizar a negociação dentro da plataforma, enviar notificações
      relacionadas ao seu uso, suporte, segurança e prevenção de fraudes.
      <strong>Não vendemos seus dados pessoais a terceiros.</strong>
    </p>

    <h2 id="compartilhamento">4. Compartilhamento</h2>
    <p>
      Seus dados de contato (e-mail e telefone){" "}
      <strong>não são exibidos nos anúncios</strong>. A contraparte de uma
      negociação acessa apenas o que você escolher revelar pelo chat interno.
      Dados podem ser compartilhados com prestadores de serviços estritamente
      necessários à operação (hospedagem, autenticação, banco de dados e
      armazenamento de imagens), sob nossas instruções e sem uso próprio dos
      dados.
    </p>

    <h2 id="direitos">5. Seus direitos (LGPD)</h2>
    <p>
      Você pode solicitar acesso, correção, exclusão, portabilidade de seus
      dados, oposição a tratamento e revogação de consentimento, quando
      aplicável, pelos canais de contato abaixo.
    </p>

    <h2 id="retencao">6. Retenção</h2>
    <p>
      Mantemos seus dados enquanto sua conta estiver ativa. Após a exclusão da
      conta, retemos apenas o necessário para cumprir obrigações legais,
      resolver disputas ou prevenir fraudes, pelo prazo exigido pela legislação
      aplicável.
    </p>

    <h2 id="seguranca">7. Segurança</h2>
    <p>
      Usamos HTTPS, senhas com hash e políticas de segurança no banco e no
      armazenamento por meio do Supabase. Nenhum sistema é totalmente seguro;
      comunicaremos incidentes relevantes pelos canais disponíveis na
      plataforma.
    </p>

    <h2 id="criancas">8. Crianças</h2>
    <p>
      Não coletamos conscientemente dados pessoais de crianças sem o
      consentimento exigido pela lei aplicável. Responsáveis podem entrar em
      contato pelos canais da plataforma para solicitar a revisão ou exclusão
      desses dados.
    </p>

    <h2 id="alteracoes">9. Alterações desta política</h2>
    <p>
      Podemos atualizar esta política. Alterações relevantes serão comunicadas
      na plataforma ou por e-mail.
    </p>

    <h2 id="contato">10. Contato</h2>
    <p>
      Para dúvidas sobre esta política ou sobre seus dados, utilize os canais de
      contato disponíveis na plataforma ou fale conosco pelo endereço informado
      na página oficial da conta responsável pelo Ver-o-Preço.
    </p>
  </>
);

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Política de Privacidade"
      description="Como o Ver-o-Preço coleta, usa e protege os dados de quem compra e vende no marketplace."
      content={content}
      updatedAt="3 de dezembro de 2026"
    />
  );
}
