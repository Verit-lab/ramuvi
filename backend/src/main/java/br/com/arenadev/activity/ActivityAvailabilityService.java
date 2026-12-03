package br.com.arenadev.activity;

import br.com.arenadev.identity.account.AsyncActivityAccessPolicy;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.Instant;
import java.util.Objects;
import java.util.UUID;

@Service
public class ActivityAvailabilityService {
    private final ActivityRepository activities;
    private final ActivityAvailabilityRepository availability;
    private final AsyncActivityAccessPolicy policy;

    public ActivityAvailabilityService(ActivityRepository activities, ActivityAvailabilityRepository availability,
                                       AsyncActivityAccessPolicy policy) {
        this.activities = activities;
        this.availability = availability;
        this.policy = policy;
    }

    // ADR-0053: single teacher operator. No claim of ownership between multiple teachers.
    private String requireTeacher(Authentication actor) {
        if (!policy.enabled()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        if (actor == null || !actor.isAuthenticated() ||
                actor.getAuthorities().stream().noneMatch(a -> a.getAuthority().equals("ROLE_TEACHER"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        return actor.getName();
    }

    @Transactional(readOnly = true)
    public View get(UUID id, Authentication actor) {
        requireTeacher(actor);
        Activity activity = activities.findById(id).orElseThrow(ActivityAvailabilityService::missing);
        return view(activity, availability.findByActivityId(id).orElse(null), Instant.now());
    }

    @Transactional
    public View publish(UUID id, Publication input, Authentication actor) {
        String author = requireTeacher(actor);
        // Serialize publication and withdrawal even when the availability row does not exist yet.
        Activity activity = activities.findLocked(id).orElseThrow(ActivityAvailabilityService::missing);
        if (availability.findByActivityId(id).isPresent()) throw conflict("Já existe uma publicação. Atualize a consulta.");
        if (!canPublish(activity)) throw conflict("Salve uma atividade interna com questões em uma turma ativa e com estudos habilitados.");
        if (input == null) throw new IllegalArgumentException("Informe a configuração de disponibilidade.");
        Instant now = Instant.now();
        var row = availability.saveAndFlush(new ActivityAvailability(activity, now, input.opensAt(), input.closesAt(), author));
        return view(activity, row, now);
    }

    @Transactional
    public View revoke(UUID id, Long expectedVersion, Authentication actor) {
        String author = requireTeacher(actor);
        Activity activity = activities.findLocked(id).orElseThrow(ActivityAvailabilityService::missing);
        var row = availability.findByActivityId(id).orElseThrow(ActivityAvailabilityService::missing);
        if (expectedVersion == null || !Objects.equals(expectedVersion, row.getVersion())) {
            throw conflict("A disponibilização foi alterada. Atualize a consulta.");
        }
        Instant now = Instant.now();
        row.revoke(now, author);
        availability.flush();
        return view(activity, row, now);
    }

    private boolean canPublish(Activity activity) {
        return activity.getResourceKind() == ActivityResourceKind.INTERNAL
                && activity.getClassroom().isActive() && activity.getClassroom().isStudentStudyAccessEnabled()
                && !activity.getQuestions().isEmpty();
    }

    private View view(Activity activity, ActivityAvailability row, Instant now) {
        var window = row == null ? new ActivityAvailabilityWindow(activity.getId(), null, null, null, null) : row.window();
        return new View(window.stateAt(now), window.publishedAt(), window.opensAt(), window.closesAt(),
                window.revokedAt(), row == null ? null : row.getVersion(), row == null && canPublish(activity), now);
    }

    private static ResponseStatusException missing() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Atividade ou disponibilização não encontrada.");
    }
    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }

    public record Publication(Instant opensAt, Instant closesAt) {}
    public record View(ActivityAvailabilityWindow.State state, Instant publishedAt, Instant opensAt,
                       Instant closesAt, Instant revokedAt, Long version, boolean canPublish, Instant serverNow) {}
}
