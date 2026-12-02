package br.com.arenadev.study;

import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.content.LearningResource;
import br.com.arenadev.content.interactive.InteractiveResourceService;
import br.com.arenadev.content.LearningResourceFormat;
import br.com.arenadev.content.LearningResourceRepository;
import br.com.arenadev.content.LearningResourceSourceType;
import br.com.arenadev.identity.account.StudentAccountService;
import br.com.arenadev.journey.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

/**
 * Synthetic data only (ADR-0090 / I6b.0 characterization). Under V78 a published Journey
 * cannot hold interactive bindings, so the reachable published interactive state is a
 * stage whose snapshot gained an interactive marker after publication (updateStageContent).
 */
abstract class InteractiveDeliveryFixture {
    static final String MARKER_BODY = "# Teoria\n\nTexto convencional.\n\n```ramuvi-interactive\nmain\n```\n";

    @Autowired ClassroomService classrooms;
    @Autowired ClassroomRepository classroomRepository;
    @Autowired StudentService students;
    @Autowired LearningResourceRepository materials;
    @Autowired JourneyService journeys;
    @Autowired JourneyStudyService study;
    @Autowired StudentAccountService accounts;
    @Autowired JdbcTemplate jdbc;
    @Autowired JourneyInteractiveCompositionService placements;
    @Autowired org.springframework.transaction.support.TransactionTemplate transactions;

    /**
     * {@code identity} is the verified account of {@code studentId}. {@code legacyToken} is a pre-V71
     * device claim of a classmate without an account ({@code deviceStudentId}): a claim never works
     * for a Student linked to an ACTIVE account (hotfix /join, 01/12/2026).
     */
    record Learner(UUID classroomId, UUID studentId, UUID enrollmentId, String legacyToken,
                   StudentAccountService.VerifiedIdentity identity, UUID deviceStudentId) {
        StudyPrincipal device() {
            return new StudyPrincipal(studentId, enrollmentId, classroomId, StudyPrincipal.Role.STUDENT);
        }
    }

    Learner learner() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        var classroom = classrooms.create("Turma I6b " + suffix, "I6B" + suffix);
        classrooms.update(classroom.id(), classroom.name(), classroom.code(), true,
                classroom.themeColor(), classroom.themeIcon(), true);
        var student = students.create("I6B-" + suffix, "Aluno sintético " + suffix, null,
                "aluno." + suffix.toLowerCase() + "@escola.example");
        var enrollment = classrooms.enroll(classroom.id(), student.id());
        var deviceStudent = students.create("I6B-D-" + suffix, "Colega sem conta " + suffix, null);
        var deviceEnrollment = classrooms.enroll(classroom.id(), deviceStudent.id());
        String token = "legacy-" + UUID.randomUUID();
        jdbc.update("""
                insert into enrollment_device_claims
                    (id, enrollment_id, token_hash, created_at, last_used_at, expires_at, scope)
                values (?, ?, ?, now(), now(), ?, 'LEGACY')
                """, UUID.randomUUID(), deviceEnrollment.enrollmentId(), sha256Hex(token),
                Timestamp.from(Instant.now().plus(Duration.ofDays(3))));
        var identity = new StudentAccountService.VerifiedIdentity(StudentAccountService.Method.OIDC,
                "https://accounts.google.com", "synthetic-" + UUID.randomUUID());
        accounts.provisionVerifiedIdentity(identity);
        accounts.claimEnrollmentInviteForVerifiedOidc(
                accounts.issueEnrollmentInvite(enrollment.enrollmentId()).token(),
                identity.issuer(), identity.subject());
        return new Learner(classroom.id(), student.id(), enrollment.enrollmentId(), token, identity,
                deviceStudent.id());
    }

    /** Published Journey whose stages each reference their own Markdown material. */
    JourneyService.JourneyView published(UUID classroomId, String... bodies) {
        var classroom = classroomRepository.findById(classroomId).orElseThrow();
        List<JourneyService.StageInput> stages = new java.util.ArrayList<>();
        for (int i = 0; i < bodies.length; i++) {
            LearningResource material = new LearningResource(classroom, "Material " + i);
            material.update("Material " + i, null, bodies[i], LearningResourceFormat.MARKDOWN,
                    LearningResourceSourceType.MANUAL, null, null);
            stages.add(new JourneyService.StageInput(null, "Etapa " + i, null, null, JourneyUnlockRule.IMMEDIATE,
                    JourneyCompletionRule.MANUAL, null, null, JourneyItemType.CONTENT, materials.save(material).getId()));
        }
        var journey = journeys.create(new JourneyService.JourneyInput(classroomId, "Jornada I6b", null, stages));
        journeys.publish(journey.id());
        return journeys.get(journey.id());
    }

    /**
     * Synthetic state that already exists after publication in ENABLED mode.
     * The configured mode in the consuming test must stay OFF/DELIVERY_ONLY/SUSPENDED.
     * This fixture models a prior deployment, not a public write endpoint.
     * Real publication through the service is tested separately by InteractivePublicationIT.
     */
    JourneyService.JourneyView previouslyPublished(Learner learner, InteractiveResourceService resources) {
        var revision = resources.create(("{\"version\":1,\"title\":\"Revisão publicada\",\"states\":[],\"components\":[{\"id\":\"intro\",\"kind\":\"text\",\"text\":\"Texto fixado\"}]}")
                .getBytes(StandardCharsets.UTF_8));
        var journey = journeys.create(new JourneyService.JourneyInput(learner.classroomId(), "Publicação anterior", null,
                List.of(new JourneyService.StageInput(null, "Simulador", null, null, JourneyUnlockRule.IMMEDIATE,
                        JourneyCompletionRule.MANUAL, null, null, JourneyItemType.CONTENT, null))));
        UUID stage=journey.stages().getFirst().id();
        var current=placements.get(journey.id(),stage);
        placements.replace(journey.id(),stage,new JourneyInteractiveCompositionService.Input(current.updatedAt(),
                List.of(new JourneyInteractiveCompositionService.Binding("main",revision.resourceId(),revision.revision()))));
        transactions.executeWithoutResult(status -> {
            jdbc.queryForObject("select set_config('ramuvi.interactive_publication_v1', ?, true)", String.class, journey.id().toString());
            jdbc.update("update journeys set status='PUBLISHED' where id=?", journey.id());
        });
        return journeys.get(journey.id());
    }

    void addMarker(JourneyService.JourneyView journey, int stage) {
        // Characterize previously persisted malformed legacy state, not the new editor.
        jdbc.update("update journey_stages set resource_snapshot_body=? where id=?", MARKER_BODY, journey.stages().get(stage).id());
    }

    Integer progressRows(UUID stageId) {
        return jdbc.queryForObject("select count(*) from journey_stage_progress where journey_stage_id=?",
                Integer.class, stageId);
    }

    Integer completedRows(UUID stageId) {
        return jdbc.queryForObject("select count(*) from journey_stage_progress where journey_stage_id=? and completed_at is not null",
                Integer.class, stageId);
    }

    static String sha256Hex(String token) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                .digest(token.getBytes(StandardCharsets.UTF_8)));
    }
}
