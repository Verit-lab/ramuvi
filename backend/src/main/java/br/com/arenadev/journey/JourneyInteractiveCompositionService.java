package br.com.arenadev.journey;

import br.com.arenadev.content.InteractiveSlots;
import br.com.arenadev.content.ContentCanonicalizer;
import br.com.arenadev.content.ingestion.ContentIngestionLimits;
import br.com.arenadev.content.LearningResourceFormat;
import br.com.arenadev.content.interactive.InteractiveResourceService;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

/** Contextual placements, immutable revision validation and publication compatibility. Student authorization stays in study service. */
@Service
public class JourneyInteractiveCompositionService {
    private static final int MAX_JOURNEY_SLOTS = 64;
    private final JourneyRepository journeys;
    private final InteractiveResourceService resources;
    private final JdbcTemplate jdbc;
    private final ContentCanonicalizer canonicalizer;
    private final br.com.arenadev.content.interactive.InteractiveCapabilityPolicy capabilities;

    public JourneyInteractiveCompositionService(JourneyRepository journeys, InteractiveResourceService resources, JdbcTemplate jdbc, ContentCanonicalizer canonicalizer,
                                                br.com.arenadev.content.interactive.InteractiveCapabilityPolicy capabilities) {
        this.capabilities = capabilities;
        this.journeys = journeys;
        this.resources = resources;
        this.jdbc = jdbc;
        this.canonicalizer = canonicalizer;
    }

    public record Binding(String slot, UUID resourceId, int revision) {}
    public record Input(Instant expectedUpdatedAt, List<Binding> bindings) {}
    public record View(UUID journeyId, UUID stageId, Instant updatedAt, String mode,
                       List<String> documentSlots, List<Binding> bindings, String markdown, boolean editable) {}

    public record EditInput(Instant expectedUpdatedAt, List<Binding> bindings, String markdown) {}

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public View get(UUID journeyId, UUID stageId) {
        Journey journey = journeys.findById(journeyId).orElseThrow(JourneyInteractiveCompositionService::notFound);
        return view(journey, stage(journey, stageId));
    }

    @Transactional
    public View replace(UUID journeyId, UUID stageId, Input input) {
        return edit(journeyId, stageId, new EditInput(input == null ? null : input.expectedUpdatedAt(),
                input == null ? null : input.bindings(), null));
    }

