package br.com.arenadev.content.interactive;

import br.com.arenadev.content.*;
import br.com.arenadev.content.ingestion.ContentIngestionLimits;
import br.com.arenadev.journey.JourneyStage;
import br.com.arenadev.journey.JourneyStatus;
import br.com.arenadev.journey.JourneyItemType;
import br.com.arenadev.journey.JourneyCompletionRule;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.*;

/** Authoring and draft materialization of immutable simulator references; no student endpoint. */
@Service
public class LibraryInteractiveCompositionService {
    private final JdbcTemplate jdbc;
    private final LearningResourceRepository materials;
    private final LearningResourceService library;
    private final InteractiveResourceService simulations;
    private final InteractiveCapabilityPolicy capabilities;

    public LibraryInteractiveCompositionService(JdbcTemplate jdbc, LearningResourceRepository materials,
            LearningResourceService library, InteractiveResourceService simulations, InteractiveCapabilityPolicy capabilities) {
        this.jdbc=jdbc; this.materials=materials; this.library=library; this.simulations=simulations; this.capabilities=capabilities;
    }

    public record Binding(String slot, UUID resourceId, int revision) {}
    public record Input(Integer expectedRevision, String markdown, List<Binding> bindings) {}
    public record View(UUID materialId, int revision, Instant updatedAt, String mode,
                       List<String> documentSlots, List<Binding> bindings, String markdown, boolean editable) {}

    @Transactional(readOnly=true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public View get(UUID id) {
        requireAuthoring();
        return view(requireMaterial(id));
    }

    @Transactional
    public View edit(UUID id, Input input) {
        requireAuthoring();
        jdbc.query("select id from learning_resources where id=? for update",(rs,n)->rs.getObject(1,UUID.class),id);
        LearningResource material=requireMaterial(id);
        if (!material.isLibraryVisible() || material.getArchivedAt()!=null || material.getFormat()!=LearningResourceFormat.MARKDOWN)
            throw new IllegalStateException("A composição exige material Markdown ativo.");
        if (input==null || input.expectedRevision()==null || input.expectedRevision()!=material.getRevision())
            throw new IllegalStateException("O material mudou. Reabra a composição.");
        if (input.markdown()==null || input.markdown().isBlank()) throw new IllegalArgumentException("Markdown vazio.");
        ContentIngestionLimits.requireWithinAnalysisLimit(input.markdown());
        String body=input.markdown().replace("\r\n","\n").replace('\r','\n').strip();
        List<Binding> next=input.bindings();
        if (next==null || next.size()>InteractiveSlots.MAX_SLOTS || next.stream().anyMatch(b->b==null
                || !InteractiveSlots.validSlot(b.slot()) || b.resourceId()==null || b.revision()<1 || b.revision()>128))
            throw new IllegalArgumentException("Vínculos inválidos.");
        if (!InteractiveSlots.extract(body).equals(next.stream().map(Binding::slot).toList()))
            throw new IllegalArgumentException("Cada posição Markdown exige um vínculo na mesma ordem.");
        List<Binding> previous=bindings(id);
        Set<Binding> old=new HashSet<>(previous);
        next.stream().filter(b->!old.contains(b)).sorted(Comparator.comparing(Binding::resourceId).thenComparingInt(Binding::revision))
                .forEach(b->simulations.requireActiveRevision(b.resourceId(),b.revision()));
        next.stream().filter(old::contains).forEach(b->simulations.read(b.resourceId(),b.revision()));
        if (Objects.equals(body,material.getBody()) && previous.equals(next)) return view(material);
        jdbc.update("delete from library_interactive_bindings where material_id=?",id);
        int revision=material.getRevision();
        // Reuse canonicalization, static HTML and managed-media validation in the existing service.
        library.updateBody(id,body);
        if (material.getRevision()==revision) material.advanceCompositionRevision();
        materials.flush();
        for(int i=0;i<next.size();i++){
            Binding b=next.get(i);
            jdbc.update("insert into library_interactive_bindings(material_id,slot,position,resource_id,revision) values (?,?,?,?,?)",
                    id,b.slot(),i,b.resourceId(),b.revision());
        }
        return view(material);
    }

    public boolean hasBindings(UUID id) {
        return Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from library_interactive_bindings where material_id=?)",Boolean.class,id));
    }

    public List<Binding> bindings(UUID id) {
        return jdbc.query("select slot,resource_id,revision from library_interactive_bindings where material_id=? order by position",
                (rs,n)->new Binding(rs.getString("slot"),rs.getObject("resource_id",UUID.class),rs.getInt("revision")),id);
    }

