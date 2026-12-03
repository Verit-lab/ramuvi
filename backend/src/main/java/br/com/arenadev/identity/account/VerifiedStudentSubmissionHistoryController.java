package br.com.arenadev.identity.account;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/student-account/study/submissions")
@ConditionalOnProperty(prefix = "app.student-identity",
        name = {"oidc.enabled", "enrollment-claim-enabled", "study-session-enabled"}, havingValue = "true")
public class VerifiedStudentSubmissionHistoryController {
    private final VerifiedStudentSubmissionHistoryService history;

    public VerifiedStudentSubmissionHistoryController(VerifiedStudentSubmissionHistoryService history) {
        this.history = history;
    }

    @GetMapping
    public ResponseEntity<VerifiedStudentSubmissionHistoryService.HistoryPage> list(
            @AuthenticationPrincipal OidcUser principal, @RequestParam(defaultValue = "0") int page) {
        var id = StudentEnrollmentClaimController.requireOidc(principal);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
                .body(history.list(id.issuer(), id.subject(), page));
    }
}
