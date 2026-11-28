package br.com.arenadev.submission;

import br.com.arenadev.activity.*;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

@Service
public class ObjectiveKeyRevisionService {
    private final ActivityRepository activities;
    private final ActivityQuestionRepository questions;
    private final ActivitySubmissionRepository submissions;
    private final SubmissionAssessmentRepository assessments;
    private final AssessmentCriterionRepository criteria;
    private final ObjectiveGradingService grading;
    private final JdbcTemplate jdbc;
    private final JsonMapper json;

    public ObjectiveKeyRevisionService(ActivityRepository activities, ActivityQuestionRepository questions,
            ActivitySubmissionRepository submissions, SubmissionAssessmentRepository assessments,
            AssessmentCriterionRepository criteria, ObjectiveGradingService grading, JdbcTemplate jdbc, JsonMapper json) {
        this.activities=activities; this.questions=questions; this.submissions=submissions;
        this.assessments=assessments; this.criteria=criteria; this.grading=grading; this.jdbc=jdbc; this.json=json;
    }

    public record Change(Object answer, boolean annulled, int expectedRevision) {}
    public record Impact(String fingerprint, int affected, int increased, int decreased, int published, int preserved) {}
    public record Applied(UUID revisionId, int revision, Impact impact) {}
    public record History(UUID id, UUID questionId, int revision, Object previousAnswer, Object answer,
                          boolean previousAnnulled, boolean annulled, String reason, String actor,
                          Instant createdAt, int affected, int preserved) {}
    public record ScoreChange(UUID submissionId, String studentName, int attempt, BigDecimal previousPoints, BigDecimal newPoints, boolean wasPublished) {}
    public record QuestionStats(UUID questionId, int position, String statement, int correct, int incorrect,
                                int unanswered, int manualReview, int annulled) {}
    private record Update(AssessmentCriterion criterion, BigDecimal before, BigDecimal after, boolean published) {}
    private record Plan(ActivityQuestion question, String key, Impact impact, List<Update> updates) {}

    @Transactional
    public Impact preview(UUID activityId, UUID questionId, Change change) {
        return plan(activityId, questionId, change).impact();
    }

    @Transactional
    public Applied apply(UUID activityId, UUID questionId, Change change, String fingerprint, String reason, String actor) {
        if (reason == null || reason.isBlank() || reason.strip().length()>500) {
            throw new IllegalArgumentException("Informe uma justificativa de até 500 caracteres.");
        }
        if (actor == null || actor.isBlank() || actor.length()>255) throw new IllegalArgumentException("Autor inválido.");
        Plan plan = plan(activityId, questionId, change);
        if (!Objects.equals(plan.impact().fingerprint(), fingerprint)) {
            throw new IllegalStateException("O impacto mudou. Gere uma nova prévia antes de confirmar.");
        }
        ActivityQuestion question=plan.question();
        UUID id=UUID.randomUUID();
        Instant now=Instant.now();
        String previous=question.getAnswerJson();
        boolean previousAnnulled=question.isIndividuallyAnnulled();
        // Compatibility with an older binary that may have inserted rounds without snapshots.
        jdbc.update("update quiz_rounds set answer_key_snapshot=? where question_id=? and answer_key_snapshot is null", previous, questionId);
        question.reviseObjectiveKey(plan.key(), change.annulled());
        jdbc.update("""
                insert into objective_key_revisions
                (id,activity_id,question_id,revision,previous_key,new_key,previous_annulled,new_annulled,reason,actor,created_at,affected,preserved)
                values (?,?,?,?,?,?,?,?,?,?,?,?,?)
                """, id,activityId,questionId,question.getKeyRevision(),previous,plan.key(),previousAnnulled,
                change.annulled(),reason.strip(),actor,java.sql.Timestamp.from(now),plan.impact().affected(),plan.impact().preserved());
        for (Update row:plan.updates()) {
            row.criterion().recalculateObjective(row.after());
            SubmissionAssessment assessment=row.criterion().getAssessment();
            assessment.markScoreRevised(now);
            jdbc.update("""
                    insert into objective_score_revisions (revision_id,submission_id,previous_points,new_points,was_published)
                    values (?,?,?,?,?)
                    """,id,assessment.getSubmission().getId(),row.before(),row.after(),row.published());
        }
        return new Applied(id,question.getKeyRevision(),plan.impact());
    }