    /** Caller holds the material shared lock and has persisted the draft stage with its snapshot. */
    public void inheritIntoDraft(JourneyStage stage) {
        LearningResource material=stage.getLearningResource();
        if(material==null) return;
        List<Binding> pins=bindings(material.getId());
        if(pins.isEmpty()) return;
        requireAuthoring();
        if(stage.getJourney().getStatus()!=JourneyStatus.DRAFT || stage.getItemType()!=JourneyItemType.CONTENT
                || stage.getActivity()!=null || stage.getCompletionRule()!=JourneyCompletionRule.MANUAL
                || !"MARKDOWN".equals(stage.getResourceSnapshotFormat())
                || !Objects.equals(stage.getResourceSnapshotRevision(),material.getRevision())
                || !InteractiveSlots.extract(stage.getResourceSnapshotBody()).equals(pins.stream().map(Binding::slot).toList()))
            throw new IllegalStateException("Material híbrido exige uma etapa Markdown integral em rascunho.");
        Integer count=jdbc.queryForObject("select count(*) from journey_interactive_bindings b join journey_stages s on s.id=b.stage_id where s.journey_id=?",Integer.class,stage.getJourney().getId());
        if(count==null || count+pins.size()>64) throw new IllegalStateException("Limite de 64 vínculos por Jornada.");
        for(int i=0;i<pins.size();i++){
            Binding b=pins.get(i);
            // Explicit reuse of an existing reference, including a subsequently archived simulator.
            simulations.read(b.resourceId(),b.revision());
            jdbc.update("insert into journey_interactive_bindings(stage_id,slot,position,resource_id,revision) values (?,?,?,?,?)",
                    stage.getId(),b.slot(),i,b.resourceId(),b.revision());
        }
    }

    /** Copy existing pinned references, not new authoring choices. Caller has locked the origin. */
    public void installExported(UUID materialId, List<Binding> pins) {
        requireAuthoring();
        materials.flush(); // parent INSERT must be visible to JDBC and its foreign keys
        LearningResource material=requireMaterial(materialId);
        if(!bindings(materialId).isEmpty()) throw new IllegalStateException("Material já possui composição.");
        if(!InteractiveSlots.extract(material.getBody()).equals(pins.stream().map(Binding::slot).toList()))
            throw new IllegalArgumentException("Posições exportadas inconsistentes.");
        install("library_interactive_bindings","material_id",materialId,pins);
    }

    /** Only called by materialization with pins resolved from the locked source material. */
    public void inheritStructured(JourneyStage stage, List<Binding> pins) {
        if(pins.isEmpty()) return;
        requireAuthoring();
        if(stage.getJourney().getStatus()!=JourneyStatus.DRAFT || !"MARKDOWN".equals(stage.getResourceSnapshotFormat())
                || !InteractiveSlots.extract(stage.getResourceSnapshotBody()).equals(pins.stream().map(Binding::slot).toList()))
            throw new IllegalStateException("Composição estruturada inconsistente.");
        install("journey_interactive_bindings","stage_id",stage.getId(),pins);
    }

    private void install(String table,String parent,UUID id,List<Binding> pins) {
        for(int i=0;i<pins.size();i++){
            Binding b=pins.get(i);
            simulations.read(b.resourceId(),b.revision());
            jdbc.update("insert into "+table+"("+parent+",slot,position,resource_id,revision) values (?,?,?,?,?)",
                    id,b.slot(),i,b.resourceId(),b.revision());
        }
    }
    private void requireAuthoring(){
        if(!capabilities.authoringAllowed()) throw new IllegalStateException("Autoria interativa indisponível.");
    }

    private LearningResource requireMaterial(UUID id){
        return materials.findById(id).filter(m->m.getClassroom()==null && (m.isLibraryVisible() || m.getArchivedAt()!=null))
                .orElseThrow(()->new ResourceNotFoundException("Material da Biblioteca não encontrado."));
    }

    private View view(LearningResource material){
        boolean markdown=material.getFormat()==LearningResourceFormat.MARKDOWN;
        return new View(material.getId(),material.getRevision(),material.getUpdatedAt(),"MARKDOWN",
                markdown?InteractiveSlots.extract(material.getBody()):List.of(),bindings(material.getId()),
                markdown?material.getBody():null,markdown && material.isLibraryVisible() && material.getArchivedAt()==null);
    }
}
