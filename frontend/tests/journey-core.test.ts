import { readTeacherAppSource } from "./support/teacher-source";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const app = readTeacherAppSource();
const manager = readFileSync(resolve(process.cwd(), "components/JourneyManager.tsx"), "utf8");
const api = readFileSync(resolve(process.cwd(), "lib/journey-api.ts"), "utf8");

test("classroom workspace exposes Journey Core as its own tab", () => {
  assert.match(app, /"journeys"/);
  assert.match(app, /label: "Jornadas"/);
  assert.match(app, /<JourneyManager/);
});

test("Journey Builder encapsulates sequential progression defaults", () => {
  assert.match(manager, /PREVIOUS_STAGE_COMPLETED/);
  assert.match(manager, /completionRule: "MANUAL"/);
  assert.match(manager, /itemType: "CONTENT"/);
  assert.match(manager, /moveStageTo/);
  assert.doesNotMatch(manager, /ACTIVITY_SUBMITTED/);
  assert.doesNotMatch(manager, /ACTIVITY_GRADED/);
});

test("rc.8: a published journey stays editable and only an archived one is locked", () => {
  assert.match(manager, /const structuralLocked = draft\?\.status === "ARCHIVED"/);
  assert.match(manager, /Salvar alterações/);
  assert.match(manager, /publishJourney/);
  assert.match(manager, /archiveJourney/);
});

test("rc.8: stage text is corrected in place through its own editor", () => {
  assert.match(manager, /Editar texto/);
  assert.match(manager, /updateJourneyStageContent/);
  assert.match(manager, /aria-labelledby="stage-text-title"/);
  assert.match(api, /\/stages\/\$\{encodeURIComponent\(stageId\)\}\/content/);
});

test("journey API exposes draft authoring and lifecycle endpoints", () => {
  assert.match(api, /\/api\/journeys\?classroomId=/);
  assert.match(api, /\/publish/);
  assert.match(api, /\/archive/);
  assert.match(api, /JourneyCompletionRule/);
});