    /** Atomic stage-local Markdown + reference replacement; never changes the source Library material. */
    @Transactional
    public View edit(UUID journeyId, UUID stageId, EditInput input) {
        Journey journey = journeys.lockForOverwrite(journeyId).orElseThrow(JourneyInteractiveCompositionService::notFound);
        JourneyStage stage = stage(journey, stageId);
        if (journey.getStatus() != JourneyStatus.DRAFT)
            throw new IllegalStateException("Vínculos publicados permanecem fixados. Reutilize o material em uma nova Jornada em rascunho para editar a composição.");
        if (input == null || input.expectedUpdatedAt() == null || !input.expectedUpdatedAt().equals(journey.getUpdatedAt()))
            throw new IllegalStateException("A jornada mudou. Reabra o conteúdo antes de salvar.");
        List<Binding> bindings = input.bindings();
        if (bindings == null || bindings.size() > InteractiveSlots.MAX_SLOTS)
            throw new IllegalArgumentException("Informe até oito vínculos por etapa.");
        String body = stage.getResourceSnapshotBody();
        boolean bodyChanged = false;
        if (input.markdown() != null) {
            if (stage.getLearningResource() == null || !"MARKDOWN".equals(stage.getResourceSnapshotFormat()))
                throw new IllegalArgumentException("A edição de texto exige um snapshot Markdown.");
            ContentIngestionLimits.requireWithinAnalysisLimit(input.markdown());
            var material = stage.getLearningResource();
            body = canonicalizer.canonicalize(stage.getTitle(), input.markdown(), LearningResourceFormat.MARKDOWN,
                    stage.getResourceSnapshotSourceUrl(), material.getSubject(), material.getTags(), material.getLanguage()).body();
            if (body == null || body.isBlank()) throw new IllegalArgumentException("O conteúdo não pode ficar vazio.");
            bodyChanged = !Objects.equals(body, stage.getResourceSnapshotBody());
            if (!InteractiveSlots.extract(body).equals(bindings.stream().map(b -> b == null ? null : b.slot()).toList()))
                throw new IllegalArgumentException("Cada posição do Markdown precisa de um vínculo correspondente.");
        }
        // Empty list on the legacy binding-only endpoint is the explicit detach operation.
        if (!bindings.isEmpty() || input.markdown() != null) {
            if (stage.getItemType() != JourneyItemType.CONTENT || stage.getActivity() != null
                    || stage.getCompletionRule() != JourneyCompletionRule.MANUAL)
                throw new IllegalArgumentException("Simuladores exigem etapa de conteúdo com conclusão manual.");
            if (stage.getLearningResource() != null && !"MARKDOWN".equals(stage.getResourceSnapshotFormat()))
                throw new IllegalArgumentException("Incorporação disponível apenas em Markdown.");
            Set<String> ids = new HashSet<>();
            for (Binding binding : bindings) {
                if (binding == null || !InteractiveSlots.validSlot(binding.slot()) || !ids.add(binding.slot())
                        || binding.resourceId() == null || binding.revision() < 1 || binding.revision() > 128)
                    throw new IllegalArgumentException("Vínculo interativo inválido.");
            }
            List<String> expected = input.markdown() == null ? slots(stage) : InteractiveSlots.extract(body);
            if (stage.getLearningResource() != null && !expected.equals(bindings.stream().map(Binding::slot).toList()))
                throw new IllegalArgumentException("Os vínculos devem corresponder aos blocos interativos do Markdown, na mesma ordem.");
            Integer other = jdbc.queryForObject("""
                    select count(*) from journey_interactive_bindings b
                    join journey_stages s on s.id=b.stage_id
                    where s.journey_id=? and s.id<>?
                    """, Integer.class, journeyId, stageId);
            if (other == null || other + bindings.size() > MAX_JOURNEY_SLOTS)
                throw new IllegalStateException("Limite de 64 vínculos por Jornada.");
            // Global lock order for multiple resources; retain existing pins even if archived.
            Set<Binding> previous = new HashSet<>(readBindings(stageId));
            bindings.stream().filter(b -> !previous.contains(b))
                    .sorted(Comparator.comparing(Binding::resourceId).thenComparingInt(Binding::revision))
                    .forEach(b -> resources.requireActiveRevision(b.resourceId(), b.revision()));
            bindings.stream().filter(previous::contains).forEach(b -> resources.read(b.resourceId(), b.revision()));
        }
        if (bodyChanged || !readBindings(stageId).equals(bindings)) {
            jdbc.update("delete from journey_interactive_bindings where stage_id=?", stageId);
            if (bodyChanged) {
                // Flush the changed snapshot before reinstalling bindings (V78 trigger).
                stage.editInteractiveMarkdown(body);
                journeys.saveAndFlush(journey);
            }
            for (int i = 0; i < bindings.size(); i++) {
                Binding b = bindings.get(i);
                jdbc.update("insert into journey_interactive_bindings(stage_id,slot,position,resource_id,revision) values (?,?,?,?,?)",
                        stageId, b.slot(), i, b.resourceId(), b.revision());
            }
            journey.update(journey.getTitle(), journey.getDescription());
            journeys.saveAndFlush(journey);
        }
        return view(journey, stage);
    }

    public record StudyPlacement(String slot, int revision, String documentJson) {}

    /**
     * Internal delivery adapter. Caller must first authorize the actual Journey and stage.
     * Never expose this method as an endpoint accepting a resource ID from a student.
     */
    @Transactional(readOnly = true)
    public List<StudyPlacement> studyPlacements(JourneyStage stage) {
        List<Binding> bindings = readBindings(stage.getId());
        if (bindings.isEmpty()) return List.of();
        if (bindings.size() > InteractiveSlots.MAX_SLOTS
                || stage.getItemType() != JourneyItemType.CONTENT
                || stage.getActivity() != null
                || stage.getCompletionRule() != JourneyCompletionRule.MANUAL)
            throw new IllegalStateException("Composição interativa inconsistente.");
        if (stage.getLearningResource() != null &&
                (!"MARKDOWN".equals(stage.getResourceSnapshotFormat())
                || !slots(stage).equals(bindings.stream().map(Binding::slot).toList())))
            throw new IllegalStateException("Composição interativa inconsistente.");
        var revisions = resources.readStageRevisions(bindings.stream()
                .map(binding -> new InteractiveResourceService.RevisionRef(binding.resourceId(), binding.revision())).toList());
        List<StudyPlacement> placements = new ArrayList<>(bindings.size());
        for (int index = 0; index < bindings.size(); index++) {
            var revision = revisions.get(index);
            placements.add(new StudyPlacement(bindings.get(index).slot(), revision.revision(), revision.documentJson()));
        }
        return List.copyOf(placements);
    }

