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
