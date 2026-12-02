import type { Metadata } from "next";
import Link from "next/link";
import RamuviLockup from "@/components/brand/RamuviLockup";
import RamuviMark from "@/components/brand/RamuviMark";
import LegalLinks from "@/components/legal/LegalLinks";
import { BRAND, ENTRY_ROUTES } from "@/lib/brand";
import styles from "./landing.module.css";

const PAGE_TITLE = `${BRAND.name} · Ensine de forma interativa. Aprenda no seu ritmo.`;

export const metadata: Metadata = {
  title: { absolute: PAGE_TITLE },
  description: BRAND.description,
  openGraph: {
    type: "website",
    locale: "pt_BR",
    siteName: BRAND.name,
    title: PAGE_TITLE,
    description: BRAND.description,
    // No og:image: absolute image URLs need a build-time public origin
    // (metadataBase), which this deployment does not configure yet.
  },
  twitter: {
    card: "summary",
    title: BRAND.name,
    description: BRAND.description,
  },
};

/*
 * Copy rule: every sentence below describes something this release does.
 * No metrics, testimonials, logos or roadmap items (offline study is still a
 * draft behind a flag and is deliberately not mentioned as available).
 */

type Phase = { id: string; name: string; text: string };

const PHASES: Phase[] = [
  { id: "preparar", name: "Prepare", text: "Organize sua turma, os materiais e as atividades." },
  { id: "conduzir", name: "Conduza", text: "Inicie uma sessão na Arena e envolva os alunos." },
  { id: "acompanhar", name: "Acompanhe", text: "Consulte entregas, devolutivas e progresso." },
];

const TEACH_POINTS = [
  "Planeje jornadas e reutilize materiais.",
  "Conduza quizzes e interações na Arena.",
  "Acompanhe turmas, atividades e devolutivas.",
];

const LEARN_POINTS = [
  "Acesse jornadas e conteúdos liberados.",
  "Participe das atividades e sessões da Arena.",
  "Retome os estudos e acompanhe seu progresso.",
];

const FAQ = [
  {
    question: "Preciso criar uma conta para participar de uma sessão da Arena?",
    answer:
      "Não. Basta o código ou o QR mostrado pelo professor. A conta é usada para acessar jornadas e o progresso nas turmas.",
  },
  {
    question: "Como o aluno entra na turma?",
    answer:
      "Quando o acesso por conta está habilitado, o aluno entra com uma identidade verificada e utiliza o convite ou vínculo aprovado pelo professor. Após vinculado, pode acessar os conteúdos da turma sem repetir o código de cada aula.",
  },
  {
    question: "XP e ranking contam como nota?",
    answer:
      "Não. São formas de reconhecer participação. Notas e avaliações formais seguem as regras da instituição e são definidas pelo professor.",
  },
  {
    question: "Quem vê os dados dos alunos?",
    answer:
      "O professor das turmas às quais o aluno está vinculado. Na sessão da Arena, a tela de projeção pode mostrar à turma o nome de exibição e a pontuação; o professor decide se o ranking aparece e se fica anônimo. Os detalhes estão na Política de Privacidade.",
  },
  {
    question: "A Ramuvi funciona sem internet?",
    answer:
      "As sessões da Arena precisam de conexão. O acesso offline a Jornadas pode ser disponibilizado pela instituição quando essa função estiver habilitada; nem todos os materiais ficam disponíveis sem rede.",
  },
];

/**
 * Public landing page. Static (no session lookup, no client JavaScript of its
 * own): it presents the platform and links to the two environments, which do
 * their own authentication. The live-class code form is a plain GET to /join,
 * which already reads `?code=`. Legacy teacher links to "/" are redirected to
 * "/teach" by proxy.ts before this page renders.
 */
