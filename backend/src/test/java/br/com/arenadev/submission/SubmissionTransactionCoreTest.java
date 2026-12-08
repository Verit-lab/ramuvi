package br.com.arenadev.submission;

import br.com.arenadev.activity.Activity;
import br.com.arenadev.activity.ActivityQuestionRepository;
import br.com.arenadev.activity.ActivityQuestion;
import br.com.arenadev.classroom.Enrollment;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class SubmissionTransactionCoreTest {
    private final ActivitySubmissionRepository submissions = mock(ActivitySubmissionRepository.class);
    private final SubmissionItemRepository items = mock(SubmissionItemRepository.class);
    private final SubmissionProcessEvidenceService evidence = mock(SubmissionProcessEvidenceService.class);
    private final SubmissionDeadlineService deadlines = mock(SubmissionDeadlineService.class);
    private final ObjectiveGradingService grading = mock(ObjectiveGradingService.class);
    private final ActivityQuestionRepository questions = mock(ActivityQuestionRepository.class);
    private final SubmissionItemService service = new SubmissionItemService(submissions, items,
            questions, evidence, deadlines, grading, JsonMapper.builder().build());

    private final UUID activityId = UUID.randomUUID();
    private final UUID enrollmentId = UUID.randomUUID();
    private final UUID submissionId = UUID.randomUUID();
    private final ActivitySubmission submission = mock(ActivitySubmission.class);

    @BeforeEach
    void attempt() {
        Activity activity = mock(Activity.class);
        Enrollment enrollment = mock(Enrollment.class);
        when(activity.getId()).thenReturn(activityId);
        when(enrollment.getId()).thenReturn(enrollmentId);
        when(submission.getId()).thenReturn(submissionId);
        when(submission.getActivity()).thenReturn(activity);
        when(submission.getEnrollment()).thenReturn(enrollment);
        when(submission.getSource()).thenReturn(SubmissionSource.ARENA);
        when(submission.isEditable()).thenReturn(true);
        when(submissions.findLocked(submissionId)).thenReturn(Optional.of(submission));
    }

    @Test
    void authorizedSubmitAfterDeadlineWritesNothingAndNeverExpiresUnderLock() {
        when(submission.getDeadlineAt()).thenReturn(Instant.now().minusSeconds(1));

        assertStatus(HttpStatus.CONFLICT,
                () -> service.submitUnderAuthorization(activityId, enrollmentId, submissionId));

        verify(submission, never()).submit(any());
        verifyNoInteractions(deadlines, grading, evidence);
    }

    @Test
    void authorizedCoreRejectsAnotherEnrollment() {
        assertStatus(HttpStatus.NOT_FOUND,
                () -> service.deleteItemUnderAuthorization(activityId, UUID.randomUUID(), submissionId, UUID.randomUUID()));

        verifyNoInteractions(items, deadlines);
    }

    @Test
    void itemIdTakenByAnotherAttemptIsNotOverwritten() {
        UUID itemId = UUID.randomUUID();
        when(items.findByIdAndSubmissionId(itemId, submissionId)).thenReturn(Optional.empty());
        when(items.existsById(itemId)).thenReturn(true);

        assertStatus(HttpStatus.NOT_FOUND, () -> service.saveItemUnderAuthorization(activityId, enrollmentId,
                submissionId, itemId, new SubmissionItemService.SaveItem(SubmissionItemKind.TEXT, null, 0, "x")));

        verify(items, never()).save(any());
        verifyNoInteractions(evidence);
    }

    @Test
    void confirmedQuestionItemCannotBeMovedOrConvertedToComplementaryContent() {
        UUID itemId = UUID.randomUUID(), first = UUID.randomUUID(), second = UUID.randomUUID();
        ActivityQuestion original = mock(ActivityQuestion.class), different = mock(ActivityQuestion.class);
        when(original.getId()).thenReturn(first);
        when(different.getId()).thenReturn(second);
        Activity activity = submission.getActivity();
        when(different.getActivity()).thenReturn(activity);
        when(questions.findById(second)).thenReturn(Optional.of(different));
        SubmissionItem item = new SubmissionItem(itemId, submission, SubmissionItemKind.QUESTION_RESPONSE, original, 0, "confirmed");
        when(items.findByIdAndSubmissionId(itemId, submissionId)).thenReturn(Optional.of(item));

        assertStatus(HttpStatus.CONFLICT, () -> service.saveItemUnderAuthorization(activityId, enrollmentId,
                submissionId, itemId, new SubmissionItemService.SaveItem(SubmissionItemKind.QUESTION_RESPONSE, second, 1, "changed")));
        assertStatus(HttpStatus.CONFLICT, () -> service.saveItemUnderAuthorization(activityId, enrollmentId,
                submissionId, itemId, new SubmissionItemService.SaveItem(SubmissionItemKind.TEXT, null, 1, "changed")));
        assertEquals(first, item.getQuestion().getId());
        assertEquals("confirmed", item.getContentJson());
        verify(items, never()).flush();
        verifyNoInteractions(evidence);
    }

    @Test
    void legacyEntryDoesNotExpireAnAttemptOfAnotherActivity() {
        when(submissions.findActivityIdOfAttempt(submissionId)).thenReturn(Optional.of(activityId));

        assertStatus(HttpStatus.NOT_FOUND, () -> service.submit(UUID.randomUUID(), submissionId));

        verifyNoInteractions(deadlines);
    }

    private static void assertStatus(HttpStatus status, Runnable call) {
        assertEquals(status, assertThrows(ResponseStatusException.class, call::run).getStatusCode());
    }
}
