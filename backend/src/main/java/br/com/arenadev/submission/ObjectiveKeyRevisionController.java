package br.com.arenadev.submission;

import org.springframework.web.bind.annotation.*;
import java.security.Principal;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/activities/{activityId}/objective-keys")
public class ObjectiveKeyRevisionController {
    private final ObjectiveKeyRevisionService service;
    public ObjectiveKeyRevisionController(ObjectiveKeyRevisionService service) { this.service=service; }

    @PostMapping("/{questionId}/preview")
    public ObjectiveKeyRevisionService.Impact preview(@PathVariable UUID activityId, @PathVariable UUID questionId,
            @RequestBody ObjectiveKeyRevisionService.Change change) {
        return service.preview(activityId,questionId,change);
    }

    public record ApplyInput(Object answer, boolean annulled, int expectedRevision, String fingerprint, String reason) {}
    @PostMapping("/{questionId}/apply")
    public ObjectiveKeyRevisionService.Applied apply(@PathVariable UUID activityId, @PathVariable UUID questionId,
            @RequestBody ApplyInput input, Principal principal) {
        return service.apply(activityId,questionId,new ObjectiveKeyRevisionService.Change(input.answer(),input.annulled(),input.expectedRevision()),
                input.fingerprint(),input.reason(),principal.getName());
    }

    @GetMapping("/history")
    public List<ObjectiveKeyRevisionService.History> history(@PathVariable UUID activityId) { return service.history(activityId); }
    @GetMapping("/history/{revisionId}/scores")
    public List<ObjectiveKeyRevisionService.ScoreChange> scoreHistory(@PathVariable UUID activityId,@PathVariable UUID revisionId) { return service.scoreHistory(activityId,revisionId); }
    @GetMapping("/statistics")
    public List<ObjectiveKeyRevisionService.QuestionStats> statistics(@PathVariable UUID activityId) { return service.statistics(activityId); }
}
