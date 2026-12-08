package br.com.arenadev.identity.account;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.dynamic.MechanicsService;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.support.SharedPostgres;
import br.com.arenadev.team.SessionTeamService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.session-teams.enabled=true",
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class SessionTeamsHttpIT extends OidcHttpSupport {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, SessionTeamsHttpIT.class);
    }

    @LocalServerPort int port;
    @Autowired ClassroomService classrooms;
    @Autowired StudentService students;
    @Autowired SessionService sessions;
    @Autowired MechanicsService mechanics;
    @Autowired SessionTeamService teams;
    @Autowired br.com.arenadev.session.SessionJoinService joinService;
    @Autowired br.com.arenadev.realtime.SessionRealtimeGateway gateway;
    @Override int port() { return port; }

    private UUID session() {
        var room = classrooms.create("Equipes " + UUID.randomUUID(), null);
        var ana = students.create(null, "Ana", null);
        var bia = students.create(null, "Bia", null);
        var caio = students.create(null, "Caio", null);
        var dora = students.create(null, "Dora", null);
        classrooms.enroll(room.id(), ana.id());
        classrooms.enroll(room.id(), bia.id());
        classrooms.enroll(room.id(), caio.id());
        classrooms.enroll(room.id(), dora.id());
        var session = sessions.start(room.id(), "Aula", Set.of(ana.id(), bia.id(), caio.id(), dora.id()));
        mechanics.setGroups(session.id(), List.of(List.of(ana.id(), bia.id()), List.of(caio.id(), dora.id())));
        return session.id();
    }

    @Test
    void teacherOnlyWithCsrfAndTeamMustBelongToRequestedSession() throws Exception {
        UUID first = session(), second = session();
        UUID team = teams.list(first).getFirst().id();
        String base = "/api/sessions/" + first + "/teams";
        String path = base + "/" + team;
        String wrongSession = "/api/sessions/" + second + "/teams/" + team;
        String payload = "{\"name\":\"Cometas\"}";
        var teacher = teacher();
        var anonymous = new Browser(client(), null);
        var student = student("google", "teams-" + UUID.randomUUID(), null, null, "Aluna");
        assertThat(get(anonymous, base).statusCode()).isEqualTo(401);
        assertThat(get(student, "/api/teacher/capabilities").statusCode()).isEqualTo(403);
        assertThat(get(teacher, "/api/teacher/capabilities").body()).contains("\"sessionTeams\":true");
        assertThat(get(student, base).statusCode()).isEqualTo(403);
        assertThat(send(student.client(), "PATCH", path, payload, student.csrf()).statusCode()).isEqualTo(403);
        assertThat(send(teacher.client(), "PATCH", path, payload, null).statusCode()).isEqualTo(403);
        assertThat(send(teacher.client(), "PATCH", wrongSession, payload, teacher.csrf()).statusCode()).isEqualTo(404);
        assertThat(get(teacher, base).statusCode()).isEqualTo(200);
        var result = send(teacher.client(), "PATCH", path, payload, teacher.csrf());
        assertThat(result.statusCode()).as(result.body()).isEqualTo(200);
        assertThat(result.body()).contains("Cometas");
        assertThat(teams.list(second)).extracting(SessionTeamService.TeamView::name).doesNotContain("Cometas");
    }
    @Test
    void realSocketsReceiveOnlyOwnTeamAndPrivateRefreshAfterCommit() throws Exception {
        UUID id = session();
        var code = joinService.ensureCode(id).code();
        var ana = joinService.join(code, "Ana");
        var caio = joinService.join(code, "Caio");
        var first = teams.list(id).getFirst();
        var second = teams.list(id).getLast();
        teams.update(id, first.id(), "Cometas", null, null);
        teams.update(id, second.id(), "Orion", null, null);
        var json = tools.jackson.databind.json.JsonMapper.builder().build();
        try (var a = new TeamSocket(id, ana.token()); var b = new TeamSocket(id, caio.token())) {
            var aSnapshot = json.readTree(a.await("RUNTIME_SNAPSHOT")).path("payload").path("ownTeam");
            var bSnapshot = json.readTree(b.await("RUNTIME_SNAPSHOT")).path("payload").path("ownTeam");
            assertThat(aSnapshot.path("team").path("name").asText()).isEqualTo("Cometas");
            assertThat(bSnapshot.path("team").path("name").asText()).isEqualTo("Orion");
            assertThat(aSnapshot.toString()).doesNotContain("Orion", "studentIds", "participantId", "teamId");
            a.await("AUTH_OK");
            b.await("AUTH_OK");

            // A forged team/participant identifier cannot change the authorized subject.
            a.send("{\"type\":\"OWN_TEAM_REQUEST\",\"participantId\":\""+caio.participantId()+"\",\"teamId\":\""+second.id()+"\"}");
            assertThat(json.readTree(a.await("OWN_TEAM_STATE")).path("payload").path("team").path("name").asText()).isEqualTo("Cometas");

            teams.update(id, first.id(), "Cometas II", null, null);
            var invalidationA = json.readTree(a.await("SESSION_TEAM_CHANGED"));
            var invalidationB = json.readTree(b.await("SESSION_TEAM_CHANGED"));
            assertThat(invalidationA.path("payload").isEmpty()).isTrue();
            assertThat(invalidationB.path("payload").isEmpty()).isTrue();
            a.send("{\"type\":\"OWN_TEAM_REQUEST\"}");
            b.send("{\"type\":\"OWN_TEAM_REQUEST\"}");
            assertThat(json.readTree(a.await("OWN_TEAM_STATE")).path("payload").path("team").path("name").asText()).isEqualTo("Cometas II");
            assertThat(json.readTree(b.await("OWN_TEAM_STATE")).path("payload").path("team").path("name").asText()).isEqualTo("Orion");
            // Fresh session snapshot after reconnect is authoritative.
            try (var reconnect = new TeamSocket(id, ana.token())) {
                assertThat(json.readTree(reconnect.await("RUNTIME_SNAPSHOT")).path("payload").path("ownTeam").path("team").path("name").asText()).isEqualTo("Cometas II");
            }
            joinService.releaseDevice(id, ana.participantId());
            a.send("{\"type\":\"OWN_TEAM_REQUEST\"}");
            assertThat(a.closed.get(8, java.util.concurrent.TimeUnit.SECONDS)).isEqualTo(1008);
            b.send("{\"type\":\"OWN_TEAM_REQUEST\"}");
            assertThat(json.readTree(b.await("OWN_TEAM_STATE")).path("payload").path("team").path("name").asText()).isEqualTo("Orion");
        }
    }

    @Test
    void teacherLogoutRevokesOnlyItsOwnExistingSocket() throws Exception {
        UUID id = session();
        var first = teacher();
        var second = teacher();
        try (var old = new TeamSocket(first.client(), id, "sessions", "{\"type\":\"PING\"}");
             var current = new TeamSocket(second.client(), id, "sessions", "{\"type\":\"PING\"}")) {
            old.await("LIVE_STAGE_STATE");
            current.await("LIVE_STAGE_STATE");
            old.await("PONG");
            current.await("PONG");
            assertThat(send(first.client(), "POST", "/api/auth/logout", null, first.csrf()).statusCode()).isEqualTo(204);
            assertThat(get(first, "/api/auth/session").statusCode()).isEqualTo(401);
            // A teacher-only broadcast must not leak even when the old socket
            // sends no more inbound frames after HTTP logout.
            gateway.broadcastTeachers(id, "TEACHER_REVOKE_TEST", java.util.Map.of("private", "synthetic"));
            assertThat(old.closed.get(8, java.util.concurrent.TimeUnit.SECONDS)).isEqualTo(1008);
            assertThat(old.types).doesNotContain("TEACHER_REVOKE_TEST");
            current.await("TEACHER_REVOKE_TEST");
            current.send("{\"type\":\"PING\"}");
            current.await("PONG");
        }
    }

    /** Isolated loopback functional load gate, not a capacity certification. */
    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(ints = {15, 30, 60})
    void integratedTeamFlowUnderConcurrentParticipantRefresh(int count) throws Exception {
        exerciseTeamFlow(count, null);
    }

    // Opt-in only; duration is bounded and ordinary CI keeps its fast functional gate.
    private static int soakSeconds() {
        String setting = System.getenv().getOrDefault("RAMUVI_TEAMS_SOAK_SECONDS", "0");
        if (!setting.matches("(?:0|[1-9][0-9]{0,4})")) throw new IllegalArgumentException("Soak seconds must be 0..14400");
        int seconds = Integer.parseInt(setting);
        if (seconds > 14400 || (seconds > 0 && seconds < 10)) throw new IllegalArgumentException("Soak seconds must be 0 or 10..14400");
        return seconds;
    }

    // Aggregate counters for this class's isolated database, not per-classroom/query attribution.
    private long[] databaseCounters() throws Exception {
        try (var connection = java.sql.DriverManager.getConnection(SharedPostgres.jdbcUrl(SessionTeamsHttpIT.class), SharedPostgres.username(), SharedPostgres.password());
             var statement = connection.createStatement();
             var result = statement.executeQuery("select xact_commit,xact_rollback,blks_read,blks_hit,tup_returned,tup_fetched,temp_bytes,deadlocks from pg_stat_database where datname=current_database()")) {
            assertThat(result.next()).isTrue();
            long[] counts = new long[8];
            for (int i=0;i<counts.length;i++) counts[i]=result.getLong(i+1);
            return counts;
        }
    }

    @Test
    void twoConcurrentClassroomsOfSixtyKeepPrivateAndPublicProjectionsIsolated() throws Exception {
        int seconds = soakSeconds();
        var before = seconds > 0 ? databaseCounters() : null;
        var bothReady = new java.util.concurrent.CyclicBarrier(2);
        try (var pool = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor()) {
            var first = pool.submit(() -> { exerciseTeamFlow(60, bothReady); return null; });
            var second = pool.submit(() -> { exerciseTeamFlow(60, bothReady); return null; });
            first.get(120L+seconds, java.util.concurrent.TimeUnit.SECONDS);
            second.get(120L+seconds, java.util.concurrent.TimeUnit.SECONDS);
        }
        if (before != null) {
            long[] after=databaseCounters();
            for(int i=0;i<after.length;i++) after[i]-=before[i];
            System.out.printf("TEAMS_SOAK_DB_SCOPE=ISOLATED_TEST_DATABASE xact_commit=%d xact_rollback=%d blks_read=%d blks_hit=%d tup_returned=%d tup_fetched=%d temp_bytes=%d deadlocks=%d%n",after[0],after[1],after[2],after[3],after[4],after[5],after[6],after[7]);
            assertThat(after[7]).isZero();
        }
        System.out.println("TEAMS_CONCURRENT_PASS classrooms=2 participants=120 teachers=2 projectors=2");
    }

    private void exerciseTeamFlow(int count, java.util.concurrent.CyclicBarrier bothReady) throws Exception {
        var room = classrooms.create("Carga Teams "+UUID.randomUUID(), null);
        var ids = new java.util.ArrayList<UUID>();
        var names = new java.util.ArrayList<String>();
        for (int i=0; i<count; i++) {
            String name = "Aluno carga "+i;
            var student = students.create(null, name, null);
            classrooms.enroll(room.id(), student.id());
            ids.add(student.id());
            names.add(name);
        }
        var session = sessions.start(room.id(), "Sessão carga", Set.copyOf(ids));
        UUID id = session.id();
        String base = "/api/sessions/"+id;
        var teacher = teacher();
        var json = tools.jackson.databind.json.JsonMapper.builder().build();
        var groups = new java.util.ArrayList<List<UUID>>();
        for (int i=0;i<count;i+=5) groups.add(List.copyOf(ids.subList(i,i+5)));
        var groupResponse = send(teacher.client(), "PUT", base+"/mechanics/groups",
                json.writeValueAsString(java.util.Map.of("groups",groups)),teacher.csrf());
        assertThat(groupResponse.statusCode()).as(groupResponse.body()).isEqualTo(200);
        var prefix = "Carga-" + id.toString().substring(0, 8) + "-";
        var formed = teams.list(id);
        assertThat(formed).hasSize(count/5);
        for (int i = 0; i < formed.size(); i++) {
            teams.update(id, formed.get(i).id(), prefix + i, null, null);
        }
        formed = teams.list(id);
        final var expectedTeams = formed;
        String code=joinService.ensureCode(id).code();
        var accesses = new java.util.ArrayList<br.com.arenadev.session.SessionJoinService.JoinAccessView>();
        for (String name:names) accesses.add(joinService.join(code,name));
        var sockets = new java.util.ArrayList<TeamSocket>();
        try (var http = java.net.http.HttpClient.newHttpClient();
             var pool = java.util.concurrent.Executors.newVirtualThreadPerTaskExecutor();
             var projector = new TeamSocket(http,id,"projector","{\"type\":\"AUTH_PROJECTOR\",\"code\":\""+code+"\"}");
             var teacherSocket = new TeamSocket(teacher.client(),id,"sessions","{\"type\":\"PING\"}")) {
            projector.await("RUNTIME_SNAPSHOT"); projector.await("AUTH_OK");
            teacherSocket.await("LIVE_STAGE_STATE"); teacherSocket.await("PONG");
            try {
                // Authenticate each participant and verify its actual private snapshot.
                for(int i=0;i<count;i++){
                    var socket = new TeamSocket(http,id,"sessions","{\"type\":\"AUTH_PARTICIPANT\",\"token\":\""+accesses.get(i).token()+"\"}");
                    sockets.add(socket);
                    var own=json.readTree(socket.await("RUNTIME_SNAPSHOT")).path("payload").path("ownTeam").path("team");
                    assertThat(own.path("name").asText()).isEqualTo(formed.get(i/5).name());
                    assertThat(own.path("score").asInt()).isZero();
                    socket.await("AUTH_OK");
                }
                if (bothReady != null) bothReady.await(60, java.util.concurrent.TimeUnit.SECONDS);
                var before=gateway.diagnostics(id);
                assertThat(before.connectedParticipants()).isEqualTo(count);
                assertThat(before.teacherSockets()).isEqualTo(1);
                assertThat(before.projectorSockets()).isEqualTo(1);
                assertThat(send(teacher.client(),"PUT",base+"/ranking/presentation","{\"mode\":\"TEAMS\",\"visible\":true}",teacher.csrf()).statusCode()).isEqualTo(200);
                // No eligible scored team yet; empty collective board stays hidden.
                assertThat(json.readTree(projector.await("PUBLIC_RANKING_STATE")).path("payload").path("visible").asBoolean()).isFalse();
                var batch=new java.util.ArrayList<java.util.Map<String,Object>>();
                for(int i=0;i<count;i++) batch.add(java.util.Map.of("classroomId",room.id(),"studentId",ids.get(i),
                        "sessionId",id,"points",i/5+1,"category","BONUS","source","ARENA","description","Carga",
                        "requestId",UUID.randomUUID()));
                long begin=System.nanoTime();
                var awarded=post(teacher,"/api/score-events/batch",json.writeValueAsString(batch));
                assertThat(awarded.statusCode()).as(awarded.body()).isEqualTo(201);
                long writeMs=(System.nanoTime()-begin)/1_000_000;
                var publicView=json.readTree(projector.await("PUBLIC_RANKING_STATE")).path("payload");
                assertThat(publicView.path("visible").asBoolean()).isTrue();
                assertThat(publicView.path("teams").size()).isEqualTo(count/5);
                for (var team : publicView.path("teams")) {
                    assertThat(team.path("name").asText()).startsWith(prefix);
                }
                assertThat(publicView.path("entries").isEmpty()).isTrue();
                assertThat(publicView.toString()).doesNotContain("studentIds","studentId","participantId","teamId","Aluno carga");
                var reads=new java.util.ArrayList<java.util.concurrent.Future<Long>>();
                for(int i=0;i<count;i++){
                    final int index=i;
                    reads.add(pool.submit(()->{
                        var socket=sockets.get(index);
                        var signal=json.readTree(socket.await("SESSION_TEAM_CHANGED")).path("payload");
                        assertThat(signal.isEmpty()).isTrue();
                        long start=System.nanoTime();
                        socket.send("{\"type\":\"OWN_TEAM_REQUEST\"}");
                        var own=json.readTree(socket.await("OWN_TEAM_STATE")).path("payload").path("team");
                        assertThat(own.path("name").asText()).isEqualTo(expectedTeams.get(index/5).name());
                        assertThat(own.path("score").asLong()).isEqualTo(5L*(index/5+1));
                        assertThat(own.size()).isEqualTo(4);
                        return (System.nanoTime()-start)/1_000_000;
                    }));
                }
                var latencies=new java.util.ArrayList<Long>();
                for(var result:reads) latencies.add(result.get(15,java.util.concurrent.TimeUnit.SECONDS));
                latencies.sort(Long::compareTo);
                long p95=latencies.get((int)Math.ceil(count*.95)-1);
                long endToEnd=(System.nanoTime()-begin)/1_000_000;
                long frames=gateway.diagnostics(id).framesSentSinceStart()-before.framesSentSinceStart();
                long p50=latencies.get((int)Math.ceil(count*.50)-1);
                long p99=latencies.get((int)Math.ceil(count*.99)-1);
                System.out.printf("TEAMS_LOAD count=%d parallel=%s batch_ms=%d refresh_p50_ms=%d refresh_p95_ms=%d refresh_p99_ms=%d refresh_max_ms=%d flow_ms=%d global_frames_delta=%d%n",
                        count,bothReady != null,writeMs,p50,p95,p99,latencies.getLast(),endToEnd,frames);
                // Additional opt-in repeated waves on the very same authenticated connections.
                // These measure process-level resource usage, not per-classroom CPU attribution.
                String roundsSetting = System.getenv().getOrDefault("RAMUVI_TEAMS_BENCH_ROUNDS", "1");
                if (!roundsSetting.matches("(?:[1-9]|1[0-9]|20)")) throw new IllegalArgumentException("Benchmark rounds must be 1..20");
                int rounds = Integer.parseInt(roundsSetting);
                int duration = bothReady != null ? soakSeconds() : 0;
                if (rounds > 1 || duration > 0) {
                    var os = (com.sun.management.OperatingSystemMXBean) java.lang.management.ManagementFactory.getOperatingSystemMXBean();
                    var memory = java.lang.management.ManagementFactory.getMemoryMXBean();
                    long cpuStart = os.getProcessCpuTime(), heapStart = memory.getHeapMemoryUsage().getUsed();
                    long gcStart = java.lang.management.ManagementFactory.getGarbageCollectorMXBeans().stream().mapToLong(b -> Math.max(0, b.getCollectionCount())).sum();
                    long elapsedStart = System.nanoTime(), heapMax = heapStart;
                    var samples = new java.util.ArrayList<Long>();
                    long deadline = elapsedStart + java.util.concurrent.TimeUnit.SECONDS.toNanos(duration);
                    int completed = 0;
                    while (duration > 0 ? System.nanoTime() < deadline : completed < rounds) {
                        var tasks = new java.util.ArrayList<java.util.concurrent.Future<Long>>();
                        for (int i = 0; i < count; i++) {
                            final int index = i;
                            tasks.add(pool.submit(() -> {
                                var socket = sockets.get(index);
                                long start = System.nanoTime();
                                socket.send("{\"type\":\"OWN_TEAM_REQUEST\"}");
                                var own = json.readTree(socket.await("OWN_TEAM_STATE")).path("payload").path("team");
                                assertThat(own.path("name").asText()).isEqualTo(expectedTeams.get(index/5).name());
                                assertThat(own.path("score").asLong()).isEqualTo(5L*(index/5+1));
                                assertThat(own.size()).isEqualTo(4);
                                return (System.nanoTime()-start)/1_000_000;
                            }));
                        }
                        for (var task : tasks) samples.add(task.get(15, java.util.concurrent.TimeUnit.SECONDS));
                        heapMax = Math.max(heapMax, memory.getHeapMemoryUsage().getUsed());
                        teacherSocket.send("{\"type\":\"PING\"}"); teacherSocket.await("PONG");
                        completed++;
                        if (duration > 0) {
                            long remaining = deadline-System.nanoTime();
                            if (remaining > 0) java.util.concurrent.TimeUnit.NANOSECONDS.sleep(Math.min(remaining,java.util.concurrent.TimeUnit.SECONDS.toNanos(5)));
                        }
                    }
                    assertThat(completed).isPositive();
                    samples.sort(Long::compareTo);
                    long gcEnd = java.lang.management.ManagementFactory.getGarbageCollectorMXBeans().stream().mapToLong(b -> Math.max(0, b.getCollectionCount())).sum();
                    System.out.printf("TEAMS_WAVES count=%d parallel=%s rounds=%d soak_requested_seconds=%d samples=%d p50_ms=%d p95_ms=%d p99_ms=%d wall_ms=%d process_cpu_ms=%d heap_start_bytes=%d heap_sample_max_bytes=%d gc_count_delta=%d%n",
                            count, bothReady != null, completed, duration, samples.size(), samples.get((int)Math.ceil(samples.size()*.50)-1), samples.get((int)Math.ceil(samples.size()*.95)-1), samples.get((int)Math.ceil(samples.size()*.99)-1), (System.nanoTime()-elapsedStart)/1_000_000, (os.getProcessCpuTime()-cpuStart)/1_000_000, heapStart, heapMax, gcEnd-gcStart);
                }
                teacherSocket.send("{\"type\":\"PING\"}");
                teacherSocket.await("PONG");
                var teacherView=json.readTree(get(teacher,base+"/ranking").body());
                assertThat(teacherView.path("entries").size()).isEqualTo(count);
                assertThat(teacherView.path("teams").size()).isEqualTo(count/5);
                assertThat(send(teacher.client(),"PUT",base+"/ranking/presentation","{\"mode\":\"INDIVIDUAL\",\"visible\":false}",teacher.csrf()).statusCode()).isEqualTo(200);
                assertThat(json.readTree(projector.await("PUBLIC_RANKING_STATE")).path("payload").path("visible").asBoolean()).isFalse();
                assertThat(send(teacher.client(),"PUT",base+"/ranking/presentation","{\"mode\":\"INDIVIDUAL\",\"visible\":true}",teacher.csrf()).statusCode()).isEqualTo(200);
                var individual=json.readTree(projector.await("PUBLIC_RANKING_STATE")).path("payload");
                assertThat(individual.path("entries").size()).isEqualTo(5);
                assertThat(individual.path("teams").isEmpty()).isTrue();
                assertThat(individual.toString()).doesNotContain("Aluno carga","studentId","participantId");
                assertThat(send(teacher.client(),"PUT",base+"/ranking/presentation","{\"mode\":\"OFF\",\"visible\":false}",teacher.csrf()).statusCode()).isEqualTo(200);
                assertThat(json.readTree(projector.await("PUBLIC_RANKING_STATE")).path("payload").path("visible").asBoolean()).isFalse();
                for(var socket:sockets) assertThat(socket.types).doesNotContain("PUBLIC_RANKING_STATE","SESSION_RANKING_STATE");
                assertThat(projector.types).doesNotContain("SESSION_TEAM_CHANGED","OWN_TEAM_STATE","SESSION_RANKING_STATE");
                assertThat(post(teacher,base+"/finish",null).statusCode()).isEqualTo(200);
                for(var socket:sockets) socket.await("SESSION_FINISHED");
                projector.await("SESSION_FINISHED");
            } finally {
                sockets.forEach(TeamSocket::close);
            }
        }
    }

    private final class TeamSocket implements AutoCloseable, java.net.http.WebSocket.Listener {
        private final java.util.concurrent.BlockingQueue<String> messages = new java.util.concurrent.LinkedBlockingQueue<>();
        private final StringBuilder fragment = new StringBuilder();
        private final java.util.Set<String> types = java.util.concurrent.ConcurrentHashMap.newKeySet();
        private final java.util.concurrent.CompletableFuture<Integer> closed = new java.util.concurrent.CompletableFuture<>();
        private final java.net.http.WebSocket socket;
        private final tools.jackson.databind.json.JsonMapper json = tools.jackson.databind.json.JsonMapper.builder().build();

        TeamSocket(UUID id, String token) {
            this(java.net.http.HttpClient.newHttpClient(), id, "sessions",
                    "{\"type\":\"AUTH_PARTICIPANT\",\"token\":\""+token+"\"}");
        }
        TeamSocket(java.net.http.HttpClient http, UUID id, String channel, String auth) {
            socket = http.newWebSocketBuilder()
                    .connectTimeout(java.time.Duration.ofSeconds(5))
                    .buildAsync(java.net.URI.create("ws://localhost:" + port + "/ws/"+channel+"/" + id), this)
                    .orTimeout(8, java.util.concurrent.TimeUnit.SECONDS).join();
            send(auth);
        }
        @Override public void onOpen(java.net.http.WebSocket ws) { ws.request(1); }
        @Override public java.util.concurrent.CompletionStage<?> onText(java.net.http.WebSocket ws, CharSequence data, boolean last) {
            fragment.append(data);
            if (last) { String frame=fragment.toString(); types.add(json.readTree(frame).path("type").asText()); messages.add(frame); fragment.setLength(0); }
            ws.request(1);
            return java.util.concurrent.CompletableFuture.completedFuture(null);
        }
        @Override public java.util.concurrent.CompletionStage<?> onClose(java.net.http.WebSocket ws, int statusCode, String reason) {
            closed.complete(statusCode);
            return java.util.concurrent.CompletableFuture.completedFuture(null);
        }
        void send(String message) { socket.sendText(message, true).orTimeout(5, java.util.concurrent.TimeUnit.SECONDS).join(); }
        String await(String type) throws Exception {
            long deadline = System.nanoTime() + java.util.concurrent.TimeUnit.SECONDS.toNanos(8);
            while (System.nanoTime() < deadline) {
                String next = messages.poll(100, java.util.concurrent.TimeUnit.MILLISECONDS);
                if (next != null && json.readTree(next).path("type").asText().equals(type)) return next;
            }
            throw new AssertionError("WebSocket não recebeu " + type);
        }
        @Override public void close() { socket.abort(); }
    }
}