    private Plan plan(UUID activityId, UUID questionId, Change change) {
        Activity activity=activities.findLocked(activityId).orElseThrow(() -> new ResourceNotFoundException("Atividade não encontrada."));
        if (activity.getResourceKind()!=ActivityResourceKind.INTERNAL) throw new IllegalStateException("Revise atividades internas apenas.");
        ActivityQuestion question=questions.findById(questionId).filter(q -> q.getActivity().getId().equals(activityId))
                .orElseThrow(() -> new ResourceNotFoundException("Questão não encontrada nesta atividade."));
        if (change==null || change.expectedRevision()!=question.getKeyRevision()) throw new IllegalStateException("Gabarito alterado. Atualize a atividade.");
        String key=validateKey(question,change.answer());
        if (Objects.equals(parse(question.getAnswerJson()),change.answer()) && question.isIndividuallyAnnulled()==change.annulled())
            throw new IllegalStateException("Nenhuma alteração no gabarito.");
        List<Update> updates=new ArrayList<>();
        List<Object> evidence=new ArrayList<>();
        evidence.add(List.of(activityId,questionId,question.getKeyRevision(),key,change.annulled()));
        int increased=0,decreased=0,published=0,preserved=0;
        List<UUID> ids=submissions.findActivityAttemptIds(activityId);
        if(ids.size()>2000) throw new IllegalStateException("Atividade excede o limite de 2.000 tentativas por recorreção.");
        for(UUID submissionId:ids) {
            ActivitySubmission submission=submissions.findLocked(submissionId).orElseThrow();
            if(submission.getSource()!=SubmissionSource.ARENA) { preserved++; evidence.add(List.of(submissionId,"external")); continue; }
            if(submission.isEditable()) throw new IllegalStateException("Há tentativas em andamento. Aguarde o envio antes de alterar o gabarito.");
            var assessment=assessments.findBySubmissionId(submissionId).orElse(null);
            var criterion=assessment==null ? null : criteria.findByAssessmentIdOrderByPositionAsc(assessment.getId()).stream()
                    .filter(c -> questionId.equals(c.getQuestionId()) && c.isAutomatic()).findFirst().orElse(null);
            var result=grading.evaluate(submission,questionId,change.answer(),change.annulled());
            var row=result.questions().stream().filter(r -> questionId.equals(r.questionId())).findFirst().orElse(null);
            if (criterion!=null && row!=null && row.awardedPoints()==null) {
                throw new IllegalStateException("A revisão tornaria uma resposta legada não determinística. Preserve a anulação até resolver esse registro.");
            }
            if(criterion==null || criterion.getAwardedPoints()==null || row==null || row.awardedPoints()==null
                    || result.complementary() || criterion.getMaxPoints().compareTo(BigDecimal.valueOf(question.getPoints()))!=0) {
                preserved++; evidence.add(List.of(submissionId,"preserved")); continue;
            }
            BigDecimal before=criterion.getAwardedPoints(), after=BigDecimal.valueOf(row.awardedPoints());
            boolean wasPublished=assessment.getFeedbackPublishedAt()!=null &&
                    (submission.getStatus()==ActivitySubmissionStatus.GRADED || submission.getStatus()==ActivitySubmissionStatus.RETURNED);
            evidence.add(List.of(submissionId,criterion.getId(),before.toPlainString(),after.toPlainString(),wasPublished));
            int cmp=after.compareTo(before);
            if(cmp==0) continue;
            if(cmp>0) increased++; else decreased++;
            if(wasPublished) published++;
            updates.add(new Update(criterion,before,after,wasPublished));
        }
        return new Plan(question,key,new Impact(hash(evidence),updates.size(),increased,decreased,published,preserved),updates);
    }