    public record Usage(UUID journeyId, String journeyTitle, UUID stageId, String stageTitle,
                        String slot, int revision, Instant updatedAt, String status) {}
    public record UsagePage(int latestRevision, boolean archived, List<Usage> usages, boolean hasMore) {}
    public record UpgradeTarget(UUID journeyId, UUID stageId, String slot, int expectedRevision, Instant expectedUpdatedAt) {}
    public record UpgradeInput(int targetRevision, List<UpgradeTarget> targets) {}

    /** Teacher-only, bounded list. A reference is not a copy of the JSON. */
    @Transactional(readOnly = true)
    public UsagePage usage(UUID resourceId, int offset) {
        if (offset < 0 || offset > 100000) throw new IllegalArgumentException("Página inválida.");
        var latest = resources.latest(resourceId);
        var rows = jdbc.query("""
                select j.id as journey_id,j.title as journey_title,j.updated_at,j.status,
                       s.id as stage_id,s.title as stage_title,b.slot,b.revision
                from journey_interactive_bindings b
                join journey_stages s on s.id=b.stage_id join journeys j on j.id=s.journey_id
                where b.resource_id=? order by j.id,s.id,b.position limit 101 offset ?
                """,(rs,n) -> new Usage(rs.getObject("journey_id",UUID.class),rs.getString("journey_title"),
                rs.getObject("stage_id",UUID.class),rs.getString("stage_title"),rs.getString("slot"),
                rs.getInt("revision"),rs.getTimestamp("updated_at").toInstant(),rs.getString("status")),resourceId,offset);
        return new UsagePage(latest.revision(),latest.archived(),List.copyOf(rows.subList(0,Math.min(100,rows.size()))),rows.size()>100);
    }

    /** Explicit, atomic compare-and-set across selected draft placements. No silent upgrades. */
    @Transactional
    public int upgrade(UUID resourceId, UpgradeInput input) {
        if (input == null || input.targetRevision()<1 || input.targetRevision()>128 || input.targets()==null
                || input.targets().isEmpty() || input.targets().size()>64)
            throw new IllegalArgumentException("Selecione de um a 64 vínculos.");
        var groups = new TreeMap<UUID,List<UpgradeTarget>>();
        var keys = new HashSet<String>();
        for (var target : input.targets()) {
            if (target==null || target.journeyId()==null || target.stageId()==null || target.expectedUpdatedAt()==null
                    || !InteractiveSlots.validSlot(target.slot()) || target.expectedRevision()<1
                    || target.expectedRevision()>=input.targetRevision()
                    || !keys.add(target.stageId()+":"+target.slot()))
                throw new IllegalArgumentException("Seleção de atualização inválida.");
            groups.computeIfAbsent(target.journeyId(),k -> new ArrayList<>()).add(target);
        }
        // Same lock order as replace: Journey first, resource second.
        var locked = new ArrayList<Journey>();
        for (var group : groups.entrySet()) {
            Journey journey = journeys.lockForOverwrite(group.getKey()).orElseThrow(JourneyInteractiveCompositionService::notFound);
            if (journey.getStatus()!=JourneyStatus.DRAFT)
                throw new IllegalStateException("Somente rascunhos podem receber atualizações nesta etapa.");
            for (var target : group.getValue()) {
                stage(journey,target.stageId());
                if (!target.expectedUpdatedAt().equals(journey.getUpdatedAt()))
                    throw new IllegalStateException("Uma Jornada mudou. Consulte os vínculos novamente.");
            }
            locked.add(journey);
        }
        resources.requireActiveLatest(resourceId,input.targetRevision());
        for (var target : input.targets()) {
            int changed=jdbc.update("""
                    update journey_interactive_bindings set revision=?
                    where stage_id=? and slot=? and resource_id=? and revision=?
                    """,input.targetRevision(),target.stageId(),target.slot(),resourceId,target.expectedRevision());
            if (changed!=1) throw new IllegalStateException("Um vínculo mudou. Nenhuma atualização foi aplicada.");
        }
        for (Journey journey : locked) {
            journey.update(journey.getTitle(),journey.getDescription());
            journeys.saveAndFlush(journey);
        }
        return input.targets().size();
    }

