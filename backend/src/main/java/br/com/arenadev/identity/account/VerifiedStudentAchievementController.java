package br.com.arenadev.identity.account;

import br.com.arenadev.achievement.AchievementService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

/** Account-scoped milestones; no client-supplied student or device credential. */
@RestController
@RequestMapping("/api/student-account/study/achievements")
@ConditionalOnProperty(prefix = "app.student-identity",
        name = {"oidc.enabled", "enrollment-claim-enabled", "study-session-enabled"}, havingValue = "true")
public class VerifiedStudentAchievementController {
    private final StudentAccountService accounts;
    private final AchievementService achievements;

    public VerifiedStudentAchievementController(StudentAccountService accounts, AchievementService achievements) {
        this.accounts = accounts;
        this.achievements = achievements;
    }

    @GetMapping
    public ResponseEntity<AchievementService.AchievementSummary> list(@AuthenticationPrincipal OidcUser principal) {
        var id = StudentEnrollmentClaimController.requireOidc(principal);
        var account = accounts.findActiveVerifiedOidcAccount(id.issuer(), id.subject())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "A identidade verificada não está ativa."));
        if (account.studentId() == null) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Vincule sua conta a uma turma para consultar suas conquistas.");
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate())
                .body(achievements.list(account.studentId()));
    }
}
