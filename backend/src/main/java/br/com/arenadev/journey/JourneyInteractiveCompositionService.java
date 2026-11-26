package br.com.arenadev.journey;

import br.com.arenadev.content.InteractiveSlots;
import br.com.arenadev.content.interactive.InteractiveResourceService;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

/** I5 draft-only placements. Never resolves student access or publishes a Journey. */
@Service
public class JourneyInteractiveCompositionService {
    private static final int MAX_JOURNEY_SLOTS = 64;
    private final JourneyRepository journeys;
    private final InteractiveResourceService resources;
    private final JdbcTemplate jdbc;

    public JourneyInteractiveCompositionService(JourneyRepository journeys, InteractiveResourceService resources, JdbcTemplate jdbc) {
        this.journeys = journeys;
        this.resources = resources;
        this.jdbc = jdbc;
    }

    public record Binding(String slot, UUID resourceId, int revision) {}
    public record Input(Instant expectedUpdatedAt, List<Binding> bindings) {}
    public record View(UUID journeyId, UUID stageId, Instant updatedAt, String mode,
                       List<String> documentSlots, List<Binding> bindings) {}

    @Transactional(readOnly = true)
    public View get(UUID journeyId, UUID stageId) {
        Journey journey = journeys.findById(journeyId).orElseThrow(JourneyInteractiveCompositionService::notFound);
        return view(journey, stage(journey, stageId));
    }

    @Transactional
    public View replace(UUID journeyId, UUID stageId, Input input) {
        Journey journey = journeys.lockForOverwrite(journeyId).orElseThrow(JourneyInteractiveCompositionService::notFound);
        JourneyStage stage = stage(journey, stageId);
        if (journey.getStatus() != JourneyStatus.DRAFT)
            throw new IllegalStateException("Vínculos interativos só podem ser editados em rascunhos.");
        if (input == null || input.expectedUpdatedAt() == null || !input.expectedUpdatedAt().equals(journey.getUpdatedAt()))
            throw new IllegalStateException("A jornada mudou. Reabra o conteúdo antes de salvar.");
        List<Binding> bindings = input.bindings();
        if (bindings == null || bindings.size() > InteractiveSlots.MAX_SLOTS)
            throw new IllegalArgumentException("Informe até oito vínculos por etapa.");
        // Explicit empty list detaches all placements; the Markdown itself remains unchanged.
        if (!bindings.isEmpty()) {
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
            List<String> expected = slots(stage);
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
        if (!readBindings(stageId).equals(bindings)) {
            jdbc.update("delete from journey_interactive_bindings where stage_id=?", stageId);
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

    public void requirePublishable(Journey journey) {
        if (hasBindings(journey.getId()) || journey.getStages().stream().anyMatch(s -> !slots(s).isEmpty()))
            throw new IllegalStateException("Jornadas interativas aguardam a entrega contextual do aluno antes da publicação.");
    }

    private View view(Journey journey, JourneyStage stage) {
        Instant version = jdbc.queryForObject("select updated_at from journeys where id=?", (rs,n) -> rs.getTimestamp(1).toInstant(), journey.getId());
        return new View(journey.getId(), stage.getId(), version,
                stage.getLearningResource() == null ? "STANDALONE" : "MARKDOWN",
                slots(stage), readBindings(stage.getId()));
    }

    private List<Binding> readBindings(UUID stageId) {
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
