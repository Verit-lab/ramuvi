package br.com.arenadev.identity.account;

import br.com.arenadev.submission.ParticipantActivityProjection.ActivityCard;
import br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** Account runner. Identity and enrollment come only from the session; no outer transaction here. */
@RestController
@RequestMapping("/api/student-account/study/activities/{activityId}")
@ConditionalOnProperty(prefix="app.student-identity", name={"oidc.enabled","enrollment-claim-enabled",
        "study-session-enabled","async-activities-enabled"}, havingValue="true")
public class VerifiedStudentActivityRunnerController {
    private final VerifiedStudentActivityViewService views;
    private final VerifiedStudentActivityRunnerService runner;
    private final StudentAccountService accounts;

    public VerifiedStudentActivityRunnerController(VerifiedStudentActivityViewService views,
                                                   VerifiedStudentActivityRunnerService runner, StudentAccountService accounts) {
        this.views = views;
        this.runner = runner;
        this.accounts = accounts;
    }

    @GetMapping
    public ResponseEntity<ActivityCard> view(@AuthenticationPrincipal OidcUser principal,
                                             @RequestHeader(value="X-Expected-Student-Account", required=false) UUID expectedAccount,
                                             @PathVariable UUID activityId) {
        checkAccount(principal, expectedAccount);
        return privateResponse(views.view(principal, activityId));
    }

    @PostMapping("/start")
    public ResponseEntity<ActivityCard> start(@AuthenticationPrincipal OidcUser principal,
                                             @RequestHeader(value="X-Expected-Student-Account", required=false) UUID expectedAccount,
                                              @PathVariable UUID activityId) {
        checkAccount(principal, expectedAccount);
        return privateResponse(runner.start(principal, activityId));
    }

    @PutMapping("/submissions/{submissionId}/items/{itemId}")
    public ResponseEntity<ActivityCard> save(@AuthenticationPrincipal OidcUser principal,
                                             @RequestHeader(value="X-Expected-Student-Account", required=false) UUID expectedAccount,
                                             @PathVariable UUID activityId, @PathVariable UUID submissionId,
                                             @PathVariable UUID itemId, @RequestBody SaveItemRequest request) {
        checkAccount(principal, expectedAccount);
        return privateResponse(runner.save(principal, activityId, submissionId, itemId, request));
    }

    @PostMapping("/submissions/{submissionId}/submit")
    public ResponseEntity<ActivityCard> submit(@AuthenticationPrincipal OidcUser principal,
                                             @RequestHeader(value="X-Expected-Student-Account", required=false) UUID expectedAccount,
                                               @PathVariable UUID activityId, @PathVariable UUID submissionId) {
        checkAccount(principal, expectedAccount);
        return privateResponse(runner.submit(principal, activityId, submissionId));
    }

    @PostMapping("/submissions/{submissionId}/evidence/paste")
    public ResponseEntity<Void> paste(@AuthenticationPrincipal OidcUser principal,
                                             @RequestHeader(value="X-Expected-Student-Account", required=false) UUID expectedAccount,
                                      @PathVariable UUID activityId, @PathVariable UUID submissionId,
                                      @RequestBody PasteRequest request) {
        checkAccount(principal, expectedAccount);
        runner.paste(principal, activityId, submissionId, request.itemId(), request.characterCount());
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore().cachePrivate()).build();
    }

    // Optional consistency precondition for the browser's pinned session. It never grants access.
    private void checkAccount(OidcUser principal, UUID expectedAccount) {
        if (expectedAccount == null) return;
        var identity = StudentEnrollmentClaimController.requireOidc(principal);
        var account = accounts.findActiveVerifiedOidcAccount(identity.issuer(), identity.subject())
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.UNAUTHORIZED));
        if (!expectedAccount.equals(account.accountId()))
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.UNAUTHORIZED,
                    "A conta desta atividade mudou.");
    }

    private static ResponseEntity<ActivityCard> privateResponse(ActivityCard card) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).body(card);
    }

    public record PasteRequest(UUID itemId, int characterCount) {}
}
