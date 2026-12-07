import type { Metadata } from "next";
import Link from "next/link";
import RamuviLockup from "@/components/brand/RamuviLockup";
import RamuviMark from "@/components/brand/RamuviMark";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import LegalLinks from "@/components/legal/LegalLinks";
import { BRAND, ENTRY_ROUTES } from "@/lib/brand";
import styles from "./landing.module.css";
import LandingMobileMenu from "./LandingMobileMenu";

// Public HTML is revalidated on every request; assets remain immutable.
export const dynamic = "force-dynamic";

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

const TRAIL_STEPS = [
  { title: "Introdução", state: "done", label: "Concluído" },
  { title: "Exemplo prático", state: "current", label: "Em andamento" },
  { title: "Desafio", state: "locked", label: "Bloqueado" },
] as const;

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
    question: "XP e placar contam como nota?",
    answer:
      "Não. São formas de reconhecer participação. Notas e avaliações formais seguem as regras da instituição e são definidas pelo professor.",
  },
  {
    question: "Quem vê os dados dos alunos?",
    answer:
      "Os dados acadêmicos são acessados conforme as permissões da turma. Na Arena, o professor controla a exibição do placar; os modos disponíveis dependem da configuração da instalação. Os detalhes estão na Política de Privacidade.",
  },
  {
    question: "A Ramuvi funciona sem internet?",
    answer:
      "As sessões da Arena precisam de conexão. O acesso offline a Jornadas pode ser disponibilizado pela instituição quando essa função estiver habilitada; nem todos os materiais ficam disponíveis sem rede.",
  },
];

/**
 * Public landing page. Request-rendered public content with a small mobile navigation disclosure
 * (no session lookup): it presents the platform and links to the two environments, which do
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
          <LandingMobileMenu />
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
              Organize aulas, participe de atividades e acompanhe a aprendizagem em uma só plataforma.
            </p>
            <div className={styles.heroActions} aria-label="Escolha seu ambiente">
              <Link href={ENTRY_ROUTES.learn} className={styles.primary}>
                Sou aluno <InterfaceSymbol icon="forward" size={18} />
              </Link>
              <Link href={ENTRY_ROUTES.teach} className={styles.secondary}>
                Sou professor <InterfaceSymbol icon="forward" size={18} />
              </Link>
            </div>
          </div>

          <section className={styles.quickJoin} aria-labelledby="code-title">
            <div className={styles.quickJoinCopy}>
              <h2 id="code-title" className={styles.codeTitle}>
                Recebeu um código de sessão?
              </h2>
              <p id="code-help" className={styles.codeHelp}>
                Digite o código fornecido pelo professor.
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

          <section id="ambientes" className={styles.productStory} aria-labelledby="ambientes-title">
            <h2 id="ambientes-title" className={styles.storyTop}>
              <span className={styles.storyIndicator} aria-hidden="true" />
              Uma turma. Dois ambientes.
            </h2>
            <article className={styles.storyCardTeach} aria-labelledby="env-teach">
              <span className={styles.storyLabel}>Para professores</span>
              <h3 id="env-teach">{BRAND.teach}</h3>
              <p>Planeje jornadas, reutilize materiais e conduza sessões da Arena.</p>
              <ol className={styles.storySteps} aria-label="Exemplo de organização">
                <li><span>01</span> Conteúdos</li>
                <li><span>02</span> Atividades</li>
                <li><span>03</span> Sessão da Arena</li>
              </ol>
              <Link href={ENTRY_ROUTES.teach} className={styles.envLink}>
                Conhecer o Teach <InterfaceSymbol icon="forward" size={18} />
              </Link>
            </article>
            <div className={styles.storyConnector} aria-hidden="true">
              <InterfaceSymbol icon="expand" size={18} /><span>Da aula para a aprendizagem</span>
            </div>
            <article className={styles.storyCardLearn} aria-labelledby="env-learn">
              <span className={styles.storyLabel}>Para alunos</span>
              <h3 id="env-learn">{BRAND.learn}</h3>
              <p>Estude no seu ritmo, participe e acompanhe seu progresso.</p>
              <div className={styles.trailPreview} aria-label="Exemplo ilustrativo de trilha de aprendizagem">
                <div className={styles.trailHeader}><strong>Trilha de aprendizagem</strong><span>1 de 3 concluídos</span></div>
                <div className={styles.marcoMap} data-testid="landing-marco-trail">
                  <svg className={styles.marcoRoute} viewBox="0 0 100 216" preserveAspectRatio="none" aria-hidden="true" focusable="false">
                    <path className={styles.marcoRouteBase} d="M14 180V156Q14 144 19 144H38Q43 144 43 132V108V84Q43 72 48 72H80Q85 72 85 60V36" vectorEffect="non-scaling-stroke" />
                    <path className={styles.marcoRouteDone} d="M14 180V156Q14 144 19 144H38Q43 144 43 132V108" vectorEffect="non-scaling-stroke" />
                    <path className={styles.marcoRouteFuture} d="M43 108V84Q43 72 48 72H80Q85 72 85 60V36" vectorEffect="non-scaling-stroke" />
                  </svg>
                  <ol className={styles.marcoSteps} aria-label="Etapas ilustrativas da jornada">
                    {TRAIL_STEPS.map((step) => (
                      <li key={step.state} className={styles.marcoStep} data-state={step.state}>
                        <span className={styles.marcoNode} aria-hidden="true">
                          {step.state === "done" ? <InterfaceSymbol icon="check" size={19} /> : step.state === "current" ? <RamuviMark size={33} /> : <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>}
                        </span>
                        <span className={styles.marcoLabel}>
                          <strong>{step.title}</strong>
                          <small>{step.state === "current" && <InterfaceSymbol icon="play" size={12} />}{step.label}</small>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
              <Link href={ENTRY_ROUTES.learn} className={styles.envLink}>
                Conhecer o Learn <InterfaceSymbol icon="forward" size={18} />
              </Link>
            </article>
            <p className={styles.storyCaption}>Ilustração da experiência Ramuvi.</p>
          </section>
        </section>

        <section id="como-funciona" className={styles.flow} aria-labelledby="flow-title">
          <div className={styles.sectionHead}>
            <p className={styles.eyebrow}>Como funciona</p>
            <h2 id="flow-title" className={styles.sectionTitle}>
              Da preparação à devolutiva.
            </h2>
            <p className={styles.sectionLead}>
              Um processo de aprendizagem conectado.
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
                <summary><span>{item.question}</span><span className={styles.faqIcon} aria-hidden="true"><InterfaceSymbol icon="add" size={18} className={styles.faqClosedIcon} /><InterfaceSymbol icon="collapse" size={18} className={styles.faqOpenIcon} /></span></summary>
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
