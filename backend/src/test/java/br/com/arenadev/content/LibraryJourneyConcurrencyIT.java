package br.com.arenadev.content;

import br.com.arenadev.classroom.Classroom;
import br.com.arenadev.classroom.ClassroomRepository;
import br.com.arenadev.content.ingestion.ContentIngestionService;
import br.com.arenadev.content.ingestion.ContentIngestionSource;
import br.com.arenadev.content.ingestion.JourneyDraftMaterializationService;
import br.com.arenadev.journey.JourneyRepository;
import br.com.arenadev.journey.JourneyService;
import br.com.arenadev.journey.JourneyStatus;
import br.com.arenadev.shared.ResourceNotFoundException;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.RepeatedTest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * ADR-0084 §Atomicidade: the revision validated at materialization is exactly the revision that
 * is snapshotted, even with a concurrent edit or archive of the Library material (PostgreSQL,
 * {@code SELECT … FOR SHARE}). Also records the (non-idempotent) behaviour of duplicate requests.
 */
@SpringBootTest
class LibraryJourneyConcurrencyIT {
    private static final long HOLD_MS = 800;

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, LibraryJourneyConcurrencyIT.class);
    }

    @Autowired private ContentIngestionService ingestion;
    @Autowired private JourneyDraftMaterializationService materialization;
    @Autowired private LearningResourceService library;
    @Autowired private LearningResourceRepository resources;
    @Autowired private JourneyRepository journeys;
    @Autowired private ClassroomRepository classrooms;
    @Autowired private PlatformTransactionManager transactions;

    private Classroom classroom;
    /**
     * Dedicated threads: the common ForkJoinPool has parallelism 1 on a 2-vCPU CI runner, which
     * would serialize the "concurrent" tasks (barriers never fill, lock tests become vacuous).
     */
    private ExecutorService threads;

    @AfterEach
    void stopThreads() {
        threads.shutdownNow();
    }

    @BeforeEach
    void clean() {
        threads = Executors.newFixedThreadPool(6);
        journeys.deleteAll();
        resources.deleteAll();
        classrooms.deleteAll();
        classroom = classrooms.save(new Classroom("Concorrência", "CONC-" + UUID.randomUUID().toString().substring(0, 6)));
    }

    private static final String BODY_R1 = "# Git\n\nIntro.\n\n## Fundamentos\n\n### Commit\n\nRevisão 1.\n\n### Branch\n\nRevisão 1.";

    private LearningResourceService.ResourceView material() {
        return library.createLibrary(new LearningResourceService.LibraryResourceInput("Git", null, BODY_R1,
                LearningResourceFormat.MARKDOWN, LearningResourceSourceType.MANUAL, null, null, null, List.of(), "pt-BR"));
    }

    private void edit(UUID id) {
        library.updateLibrary(id, new LearningResourceService.LibraryResourceInput("Git", null, BODY_R1.replace("Revisão 1.", "Revisão 2."),
                LearningResourceFormat.MARKDOWN, LearningResourceSourceType.MANUAL, null, null, null, List.of(), "pt-BR"));
    }

    private ContentIngestionService.DraftView draft(UUID id, ContentIngestionService.LibraryOrganization organization) {
        return ingestion.preview(new ContentIngestionService.PreviewRequest(classroom.getId(), ContentIngestionSource.LIBRARY,
                null, null, null, null, null, null, id, organization));
    }

    private JourneyService.JourneyView materialize(ContentIngestionService.DraftView draft) {
        return materialization.materialize(new JourneyDraftMaterializationService.MaterializeRequest(classroom.getId(), draft));
    }

    private TransactionTemplate tx() {
        return new TransactionTemplate(transactions);
    }

    /** Snapshot (revision, body) of every stage of a Journey, read in its own transaction. */
    private List<String> snapshots(UUID journeyId) {
        return tx().execute(status -> journeys.findById(journeyId).orElseThrow().getStages().stream()
                .map(stage -> stage.getResourceSnapshotRevision() + "|" + stage.getResourceSnapshotBody()).toList());
    }

    @Test
    void anEditWaitsForAnInFlightMaterializationThatSnapshotsTheValidatedRevision() throws Exception {
        var material = material();
        var whole = draft(material.id(), ContentIngestionService.LibraryOrganization.WHOLE);
        CountDownLatch locked = new CountDownLatch(1);
        AtomicLong materializationCommittedAt = new AtomicLong();

        CompletableFuture<JourneyService.JourneyView> created = CompletableFuture.supplyAsync(() -> {
            JourneyService.JourneyView view = tx().execute(status -> {
                JourneyService.JourneyView inner = materialize(whole);
                locked.countDown();
                sleep(HOLD_MS);
                return inner;
            });
            materializationCommittedAt.set(System.nanoTime());
            return view;
        }, threads);
        assertThat(locked.await(10, TimeUnit.SECONDS)).isTrue();
        CompletableFuture<Long> edited = CompletableFuture.supplyAsync(() -> {
            edit(material.id());
            return System.nanoTime();
        }, threads);

        JourneyService.JourneyView view = created.get(20, TimeUnit.SECONDS);
        long editCommittedAt = edited.get(20, TimeUnit.SECONDS);
        assertThat(editCommittedAt).as("the edit waited for the materialization to commit")
                .isGreaterThanOrEqualTo(materializationCommittedAt.get());
        assertThat(snapshots(view.id())).containsExactly("1|" + BODY_R1);
        assertThat(resources.findById(material.id()).orElseThrow().getRevision()).isEqualTo(2);
    }

    @Test
    void aMaterializationThatWaitsForAnEditReadsTheCommittedRevisionAndRefusesTheStalePreview() throws Exception {
        var material = material();
        var stale = draft(material.id(), ContentIngestionService.LibraryOrganization.STRUCTURED);
        CountDownLatch editing = new CountDownLatch(1);

        CompletableFuture<Void> edit = CompletableFuture.runAsync(() -> tx().executeWithoutResult(status -> {
            edit(material.id());
            resources.flush();
            editing.countDown();
            sleep(HOLD_MS);
        }), threads);
        assertThat(editing.await(10, TimeUnit.SECONDS)).isTrue();
        CompletableFuture<Throwable> attempt = CompletableFuture.supplyAsync(() -> {
            try {
                materialize(stale);
                return null;
            } catch (RuntimeException refused) {
                return refused;
            }
        }, threads);

        edit.get(20, TimeUnit.SECONDS);
        assertThat(attempt.get(20, TimeUnit.SECONDS)).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Gere a prévia novamente");
        assertThat(journeys.findByClassroomIdOrderByUpdatedAtDesc(classroom.getId())).isEmpty();
        assertThat(resources.findByClassroomIdOrderByUpdatedAtDesc(classroom.getId())).isEmpty();
    }

    @Test
    void aMaterializationThatWaitsForAnArchiveIsRefusedWithoutPartialData() throws Exception {
        var material = material();
        var whole = draft(material.id(), ContentIngestionService.LibraryOrganization.WHOLE);
        CountDownLatch archiving = new CountDownLatch(1);

        CompletableFuture<Void> archive = CompletableFuture.runAsync(() -> tx().executeWithoutResult(status -> {
            library.archiveLibrary(material.id());
            resources.flush();
            archiving.countDown();
            sleep(HOLD_MS);
        }), threads);
        assertThat(archiving.await(10, TimeUnit.SECONDS)).isTrue();
        CompletableFuture<Throwable> attempt = CompletableFuture.supplyAsync(() -> {
            try {
                materialize(whole);
                return null;
            } catch (RuntimeException refused) {
                return refused;
            }
        }, threads);

        archive.get(20, TimeUnit.SECONDS);
        assertThat(attempt.get(20, TimeUnit.SECONDS)).isInstanceOf(ResourceNotFoundException.class);
        assertThat(journeys.findByClassroomIdOrderByUpdatedAtDesc(classroom.getId())).isEmpty();
    }

    /** Uncoordinated races: every outcome is either a consistent snapshot of the previewed revision or a refusal. */
    @RepeatedTest(8)
    void racingEditsAndArchivesNeverProduceAMixedSnapshot() throws Exception {
        var material = material();
        var whole = draft(material.id(), ContentIngestionService.LibraryOrganization.WHOLE);
        var structured = draft(material.id(), ContentIngestionService.LibraryOrganization.STRUCTURED);
        CyclicBarrier start = new CyclicBarrier(4);
        List<CompletableFuture<Object>> outcomes = new ArrayList<>();
        for (var candidate : List.of(whole, structured)) {
            outcomes.add(CompletableFuture.supplyAsync(() -> {
                await(start);
                try {
                    return materialize(candidate);
                } catch (IllegalStateException | ResourceNotFoundException refused) {
                    return refused;
                }
            }, threads));
        }
        outcomes.add(CompletableFuture.supplyAsync(() -> {
            await(start);
            try {
                edit(material.id());
                return "edited";
            } catch (ResourceNotFoundException archivedFirst) {
                return archivedFirst; // the archive won the race: editing an archived material is refused
            }
        }, threads));
        outcomes.add(CompletableFuture.supplyAsync(() -> {
            await(start);
            try {
                library.archiveLibrary(material.id());
                return "archived";
            } catch (RuntimeException alreadyGone) {
                return alreadyGone;
            }
        }, threads));

        for (CompletableFuture<Object> outcome : outcomes) {
            Object result = outcome.get(30, TimeUnit.SECONDS);
            if (result instanceof JourneyService.JourneyView view) {
                assertThat(view.status()).isEqualTo(JourneyStatus.DRAFT);
                // Linked stages snapshot revision 1 with revision-1 text; structured copies carry r1 provenance.
                for (String snapshot : snapshots(view.id())) {
                    assertThat(snapshot).startsWith("1|").doesNotContain("Revisão 2.");
                }
                tx().executeWithoutResult(status -> journeys.findById(view.id()).orElseThrow().getStages().stream()
                        .map(stage -> stage.getLearningResource())
                        .filter(resource -> !resource.getId().equals(material.id()))
                        .forEach(copy -> {
                            assertThat(copy.getSourceReference()).isEqualTo(
                                    JourneyDraftMaterializationService.libraryReference(material.id(), 1));
                            assertThat(copy.getBody()).doesNotContain("Revisão 2.");
                        }));
            }
        }
    }

    @Test
    void duplicateRequestsAreNotIdempotentButCreateIndependentDraftsWithoutTouchingTheMaterial() throws Exception {
        var material = material();
        var whole = draft(material.id(), ContentIngestionService.LibraryOrganization.WHOLE);
        CyclicBarrier start = new CyclicBarrier(2);
        List<CompletableFuture<JourneyService.JourneyView>> requests = List.of(
                CompletableFuture.supplyAsync(() -> { await(start); return materialize(whole); }, threads),
                CompletableFuture.supplyAsync(() -> { await(start); return materialize(whole); }, threads));

        List<UUID> created = new ArrayList<>();
        for (var request : requests) created.add(request.get(20, TimeUnit.SECONDS).id());

        // Shared row locks are compatible: no deadlock, no refusal. Each request is a separate DRAFT
        // (never published, no enrollment or progress), and the material is unchanged.
        assertThat(created).doesNotHaveDuplicates();
        assertThat(journeys.findByClassroomIdOrderByUpdatedAtDesc(classroom.getId()))
                .hasSize(2).allSatisfy(journey -> assertThat(journey.getStatus()).isEqualTo(JourneyStatus.DRAFT));
        var unchanged = resources.findById(material.id()).orElseThrow();
        assertThat(unchanged.getRevision()).isEqualTo(1);
        assertThat(unchanged.isLibraryVisible()).isTrue();
    }

    private static void sleep(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interrupted);
        }
    }

    private static void await(CyclicBarrier barrier) {
        try {
            barrier.await(10, TimeUnit.SECONDS);
        } catch (Exception failure) {
            throw new IllegalStateException(failure);
        }
    }
}