    public boolean hasBindings(UUID journeyId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists(select 1 from journey_interactive_bindings b
                  join journey_stages s on s.id=b.stage_id where s.journey_id=?)
                """, Boolean.class, journeyId));
    }

    /** Transitional protection for operations not yet composition-aware. Caller locks Journey. */
    public void requireLegacyEditable(UUID journeyId) {
        if (hasBindings(journeyId))
            throw new IllegalStateException("Desvincule os recursos interativos antes de alterar a estrutura ou o texto desta Jornada.");
    }

    public boolean hasStageBindings(UUID stageId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists(select 1 from journey_interactive_bindings where stage_id=?)", Boolean.class, stageId));
    }

    /** Called only with the Journey locked, before publication in the same transaction. */
    public void requirePublishable(Journey journey) {
        boolean bound = hasBindings(journey.getId());
        boolean markers = journey.getStages().stream().anyMatch(s -> !effectiveSlots(s).isEmpty());
        if (!bound && !markers) return;
        if (!capabilities.publicationAllowed())
            throw new IllegalStateException("A publicação de Jornadas com recursos interativos não está habilitada neste servidor.");
        int total = 0;
        for (JourneyStage stage : journey.getStages()) {
            List<Binding> bindings = readBindings(stage.getId());
            List<String> expected = effectiveSlots(stage);
            if (bindings.isEmpty()) {
                if (!expected.isEmpty()) throw new IllegalStateException("Associe os recursos de todas as posições interativas antes de publicar.");
                continue;
            }
            if (stage.getLearningResource() == null && stage.getResourceSnapshotFormat() != null)
                throw new IllegalStateException("Snapshot interativo inconsistente.");
            // Also verifies modality, exact slot order, immutable revision, hash and declarative contract.
            studyPlacements(stage);
            total += bindings.size();
            if (total > MAX_JOURNEY_SLOTS) throw new IllegalStateException("Limite de 64 vínculos por Jornada.");
        }
        // Acknowledgement applies only to this journey and transaction; no permanent session flag.
        jdbc.queryForObject("select set_config('ramuvi.interactive_publication_v1', ?, true)", String.class, journey.getId().toString());
    }

    private static List<String> effectiveSlots(JourneyStage stage) {
        if (stage.getResourceSnapshotFormat() != null) return slots(stage);
        var source = stage.getLearningResource();
        return source != null && source.getFormat() == LearningResourceFormat.MARKDOWN
                ? InteractiveSlots.extract(source.getBody()) : List.of();
    }

    private View view(Journey journey, JourneyStage stage) {
        Instant version = jdbc.queryForObject("select updated_at from journeys where id=?", (rs,n) -> rs.getTimestamp(1).toInstant(), journey.getId());
        return new View(journey.getId(), stage.getId(), version,
                stage.getLearningResource() == null ? "STANDALONE" : "MARKDOWN",
                slots(stage), readBindings(stage.getId()),
                "MARKDOWN".equals(stage.getResourceSnapshotFormat()) ? stage.getResourceSnapshotBody() : null,
                journey.getStatus() == JourneyStatus.DRAFT && stage.getItemType() == JourneyItemType.CONTENT
                    && stage.getActivity() == null && stage.getCompletionRule() == JourneyCompletionRule.MANUAL
                    && (stage.getLearningResource() == null || "MARKDOWN".equals(stage.getResourceSnapshotFormat())));
    }

    public List<Binding> readBindings(UUID stageId) {
        return jdbc.query("""
                select slot,resource_id,revision from journey_interactive_bindings
                where stage_id=? order by position
                """, (rs,n) -> new Binding(rs.getString("slot"), rs.getObject("resource_id", UUID.class), rs.getInt("revision")), stageId);
    }

    private static List<String> slots(JourneyStage stage) {
        return "MARKDOWN".equals(stage.getResourceSnapshotFormat()) ? InteractiveSlots.extract(stage.getResourceSnapshotBody()) : List.of();
    }

    private static JourneyStage stage(Journey journey, UUID stageId) {
        return journey.getStages().stream().filter(s -> s.getId().equals(stageId)).findFirst()
                .orElseThrow(JourneyInteractiveCompositionService::notFound);
    }

    private static ResourceNotFoundException notFound() {
        return new ResourceNotFoundException("Jornada ou etapa não encontrada.");
    }
}
