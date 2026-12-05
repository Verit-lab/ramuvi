package br.com.arenadev.identity.account;

import br.com.arenadev.activity.*;
import br.com.arenadev.classroom.*;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.enrollment-claim-enabled=true",
        "app.student-identity.study-session-enabled=true",
        "app.student-identity.async-activities-enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class AsyncActivityAvailabilityHttpIT extends OidcHttpSupport {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) { SharedPostgres.register(registry, AsyncActivityAvailabilityHttpIT.class); }
    @LocalServerPort private int port;
    @Autowired private ClassroomService classrooms;
    @Autowired private ClassroomRepository rooms;
    @Autowired private ActivityRepository activities;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private StudentAccountService accounts;
    @Autowired private AsyncActivityAuthorizationTransaction authorization;
    @Autowired private VerifiedStudentActivityRunnerService runner;
    @Autowired private br.com.arenadev.session.SessionService sessions;
    @Autowired private br.com.arenadev.session.SessionJoinService joins;
    @Autowired private br.com.arenadev.submission.ActivitySubmissionService submissionCore;
    @Autowired private br.com.arenadev.submission.SubmissionItemService itemCore;
    @Autowired private br.com.arenadev.submission.SubmissionDeadlineService deadlineCore;
    @Autowired private org.springframework.transaction.PlatformTransactionManager txManager;
    @Override int port() { return port; }

    private Activity activity(boolean study, boolean question) {
        var room = classrooms.create("Publicação " + UUID.randomUUID(), null);
        classrooms.update(room.id(), room.name(), null, true, null, null, study);
        var item = new Activity(rooms.findById(room.id()).orElseThrow(), "Atividade");
        if (question) item.addQuestion(new ActivityQuestion(QuestionType.OPEN,"Explique",QuestionDifficulty.EASY,1,0));
        return activities.saveAndFlush(item);
    }

    @Test void publicationRequiresTeacherCsrfAndExplicitValidWindow() throws Exception {
        var activity = activity(true,true);
        var path = "/api/activities/" + activity.getId() + "/availability";
        var teacher = teacher();
        var anonymous = new Browser(client(),null);
        var student = student("google", "async-" + UUID.randomUUID(), null, null, "Aluna");
        assertThat(get(teacher,"/api/teacher/capabilities").body()).contains("\"asyncActivities\":true");
        assertThat(get(anonymous,path).statusCode()).isEqualTo(401);
        assertThat(get(student,path).statusCode()).isEqualTo(403);
        assertThat(post(student,path+"/publish","{}").statusCode()).isEqualTo(403);
        assertThat(send(teacher.client(),"POST",path+"/publish","{}",null).statusCode()).isEqualTo(403);
        assertThat(get(teacher,path).body()).contains("\"state\":\"DRAFT\"","\"canPublish\":true");
        assertThat(post(teacher,path+"/publish","{\"closesAt\":\"2000-01-01T00:00:00Z\"}").statusCode()).isEqualTo(400);
        assertThat(post(teacher,path+"/publish","{\"opensAt\":\"2099-01-02T00:00:00Z\",\"closesAt\":\"2099-01-01T00:00:00Z\"}").statusCode()).isEqualTo(400);
        String dates = "{\"opensAt\":\"" + Instant.now().plusSeconds(3600) + "\",\"closesAt\":\"" + Instant.now().plusSeconds(7200) + "\"}";
        var published = post(teacher,path+"/publish",dates);
        assertThat(published.statusCode()).as(published.body()).isEqualTo(200);
        assertThat(published.body()).contains("\"state\":\"SCHEDULED\"","\"version\":0");
        assertThat(published.headers().firstValue("Cache-Control").orElse("")).contains("private","no-store");
        assertThat(post(teacher,path+"/publish","{}").statusCode()).isEqualTo(409);
        assertThat(post(teacher,path+"/revoke","{\"version\":99}").statusCode()).isEqualTo(409);
        assertThat(post(teacher,path+"/revoke","{\"version\":0}").body()).contains("\"state\":\"REVOKED\"","\"version\":1");
        assertThat(post(teacher,path+"/revoke","{\"version\":0}").statusCode()).isEqualTo(409);
        assertThat(post(teacher,path+"/publish","{}").statusCode()).isEqualTo(409);
        assertThat(jdbc.queryForObject("select count(*) from activity_availability where activity_id=?",Integer.class,activity.getId())).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from activity_submissions where activity_id=?",Integer.class,activity.getId())).isZero();
        assertThat(get(student,"/api/student-account/study/activities").statusCode()).isEqualTo(403);
    }

    @Test void catalogIsReadOnlyPaginatedAndScopedToVerifiedEnrollmentAndOpenWindow() throws Exception {
        var activity=activity(true,true);
        UUID id=activity.getId(), room=jdbc.queryForObject("select classroom_id from activities where id=?",UUID.class,id);
        String subject="catalog-"+UUID.randomUUID();
        var learner=student("google",subject,null,null,"Catálogo");
        UUID studentId=UUID.randomUUID(), enrollment=UUID.randomUUID(), otherId=UUID.randomUUID(), otherEnrollment=UUID.randomUUID();
        jdbc.update("insert into students(id,name) values (?,?),(?,?)",studentId,"Catálogo",otherId,"Outro");
        jdbc.update("insert into enrollments(id,classroom_id,student_id) values (?,?,?),(?,?,?)",enrollment,room,studentId,otherEnrollment,room,otherId);
        UUID account=accounts.findActiveVerifiedOidcAccount(GOOGLE,subject).orElseThrow().accountId();
        jdbc.update("update student_accounts set student_id=? where id=?",studentId,account);
        var teacher=teacher();
        String path="/api/student-account/study/activities";
        assertThat(get(learner,"/api/student-account/capabilities").body()).contains("\"asyncActivityCatalog\":true");
        assertThat(get(new Browser(client(),null),path).statusCode()).isEqualTo(401);
        assertThat(get(teacher,path).statusCode()).isEqualTo(403);
        assertThat(get(learner,path+"?page=-1").statusCode()).isEqualTo(400);
        assertThat(get(learner,path+"?page=10001").statusCode()).isEqualTo(400);
        assertThat(post(teacher,"/api/activities/"+id+"/availability/publish","{}").statusCode()).isEqualTo(200);
        jdbc.update("update activities set title='Atividade própria', time_limit_minutes=30 where id=?",id);
        jdbc.update("insert into activity_submissions(id,activity_id,enrollment_id,status,source,attempt_number,deadline_at) values (?,?,?,'IN_PROGRESS','ARENA',1,now()+interval '20 minutes')",UUID.randomUUID(),id,enrollment);
        jdbc.update("insert into activity_submissions(id,activity_id,enrollment_id,status,source,attempt_number,submitted_at) values (?,?,?,'SUBMITTED','ARENA',1,now())",UUID.randomUUID(),id,otherEnrollment);
        // These rows deliberately bypass the publication UI to check defense in depth.
        var hiddenTitles=List.of("Sem janela","Agendada","Encerrada","Retirada","Externa","Sem questões");
        for(String title:hiddenTitles){
            UUID hidden=UUID.randomUUID();
            jdbc.update("insert into activities(id,classroom_id,title,resource_kind) values (?,?,?,?)",hidden,room,title,title.equals("Externa")?"EXTERNAL":"INTERNAL");
            if(!title.equals("Sem questões")) jdbc.update("insert into activity_questions(id,activity_id,type,statement,difficulty,position) values (?,?,'OPEN','SEGREDO_ENUNCIADO','EASY',0)",UUID.randomUUID(),hidden);
            if(!title.equals("Sem janela")) jdbc.update("""
                    insert into activity_availability(id,activity_id,published_at,opens_at,closes_at,revoked_at,published_by,revoked_by)
                    values (?,?,now()-interval '2 days',
                    case when ?='Agendada' then now()+interval '1 day' else null end,
                    case when ?='Encerrada' then now()-interval '1 day' else null end,
                    case when ?='Retirada' then now() else null end,'qa',case when ?='Retirada' then 'qa' else null end)
                    """,UUID.randomUUID(),hidden,title,title,title,title);
        }
        var foreign=activity(true,true);
        assertThat(post(teacher,"/api/activities/"+foreign.getId()+"/availability/publish","{}").statusCode()).isEqualTo(200);
        var before=jdbc.queryForObject("select count(*) from activity_submissions",Integer.class);
        var visible=get(learner,path);
        assertThat(visible.statusCode()).isEqualTo(200);
        assertThat(visible.headers().firstValue("Cache-Control").orElse("")).contains("no-store","private");
        assertThat(visible.body()).contains(id.toString(),"Atividade própria","IN_PROGRESS","\"timeLimitMinutes\":30")
                .doesNotContain(foreign.getId().toString(),otherEnrollment.toString(),"SUBMITTED","SEGREDO_ENUNCIADO","questions","answer","publishedFeedback");
        var itemJson=tools.jackson.databind.json.JsonMapper.builder().build().readTree(visible.body()).get("items").get(0);
        assertThat(itemJson.has("items")).isFalse();
        for(String title:hiddenTitles) assertThat(visible.body()).doesNotContain(title);
        assertThat(send(learner.client(),"POST",path+"/"+id+"/start","{}",null).statusCode()).isEqualTo(403);
        for(int i=0;i<25;i++){
            UUID extra=UUID.randomUUID();
            jdbc.update("insert into activities(id,classroom_id,title) values (?,?,?)",extra,room,"Extra "+i);
            jdbc.update("insert into activity_questions(id,activity_id,type,statement,difficulty,position) values (?,?,'OPEN','Enunciado','EASY',0)",UUID.randomUUID(),extra);
            jdbc.update("insert into activity_availability(id,activity_id,published_at,published_by) values (?,?,now()-interval '1 minute','qa')",UUID.randomUUID(),extra);
        }
        var mapper=tools.jackson.databind.json.JsonMapper.builder().build();
        var first=mapper.readTree(get(learner,path+"?page=0").body());
        var next=mapper.readTree(get(learner,path+"?page=1").body());
        assertThat(first.get("items").size()).isEqualTo(25);
        assertThat(first.get("hasNext").asBoolean()).isTrue();
        assertThat(next.get("items").size()).isEqualTo(1);
        assertThat(next.get("hasNext").asBoolean()).isFalse();
        assertThat(first.get("items").toString()).doesNotContain(next.get("items").get(0).get("id").asText());
        jdbc.update("update enrollments set active=false where id=?",enrollment);
        assertThat(get(learner,path).body()).contains("\"items\":[]");
        jdbc.update("update enrollments set active=true where id=?",enrollment);
        jdbc.update("update classrooms set student_study_access_enabled=false where id=?",room);
        assertThat(get(learner,path).body()).contains("\"items\":[]");
        jdbc.update("update student_account_identities set revoked_at=now() where account_id=?",account);
        assertThat(get(learner,path).statusCode()).isIn(401,403);
        assertThat(jdbc.queryForObject("select count(*) from activity_submissions",Integer.class)).isEqualTo(before);
    }

    @Test void authorizedCoreSharesAttemptAndDeadlineAndNeverCallsNestedExpiry() throws Exception {
        var activity=activity(true,true);
        UUID id=activity.getId(), room=jdbc.queryForObject("select classroom_id from activities where id=?",UUID.class,id);
        UUID student=UUID.randomUUID(), enrollment=UUID.randomUUID(), account=UUID.randomUUID(), identity=UUID.randomUUID();
        String subject="core-"+identity;
        jdbc.update("insert into students(id,name) values (?,?)",student,"Núcleo");
        jdbc.update("insert into enrollments(id,classroom_id,student_id) values (?,?,?)",enrollment,room,student);
        jdbc.update("insert into student_accounts(id,student_id,status) values (?,?,'ACTIVE')",account,student);
        jdbc.update("insert into student_account_identities(id,account_id,method,issuer,subject,verified_at) values (?,?,'OIDC',?,?,now())",identity,account,GOOGLE,subject);
        jdbc.update("update activities set time_limit_minutes=30 where id=?",id);
        var teacher=teacher();
        String path="/api/activities/"+id+"/availability";
        Instant close=Instant.now().plusSeconds(600).truncatedTo(java.time.temporal.ChronoUnit.MILLIS);
        assertThat(post(teacher,path+"/publish","{\"closesAt\":\""+close+"\"}").statusCode()).isEqualTo(200);
        var actor=principal(subject);
        var tx=new org.springframework.transaction.support.TransactionTemplate(txManager);
        tx.setTimeout(8);
        assertThatThrownBy(()->submissionCore.startUnderAuthorization(id,enrollment))
                .isInstanceOf(org.springframework.transaction.IllegalTransactionStateException.class);
        var attempt=tx.execute(status->{
            var context=authorization.lockAvailable(actor,id);
            return submissionCore.startUnderAuthorization(id,context.enrollmentId());
        });
        UUID attemptId=attempt.getId();
        assertThat(attempt.getDeadlineAt()).isEqualTo(close);
        assertThat(submissionCore.start(id,enrollment).getId()).isEqualTo(attemptId);
        assertThat(tx.execute(status->{
            var context=authorization.lockAvailable(actor,id);
            return submissionCore.startUnderAuthorization(id,context.enrollmentId());
        }).getDeadlineAt()).isEqualTo(close);
        UUID item=UUID.randomUUID();
        var command=new br.com.arenadev.submission.SubmissionItemService.SaveItem(
                br.com.arenadev.submission.SubmissionItemKind.TEXT,null,0,Map.of("value","Resposta confirmada"));
        assertThatThrownBy(()->itemCore.saveItemUnderAuthorization(id,enrollment,attemptId,item,command))
                .isInstanceOf(org.springframework.transaction.IllegalTransactionStateException.class);
        tx.executeWithoutResult(status->{
            var context=authorization.lockEditableAttempt(actor,id,attemptId);
            itemCore.saveItemUnderAuthorization(id,context.enrollmentId(),attemptId,item,command);
        });
        // Existing item id must not move into another submission, even for the same activity.
        UUID secondStudent=UUID.randomUUID(), secondEnrollment=UUID.randomUUID();
        jdbc.update("insert into students(id,name) values (?,?)",secondStudent,"Outra pessoa");
        jdbc.update("insert into enrollments(id,classroom_id,student_id) values (?,?,?)",secondEnrollment,room,secondStudent);
        UUID secondAttempt=submissionCore.start(id,secondEnrollment).getId();
        assertThatThrownBy(()->itemCore.saveItem(id,secondAttempt,item,command))
                .isInstanceOfSatisfying(org.springframework.web.server.ResponseStatusException.class,e->assertThat(e.getStatusCode().value()).isEqualTo(404));
        assertThat(jdbc.queryForObject("select submission_id from submission_items where id=?",UUID.class,item)).isEqualTo(attemptId);
        tx.executeWithoutResult(status->{
            var context=authorization.lockEditableAttempt(actor,id,attemptId);
            itemCore.submitUnderAuthorization(id,context.enrollmentId(),attemptId);
        });
        deadlineCore.expireIfDue(attemptId);
        assertThat(jdbc.queryForObject("select count(*) from submission_process_events where submission_id=? and event_type='SUBMITTED'",Integer.class,attemptId)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from activity_submissions where enrollment_id=? and activity_id=?",Integer.class,enrollment,id)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select content_json from submission_items where id=?",String.class,item)).contains("Resposta confirmada");
        assertThat(post(teacher,path+"/revoke","{\"version\":0}").statusCode()).isEqualTo(200);
        assertThatThrownBy(()->tx.execute(status->submissionCore.startUnderAuthorization(id,enrollment)))
                .isInstanceOfSatisfying(org.springframework.web.server.ResponseStatusException.class,e->assertThat(e.getStatusCode().value()).isEqualTo(404));
    }

    @Test void asyncTeacherStudentRoundTripUsesRealHttpAndPublishedHistory() throws Exception {
        var activity=activity(true,true);
        UUID id=activity.getId(), room=jdbc.queryForObject("select classroom_id from activities where id=?",UUID.class,id);
        UUID question=jdbc.queryForObject("select id from activity_questions where activity_id=?",UUID.class,id);
        jdbc.update("update activity_questions set type='MULTIPLE_CHOICE',options_json=?,answer_json=?,expected_answer='PRIVATE_EXPECTED',explanation='PRIVATE_EXPLANATION' where id=?",
                "[{\"id\":\"original-a\",\"text\":\"Opção A\"},{\"id\":\"original-b\",\"text\":\"Opção B\"}]", "\"original-b\"",question);
        jdbc.update("update activities set time_limit_minutes=30 where id=?",id);
        var teacher=teacher();
        String aSubject="http-async-"+UUID.randomUUID();
        String bSubject="http-async-"+UUID.randomUUID();
        var student=student("google",aSubject,null,null,"Aluno HTTP");
        var other=student("google",bSubject,null,null,"Outro HTTP");
        UUID a=UUID.randomUUID(), b=UUID.randomUUID();
        jdbc.update("insert into students(id,name) values (?,?),(?,?)",a,"Aluno HTTP",b,"Outro HTTP");
        jdbc.update("insert into enrollments(id,classroom_id,student_id) values (?,?,?)",UUID.randomUUID(),room,a);
        jdbc.update("update student_accounts set student_id=? where id=?",a,accounts.findActiveVerifiedOidcAccount(GOOGLE,aSubject).orElseThrow().accountId());
        jdbc.update("update student_accounts set student_id=? where id=?",b,accounts.findActiveVerifiedOidcAccount(GOOGLE,bSubject).orElseThrow().accountId());
        String path="/api/student-account/study/activities/"+id, pub="/api/activities/"+id+"/availability";
        var mapper=tools.jackson.databind.json.JsonMapper.builder().build();
        assertThat(get(student,path).statusCode()).isEqualTo(404);
        assertThat(post(teacher,pub+"/publish","{}").statusCode()).isEqualTo(200);
        assertThat(get(teacher,path).statusCode()).isEqualTo(403);
        assertThat(get(new Browser(client(),null),path).statusCode()).isEqualTo(401);
        assertThat(get(other,path).statusCode()).isEqualTo(404);
        var before=get(student,path);
        assertThat(before.statusCode()).isEqualTo(200);
        assertThat(before.headers().firstValue("Cache-Control").orElse("")).contains("private","no-store");
        assertThat(mapper.readTree(before.body()).get("questions").size()).isZero();
        assertThat(jdbc.queryForObject("select count(*) from activity_submissions where activity_id=?",Integer.class,id)).isZero();
        assertThat(send(student.client(),"POST",path+"/start","{}",null).statusCode()).isEqualTo(403);
        var mismatched=student.client().send(java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://localhost:"+port+path+"/start"))
                .header("Content-Type","application/json").header("X-XSRF-TOKEN",student.csrf())
                .header("X-Expected-Student-Account",UUID.randomUUID().toString())
                .POST(java.net.http.HttpRequest.BodyPublishers.ofString("{}")).build(),java.net.http.HttpResponse.BodyHandlers.ofString());
        assertThat(mismatched.statusCode()).isEqualTo(401);
        assertThat(jdbc.queryForObject("select count(*) from activity_submissions where activity_id=?",Integer.class,id)).isZero();
        var started=post(student,path+"/start","{}");
        assertThat(started.statusCode()).as(started.body()).isEqualTo(200);
        var card=mapper.readTree(started.body());
        String attempt=card.get("submissionId").asText();
        String opaque=null;
        for(var option:card.get("questions").get(0).get("options")) {
            if(option.get("text").asText().equals("Opção B")) opaque=option.get("id").asText();
        }
        assertThat(opaque).isNotNull().isNotEqualTo("original-b");
        assertThat(started.body()).doesNotContain("original-a","original-b","PRIVATE_EXPECTED","PRIVATE_EXPLANATION");
        assertThat(field(post(student,path+"/start","{}").body(),"submissionId")).isEqualTo(attempt);
        String item=path+"/submissions/"+attempt+"/items/"+UUID.randomUUID();
        String answer=mapper.writeValueAsString(Map.of("kind","QUESTION_RESPONSE","questionId",question,"position",0,"content",Map.of("value",opaque)));
        assertThat(send(other.client(),"PUT",item,answer,other.csrf()).statusCode()).isEqualTo(404);
        assertThat(send(student.client(),"PUT",item,answer,null).statusCode()).isEqualTo(403);
        var saved=send(student.client(),"PUT",item,answer,student.csrf());
        assertThat(saved.statusCode()).as(saved.body()).isEqualTo(200);
        assertThat(saved.body()).contains(opaque).doesNotContain("original-b");
        assertThat(get(student,path).body()).contains(opaque);
        String submit=path+"/submissions/"+attempt+"/submit";
        var sent=post(student,submit,"{}");
        assertThat(sent.statusCode()).as(sent.body()).isEqualTo(200);
        assertThat(field(post(student,submit,"{}").body(),"submittedAt")).isEqualTo(field(sent.body(),"submittedAt"));
        String assessment="/api/activities/"+id+"/submissions/"+attempt+"/assessment";
        var review=get(teacher,assessment);
        assertThat(review.statusCode()).isEqualTo(200);
        var criteria=mapper.readTree(review.body()).get("criteria");
        for(var criterion:criteria){
            if(criterion.get("awardedPoints").isNull()){
                var score=send(teacher.client(),"PUT",assessment+"/criteria/"+criterion.get("id").asText(),
                        "{\"awardedPoints\":1,\"teacherComment\":\"NOTA_PRIVADA\"}",teacher.csrf());
                assertThat(score.statusCode()).as(score.body()).isEqualTo(200);
            }
        }
        var grade=post(teacher,assessment+"/grade","{}");
        assertThat(grade.statusCode()).as(grade.body()).isEqualTo(200);
        assertThat(send(teacher.client(),"PUT",assessment+"/feedback/draft","{\"feedback\":\"Ótimo trabalho no exercício.\"}",teacher.csrf()).statusCode()).isEqualTo(200);
        assertThat(get(student,path).body()).doesNotContain("Ótimo trabalho","NOTA_PRIVADA");
        var published=post(teacher,assessment+"/feedback/publish","{}");
        assertThat(published.statusCode()).as(published.body()).isEqualTo(200);
        assertThat(get(student,path).body()).contains("Ótimo trabalho","publishedScore").doesNotContain("NOTA_PRIVADA","original-b");
        assertThat(post(teacher,pub+"/revoke","{\"version\":0}").statusCode()).isEqualTo(200);
        assertThat(get(student,path).statusCode()).isEqualTo(404);
        var history=get(student,"/api/student-account/study/submissions?page=0");
        assertThat(history.statusCode()).isEqualTo(200);
        assertThat(history.body()).contains("Ótimo trabalho",attempt).doesNotContain("original-b","NOTA_PRIVADA");
        assertThat(jdbc.queryForObject("select count(*) from activity_submissions where activity_id=?",Integer.class,id)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from submission_process_events where submission_id=?::uuid and event_type='SUBMITTED'",Integer.class,attempt)).isEqualTo(1);
    }

    private record RunnerLearner(UUID studentId, UUID enrollmentId, UUID identityId,
            org.springframework.security.oauth2.core.oidc.user.OidcUser principal) {}

    private RunnerLearner runnerLearner(UUID room) {
        UUID studentId=UUID.randomUUID(), enrollment=UUID.randomUUID(), account=UUID.randomUUID(), identity=UUID.randomUUID();
        String subject="runner-"+identity;
        jdbc.update("insert into students(id,name) values (?,?)",studentId,"Aluno runner");
        jdbc.update("insert into enrollments(id,classroom_id,student_id) values (?,?,?)",enrollment,room,studentId);
        jdbc.update("insert into student_accounts(id,student_id,status) values (?,?,'ACTIVE')",account,studentId);
        jdbc.update("insert into student_account_identities(id,account_id,method,issuer,subject,verified_at) values (?,?,'OIDC',?,?,now())",identity,account,GOOGLE,subject);
        return new RunnerLearner(studentId,enrollment,identity,principal(subject));
    }

    @Test void internalRunnerAndArenaShareOpaqueQuestionsAttemptAndPublishedBoundary() throws Exception {
        var activity=activity(true,true);
        UUID id=activity.getId(), room=jdbc.queryForObject("select classroom_id from activities where id=?",UUID.class,id);
        UUID question=jdbc.queryForObject("select id from activity_questions where activity_id=?",UUID.class,id);
        jdbc.update("update activity_questions set type='MULTIPLE_CHOICE',options_json=?,answer_json=?,expected_answer='PROTECTED_EXPECTED',explanation='PROTECTED_EXPLANATION' where id=?",
                "[{\"id\":\"raw-a\",\"text\":\"Opção A\"},{\"id\":\"raw-b\",\"text\":\"Opção B\"}]", "\"raw-b\"",question);
        jdbc.update("update activities set time_limit_minutes=15,individual_option_order=true,individual_question_order=true where id=?",id);
        var own=runnerLearner(room);
        var other=runnerLearner(room);
        var foreignRoom=activity(true,true);
        UUID foreignRoomId=jdbc.queryForObject("select classroom_id from activities where id=?",UUID.class,foreignRoom.getId());
        var foreign=runnerLearner(foreignRoomId);
        var teacher=teacher();
        String path="/api/activities/"+id+"/availability";
        assertThat(post(teacher,path+"/publish","{}").statusCode()).isEqualTo(200);
        assertStatus(401,()->runner.start(null,id));
        assertStatus(404,()->runner.start(foreign.principal(),id));
        var tx=new org.springframework.transaction.support.TransactionTemplate(txManager);
        assertThatThrownBy(()->tx.execute(status->runner.start(own.principal(),id))).isInstanceOf(IllegalStateException.class);
        var card=runner.start(own.principal(),id);
        UUID attempt=card.submissionId();
        assertThat(card.deadlineAt()).isEqualTo(card.startedAt().plusSeconds(900));
        assertThat(card.publishedScore()).isNull();
        assertThat(card.publishedFeedback()).isNull();
        var q=card.questions().getFirst();
        @SuppressWarnings("unchecked")
        var options=(List<Map<String,Object>>)q.options();
        String opaque=options.stream().filter(o->o.get("text").equals("Opção B")).findFirst().orElseThrow().get("id").toString();
        assertThat(opaque).isNotEqualTo("raw-b");
        var ownSession=sessions.start(room,"Arena compartilhada",Set.of(own.studentId(),other.studentId()));
        joins.ensureCode(ownSession.id());
        var access=joins.issueMemberAccess(ownSession.id(),own.studentId(),own.identityId());
        var response=client().send(java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://localhost:"+port+"/api/join/"+access.code()+"/activities/"+id+"/start"))
                .header("X-Participant-Token",access.token()).POST(java.net.http.HttpRequest.BodyPublishers.noBody()).build(),java.net.http.HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        var mapper=tools.jackson.databind.json.JsonMapper.builder().build();
        var arena=mapper.readTree(response.body());
        assertThat(arena.get("submissionId").asText()).isEqualTo(attempt.toString());
        assertThat(Instant.parse(arena.get("deadlineAt").asText())).isEqualTo(card.deadlineAt());
        assertThat(arena.get("questions").toString()).isEqualTo(mapper.writeValueAsString(card.questions()));
        assertThat(response.body()).doesNotContain("raw-a","raw-b","PROTECTED_EXPECTED","PROTECTED_EXPLANATION");
        var second=runner.start(other.principal(),id);
        UUID item=UUID.randomUUID();
        var request=new br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest(
                br.com.arenadev.submission.SubmissionItemKind.QUESTION_RESPONSE,question,0,Map.of("value",opaque));
        assertStatus(404,()->runner.save(other.principal(),id,attempt,item,request));
        assertStatus(404,()->runner.submit(other.principal(),id,attempt));
        assertStatus(400,()->runner.save(other.principal(),id,second.submissionId(),UUID.randomUUID(),request));
        assertStatus(400,()->runner.save(own.principal(),id,attempt,item,new br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest(
                br.com.arenadev.submission.SubmissionItemKind.QUESTION_RESPONSE,question,0,Map.of("value","raw-b"))));
        var saved=runner.save(own.principal(),id,attempt,item,request);
        assertThat(saved.items().getFirst().content()).isEqualTo(Map.of("value",opaque));
        assertThat(jdbc.queryForObject("select content_json from submission_items where id=?",String.class,item)).contains("raw-b").doesNotContain(opaque);
        runner.paste(own.principal(),id,attempt,item,30);
        assertThat(jdbc.queryForObject("select count(*) from submission_process_events where submission_id=? and event_type='PASTE'",Integer.class,attempt)).isEqualTo(1);
        var deleted=runner.delete(own.principal(),id,attempt,item);
        assertThat(deleted.items()).isEmpty();
        runner.save(own.principal(),id,attempt,item,request);
        var submitted=runner.submit(own.principal(),id,attempt);
        assertThat(submitted.submittedAt()).isNotNull();
        assertThat(runner.submit(own.principal(),id,attempt).submittedAt()).isEqualTo(submitted.submittedAt());
        assertThat(runner.start(own.principal(),id).submissionId()).isEqualTo(attempt);
        assertThat(submitted.publishedScore()).isNull();
        assertThat(jdbc.queryForObject("select count(*) from submission_process_events where submission_id=? and event_type='SUBMITTED'",Integer.class,attempt)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select count(*) from submission_assessments where submission_id=?",Integer.class,attempt)).isEqualTo(1);
        assertStatus(409,()->runner.save(own.principal(),id,attempt,item,request));
        jdbc.update("update student_account_identities set revoked_at=now() where id=?",other.identityId());
        assertStatus(404,()->runner.start(other.principal(),id));
        assertStatus(404,()->runner.paste(other.principal(),id,second.submissionId(),null,20));
        assertThat(post(teacher,path+"/revoke","{\"version\":0}").statusCode()).isEqualTo(200);
        assertStatus(404,()->runner.submit(own.principal(),id,attempt));
        sessions.finish(ownSession.id());
    }

    @Test void confirmedQuestionAssociationSurvivesConflictingSaveAndCanonicalRetry() throws Exception {
        var activity=activity(true,true);
        UUID id=activity.getId(), room=jdbc.queryForObject("select classroom_id from activities where id=?",UUID.class,id);
        UUID first=jdbc.queryForObject("select id from activity_questions where activity_id=?",UUID.class,id);
        UUID second=UUID.randomUUID();
        jdbc.update("insert into activity_questions(id,activity_id,type,statement,difficulty,position) values (?,?,'OPEN','Segunda questão','EASY',1)",second,id);
        var learner=runnerLearner(room);
        assertThat(post(teacher(),"/api/activities/"+id+"/availability/publish","{}").statusCode()).isEqualTo(200);
        UUID attempt=runner.start(learner.principal(),id).submissionId();
        UUID item=UUID.randomUUID();
        var questionKind=br.com.arenadev.submission.SubmissionItemKind.QUESTION_RESPONSE;
        var textKind=br.com.arenadev.submission.SubmissionItemKind.TEXT;
        var request=new br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest(questionKind,first,0,Map.of("value","Confirmada"));
        runner.save(learner.principal(),id,attempt,item,request);
        long version=jdbc.queryForObject("select version from submission_items where id=?",Long.class,item);
        int events=jdbc.queryForObject("select count(*) from submission_process_events where submission_id=?",Integer.class,attempt);
        assertStatus(409,()->runner.save(learner.principal(),id,attempt,item,
                new br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest(questionKind,second,1,Map.of("value","Outra"))));
        assertStatus(409,()->itemCore.saveItem(id,attempt,item,
                new br.com.arenadev.submission.SubmissionItemService.SaveItem(textKind,null,0,Map.of("value","Mudança indevida"))));
        assertThat(jdbc.queryForObject("select question_id from submission_items where id=?",UUID.class,item)).isEqualTo(first);
        assertThat(jdbc.queryForObject("select version from submission_items where id=?",Long.class,item)).isEqualTo(version);
        assertThat(jdbc.queryForObject("select content_json from submission_items where id=?",String.class,item)).contains("Confirmada");
        assertThat(jdbc.queryForObject("select count(*) from submission_process_events where submission_id=?",Integer.class,attempt)).isEqualTo(events);
        // A retry with a different client-generated ID for the same question
        // must still find the canonical stored item instead of duplicating it.
        runner.save(learner.principal(),id,attempt,UUID.randomUUID(),request);
        assertThat(jdbc.queryForObject("select count(*) from submission_items where submission_id=? and question_id=?",Integer.class,attempt,first)).isEqualTo(1);
        assertThat(jdbc.queryForObject("select id from submission_items where submission_id=? and question_id=?",UUID.class,attempt,first)).isEqualTo(item);
        UUID complement=UUID.randomUUID();
        runner.save(learner.principal(),id,attempt,complement,
                new br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest(textKind,null,1000,Map.of("value","Texto")));
        runner.save(learner.principal(),id,attempt,complement,
                new br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest(
                        br.com.arenadev.submission.SubmissionItemKind.CODE,null,1000,Map.of("value","Código")));
        assertStatus(409,()->runner.save(learner.principal(),id,attempt,complement,
                new br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest(questionKind,second,1,Map.of("value","Inválida"))));
        assertThat(jdbc.queryForObject("select kind from submission_items where id=?",String.class,complement)).isEqualTo("CODE");
        runner.submit(learner.principal(),id,attempt);
        assertThat(jdbc.queryForObject("select count(*) from submission_process_events where submission_id=? and event_type='SUBMITTED'",Integer.class,attempt)).isEqualTo(1);
    }

    @Test void runnerRefusesConcurrentLockThenReusesLegacyAttemptAndSweepFinalizesOnce() throws Exception {
        var activity=activity(true,true);
        UUID id=activity.getId(), room=jdbc.queryForObject("select classroom_id from activities where id=?",UUID.class,id);
        var learner=runnerLearner(room);
        var teacher=teacher();
        String path="/api/activities/"+id+"/availability";
        assertThat(post(teacher,path+"/publish","{}").statusCode()).isEqualTo(200);
        var tx=new org.springframework.transaction.support.TransactionTemplate(txManager);
        var locked=new CountDownLatch(1); var release=new CountDownLatch(1);
        UUID attempt;
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()){
            var arena=pool.submit(()->tx.execute(status->{
                var created=submissionCore.start(id,learner.enrollmentId());
                locked.countDown();
                try{if(!release.await(10,TimeUnit.SECONDS)) throw new IllegalStateException("test timeout");}
                catch(InterruptedException ex){Thread.currentThread().interrupt();throw new IllegalStateException(ex);}
                return created.getId();
            }));
            assertThat(locked.await(10,TimeUnit.SECONDS)).isTrue();
            try { assertStatus(409,()->runner.start(learner.principal(),id)); }
            finally { release.countDown(); }
            attempt=arena.get(10,TimeUnit.SECONDS);
        }
        var resumed=runner.start(learner.principal(),id);
        assertThat(resumed.submissionId()).isEqualTo(attempt);
        assertThat(resumed.deadlineAt()).isNull();
        assertThat(jdbc.queryForObject("select count(*) from activity_submissions where activity_id=?",Integer.class,id)).isEqualTo(1);
        UUID item=UUID.randomUUID();
        var request=new br.com.arenadev.submission.ParticipantActivityProjection.SaveItemRequest(
                br.com.arenadev.submission.SubmissionItemKind.TEXT,null,0,Map.of("value","Salva"));
        runner.save(learner.principal(),id,attempt,item,request);
        jdbc.update("update activity_submissions set deadline_at=now()-interval '1 second' where id=?",attempt);
        assertStatus(409,()->runner.save(learner.principal(),id,attempt,item,request));
        deadlineCore.expireIfDue(attempt);
        var expired=runner.submit(learner.principal(),id,attempt);
        assertThat(expired.submittedAt()).isEqualTo(expired.deadlineAt());
        deadlineCore.expireIfDue(attempt);
        assertThat(jdbc.queryForObject("select count(*) from submission_process_events where submission_id=? and event_type='SUBMITTED'",Integer.class,attempt)).isEqualTo(1);
    }

    private static void assertStatus(int code, org.assertj.core.api.ThrowableAssert.ThrowingCallable action) {
        assertThatThrownBy(action).isInstanceOfSatisfying(org.springframework.web.server.ResponseStatusException.class,
                error->assertThat(error.getStatusCode().value()).isEqualTo(code));
    }

    @Test void transactionLocksActualIdentityWindowAndAttemptWithoutCreatingSubmissions() throws Exception {
        var activity=activity(true,true);
        UUID activityId=activity.getId();
        UUID room=jdbc.queryForObject("select classroom_id from activities where id=?",UUID.class,activityId);
        UUID studentId=UUID.randomUUID(), otherId=UUID.randomUUID(), enrollment=UUID.randomUUID(), otherEnrollment=UUID.randomUUID();
        UUID account=UUID.randomUUID(), otherAccount=UUID.randomUUID(), identity=UUID.randomUUID(), otherIdentity=UUID.randomUUID();
        String subject="tx-"+identity, otherSubject="tx-"+otherIdentity;
        jdbc.update("insert into students(id,name) values (?,?),(?,?)",studentId,"Autorizado",otherId,"Outro aluno");
        jdbc.update("insert into enrollments(id,classroom_id,student_id) values (?,?,?),(?,?,?)",enrollment,room,studentId,otherEnrollment,room,otherId);
        jdbc.update("insert into student_accounts(id,student_id,status) values (?,?,'ACTIVE'),(?,?,'ACTIVE')",account,studentId,otherAccount,otherId);
        jdbc.update("insert into student_account_identities(id,account_id,method,issuer,subject,verified_at) values (?,?,'OIDC',?,?,now()),(?,?,'OIDC',?,?,now())",identity,account,GOOGLE,subject,otherIdentity,otherAccount,GOOGLE,otherSubject);
        var actor=principal(subject);
        var otherActor=principal(otherSubject);
        var teacher=teacher();
        String path="/api/activities/"+activityId+"/availability";
        assertThat(post(teacher,path+"/publish","{}").statusCode()).isEqualTo(200);
        var tx=new org.springframework.transaction.support.TransactionTemplate(txManager);
        assertThatThrownBy(()->authorization.lockAvailable(actor,activityId))
                .isInstanceOf(org.springframework.transaction.IllegalTransactionStateException.class);
        var context=tx.execute(status->authorization.lockAvailable(actor,activityId));
        assertThat(context.enrollmentId()).isEqualTo(enrollment);
        UUID submission=UUID.randomUUID();
        jdbc.update("insert into activity_submissions(id,activity_id,enrollment_id,status,source,attempt_number) values (?,?,?,'IN_PROGRESS','ARENA',1)",submission,activityId,enrollment);
        assertThat(tx.execute(status->authorization.lockEditableAttempt(actor,activityId,submission)).enrollmentId()).isEqualTo(enrollment);
        assertThatThrownBy(()->tx.execute(status->authorization.lockEditableAttempt(otherActor,activityId,submission)))
                .isInstanceOfSatisfying(org.springframework.web.server.ResponseStatusException.class,e->assertThat(e.getStatusCode().value()).isEqualTo(404));
        // Concurrent revocation holds the identity row; NOWAIT fails rather than authorizing stale state.
        var locked=new CountDownLatch(1);var release=new CountDownLatch(1);
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()){
            var revoke=pool.submit(()->tx.executeWithoutResult(status->{
                jdbc.update("update student_account_identities set revoked_at=now() where id=?",identity);
                locked.countDown();
                try{ if(!release.await(10,TimeUnit.SECONDS)) throw new IllegalStateException("test timeout");}
                catch(InterruptedException ex){Thread.currentThread().interrupt();throw new IllegalStateException(ex);}
            }));
            assertThat(locked.await(10,TimeUnit.SECONDS)).isTrue();
            try {
                assertThatThrownBy(()->tx.execute(status->authorization.lockAvailable(actor,activityId)))
                        .isInstanceOfSatisfying(org.springframework.web.server.ResponseStatusException.class,e->assertThat(e.getStatusCode().value()).isEqualTo(409));
            } finally { release.countDown(); }
            revoke.get(10,TimeUnit.SECONDS);
        }
        assertThatThrownBy(()->tx.execute(status->authorization.lockAvailable(actor,activityId)))
                .isInstanceOfSatisfying(org.springframework.web.server.ResponseStatusException.class,e->assertThat(e.getStatusCode().value()).isEqualTo(404));
        assertThat(post(teacher,path+"/revoke","{\"version\":0}").statusCode()).isEqualTo(200);
        assertThatThrownBy(()->tx.execute(status->authorization.lockAvailable(otherActor,activityId)))
                .isInstanceOfSatisfying(org.springframework.web.server.ResponseStatusException.class,e->assertThat(e.getStatusCode().value()).isEqualTo(404));
        assertThat(jdbc.queryForObject("select count(*) from activity_submissions where activity_id=?",Integer.class,activityId)).isEqualTo(1);
    }

    private static org.springframework.security.oauth2.core.oidc.user.OidcUser principal(String subject){
        Instant now=Instant.now();
        return new org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser(
                List.of(new org.springframework.security.core.authority.SimpleGrantedAuthority("ROLE_STUDENT")),
                new org.springframework.security.oauth2.core.oidc.OidcIdToken("test-fixture",now.minusSeconds(30),now.plusSeconds(300),Map.of("iss",GOOGLE,"sub",subject)));
    }

    @Test void invalidActivityAndConcurrentPublishDoNotCreateExtraRows() throws Exception {
        var teacher = teacher();
        for(var item : List.of(activity(false,true),activity(true,false))) {
            String path="/api/activities/"+item.getId()+"/availability";
            assertThat(get(teacher,path).body()).contains("\"canPublish\":false");
            assertThat(post(teacher,path+"/publish","{}").statusCode()).isEqualTo(409);
        }
        var item = activity(true,true);
        String path="/api/activities/"+item.getId()+"/availability/publish";
        var second=teacher();
        var start=new CountDownLatch(1);
        try(var pool=Executors.newVirtualThreadPerTaskExecutor()){
            Future<Integer> a=pool.submit(()->{start.await();return post(teacher,path,"{}").statusCode();});
            Future<Integer> b=pool.submit(()->{start.await();return post(second,path,"{}").statusCode();});
            start.countDown();
            assertThat(List.of(a.get(15,TimeUnit.SECONDS),b.get(15,TimeUnit.SECONDS))).containsExactlyInAnyOrder(200,409);
        }
        assertThat(jdbc.queryForObject("select count(*) from activity_availability where activity_id=?",Integer.class,item.getId())).isEqualTo(1);
    }
}
