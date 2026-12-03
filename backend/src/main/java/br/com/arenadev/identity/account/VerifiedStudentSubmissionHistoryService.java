package br.com.arenadev.identity.account;

import br.com.arenadev.submission.*;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class VerifiedStudentSubmissionHistoryService {
    private static final int PAGE_SIZE = 25;
    private final StudentAccountService accounts;
    private final ActivitySubmissionRepository submissions;
    private final SubmissionAssessmentRepository assessments;
    private final PublishedSubmissionFeedback feedback;

    public VerifiedStudentSubmissionHistoryService(StudentAccountService accounts,
            ActivitySubmissionRepository submissions, SubmissionAssessmentRepository assessments,
            PublishedSubmissionFeedback feedback) {
        this.accounts = accounts;
        this.submissions = submissions;
        this.assessments = assessments;
        this.feedback = feedback;
    }

    @Transactional(readOnly = true, isolation = org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public HistoryPage list(String issuer, String subject, int page) {
        if (page < 0 || page > 10000) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Página inválida.");
        var account = accounts.findActiveVerifiedOidcAccount(issuer, subject)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Identidade não autorizada."));
        if (account.studentId() == null) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vincule sua conta a uma turma.");
        // Bound the amount of history exposed per request.
        var rows = submissions.findStudentHistory(account.studentId(),
                PageRequest.of(page, PAGE_SIZE));
        // A bounded extra lookup only when a page is full. No aggregate or client-supplied student ID.
        boolean hasNext = rows.size() == PAGE_SIZE && page < 10000
                && !submissions.findStudentHistory(account.studentId(), PageRequest.of(page + 1, PAGE_SIZE)).isEmpty();
        return new HistoryPage(rows.stream().map(s -> {
            var published = feedback.view(s, assessments.findBySubmissionId(s.getId()).orElse(null));
            return new HistoryItem(s.getId(), s.getActivity().getTitle(), s.getEnrollment().getClassroom().getName(),
                    s.getStatus(), s.getAttemptNumber(), s.getSubmittedAt(), published.publishedFeedback(),
                    published.feedbackPublishedAt(), published.publishedScore());
        }).toList(), page, hasNext);
    }

    public record HistoryPage(List<HistoryItem> items, int page, boolean hasNext) {}
    public record HistoryItem(UUID id, String title, String classroomName, ActivitySubmissionStatus submissionStatus,
            int attemptNumber, Instant submittedAt, String publishedFeedback, Instant feedbackPublishedAt,
            PublishedSubmissionFeedback.Score publishedScore) {}
}
