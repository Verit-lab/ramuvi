package br.com.arenadev.identity.account;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/student-account/study/activities")
@ConditionalOnProperty(prefix="app.student-identity", name={"oidc.enabled","enrollment-claim-enabled",
        "study-session-enabled","async-activities-enabled"}, havingValue="true")
public class VerifiedStudentActivityCatalogController {
    private final VerifiedStudentActivityCatalogService catalog;
    public VerifiedStudentActivityCatalogController(VerifiedStudentActivityCatalogService catalog) {
        this.catalog=catalog;
    }
    @GetMapping
    public ResponseEntity<VerifiedStudentActivityCatalogService.CatalogPage> list(
            @AuthenticationPrincipal OidcUser principal, @RequestParam(defaultValue="0") int page) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).body(catalog.list(principal,page));
    }
}
