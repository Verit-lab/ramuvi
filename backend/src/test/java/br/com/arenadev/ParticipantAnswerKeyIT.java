package br.com.arenadev;

import br.com.arenadev.activity.ActivityService;
import br.com.arenadev.activity.ActivityService.ActivityInput;
import br.com.arenadev.activity.ActivityService.QuestionInput;
import br.com.arenadev.activity.ActivityService.QuestionOptionInput;
import br.com.arenadev.activity.QuestionDifficulty;
import br.com.arenadev.activity.QuestionType;
import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.submission.OptionIdCipher;
import br.com.arenadev.submission.SubmissionReviewService;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Gabarito protegido: os endpoints de atividade do participante nunca devolvem
 * gabarito nem os ids originais das alternativas, e a resposta enviada com id
 * opaco é gravada com o id original.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ParticipantAnswerKeyIT {
    private static final List<String> ORIGINAL_IDS = List.of("A", "B", "C", "D");
    private static final List<String> FORBIDDEN = List.of(
            "answerJson", "expectedAnswer", "explanation", "evaluationCriteria", "\"answer\"",
            "Explicação secreta", "Resposta esperada secreta", "Critério secreto"
    );

    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, ParticipantAnswerKeyIT.class);
    }

    @LocalServerPort
    private int port;

    @Autowired
    private ClassroomService classroomService;

    @Autowired
    private StudentService studentService;

    @Autowired
    private SessionService sessionService;

    @Autowired
    private SessionJoinService joinService;

    @Autowired
    private ActivityService activityService;

    @Autowired
    private SubmissionReviewService reviewService;

    @Autowired
    private br.com.arenadev.submission.AssessmentRubricService rubricService;

    @Autowired
    private br.com.arenadev.submission.AssessmentFeedbackService feedbackService;

    @Autowired
    private OptionIdCipher optionIds;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private JsonMapper json;

    private final HttpClient client = HttpClient.newHttpClient();

    @Test
    void participantEndpointsNeverExposeTheAnswerKeyOrOriginalOptionIds() throws Exception {
        Fixture fixture = fixture(2);
        String token = fixture.tokens().getFirst();

        String beforeStart = get(fixture, token);
        assertNoAnswerKey(beforeStart);
        assertThat(question(card(beforeStart, fixture.activityId()), "MULTIPLE_CHOICE").get("options"))
                .as("alternativas só depois de iniciar a tentativa").isNull();

        String started = post(fixture, token, "/" + fixture.activityId() + "/start");
        assertNoAnswerKey(started);
        Map<String, Object> card = parse(started);
        UUID submissionId = UUID.fromString((String) card.get("submissionId"));
        Map<String, Object> multipleChoice = question(card, "MULTIPLE_CHOICE");
        List<String> opaqueIds = optionIdsOf(multipleChoice);
        assertThat(opaqueIds).hasSize(4).doesNotHaveDuplicates()
                .allSatisfy(id -> assertThat(id).hasSize(10).isNotIn(ORIGINAL_IDS));
        List<String> booleanIds = optionIdsOf(question(card, "TRUE_FALSE"));
        assertThat(booleanIds).hasSize(2).doesNotHaveDuplicates()
                .allSatisfy(id -> assertThat(id).hasSize(10).isNotIn("true", "false"));

        assertThat(optionIdsOf(question(card(get(fixture, token), fixture.activityId()), "MULTIPLE_CHOICE")))
                .as("a mesma tentativa recebe sempre os mesmos ids").isEqualTo(opaqueIds);

        UUID questionId = UUID.fromString((String) multipleChoice.get("id"));
        String opaqueB = opaqueIdFor(multipleChoice, "Alternativa B");
        assertThat(opaqueB).isEqualTo(optionIds.opaque(submissionId, questionId, "B"));

        String saved = save(fixture, token, submissionId, questionId, opaqueB);
        assertNoAnswerKey(saved);
        assertThat(itemValue(parse(saved), questionId)).isEqualTo(opaqueB);
        assertThat(jdbc.queryForObject(
                "select content_json from submission_items where submission_id = ? and question_id = ?",
                String.class, submissionId, questionId
        )).contains("\"value\":\"B\"");

        String submitted = post(fixture, token, "/" + fixture.activityId() + "/submissions/" + submissionId + "/submit");
        assertNoAnswerKey(submitted);
        assertThat(parse(submitted).get("submissionStatus")).isEqualTo("SUBMITTED");
        assertThat(itemValue(parse(submitted), questionId)).isEqualTo(opaqueB);

        var review = reviewService.open(fixture.activityId(), submissionId);
        assertThat(review.objectiveGrading().awardedPoints()).isEqualTo(2);
        assertThat(review.objectiveGrading().maxPoints()).isEqualTo(3);
        assertThat(review.objectiveGrading().pendingQuestions()).isEqualTo(2);
        Object teacherAnswer = review.items().stream()
                .filter(item -> questionId.equals(item.questionId()))
                .map(item -> ((Map<?, ?>) item.content()).get("value"))
                .findFirst().orElseThrow();
        Object expected = review.questions().stream()
                .filter(question -> question.id().equals(questionId))
                .map(SubmissionReviewService.QuestionContextView::expectedAnswer)
                .findFirst().orElseThrow();
        assertThat(teacherAnswer).as("professor vê o id original e a resposta confere").isEqualTo("B").isEqualTo(expected);

        jdbc.update("update activity_submissions set status = 'RETURNED', returned_at = now() where id = ?", submissionId);
        jdbc.update("""
                update submission_assessments set published_feedback = 'Bom trabalho.', feedback_published_at = now()
                where submission_id = ?
                """, submissionId);
        String afterFeedback = get(fixture, token);
        assertNoAnswerKey(afterFeedback);
        Map<String, Object> returned = card(afterFeedback, fixture.activityId());
        assertThat(returned.get("publishedFeedback")).isEqualTo("Bom trabalho.");
        assertThat(optionIdsOf(question(returned, "MULTIPLE_CHOICE"))).isEqualTo(opaqueIds);

        String otherToken = fixture.tokens().get(1);
        List<String> otherIds = optionIdsOf(question(
                parse(post(fixture, otherToken, "/" + fixture.activityId() + "/start")), "MULTIPLE_CHOICE"));
        assertThat(otherIds).as("outra tentativa recebe outros ids").doesNotContainAnyElementsOf(opaqueIds);
    }

    @Test
    void rejectsOptionIdsThatDoNotBelongToTheQuestionAttempt() throws Exception {
        Fixture fixture = fixture(2);
        String token = fixture.tokens().getFirst();
        Map<String, Object> card = parse(post(fixture, token, "/" + fixture.activityId() + "/start"));
        UUID submissionId = UUID.fromString((String) card.get("submissionId"));
        Map<String, Object> multipleChoice = question(card, "MULTIPLE_CHOICE");
        UUID questionId = UUID.fromString((String) multipleChoice.get("id"));

        Map<String, Object> other = parse(post(fixture, fixture.tokens().get(1), "/" + fixture.activityId() + "/start"));
        String otherAttemptId = optionIdsOf(question(other, "MULTIPLE_CHOICE")).getFirst();

        for (String invalid : List.of("B", "zzzzzzzzzz", otherAttemptId)) {
            HttpResponse<String> response = put(fixture, token, submissionId, questionId, invalid);
            assertThat(response.statusCode()).as(invalid).isEqualTo(400);
        }
        assertThat(jdbc.queryForObject(
                "select count(*) from submission_items where submission_id = ?", Integer.class, submissionId
        )).isZero();

        String cleared = save(fixture, token, submissionId, questionId, "");
        assertThat(itemValue(parse(cleared), questionId)).isEqualTo("");
    }

    @Test
    void mixedAttemptCombinesAutomaticAndManualPointsWithoutAllowingOverride() throws Exception {
        Fixture fixture = fixture(1);
        String token = fixture.tokens().getFirst();
        Map<String, Object> started = parse(post(fixture, token, "/" + fixture.activityId() + "/start"));
        UUID submissionId = UUID.fromString((String) started.get("submissionId"));
        var mc = question(started, "MULTIPLE_CHOICE");
        var tf = question(started, "TRUE_FALSE");
        save(fixture, token, submissionId, UUID.fromString((String) mc.get("id")), opaqueIdFor(mc, "Alternativa B"));
        save(fixture, token, submissionId, UUID.fromString((String) tf.get("id")), opaqueIdFor(tf, "Falso"));
        Map<String, Object> submitted = parse(post(fixture, token, "/" + fixture.activityId() + "/submissions/" + submissionId + "/submit"));
        assertThat(submitted.get("submissionStatus")).isEqualTo("SUBMITTED");
        var assessment = rubricService.assessment(fixture.activityId(), submissionId);
        assertThat(assessment.questionBased()).isTrue();
        assertThat(assessment.criteria()).hasSize(4);
        assertThat(assessment.awardedPoints()).isEqualByComparingTo("2");
        assertThat(assessment.maxPoints()).isEqualByComparingTo("7");
        assertThat(assessment.complete()).isFalse();
        var automatic = assessment.criteria().stream().filter(c -> c.automatic()).toList();
        assertThat(automatic).hasSize(2);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> rubricService.score(
                fixture.activityId(), submissionId, automatic.getFirst().id(), java.math.BigDecimal.ZERO, "override"))
                .isInstanceOf(IllegalStateException.class);
        for (var criterion : assessment.criteria().stream().filter(c -> !c.automatic()).toList()) {
            rubricService.score(fixture.activityId(), submissionId, criterion.id(), java.math.BigDecimal.ONE, "Revisado");
        }
        var graded = rubricService.grade(fixture.activityId(), submissionId);
        assertThat(graded.submissionStatus().name()).isEqualTo("GRADED");
        assertThat(graded.awardedPoints()).isEqualByComparingTo("4");
        assertThat(graded.maxPoints()).isEqualByComparingTo("7");
        assertThat(graded.complete()).isTrue();
        var beforePublication = card(get(fixture, token), fixture.activityId());
        assertThat(beforePublication.get("publishedScore")).isNull();
        feedbackService.saveDraft(fixture.activityId(), submissionId, "Bom trabalho.");
        feedbackService.publish(fixture.activityId(), submissionId);
        String published = get(fixture, token);
        assertNoAnswerKey(published);
        Map<?, ?> score = (Map<?, ?>) card(published, fixture.activityId()).get("publishedScore");
        assertThat(((Number) score.get("awardedPoints")).doubleValue()).isEqualTo(4.0);
        assertThat(((Number) score.get("maxPoints")).doubleValue()).isEqualTo(7.0);
    }

    @Test
    void configuredRubricRemainsIndependentOfQuestionPoints() throws Exception {
        Fixture fixture = fixture(1);
        rubricService.replaceRubric(fixture.activityId(), List.of(
                new br.com.arenadev.submission.AssessmentRubricService.RubricCriterionInput("Rubrica global", null, java.math.BigDecimal.TEN)));
        String token = fixture.tokens().getFirst();
        var started = parse(post(fixture, token, "/" + fixture.activityId() + "/start"));
        UUID submissionId = UUID.fromString((String) started.get("submissionId"));
        post(fixture, token, "/" + fixture.activityId() + "/submissions/" + submissionId + "/submit");
        var assessment = rubricService.assessment(fixture.activityId(), submissionId);
        assertThat(assessment.questionBased()).isFalse();
        assertThat(assessment.criteria()).hasSize(1);
        assertThat(assessment.maxPoints()).isEqualByComparingTo("10");
        assertThat(assessment.complete()).isFalse();
        var review = reviewService.open(fixture.activityId(), submissionId);
        assertThat(review.objectiveGrading().maxPoints()).isEqualTo(3);
    }

    @Autowired
    private br.com.arenadev.submission.SubmissionDeadlineService deadlineService;

    private List<br.com.arenadev.submission.AssessmentRubricService.RubricCriterionInput> rubric(String title, String points) {
        return List.of(new br.com.arenadev.submission.AssessmentRubricService.RubricCriterionInput(
                title, "Critério de teste", new java.math.BigDecimal(points)));
    }

    @Test
    void configuredRubricIsSealedAtDeliveryBeforeAnyReviewAndFutureRubricIsIndependent() throws Exception {
        Fixture f=fixture(2);
        var original=rubricService.replaceRubric(f.activityId(),rubric("Original","10"));
        String token=f.tokens().getFirst();
        UUID sub=UUID.fromString((String)parse(post(f,token,"/"+f.activityId()+"/start")).get("submissionId"));
        // No-op save is allowed and preserves identity even during a live attempt.
        var unchanged=rubricService.replaceRubric(f.activityId(),rubric("Original","10.00"));
        assertThat(unchanged.criteria().getFirst().id()).isEqualTo(original.criteria().getFirst().id());
        assertThat(unchanged.maxPoints()).isEqualByComparingTo(original.maxPoints());
        org.assertj.core.api.Assertions.assertThatThrownBy(()->rubricService.replaceRubric(f.activityId(),rubric("Alterada","20")))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("tentativas em andamento");
        post(f,token,"/"+f.activityId()+"/submissions/"+sub+"/submit");
        var sealed=jdbc.queryForList("select c.id,c.title_snapshot,c.max_points,c.rubric_criterion_id from assessment_criteria c join submission_assessments a on a.id=c.assessment_id where a.submission_id=?",sub);
        assertThat(sealed).hasSize(1);
        assertThat(sealed.getFirst().get("title_snapshot")).isEqualTo("Original");
        assertThat(sealed.getFirst().get("rubric_criterion_id")).isEqualTo(original.criteria().getFirst().id());
        var replacement=rubricService.replaceRubric(f.activityId(),rubric("Futura","20"));
        assertThat(replacement.maxPoints()).isEqualByComparingTo("20");
        var first=rubricService.assessment(f.activityId(),sub);
        assertThat(first.maxPoints()).isEqualByComparingTo("10");
        assertThat(first.criteria().getFirst().id()).isEqualTo(sealed.getFirst().get("id"));
        assertThat(first.criteria().getFirst().title()).isEqualTo("Original");
        rubricService.score(f.activityId(),sub,first.criteria().getFirst().id(),java.math.BigDecimal.valueOf(7),"Comentário original");
        rubricService.grade(f.activityId(),sub);
        feedbackService.saveDraft(f.activityId(),sub,"Devolutiva original");
        feedbackService.publish(f.activityId(),sub);
        feedbackService.saveDraft(f.activityId(),sub,"Rascunho não publicado");
        assertThat(card(get(f,token),f.activityId()).get("publishedFeedback")).isEqualTo("Devolutiva original");
        org.assertj.core.api.Assertions.assertThatThrownBy(()->rubricService.score(f.activityId(),sub,first.criteria().getFirst().id(),java.math.BigDecimal.ZERO,"alteração"))
                .isInstanceOf(IllegalStateException.class);
        String next=f.tokens().get(1);
        UUID future=UUID.fromString((String)parse(post(f,next,"/"+f.activityId()+"/start")).get("submissionId"));
        post(f,next,"/"+f.activityId()+"/submissions/"+future+"/submit");
        assertThat(rubricService.assessment(f.activityId(),future).maxPoints()).isEqualByComparingTo("20");
        var retained=rubricService.assessment(f.activityId(),sub);
        assertThat(retained.maxPoints()).isEqualByComparingTo("10");
        assertThat(retained.awardedPoints()).isEqualByComparingTo("7");
        assertThat(retained.criteria().getFirst().teacherComment()).isEqualTo("Comentário original");
        assertNoAnswerKey(get(f,token));
    }

    @Test
    void deadlineSealsRubricAndLegacyUnsealedDeliveryBlocksReplacementUntilReview() throws Exception {
        Fixture f=fixture(1);
        rubricService.replaceRubric(f.activityId(),rubric("Prazo","8"));
        String token=f.tokens().getFirst();
        UUID sub=UUID.fromString((String)parse(post(f,token,"/"+f.activityId()+"/start")).get("submissionId"));
        // Synthetic expiry; keep temporal constraints valid.
        jdbc.update("update activity_submissions set started_at=now()-interval '2 minutes',deadline_at=now()-interval '1 minute' where id=?",sub);
        deadlineService.expireIfDue(sub);
        deadlineService.expireIfDue(sub);
        assertThat(jdbc.queryForObject("select count(*) from assessment_criteria c join submission_assessments a on a.id=c.assessment_id where a.submission_id=?",Integer.class,sub)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from submission_process_events where submission_id=? and event_type='SUBMITTED'",Integer.class,sub)).isEqualTo(1);
        // Reproduce a pre-increment pending delivery with no sealed criteria.
        jdbc.update("delete from assessment_criteria where assessment_id in (select id from submission_assessments where submission_id=?)",sub);
        org.assertj.core.api.Assertions.assertThatThrownBy(()->rubricService.replaceRubric(f.activityId(),rubric("Nova","9")))
                .isInstanceOf(IllegalStateException.class).hasMessageContaining("entregas sem critérios");
        assertThat(rubricService.rubric(f.activityId()).maxPoints()).isEqualByComparingTo("8");
        assertThat(rubricService.assessment(f.activityId(),sub).maxPoints()).isEqualByComparingTo("8");
        rubricService.replaceRubric(f.activityId(),rubric("Nova","9"));
        assertThat(rubricService.assessment(f.activityId(),sub).maxPoints()).isEqualByComparingTo("8");
    }

    @Autowired
    private br.com.arenadev.submission.ObjectiveBatchService objectiveBatch;

    @Test
    void preparesLegacyMixedDeliveriesInBatchWithoutOverwritingExistingScores() throws Exception {
        Fixture fixture = fixture(2);
        String token = fixture.tokens().getFirst();
        var started = parse(post(fixture, token, "/" + fixture.activityId() + "/start"));
        UUID submissionId = UUID.fromString((String) started.get("submissionId"));
        var mc = question(started, "MULTIPLE_CHOICE");
        save(fixture, token, submissionId, UUID.fromString((String) mc.get("id")), opaqueIdFor(mc, "Alternativa B"));
        post(fixture, token, "/" + fixture.activityId() + "/submissions/" + submissionId + "/submit");
        // Recreate the pre-V83 shape: delivered, with no structured assessment.
        jdbc.update("delete from assessment_criteria where assessment_id in (select id from submission_assessments where submission_id = ?)", submissionId);
        jdbc.update("delete from submission_assessments where submission_id = ?", submissionId);
        String other = fixture.tokens().get(1);
        var inProgress = parse(post(fixture, other, "/" + fixture.activityId() + "/start"));
        UUID inProgressId = UUID.fromString((String) inProgress.get("submissionId"));
        var result = objectiveBatch.prepare(fixture.activityId());
        assertThat(result.prepared()).isEqualTo(1);
        assertThat(result.completed()).isZero();
        var assessment = rubricService.assessment(fixture.activityId(), submissionId);
        assertThat(assessment.awardedPoints()).isEqualByComparingTo("2");
        var manual = assessment.criteria().stream().filter(c -> !c.automatic()).findFirst().orElseThrow();
        rubricService.score(fixture.activityId(), submissionId, manual.id(), java.math.BigDecimal.ONE, "Manter");
        var again = objectiveBatch.prepare(fixture.activityId());
        assertThat(again.prepared()).isZero();
        assertThat(again.preserved()).isEqualTo(1);
        assertThat(rubricService.assessment(fixture.activityId(), submissionId).awardedPoints()).isEqualByComparingTo("3");
        assertThat(jdbc.queryForObject("select count(*) from submission_assessments where submission_id = ?", Integer.class, inProgressId)).isZero();
    }

    @Autowired
    private br.com.arenadev.submission.ObjectiveKeyRevisionService revisions;

    @Test
    void revisesKeysAtomicallyAndPreservesManualScoresAndPublishedFeedback() throws Exception {
        Fixture f=fixture(2);
        var submissions=new ArrayList<UUID>();
        UUID qid=null;
        for (int i=0;i<2;i++) {
            String token=f.tokens().get(i);
            var card=parse(post(f,token,"/"+f.activityId()+"/start"));
            UUID sub=UUID.fromString((String)card.get("submissionId"));
            submissions.add(sub);
            var mc=question(card,"MULTIPLE_CHOICE");
            qid=UUID.fromString((String)mc.get("id"));
            save(f,token,sub,qid,opaqueIdFor(mc,i==0?"Alternativa B":"Alternativa C"));
            post(f,token,"/"+f.activityId()+"/submissions/"+sub+"/submit");
            var assessment=rubricService.assessment(f.activityId(),sub);
            for(var c:assessment.criteria().stream().filter(c->!c.automatic()).toList())
                rubricService.score(f.activityId(),sub,c.id(),java.math.BigDecimal.ONE,"Manual preservada");
            rubricService.grade(f.activityId(),sub);
            if(i==0) { feedbackService.saveDraft(f.activityId(),sub,"Bom trabalho."); feedbackService.publish(f.activityId(),sub); }
        }
        final UUID questionId=qid;
        var change=new br.com.arenadev.submission.ObjectiveKeyRevisionService.Change("C",false,0);
        var impact=revisions.preview(f.activityId(),questionId,change);
        assertThat(impact.affected()).isEqualTo(2);
        assertThat(impact.increased()).isEqualTo(1);
        assertThat(impact.decreased()).isEqualTo(1);
        assertThat(impact.published()).isEqualTo(1);
        org.assertj.core.api.Assertions.assertThatThrownBy(()->revisions.apply(f.activityId(),questionId,change,"invalid","Revisão","professor")).isInstanceOf(IllegalStateException.class);
        assertThat(revisions.history(f.activityId())).isEmpty();
        var applied=revisions.apply(f.activityId(),questionId,change,impact.fingerprint(),"Corrigir gabarito","professor");
        assertThat(applied.revision()).isEqualTo(1);
        assertThat(revisions.scoreHistory(f.activityId(),applied.revisionId())).hasSize(2);
        assertThat(rubricService.assessment(f.activityId(),submissions.get(0)).awardedPoints()).isEqualByComparingTo("2");
        assertThat(rubricService.assessment(f.activityId(),submissions.get(1)).awardedPoints()).isEqualByComparingTo("4");
        assertThat(rubricService.assessment(f.activityId(),submissions.get(0)).criteria().stream().filter(c->!c.automatic())).allSatisfy(c->assertThat(c.teacherComment()).isEqualTo("Manual preservada"));
        String published=get(f,f.tokens().get(0)); assertNoAnswerKey(published);
        assertThat(card(published,f.activityId()).get("publishedFeedback")).isEqualTo("Bom trabalho.");
        var score=(Map<?,?>)card(published,f.activityId()).get("publishedScore");
        assertThat(((Number)score.get("awardedPoints")).intValue()).isEqualTo(2);
        assertThat(score.get("revisedAt")).isNotNull();
        assertThat(card(get(f,f.tokens().get(1)),f.activityId()).get("publishedScore")).isNull();
        assertThat(((Map<?,?>)json.readValue(jdbc.queryForObject("select content_json from submission_items where submission_id=? and question_id=?",String.class,submissions.getFirst(),questionId),Map.class)).get("value")).isEqualTo("B");
        org.assertj.core.api.Assertions.assertThatThrownBy(()->revisions.apply(f.activityId(),questionId,change,impact.fingerprint(),"Duplicada","professor")).isInstanceOf(IllegalStateException.class);
        var annul=new br.com.arenadev.submission.ObjectiveKeyRevisionService.Change("C",true,1);
        var annulImpact=revisions.preview(f.activityId(),questionId,annul);
        assertThat(annulImpact.increased()).isEqualTo(1);
        revisions.apply(f.activityId(),questionId,annul,annulImpact.fingerprint(),"Anular","professor");
        assertThat(revisions.statistics(f.activityId()).stream().filter(r->r.questionId().equals(questionId)).findFirst().orElseThrow().annulled()).isEqualTo(2);
        assertThat(rubricService.assessment(f.activityId(),submissions.getFirst()).awardedPoints()).isEqualByComparingTo("4");
        assertThat(revisions.history(f.activityId())).hasSize(2);
    }

    @Test
    void blocksInProgressAndRejectsInvalidKeysAndWrongActivity() throws Exception {
        Fixture f=fixture(1);
        var started=parse(post(f,f.tokens().getFirst(),"/"+f.activityId()+"/start"));
        UUID q=UUID.fromString((String)question(started,"TRUE_FALSE").get("id"));
        var change=new br.com.arenadev.submission.ObjectiveKeyRevisionService.Change(false,false,0);
        org.assertj.core.api.Assertions.assertThatThrownBy(()->revisions.preview(f.activityId(),q,change)).isInstanceOf(IllegalStateException.class);
        org.assertj.core.api.Assertions.assertThatThrownBy(()->revisions.preview(f.activityId(),q,new br.com.arenadev.submission.ObjectiveKeyRevisionService.Change("false",false,0))).isInstanceOf(IllegalArgumentException.class);
        Fixture other=fixture(1);
        org.assertj.core.api.Assertions.assertThatThrownBy(()->revisions.preview(other.activityId(),q,change)).isInstanceOf(br.com.arenadev.shared.ResourceNotFoundException.class);
    }

    private Fixture fixture(int students) {
        String suffix = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        var classroom = classroomService.create("Turma gabarito " + suffix, "G" + suffix);
        List<String> registrations = new ArrayList<>();
        Set<UUID> present = new java.util.HashSet<>();
        for (int index = 1; index <= students; index++) {
            var student = studentService.create(suffix + index, "Aluno " + index + " " + suffix, "Aluno " + index);
            classroomService.enroll(classroom.id(), student.id());
            registrations.add(student.registration());
            present.add(student.id());
        }
        var session = sessionService.start(classroom.id(), "Aula gabarito", present);
        String code = joinService.ensureCode(session.id()).code();
        List<String> tokens = registrations.stream().map(registration -> joinService.join(code, registration).token()).toList();

        var activity = activityService.create(new ActivityInput(classroom.id(), "Gabarito protegido", "Python", 10, 0, null, List.of(
                new QuestionInput(null, QuestionType.MULTIPLE_CHOICE, "Qual alternativa?", QuestionDifficulty.INTERMEDIATE, 2,
                        ORIGINAL_IDS.stream().map(id -> new QuestionOptionInput(id, "Alternativa " + id)).toList(),
                        "B", null, "Explicação secreta", null, null, null, null),
                new QuestionInput(null, QuestionType.TRUE_FALSE, "Verdadeiro ou falso?", QuestionDifficulty.INTERMEDIATE, 1,
                        null, true, null, "Explicação secreta", null, null, null, null),
                new QuestionInput(null, QuestionType.OPEN, "Explique.", QuestionDifficulty.INTERMEDIATE, 2,
                        null, null, "Resposta esperada secreta", "Explicação secreta", null, null, null, null),
                new QuestionInput(null, QuestionType.PRACTICAL, "Faça.", QuestionDifficulty.INTERMEDIATE, 2,
                        null, null, null, null, null, null, "Resultado", List.of("Critério secreto"))
        )));
        return new Fixture(code, activity.id(), tokens);
    }

    private void assertNoAnswerKey(String body) {
        for (String forbidden : FORBIDDEN) assertThat(body).as(forbidden).doesNotContain(forbidden);
        for (String id : ORIGINAL_IDS) {
            assertThat(body).doesNotContain("\"id\":\"" + id + "\"").doesNotContain("\"value\":\"" + id + "\"");
        }
    }

    private String get(Fixture fixture, String token) throws Exception {
        return ok(send(HttpRequest.newBuilder(uri(fixture, "")).header("X-Participant-Token", token).GET()));
    }

    private String post(Fixture fixture, String token, String path) throws Exception {
        return ok(send(HttpRequest.newBuilder(uri(fixture, path)).header("X-Participant-Token", token)
                .POST(HttpRequest.BodyPublishers.noBody())));
    }

    private String save(Fixture fixture, String token, UUID submissionId, UUID questionId, String value) throws Exception {
        return ok(put(fixture, token, submissionId, questionId, value));
    }

    private HttpResponse<String> put(Fixture fixture, String token, UUID submissionId, UUID questionId, String value) throws Exception {
        String body = json.writeValueAsString(Map.of(
                "kind", "QUESTION_RESPONSE", "questionId", questionId, "position", 1, "content", Map.of("value", value)
        ));
        return send(HttpRequest.newBuilder(uri(fixture, "/" + fixture.activityId() + "/submissions/" + submissionId
                        + "/items/" + UUID.randomUUID()))
                .header("X-Participant-Token", token)
                .header("Content-Type", "application/json")
                .PUT(HttpRequest.BodyPublishers.ofString(body)));
    }

    private HttpResponse<String> send(HttpRequest.Builder request) throws Exception {
        return client.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private static String ok(HttpResponse<String> response) {
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return response.body();
    }

    private URI uri(Fixture fixture, String path) {
        return URI.create("http://localhost:" + port + "/api/join/" + fixture.code() + "/activities" + path);
    }

    private Map<String, Object> parse(String body) {
        @SuppressWarnings("unchecked")
        Map<String, Object> value = json.readValue(body, Map.class);
        return value;
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> card(String listBody, UUID activityId) {
        List<Map<String, Object>> cards = json.readValue(listBody, List.class);
        return cards.stream().filter(card -> activityId.toString().equals(card.get("id"))).findFirst().orElseThrow();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> question(Map<String, Object> card, String type) {
        return ((List<Map<String, Object>>) card.get("questions")).stream()
                .filter(question -> type.equals(question.get("type"))).findFirst().orElseThrow();
    }

    @SuppressWarnings("unchecked")
    private static List<String> optionIdsOf(Map<String, Object> question) {
        return ((List<Map<String, Object>>) question.get("options")).stream().map(option -> (String) option.get("id")).toList();
    }

    @SuppressWarnings("unchecked")
    private static String opaqueIdFor(Map<String, Object> question, String text) {
        return ((List<Map<String, Object>>) question.get("options")).stream()
                .filter(option -> text.equals(option.get("text")))
                .map(option -> (String) option.get("id")).findFirst().orElseThrow();
    }

    @SuppressWarnings("unchecked")
    private static Object itemValue(Map<String, Object> card, UUID questionId) {
        return ((List<Map<String, Object>>) card.get("items")).stream()
                .filter(item -> questionId.toString().equals(item.get("questionId")))
                .map(item -> ((Map<String, Object>) item.get("content")).get("value"))
                .findFirst().orElseThrow();
    }

    private record Fixture(String code, UUID activityId, List<String> tokens) {}
}