export default function LandingPage() {
  return (
    <div className={styles.page}>
      <a className={styles.skipLink} href="#conteudo">
        Pular para o conteúdo
      </a>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link
            href={ENTRY_ROUTES.landing}
            className={styles.logo}
            aria-label={`${BRAND.name}, página inicial`}
          >
            <RamuviLockup className={styles.logoVector} />
          </Link>
          <nav className={styles.nav} aria-label="Navegação principal">
            <a href="#como-funciona" className={styles.navAnchor}>
              Como funciona
            </a>
            <a href="#perguntas" className={styles.navAnchor}>
              Perguntas
            </a>
            <Link href={ENTRY_ROUTES.learn}>Sou aluno</Link>
            <Link href={ENTRY_ROUTES.teach} className={styles.navCta}>
              Sou professor
            </Link>
          </nav>
        </div>
      </header>

      <main id="conteudo" tabIndex={-1} className={styles.main}>
        <section className={styles.hero} aria-labelledby="hero-title">
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>Ensino e aprendizagem conectados</p>
            <h1 id="hero-title" className={styles.heroTitle}>
              Ensine de forma interativa.
              <br />
              <span>Aprenda no seu ritmo.</span>
            </h1>
            <p className={styles.heroText}>
              Da preparação da aula ao progresso de cada aluno: turmas, jornadas, atividades e
              sessões da Arena em uma só plataforma.
            </p>
            <div className={styles.heroActions} aria-label="Escolha seu ambiente">
              <Link href={ENTRY_ROUTES.learn} className={styles.primary}>
                Acessar como aluno <span aria-hidden="true">→</span>
              </Link>
              <Link href={ENTRY_ROUTES.teach} className={styles.secondary}>
                Acessar como professor <span aria-hidden="true">→</span>
              </Link>
            </div>
            <p className={styles.heroHint}>
              Já participa de uma turma? Entre no Ramuvi Learn para continuar seus estudos.
            </p>
          </div>

          <div
            className={styles.productStory}
            aria-label="Uma experiência conectada do professor ao aluno"
          >
            <div className={styles.storyTop}>
              <span className={styles.storyIndicator} aria-hidden="true" />
              <span>Uma turma. Dois ambientes.</span>
            </div>
            <div className={styles.storyCardTeach}>
              <span className={styles.storyLabel}>Ramuvi Teach · Professor</span>
              <strong>Planeje e conduza</strong>
              <span className={styles.storyMeta}>Jornada da turma</span>
              <div className={styles.storySteps} aria-hidden="true">
                <span>01 · Conteúdos</span>
                <span>02 · Atividades</span>
                <span>03 · Sessão da Arena</span>
              </div>
            </div>
            <div className={styles.storyConnector} aria-hidden="true">
              <span>↓</span>
              <span>Da aula para a aprendizagem</span>
            </div>
            <div className={styles.storyCardLearn}>
              <span className={styles.storyLabel}>Ramuvi Learn · Aluno</span>
              <strong>Estude e participe</strong>
              <div className={styles.storyProgress} aria-hidden="true">
                <span />
              </div>
              <span className={styles.storyMeta}>
                Conteúdos, atividades e progresso no mesmo lugar
              </span>
            </div>
            <p className={styles.storyCaption}>
              Representação do fluxo, não uma captura da aplicação.
            </p>
          </div>
        </section>

        <section className={styles.quickJoin} aria-labelledby="code-title">
          <div className={styles.quickJoinCopy}>
            <h2 id="code-title" className={styles.codeTitle}>
              Recebeu um código de sessão?
            </h2>
            <p id="code-help" className={styles.codeHelp}>
              Informe o código recebido para participar da sessão. Já usa uma conta de aluno? Acesse
              pelo Ramuvi Learn.
            </p>
          </div>
          <form
            className={styles.codeForm}
            action={ENTRY_ROUTES.liveJoin}
            method="get"
            aria-labelledby="code-title"
          >
            <div className={styles.codeRow}>
              <label htmlFor="landing-code" className={styles.visuallyHidden}>
                Código da sessão
              </label>
              <input
                id="landing-code"
                name="code"
                className={styles.codeInput}
                aria-describedby="code-help"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={8}
                placeholder="ABC123"
                required
              />
              <button type="submit" className={styles.codeSubmit}>
                Participar da sessão
              </button>
            </div>
          </form>
        </section>

        <section id="como-funciona" className={styles.flow} aria-labelledby="flow-title">
          <div className={styles.sectionHead}>
            <p className={styles.eyebrow}>Como funciona</p>
            <h2 id="flow-title" className={styles.sectionTitle}>
              Da primeira atividade à última devolutiva.
            </h2>
            <p className={styles.sectionLead}>
              Três momentos de um mesmo processo de aprendizagem.
            </p>
          </div>
          <ol className={styles.phases}>
            {PHASES.map((phase, index) => (
              <li key={phase.id} className={styles.phase} aria-labelledby={`phase-${phase.id}`}>
                <h3 id={`phase-${phase.id}`} className={styles.phaseName}>
                  <span className={styles.phaseIndex} aria-hidden="true">
                    {index + 1}
                  </span>
                  {phase.name}
                </h3>
                <p className={styles.phaseDescription}>{phase.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section id="ambientes" className={styles.environments} aria-labelledby="ambientes-title">
          <h2 id="ambientes-title" className={styles.visuallyHidden}>
            Os dois ambientes da Ramuvi
          </h2>
          <article className={styles.envTeach} aria-labelledby="env-teach">
            <p className={styles.envRole}>Para professores</p>
            <h3 id="env-teach">{BRAND.teach}</h3>
            <p className={styles.envLead}>Tudo para preparar e conduzir suas turmas.</p>
            <ul>
              {TEACH_POINTS.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <Link href={ENTRY_ROUTES.teach} className={styles.envLink}>
              Conhecer o Teach <span aria-hidden="true">→</span>
            </Link>
          </article>
          <article className={styles.envLearn} aria-labelledby="env-learn">
            <p className={styles.envRole}>Para alunos</p>
            <h3 id="env-learn">{BRAND.learn}</h3>
            <p className={styles.envLead}>Seu espaço para aprender e participar.</p>
            <ul>
              {LEARN_POINTS.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
            <Link href={ENTRY_ROUTES.learn} className={styles.envLink}>
              Conhecer o Learn <span aria-hidden="true">→</span>
            </Link>
          </article>
        </section>

        <section id="perguntas" className={styles.faq} aria-labelledby="faq-title">
          <div>
            <p className={styles.eyebrow}>Dúvidas frequentes</p>
            <h2 id="faq-title" className={styles.sectionTitle}>
              Antes de começar
            </h2>
          </div>
          <div className={styles.faqList}>
            {FAQ.map((item) => (
              <details key={item.question} className={styles.faqItem}>
                <summary>{item.question}</summary>
                <p>{item.answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrand}>
            <RamuviMark size={22} />
            <p>
              <strong>{BRAND.name}</strong>, uma plataforma da {BRAND.publisher}.
            </p>
          </div>
          <nav aria-label="Ambientes" className={styles.footerNav}>
            <Link href={ENTRY_ROUTES.teach}>{BRAND.teach}</Link>
            <Link href={ENTRY_ROUTES.learn}>{BRAND.learn}</Link>
            <Link href={ENTRY_ROUTES.liveJoin}>Participar de uma sessão</Link>
          </nav>
          <LegalLinks className={styles.footerLegal} />
        </div>
      </footer>
    </div>
  );
}