    private String validateKey(ActivityQuestion q,Object key) {
        if(q.getType()==QuestionType.TRUE_FALSE && key instanceof Boolean) return json.writeValueAsString(key);
        if(q.getType()==QuestionType.MULTIPLE_CHOICE && key instanceof String value
                && parse(q.getOptionsJson()) instanceof List<?> options
                && options.stream().anyMatch(o -> o instanceof Map<?,?> map && value.equals(map.get("id"))))
            return json.writeValueAsString(key);
        throw new IllegalArgumentException("Selecione uma resposta objetiva válida.");
    }

    @Transactional(readOnly=true)
    public List<History> history(UUID activityId) {
        requireActivity(activityId);
        return jdbc.query("""
                select * from objective_key_revisions where activity_id=? order by created_at desc,id
                """,(rs,n)->new History(rs.getObject("id",UUID.class),rs.getObject("question_id",UUID.class),
                rs.getInt("revision"),parse(rs.getString("previous_key")),parse(rs.getString("new_key")),
                rs.getBoolean("previous_annulled"),rs.getBoolean("new_annulled"),rs.getString("reason"),rs.getString("actor"),
                rs.getTimestamp("created_at").toInstant(),rs.getInt("affected"),rs.getInt("preserved")),activityId);
    }

    @Transactional(readOnly=true)
    public List<ScoreChange> scoreHistory(UUID activityId, UUID revisionId) {
        requireActivity(activityId);
        if (!Boolean.TRUE.equals(jdbc.queryForObject("select exists(select 1 from objective_key_revisions where id=? and activity_id=?)",Boolean.class,revisionId,activityId)))
            throw new ResourceNotFoundException("Revisão não encontrada nesta atividade.");
        return jdbc.query("""
                select s.id, st.name, s.attempt_number, c.previous_points, c.new_points, c.was_published
                from objective_score_revisions c join activity_submissions s on s.id=c.submission_id
                join enrollments e on e.id=s.enrollment_id join students st on st.id=e.student_id
                where c.revision_id=? and s.activity_id=? order by st.name,s.id
                """,(rs,n)->new ScoreChange(rs.getObject("id",UUID.class),rs.getString("name"),rs.getInt("attempt_number"),
                rs.getBigDecimal("previous_points"),rs.getBigDecimal("new_points"),rs.getBoolean("was_published")),revisionId,activityId);
    }

    @Transactional(readOnly=true, isolation=org.springframework.transaction.annotation.Isolation.REPEATABLE_READ)
    public List<QuestionStats> statistics(UUID activityId) {
        requireActivity(activityId);
        Map<UUID,EnumMap<ObjectiveGradingService.Status,Integer>> counts=new HashMap<>();
        var source=questions.findByActivityIdOrderByPositionAsc(activityId).stream()
                .filter(q->q.getType()==QuestionType.MULTIPLE_CHOICE || q.getType()==QuestionType.TRUE_FALSE).toList();
        for(var q:source) counts.put(q.getId(),new EnumMap<>(ObjectiveGradingService.Status.class));
        for(var s:submissions.findByActivityIdOrderByUpdatedAtDesc(activityId)) {
            if(s.isEditable() || s.getSource()!=SubmissionSource.ARENA) continue;
            for(var row:grading.evaluate(s).questions()) counts.get(row.questionId()).merge(row.status(),1,Integer::sum);
        }
        return source.stream().map(q -> {
            var c=counts.get(q.getId());
            return new QuestionStats(q.getId(),q.getPosition(),q.getStatement(),
                c.getOrDefault(ObjectiveGradingService.Status.CORRECT,0),c.getOrDefault(ObjectiveGradingService.Status.INCORRECT,0),
                c.getOrDefault(ObjectiveGradingService.Status.UNANSWERED,0),c.getOrDefault(ObjectiveGradingService.Status.MANUAL_REVIEW,0),
                c.getOrDefault(ObjectiveGradingService.Status.ANNULLED,0));
        }).toList();
    }

    private void requireActivity(UUID id) {
        if(!activities.existsById(id)) throw new ResourceNotFoundException("Atividade não encontrada.");
    }
    private Object parse(String raw) { return raw==null ? null : json.readValue(raw,Object.class); }
    private String hash(Object value) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(json.writeValueAsString(value).getBytes(StandardCharsets.UTF_8))); }
        catch(java.security.NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
    }
}
