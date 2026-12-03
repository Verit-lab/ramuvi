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
    @Autowired private AsyncActivityAuthorizationTransaction authorization;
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
        assertThat(get(student,"/api/student-account/study/activities").statusCode()).isEqualTo(404);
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
