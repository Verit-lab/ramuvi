package br.com.arenadev.identity.account;

import br.com.arenadev.activity.*;
import br.com.arenadev.classroom.*;
import br.com.arenadev.study.StudyAccessPolicy;
import br.com.arenadev.submission.*;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.server.ResponseStatusException;
import java.time.Instant;
import java.util.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class AsyncActivityAccessPolicyTest {
    private static final String ISSUER = "https://accounts.google.com";
    private static final String SUBJECT = "verified-subject";
    private final Instant now = Instant.parse("2026-12-03T12:00:00Z");
    private final UUID studentId = UUID.randomUUID(), activityId = UUID.randomUUID(),
            roomId = UUID.randomUUID(), enrollmentId = UUID.randomUUID();
    private final StudentAccountService accounts = mock(StudentAccountService.class);
    private final ActivityRepository activities = mock(ActivityRepository.class);
    private final EnrollmentRepository enrollments = mock(EnrollmentRepository.class);
    private final StudyAccessPolicy study = new StudyAccessPolicy(enrollments);
    private final Activity activity = mock(Activity.class);
    private final Classroom classroom = mock(Classroom.class);
    private final Student student = mock(Student.class);
    private final Enrollment enrollment = mock(Enrollment.class);
    private final ActivityAvailabilityWindow available = new ActivityAvailabilityWindow(activityId, now.minusSeconds(30), null, now.plusSeconds(60), null);

    @BeforeEach void fixture() {
        when(accounts.findActiveVerifiedOidcAccount(ISSUER, SUBJECT))
                .thenReturn(Optional.of(new StudentAccountService.AccountView(UUID.randomUUID(), studentId)));
        when(activities.findById(activityId)).thenReturn(Optional.of(activity));
        when(activity.getId()).thenReturn(activityId);
        when(activity.getResourceKind()).thenReturn(ActivityResourceKind.INTERNAL);
        when(activity.getClassroom()).thenReturn(classroom);
        when(classroom.getId()).thenReturn(roomId);
        when(classroom.isActive()).thenReturn(true);
        when(classroom.isStudentStudyAccessEnabled()).thenReturn(true);
        when(student.isActive()).thenReturn(true);
        when(enrollment.getId()).thenReturn(enrollmentId);
        when(enrollment.isActive()).thenReturn(true);
        when(enrollment.getStudent()).thenReturn(student);
        when(enrollment.getClassroom()).thenReturn(classroom);
        when(enrollments.findByStudentIdAndClassroomIdAndActiveTrue(studentId,roomId))
                .thenReturn(Optional.of(enrollment));
    }

    private AsyncActivityAccessPolicy policy(boolean async, boolean oidc, boolean claim, boolean studySession) {
        return new AsyncActivityAccessPolicy(accounts, activities, enrollments, study, async, oidc, claim, studySession);
    }
    private AsyncActivityAccessPolicy on() { return policy(true,true,true,true); }

    private OidcUser principal(String role) {
        var token = new OidcIdToken("test-token", now.minusSeconds(60), now.plusSeconds(300),
                Map.of("iss", ISSUER, "sub", SUBJECT));
        return new DefaultOidcUser(List.of(new SimpleGrantedAuthority(role)), token);
    }

    private void denied(org.assertj.core.api.ThrowableAssert.ThrowingCallable action, HttpStatus status) {
        assertThatThrownBy(action).isInstanceOfSatisfying(ResponseStatusException.class,
                e -> assertThat(e.getStatusCode()).isEqualTo(status));
    }

    @Test void everyFlagDependencyFailsClosedBeforeRepositoryAccess() {
        for (var p : List.of(policy(false,true,true,true), policy(true,false,true,true),
                policy(true,true,false,true), policy(true,true,true,false))) {
            assertThat(p.enabled()).isFalse();
            denied(() -> p.requireAvailable(principal("ROLE_STUDENT"),activityId,available,now),HttpStatus.NOT_FOUND);
        }
        verifyNoInteractions(accounts,activities,enrollments);
    }

    @Test void absenceOfOidcOrStudentRoleDoesNotReachRepositories() {
        denied(() -> on().requireAvailable(null,activityId,available,now),HttpStatus.UNAUTHORIZED);
        denied(() -> on().requireAvailable(principal("ROLE_TEACHER"),activityId,available,now),HttpStatus.FORBIDDEN);
        verifyNoInteractions(accounts,activities,enrollments);
    }

    @Test void currentAccountDeterminesEnrollmentAndNoClientStudentIdIsAccepted() {
        var context = on().requireAvailable(principal("ROLE_STUDENT"),activityId,available,now);
        assertThat(context).isEqualTo(new AsyncActivityAccessPolicy.Context(activityId,enrollmentId,studentId));
        verify(accounts).findActiveVerifiedOidcAccount(ISSUER,SUBJECT);
        verify(enrollments).findByStudentIdAndClassroomIdAndActiveTrue(studentId,roomId);
    }

    @Test void externalActivitiesAreNotDeliveredByTheInternalRunner() {
        when(activity.getResourceKind()).thenReturn(ActivityResourceKind.EXTERNAL);
        denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,available,now),HttpStatus.NOT_FOUND);
        verifyNoInteractions(enrollments);
    }

    @Test void revokedAndUnlinkedAccountCannotAccess() {
        when(accounts.findActiveVerifiedOidcAccount(ISSUER,SUBJECT)).thenReturn(Optional.empty());
        denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,available,now),HttpStatus.UNAUTHORIZED);
        when(accounts.findActiveVerifiedOidcAccount(ISSUER,SUBJECT))
                .thenReturn(Optional.of(new StudentAccountService.AccountView(UUID.randomUUID(),null)));
        denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,available,now),HttpStatus.FORBIDDEN);
        verifyNoInteractions(activities,enrollments);
    }

    @Test void missingOrInactiveEnrollmentAndStudyGateAreDenied() {
        when(enrollments.findByStudentIdAndClassroomIdAndActiveTrue(studentId,roomId)).thenReturn(Optional.empty());
        denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,available,now),HttpStatus.NOT_FOUND);
        when(enrollments.findByStudentIdAndClassroomIdAndActiveTrue(studentId,roomId)).thenReturn(Optional.of(enrollment));
        when(enrollment.isActive()).thenReturn(false);
        denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,available,now),HttpStatus.NOT_FOUND);
        when(enrollment.isActive()).thenReturn(true);
        when(classroom.isStudentStudyAccessEnabled()).thenReturn(false);
        denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,available,now),HttpStatus.NOT_FOUND);
        when(classroom.isStudentStudyAccessEnabled()).thenReturn(true);
        when(classroom.isActive()).thenReturn(false);
        denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,available,now),HttpStatus.NOT_FOUND);
        when(classroom.isActive()).thenReturn(true);
        when(student.isAnonymized()).thenReturn(true);
        denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,available,now),HttpStatus.NOT_FOUND);
        when(student.isAnonymized()).thenReturn(false);
        when(student.isActive()).thenReturn(false);
        denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,available,now),HttpStatus.NOT_FOUND);
    }

    @Test void unpublishedScheduledClosedRevokedOrUnrelatedWindowNeverAuthorizes() {
        for (var window : List.of(
                new ActivityAvailabilityWindow(activityId,null,null,null,null),
                new ActivityAvailabilityWindow(activityId,now.minusSeconds(1),now.plusSeconds(1),null,null),
                new ActivityAvailabilityWindow(activityId,now.minusSeconds(1),null,now,null),
                new ActivityAvailabilityWindow(activityId,now.minusSeconds(1),null,null,now),
                new ActivityAvailabilityWindow(UUID.randomUUID(),now.minusSeconds(1),null,null,null))) {
            denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,window,now),HttpStatus.NOT_FOUND);
        }
        denied(() -> on().requireAvailable(principal("ROLE_STUDENT"),activityId,null,now),HttpStatus.NOT_FOUND);
    }

    @Test void attemptsAreCheckedAgainstFreshIdentityAndPersistedDeadline() {
        var submission = mock(ActivitySubmission.class);
        when(submission.getActivity()).thenReturn(activity);
        when(submission.getEnrollment()).thenReturn(enrollment);
        when(submission.getSource()).thenReturn(SubmissionSource.ARENA);
        when(submission.isEditable()).thenReturn(true);
        when(submission.getDeadlineAt()).thenReturn(now.plusSeconds(10));
        assertThat(on().requireWritableAttempt(principal("ROLE_STUDENT"),activityId,available,submission,now).enrollmentId())
                .isEqualTo(enrollmentId);
        denied(() -> on().requireWritableAttempt(principal("ROLE_STUDENT"),activityId,available,submission,now.plusSeconds(10)),HttpStatus.CONFLICT);
        var other = mock(Enrollment.class);
        when(other.getId()).thenReturn(UUID.randomUUID());
        when(submission.getEnrollment()).thenReturn(other);
        denied(() -> on().requireWritableAttempt(principal("ROLE_STUDENT"),activityId,available,submission,now),HttpStatus.NOT_FOUND);
        when(submission.getEnrollment()).thenReturn(enrollment);
        when(submission.getSource()).thenReturn(SubmissionSource.EXTERNAL);
        denied(() -> on().requireWritableAttempt(principal("ROLE_STUDENT"),activityId,available,submission,now),HttpStatus.NOT_FOUND);
        when(submission.getSource()).thenReturn(SubmissionSource.ARENA);
        when(submission.isEditable()).thenReturn(false);
        denied(() -> on().requireWritableAttempt(principal("ROLE_STUDENT"),activityId,available,submission,now),HttpStatus.CONFLICT);
        when(accounts.findActiveVerifiedOidcAccount(ISSUER,SUBJECT)).thenReturn(Optional.empty());
        denied(() -> on().requireWritableAttempt(principal("ROLE_STUDENT"),activityId,available,submission,now),HttpStatus.UNAUTHORIZED);
        verify(submission,never()).submit(any());
    }
}
