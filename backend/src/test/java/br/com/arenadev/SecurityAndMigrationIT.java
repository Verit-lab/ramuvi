package br.com.arenadev;

import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.IOException;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "app.teacher.username=test-teacher",
                "app.teacher.password=test-password",
                "spring.jpa.properties.hibernate.format_sql=false"
        }
)
class SecurityAndMigrationIT {
    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, SecurityAndMigrationIT.class);
    }

    @LocalServerPort
    private int port;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    @Qualifier("requestMappingHandlerMapping")
    private RequestMappingHandlerMapping routes;

    private HttpClient anonymousClient;
    private HttpClient sessionClient;

    @BeforeEach
    void createHttpClients() {
        anonymousClient = HttpClient.newHttpClient();

        CookieManager cookieManager = new CookieManager();
        cookieManager.setCookiePolicy(CookiePolicy.ACCEPT_ALL);
        sessionClient = HttpClient.newBuilder()
                .cookieHandler(cookieManager)
                .build();
    }

    @Test
    void appliesEveryMigrationAndValidatesTheOperationalSchema() {
        List<String> versions = jdbcTemplate.queryForList(
                "select version from flyway_schema_history where success order by installed_rank",
                String.class
        );
        Integer expectedTables = jdbcTemplate.queryForObject("""
                select count(*)
                from information_schema.tables
                where table_schema = 'public'
                  and table_name in (
                    'classrooms',
                    'students',
                    'enrollments',
                    'class_sessions',
                    'session_participants',
                    'score_events',
                    'activities',
                    'activity_questions',
                    'session_dynamics',
                    'group_history',
                    'external_result_imports',
                    'external_result_rows',
                    'session_join_codes',
                    'buzzer_rounds',
                    'buzzer_presses',
                    'session_timers',
                    'word_cloud_rounds',
                    'word_cloud_submissions',
                    'activity_steps',
                    'enrollment_device_claims',
                    'poll_rounds',
                    'poll_options',
                    'poll_votes',
                    'session_events',
                    'quiz_rounds',
                    'quiz_participant_answers',
                    'activity_submissions',
                    'submission_items',
                    'submission_assessments',
                    'activity_rubric_criteria',
                    'assessment_criteria',
                    'ai_assessment_suggestions',
                    'ai_assessment_criterion_suggestions',
                    'submission_process_events',
                    'activity_provider_links',
                    'submission_provider_links',
                    'integration_connections',
                    'external_classroom_links',
                    'external_student_links',
                    'external_activity_links',
                    'external_submission_links',
                    'sync_executions',
                    'sync_items',
                    'sync_checkpoints',
                    'integration_credentials',
                    'journeys',
                    'journey_stages',
                    'journey_stage_progress',
                    'learning_resources',
                    'journey_sections',
                    'learning_targets',
                    'interaction_definitions',
                    'interaction_options',
                    'interaction_runs',
                    'interaction_responses',
                    'interaction_evaluations',
                    'quiz_interaction_shadow_links',
                    'learning_evidence',
                    'poll_interaction_shadow_links',
                    'word_cloud_interaction_shadow_links',
                    'interaction_shadow_observations',
                    'learning_intervention_cycles',
                    'draw_attempts',
                    'draw_session_settings',
                    'draw_attempt_score_links',
                    'learning_error_clinic_notes',
                    'arena_session_resource_placements',
                    'learner_confidence',
                    'arena_material_publications',
                    'arena_material_section_commands',
                    'teacher_preferences',
                    'app_secrets',
                    'journey_overwrite_snapshots',
                    'student_accounts',
                    'student_account_identities',
                    'student_enrollment_invites',
                    'classroom_join_links',
                    'classroom_join_requests',
                    'learning_resource_snapshots',
                    'library_share_links',
                    'student_library_items',
                    'spring_session',
                    'spring_session_attributes',
                    'content_assets',
                    'interactive_resources',
                    'interactive_resource_revisions',
                    'journey_interactive_bindings',
                    'library_interactive_bindings',
                    'snapshot_interactive_bindings',
                    'arena_publication_interactive_bindings',
                    'objective_key_revisions',
                    'objective_score_revisions',
                    'live_lesson_material_grants',
                    'activity_availability'
                  )
                """, Integer.class);

        assertThat(versions).containsExactly(
                "1", "2", "3", "4", "5", "6", "7", "8", "9",
                "10", "11", "12", "13", "14", "15", "16", "17",
                "18", "19", "20", "21", "22", "23", "24", "25", "26", "27", "28", "29", "30", "31", "32",
                "33", "34", "35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46", "47", "48", "49", "50", "51", "52", "53", "54", "55", "56", "57", "58", "59", "60", "61", "62", "63", "64", "65", "66", "67", "68", "69", "70", "71", "72", "73", "74", "75", "76", "77", "78", "79", "80", "81", "82", "83", "84", "85", "86", "87", "89", "90", "91", "92"
        );
        // V75: recoverable ciphertext columns are nullable (legacy links) and paired with the kid.
        assertThat(jdbcTemplate.queryForList("""
                select column_name || ':' || is_nullable from information_schema.columns
                 where table_name = 'classroom_join_links'
                   and column_name in ('token_ciphertext', 'token_key_id')
                 order by column_name
                """, String.class)).containsExactly("token_ciphertext:YES", "token_key_id:YES");

        // V76 (ADR-0081): media metadata, unique per owner+hash, hash format enforced by the database.
        assertThat(jdbcTemplate.queryForList("""
                select column_name || ':' || is_nullable from information_schema.columns
                 where table_name = 'content_assets'
                 order by column_name
                """, String.class)).containsExactly("created_at:NO", "height:YES", "id:NO", "mime_type:NO",
                "owner_ref:NO", "sha256:NO", "size_bytes:NO", "width:YES");
        assertThat(jdbcTemplate.queryForObject("""
                select count(*) from pg_constraint where conname = 'uq_content_assets_owner_sha'
                """, Integer.class)).isEqualTo(1);

        // V82: the projection has a sealed manifest and relationally pinned revisions.
        assertThat(jdbcTemplate.queryForList("""
                select column_name || ':' || is_nullable from information_schema.columns
                where table_name='arena_material_publications'
                  and column_name in ('interactive_count','interactive_sealed')
                order by column_name
                """, String.class)).containsExactly("interactive_count:NO", "interactive_sealed:NO");
        assertThat(jdbcTemplate.queryForObject("""
                select count(*) from pg_trigger where not tgisinternal and tgenabled='O'
                and tgname in ('arena_publication_interactive_binding_guard',
                    'arena_publication_interactive_seal_guard', 'arena_publication_interactive_complete')
                """, Integer.class)).isEqualTo(3);
        assertThat(jdbcTemplate.queryForObject("""
                select count(*) from pg_constraint where contype='f'
                and conrelid='arena_publication_interactive_bindings'::regclass
                and confrelid='interactive_resource_revisions'::regclass
                and cardinality(conkey)=2
                """, Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject("""
                select count(*) from pg_constraint where convalidated and conname in
                    ('ck_lesson_material_revocation','ck_word_cloud_round_max_words','ck_activity_steps_word_cloud_max_words')
                """, Integer.class)).isEqualTo(3);
        assertThat(expectedTables).isEqualTo(94);
        assertThat(jdbcTemplate.queryForObject("""
                select count(*) from information_schema.columns
                where table_name='session_participants'
                  and column_name='access_identity_id' and data_type='uuid' and is_nullable='YES'
                """, Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject("""
                select count(*) from pg_constraint where convalidated and conname in
                  ('ck_activity_availability_dates','ck_activity_availability_revoked_by','ck_participant_access_identity')
                """, Integer.class)).isEqualTo(3);

    }

    @Test
    void everyControllerRouteUnderPublicSecurityPrefixesHasAnExplicitReviewEntry() {
        // Inventory of MVC routes exempt from teacher/student role at the
        // filter boundary. Not a substitute for contextual authorization.
        Set<String> required = Set.of(
                "GET /api/health", "GET /api/health/live", "GET /api/health/ready",
                "GET /api/auth/csrf", "POST /api/auth/login",
                "GET /api/join/{code}", "POST /api/join/{code}",
                "POST /api/join/{code}/device/recognize", "POST /api/join/{code}/device",
                "POST /api/join/device/revoke",
                "POST /api/join/{code}/quiz/{roundId}/answer",
                "GET /api/join/{code}/learning-check", "POST /api/join/{code}/learning-check/{runId}/answer",
                "GET /api/join/{code}/learning-check/{runId}/confidence",
                "POST /api/join/{code}/learning-check/{runId}/confidence",
                "GET /api/join/{code}/journeys",
                "GET /api/join/{code}/activities", "POST /api/join/{code}/activities/{activityId}/start",
                "PUT /api/join/{code}/activities/{activityId}/submissions/{submissionId}/items/{itemId}",
                "POST /api/join/{code}/activities/{activityId}/submissions/{submissionId}/submit",
                "POST /api/join/{code}/activities/{activityId}/submissions/{submissionId}/evidence/paste",
                "GET /api/join/{code}/lesson-materials", "GET /api/join/{code}/lesson-materials/{grantId}",
                "GET /api/join/{code}/lesson-materials/{grantId}/assets/{assetId}",
                "GET /api/learn/profile", "PUT /api/learn/profile", "GET /api/learn/live",
                "GET /api/learn/achievements",
                "GET /api/learn/journeys", "GET /api/learn/journeys/{journeyId}",
                "GET /api/learn/journeys/{journeyId}/contents/{contentId}",
                "GET /api/learn/journeys/{journeyId}/contents/{contentId}/assets/{assetId}",
                "POST /api/learn/journeys/{journeyId}/contents/{contentId}/start",
                "POST /api/learn/journeys/{journeyId}/contents/{contentId}/complete",
                "GET /api/learn/journeys/redeem/{code}", "POST /api/learn/journeys/redeem/bootstrap",
                "POST /api/learn/journeys/redeem",
                "GET /api/projector/{code}", "GET /api/projector/{code}/qr",
                "GET /api/projector/{code}/material",
                "GET /api/projector/{code}/material/assets/{assetId}"
        );
        Set<String> optional = Set.of("GET /api/student-account/providers",
                "POST /api/library/shares/preview", "POST /api/library/shares/preview/assets/{assetId}");
        Set<String> actual = new TreeSet<>();
        routes.getHandlerMethods().forEach((mapping, handler) -> {
            for (String path : mapping.getPatternValues()) {
                boolean publicPrefix = path.equals("/api/health") || path.startsWith("/api/health/")
                        || path.equals("/api/join") || path.startsWith("/api/join/")
                        || path.equals("/api/learn") || path.startsWith("/api/learn/")
                        || path.equals("/api/projector") || path.startsWith("/api/projector/")
                        || path.equals("/api/auth/csrf") || path.equals("/api/auth/login")
                        || path.equals("/api/student-account/providers")
                        || path.startsWith("/api/student-oidc/")
                        || path.startsWith("/ws/")
                        || path.equals("/api/library/shares/preview")
                        || path.startsWith("/api/library/shares/preview/assets/");
                if (!publicPrefix) continue;
                var methods = mapping.getMethodsCondition().getMethods();
                if (methods.isEmpty()) actual.add("ANY " + path);
                else methods.forEach(method -> actual.add(method.name() + " " + path));
            }
        });
        Set<String> reviewed = new TreeSet<>(required);
        reviewed.addAll(optional);
        assertThat(actual).as("new public MVC routes need contextual security review")
                .isSubsetOf(reviewed);
        assertThat(actual).as("baseline public MVC routes").containsAll(required);
    }

    @Test
    void keepsHealthPublicAndAdministrativeApisProtected() throws Exception {
        HttpResponse<String> live = send(anonymousClient, "GET", "/api/health/live", null);
        HttpResponse<String> ready = send(anonymousClient, "GET", "/api/health/ready", null);
        HttpResponse<String> classrooms = send(anonymousClient, "GET", "/api/classrooms", null);

        assertThat(live.statusCode()).isEqualTo(200);
        assertThat(live.body()).contains("\"status\":\"UP\"");
        assertThat(live.body()).contains("\"check\":\"liveness\"");
        assertThat(live.body()).contains("\"buildSha\":");
        // v0.12.7 (ADR-0079): the deployed artifact version is observable, from build-info.
        assertThat(live.body()).containsPattern("\"version\":\"\\d+\\.\\d+\\.\\d+\"");
        assertThat(ready.body()).containsPattern("\"version\":\"\\d+\\.\\d+\\.\\d+\"");
        assertThat(live.headers().firstValue("X-Request-Id")).isPresent();
        assertThat(live.headers().firstValue("X-Frame-Options")).contains("DENY");
        assertThat(live.headers().firstValue("Referrer-Policy")).contains("no-referrer");
        assertThat(ready.statusCode()).isEqualTo(200);
        assertThat(ready.headers().firstValue("Cache-Control")).contains("no-store");
        assertThat(live.headers().firstValue("Cache-Control")).contains("no-store");
        assertThat(ready.body()).contains("\"check\":\"readiness\"");
        assertThat(ready.body()).contains("\"database\":\"UP\"");
        assertThat(classrooms.statusCode()).isEqualTo(401);
        // A student-account invitation must never be anonymously issuable.
        String csrf = csrfToken(sessionClient);
        HttpResponse<String> invitation = send(sessionClient, "POST",
                "/api/student-account-invitations/enrollments/00000000-0000-0000-0000-000000000001",
                "{}", csrf);
        assertThat(invitation.statusCode()).isEqualTo(401);
    }

    @Test
    void authenticatesTeacherPersistsSessionAndInvalidatesItOnLogout() throws Exception {
        String csrfToken = csrfToken(sessionClient);
        HttpResponse<String> login = send(
                sessionClient,
                "POST",
                "/api/auth/login",
                "{\"username\":\"test-teacher\",\"password\":\"test-password\"}",
                csrfToken
        );
        HttpResponse<String> session = send(sessionClient, "GET", "/api/auth/session", null);
        HttpResponse<String> createClassroom = send(
                sessionClient,
                "POST",
                "/api/classrooms",
                "{\"name\":\"Turma de integração\",\"code\":\"test-11-3\"}",
                csrfToken
        );
        HttpResponse<String> interactive = send(sessionClient, "GET", "/api/library/interactive", null);
        assertThat(interactive.statusCode()).isEqualTo(404);
        HttpResponse<String> logout = send(sessionClient, "POST", "/api/auth/logout", "", csrfToken);
        HttpResponse<String> afterLogout = send(sessionClient, "GET", "/api/auth/session", null);

        assertThat(login.statusCode()).isEqualTo(200);
        assertThat(login.body()).contains("\"username\":\"test-teacher\"");
        assertThat(login.body()).contains("\"role\":\"TEACHER\"");
        assertThat(session.statusCode()).isEqualTo(200);
        assertThat(createClassroom.statusCode()).isEqualTo(201);
        assertThat(createClassroom.body()).contains("\"code\":\"TEST-11-3\"");
        assertThat(logout.statusCode()).isEqualTo(204);
        assertThat(afterLogout.statusCode()).isEqualTo(401);
    }

    @Test
    void rejectsInvalidTeacherCredentialsWithoutLeakingDetails() throws Exception {
        String csrfToken = csrfToken(sessionClient);
        HttpResponse<String> response = send(
                sessionClient,
                "POST",
                "/api/auth/login",
                "{\"username\":\"test-teacher\",\"password\":\"wrong-password\"}",
                csrfToken
        );

        assertThat(response.statusCode()).isEqualTo(401);
        assertThat(response.body()).contains("\"message\":\"Usuário ou senha inválidos.\"");
    }

    @Test
    void rateLimitsRepeatedInvalidLoginAttemptsWithoutChangingCredentialError() throws Exception {
        String csrfToken = csrfToken(sessionClient);
        for (int attempt = 0; attempt < 5; attempt++) {
            HttpResponse<String> response = send(
                    sessionClient,
                    "POST",
                    "/api/auth/login",
                    "{\"username\":\"rate-limited-user\",\"password\":\"wrong-password\"}",
                    csrfToken
            );
            assertThat(response.statusCode()).isEqualTo(401);
            assertThat(response.body()).contains("\"message\":\"Usuário ou senha inválidos.\"");
        }

        HttpResponse<String> blocked = send(
                sessionClient,
                "POST",
                "/api/auth/login",
                "{\"username\":\"rate-limited-user\",\"password\":\"wrong-password\"}",
                csrfToken
        );

        assertThat(blocked.statusCode()).isEqualTo(429);
        assertThat(blocked.headers().firstValue("Retry-After")).isPresent();
        assertThat(blocked.body()).contains("Muitas tentativas de login");
    }

    @Test
    void rejectsUnsafeTeacherRequestWithoutCsrfToken() throws Exception {
        HttpResponse<String> response = send(
                anonymousClient,
                "POST",
                "/api/auth/login",
                "{\"username\":\"test-teacher\",\"password\":\"test-password\"}"
        );

        assertThat(response.statusCode()).isEqualTo(403);
    }

    private String csrfToken(HttpClient client) throws IOException, InterruptedException {
        HttpResponse<String> response = send(client, "GET", "/api/auth/csrf", null);
        assertThat(response.statusCode()).isEqualTo(200);
        return response.body().replaceFirst(".*\\\"token\\\":\\\"([^\\\"]+)\\\".*", "$1");
    }

    private HttpResponse<String> send(HttpClient client, String method, String path, String body)
            throws IOException, InterruptedException {
        return send(client, method, path, body, null);
    }

    private HttpResponse<String> send(HttpClient client, String method, String path, String body, String csrfToken)
            throws IOException, InterruptedException {
        HttpRequest.BodyPublisher publisher = body == null
                ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(body);
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
                .header("Content-Type", "application/json");
        if (csrfToken != null) request.header("X-XSRF-TOKEN", csrfToken);
        return client.send(request.method(method, publisher).build(), HttpResponse.BodyHandlers.ofString());
    }
}