test("an archived journey switches from authoring to a compact read-only structure", () => {
  assert.match(manager, /structuralLocked \? \(/);
  assert.match(manager, /publishedSummary/);
  assert.match(manager, /builderItemReadOnly/);
  assert.match(manager, /Ver jornada/);
});

test("Journey Builder exposes only module and content authoring", () => {
  assert.match(manager, /addModule/);
  assert.match(manager, /renameModule/);
  assert.match(manager, /sectionTitle/);
  assert.match(manager, /Adicionar conteúdo/);
  assert.match(manager, /itemType: "CONTENT"/);
  assert.match(manager, /completionRule: "MANUAL"/);
  assert.doesNotMatch(manager, /Visualizar como aluno/);
  assert.doesNotMatch(manager, /JourneyMapPreview/);
  assert.doesNotMatch(manager, /Atividade vinculada/);
  assert.doesNotMatch(manager, /Critério de conclusão/);
  assert.doesNotMatch(manager, /Regras e vínculo/);
  assert.doesNotMatch(manager, /Checkpoint/);
});


test("new journey onboarding is source-agnostic and review-first", () => {
  const wizard = readFileSync(resolve(process.cwd(), "components/JourneyCreationWizard.tsx"), "utf8");
  const ingestion = readFileSync(resolve(process.cwd(), "lib/content-ingestion-api.ts"), "utf8");

  assert.match(wizard, /Criar com IA/);
  assert.match(wizard, /Usar um modelo/);
  assert.match(wizard, /Importar material/);
  assert.match(wizard, /Começar em branco/);
  assert.match(wizard, /PDF, Word e PowerPoint podem ser analisados/);
  assert.match(wizard, /Arquivos Markdown preservam a hierarquia declarada sem depender de IA/);
  assert.match(wizard, /H1, H2 e H3 orientam a divisão automática; outros formatos também são aceitos/);
  assert.match(wizard, /Links do Notion são reconhecidos automaticamente/);
  assert.match(wizard, /["notion", "Notion"]/);
  assert.match(wizard, /Conecte seu Notion para importar páginas/);
  assert.match(wizard, /Importar página/);
  assert.match(wizard, /DraftReviewWorkspace/);
  assert.match(wizard, /handleDrop/);
  // rc.8: a screen, not a modal. Leaving with prepared material asks first.
  assert.doesNotMatch(wizard, /aria-modal/);
  assert.doesNotMatch(wizard, /event\.key === "Escape"/);
  assert.match(wizard, /aria-labelledby="journey-creation-title"/);
  assert.match(wizard, /beforeunload/);
  assert.match(wizard, /Sair da criação\?/);
  assert.match(wizard, /DraftReviewWorkspace/);
  assert.doesNotMatch(wizard, /<option value="QUIZ">/);
  assert.doesNotMatch(wizard, /<option value="ACTIVITY">/);
  assert.match(ingestion, /\/api\/content-ingestion\/preview/);
  assert.match(ingestion, /\/api\/content-ingestion\/file-preview/);
  assert.match(manager, /<JourneyCreationWizard/);
});

test("16.3.8.4 reviews large drafts through master-detail navigation", () => {
  const review = readFileSync(resolve(process.cwd(), "components/DraftReviewWorkspace.tsx"), "utf8");
  assert.match(review, /validateContentDraft/);
  assert.match(review, /Buscar módulo ou conteúdo/);
  assert.match(review, /Com atenção/);
  assert.match(review, /EMPTY_CONTENT_TITLE/);
  assert.match(review, /DUPLICATE_TITLE/);
  assert.match(review, /LONG_CONTENT/);
  assert.match(review, /SafeMarkdown/);
  assert.match(review, /Visualizar/);
  assert.match(review, /Adicionar módulo/);
  assert.match(review, /Adicionar conteúdo/);
  assert.match(review, /Usar esta estrutura/);
  assert.match(review, /confirm\(/);
});

test("16.3.7B converges the study shell and learning hierarchy with the product reference", () => {
  const shell = readFileSync(resolve(process.cwd(), "components/study/StudyShell.tsx"), "utf8");
  const studyCss = readFileSync(resolve(process.cwd(), "components/study/study.module.css"), "utf8");
  const reader = readFileSync(resolve(process.cwd(), "app/learn/journeys/[journeyId]/content/[contentId]/page.tsx"), "utf8");

  assert.match(shell, /studySidebar/);
  assert.match(shell, /<RamuviLockup environment="learn"/);
  assert.match(shell, /aria-label="Ramuvi Learn — início dos estudos"/);
  assert.match(studyCss, /16\.3\.7B — Study experience visual convergence/);
  assert.match(studyCss, /studyModule:not\(:last-child\)>\.studyModuleIndex:after/);
  assert.match(studyCss, /border-left:2px solid var\(--study-accent\)/);
  assert.match(reader, /JourneyContentReader/);
  assert.doesNotMatch(shell, /JourneyMapPreview/);
});

test("study journey view uses vertical modules instead of nested cards", () => {
  const studyView = readFileSync(resolve(process.cwd(), "app/learn/journeys/[journeyId]/page.tsx"), "utf8");
  const studyCss = readFileSync(resolve(process.cwd(), "components/study/study.module.css"), "utf8");
  assert.match(studyView, /studyModule/);
  assert.match(studyView, /studyContentRow/);
  assert.match(studyView, /Conclua o conteúdo anterior para avançar/);
  assert.match(studyView, /Próximo conteúdo/);
  assert.match(studyView, /Abrir conteúdo/);
  assert.match(studyView, /progressBarAttributes/);
  assert.match(studyCss, /Journey Study View — structural hierarchy, not nested cards/);
  assert.doesNotMatch(studyView, /className=\{styles\.hero\}/);
  assert.doesNotMatch(studyView, /className=\{styles\.card\}/);
});

test("content reader supports study formats and explicit completion", () => {
  const page = readFileSync(resolve(process.cwd(), "app/learn/journeys/[journeyId]/content/[contentId]/page.tsx"), "utf8");
  const reader = readFileSync(resolve(process.cwd(), "components/study/JourneyContentReader.tsx"), "utf8");
  assert.match(page, /startStudyContent/);
  assert.match(page, /completeStudyContent/);
  assert.match(page, /Concluir e continuar/);
  assert.match(page, /readerTopbarRow/);
  assert.match(page, /Voltar à Jornada/);
  assert.match(page, /readerPositionBadge/);
  assert.match(page, /readerPositionTrack/);
  assert.match(page, /readerPreviousTitle/);
  assert.match(page, /readerFooterAction/);
  assert.match(page, /data\.content\.state === "COMPLETED"/);
  assert.match(page, /navigation\.next\.state !== "LOCKED"/);
  const css = readFileSync(resolve(process.cwd(), "components/study/study.module.css"), "utf8");
  assert.match(css, /readerPreviousTitle\{[\s\S]*?text-overflow:ellipsis/);
  assert.match(css, /readerFooterAction,\.readerView \.readerPrimary\{width:100%/);
  assert.match(css, /readerPositionTrack/);
  assert.match(css, /readerView>\.teacherPreviewBar/);
  assert.match(reader, /<SegmentedMarkdown\b/); // wraps SafeMarkdown (markdown-hardening.test.ts)
  assert.doesNotMatch(reader, /rehypeRaw|dangerouslySetInnerHTML/);
  assert.match(reader, /noopener noreferrer/);
  assert.match(reader, /PLAIN_TEXT/);
});

test("study home resumes the persisted current content directly", () => {
  const home = readFileSync(resolve(process.cwd(), "app/learn/page.tsx"), "utf8");
  const api = readFileSync(resolve(process.cwd(), "lib/study-api.ts"), "utf8");
  assert.match(home, /status: journeyStudyStatus\(journey\)/);
  assert.match(home, /pending\.find\(\(item\) => item\.status === "ACTIVE"\)/);
  assert.match(home, /current\.currentContentId/);
  assert.match(home, /Começar/);
  assert.match(home, /Continuar/);
  assert.match(api, /lastStudiedAt/);
});

test("teacher preview reuses study routes without student progress actions", () => {
  const journey = readFileSync(resolve(process.cwd(), "app/learn/journeys/[journeyId]/page.tsx"), "utf8");
  const reader = readFileSync(resolve(process.cwd(), "app/learn/journeys/[journeyId]/content/[contentId]/page.tsx"), "utf8");
  const manager = readFileSync(resolve(process.cwd(), "components/JourneyManager.tsx"), "utf8");
  assert.match(journey, /preview.*teacher/);
  assert.match(journey, /fetchTeacherStudyPreview/);
  assert.match(journey, /Editar jornada/);
  assert.match(reader, /fetchTeacherContentPreview/);
  assert.match(reader, /teacherPreview \?/);
  assert.match(manager, /Ver jornada/);
  assert.match(manager, /preview=teacher/);
});

test("v0.12.4 keeps Minha conta (settings consolidated) in the sidebar foot and supports hiding and restoring the menu", () => {
  const shell = readFileSync(resolve(process.cwd(), "components/study/StudyShell.tsx"), "utf8");
  const studyCss = readFileSync(resolve(process.cwd(), "components/study/study.module.css"), "utf8");

  assert.match(shell, /styles\.navFoot[\s\S]*href="\/learn\/conta"[\s\S]*Minha conta[\s\S]*<\/aside>/);
  assert.match(shell, /styles\.sidebarRevealBar/);
  assert.match(shell, /aria-label="Ocultar menu lateral"/);
  assert.match(shell, /aria-label="Mostrar menu lateral"/);
  assert.match(shell, /arena-dev:study-sidebar-hidden/);
  assert.match(studyCss, /\.shell\.sidebarHidden\{grid-template-columns:minmax\(0,1fr\)\}/);
});


test("full journey overwrite requires typed title and displays progress reset before applying", () => {
  assert.match(manager, /Sobrescrever jornada/);
  assert.doesNotMatch(manager, /Atualizar conteúdos/);
  assert.doesNotMatch(manager, /markdownModes/);
  assert.match(manager, /Para editar um módulo ou conteúdo isoladamente/);
  assert.match(manager, /previewJourneyOverwrite/);
  assert.match(manager, /overwriteJourneyMarkdown/);
  assert.match(manager, /overwriteConfirmation !== rebuildPreview\.preview\.confirmationTitle/);
  assert.match(manager, /enrollmentProgressToReset/);
  assert.match(manager, /redeemedProgressToReset/);
  assert.match(manager, /A substituição somente será habilitada/);
  assert.match(manager, /setDraft\(toDraft\(saved\)\)/);
});

test("v0.12.1: new Journeys permit selective offline use and copy by default", () => {
  assert.match(manager, /status: "DRAFT", copyProtected: false, offlineAllowed: true/);
  assert.match(manager, /offlineAllowed: draft.offlineAllowed/);
  assert.match(manager, /checked=\{draft.offlineAllowed\}/);
  assert.match(manager, /checked=\{!draft.copyProtected\}/);
  assert.match(manager, /Permitir acesso offline/);
  assert.match(manager, /Permitir copiar e colar conteúdo/);
  assert.match(api, /offlineAllowed\?: boolean/);
});
