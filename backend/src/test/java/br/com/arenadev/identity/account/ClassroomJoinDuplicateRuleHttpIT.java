package br.com.arenadev.identity.account;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Regra de duplicidade no ingresso por link (decisão do Wess, 01/12/2026), com as flags
 * equivalentes às de produção: as nove habilitadas abaixo; as demais ficam no padrão
 * desligado (inclusive vínculo automático por e-mail, recuperação de link e convites).
 *
 * <ul>
 *   <li>Aluno já vinculado à turma: acesso direto.</li>
 *   <li>Possível correspondência nominal ou identidade ambígua: análise do professor.</li>
 *   <li>Sem correspondência: vale a configuração de aprovação do link.</li>
 *   <li>Aprovação obrigatória: todo novo ingresso vai para análise.</li>
 *   <li>Nunca vincula nem mescla cadastros só pela coincidência de nomes.</li>
 * </ul>
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.classroom-join-links-enabled=true",
        "app.student-identity.enrollment-claim-enabled=true",
        "app.student-identity.study-session-enabled=true",
        "app.live-member-join.enabled=true",
        "app.study.legacy-device-claims-study-enabled=true",
        "app.learning-core.quiz-shadow-enabled=true",
        "app.learning-core.poll-shadow-enabled=true",
        "app.learning-core.word-cloud-shadow-enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.security.join-rate-limit.max-failures=200",
        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class ClassroomJoinDuplicateRuleHttpIT extends OidcHttpSupport {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, ClassroomJoinDuplicateRuleHttpIT.class);
    }

    @LocalServerPort private int port;
    @Autowired private ClassroomService classrooms;
    @Autowired private StudentService students;
    @Autowired private JdbcTemplate jdbc;

    @Override int port() { return port; }

    @Test
    void cadastrosSoComNomeSemCorrespondenciaNaoMandamTodoNovoAlunoParaAprovacao() throws Exception {
        // I0, P1: antes, qualquer cadastro só com nome mandava todo novo aluno para a fila.
        var room = room();
        var ana = nameOnly(room, "Ana Ribeiro");
        var teacher = teacher();
        assertThat(get(teacher, "/api/student-account-invitations/capabilities").body())
                .contains("\"autoEmailLinkEnabled\":false");
        String token = issueLink(teacher, room, 7, false);

        var daniel = student("google", sub(), mail(), true, "Daniel Novo");
        var joined = accept(daniel, token);
        assertThat(field(joined.body(), "status")).as(joined.body()).isEqualTo("JOINED_NEW_STUDENT");
        assertThat(requests(room)).isZero();
        assertThat(ownerCount(ana)).as("o cadastro só com nome continua livre").isZero();
        assertThat(field(accept(daniel, token).body(), "status")).isEqualTo("ALREADY_MEMBER");
    }

    @Test
    void possivelCorrespondenciaNominalVaiParaOProfessorSemVincularNemCriarCadastro() throws Exception {
        var room = room();
        var ana = nameOnly(room, "Ana Ribeiro");
        String token = issueLink(teacher(), room, 7, false);
        int before = studentCount();

        for (String name : new String[] {"Ana Ribeiro", "ANA  ribeiro", "Ana Paula Ribeiro"}) {
            var candidate = student("google", sub(), mail(), true, name);
            assertThat(field(accept(candidate, token).body(), "status")).as(name).isEqualTo("PENDING_APPROVAL");
            assertThat(get(candidate, "/api/student-account/session").body())
                    .as("nome igual nunca vincula a conta").contains("\"studentId\":null");
        }
        assertThat(reasons(room)).containsOnly("POSSIBLE_DUPLICATE").hasSize(3);
        assertThat(studentCount()).as("nenhum cadastro novo nem mesclado").isEqualTo(before);
        assertThat(ownerCount(ana)).isZero();
    }

    @Test
    void correspondenciaComCadastroQueTemOutroEmailTambemVaiParaAnalise() throws Exception {
        // O professor cadastrou um e-mail institucional; o aluno entra com o Gmail pessoal.
        var room = room();
        var bruno = students.create(null, "Bruno Teixeira", null, mail());
        classrooms.enroll(room, bruno.id());
        String token = issueLink(teacher(), room, 7, false);

        var candidate = student("google", sub(), mail(), true, "Bruno Teixeira");
        assertThat(field(accept(candidate, token).body(), "status")).isEqualTo("PENDING_APPROVAL");
        assertThat(reasons(room)).containsExactly("POSSIBLE_DUPLICATE");
        assertThat(ownerCount(bruno.id())).isZero();
    }

    @Test
    void identidadeAmbiguaSemNomeDoProvedorVaiParaAnaliseSoSeHouverCadastroLivre() throws Exception {
        var withRoster = room();
        nameOnly(withRoster, "Carla Mendes");
        var anonymous = student("google", sub(), mail(), true, null);
        assertThat(field(accept(anonymous, issueLink(teacher(), withRoster, 7, false)).body(), "status"))
                .isEqualTo("PENDING_APPROVAL");
        assertThat(reasons(withRoster)).containsExactly("POSSIBLE_DUPLICATE");

        var emptyRoster = room();
        var other = student("google", sub(), mail(), true, null);
        assertThat(field(accept(other, issueLink(teacher(), emptyRoster, 7, false)).body(), "status"))
                .isEqualTo("JOINED_NEW_STUDENT");
    }

    @Test
    void aprovacaoObrigatoriaMandaNovosIngressosParaAnaliseComOMotivoDoLink() throws Exception {
        var room = room();
        nameOnly(room, "Ana Ribeiro");
        String token = issueLink(teacher(), room, 7, true);
        int before = studentCount();

        var stranger = student("google", sub(), mail(), true, "Daniel Novo");
        assertThat(field(accept(stranger, token).body(), "status")).isEqualTo("PENDING_APPROVAL");
        var namesake = student("google", sub(), mail(), true, "Ana Ribeiro");
        assertThat(field(accept(namesake, token).body(), "status")).isEqualTo("PENDING_APPROVAL");

        assertThat(jdbc.queryForList("""
                select reason from classroom_join_requests where classroom_id = ? order by display_name
                """, String.class, room)).containsExactly("POSSIBLE_DUPLICATE", "APPROVAL_REQUIRED");
        assertThat(studentCount()).isEqualTo(before);
    }

    @Test
    void alunoJaVinculadoATurmaEntraDiretoMesmoComAprovacaoECadastrosSoComNome() throws Exception {
        var room = room();
        var teacher = teacher();
        String open = issueLink(teacher, room, 7, false);
        String subject = sub();
        var member = student("google", subject, mail(), true, "Eva Souza");
        assertThat(field(accept(member, open).body(), "status")).isEqualTo("JOINED_NEW_STUDENT");

        // Depois chegam cadastros só com nome, inclusive homônimo, e o link passa a exigir aprovação.
        nameOnly(room, "Eva Souza");
        nameOnly(room, "Fábio Lima");
        String gated = issueLink(teacher, room, 7, true);
        var again = student("google", subject, null, null, null);
        assertThat(field(accept(again, gated).body(), "status")).isEqualTo("ALREADY_MEMBER");
        assertThat(requests(room)).isZero();
    }

    // ------------------------------------------------------------- helpers

    private UUID room() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var room = classrooms.create("Turma regra " + suffix, null);
        classrooms.update(room.id(), room.name(), null, true, null, null, true);
        return room.id();
    }

    private UUID nameOnly(UUID room, String name) {
        var student = students.create(null, name, null);
        classrooms.enroll(room, student.id());
        return student.id();
    }

    private int studentCount() {
        return jdbc.queryForObject("select count(*) from students", Integer.class);
    }

    private int ownerCount(UUID studentId) {
        return jdbc.queryForObject("select count(*) from student_accounts where student_id = ?",
                Integer.class, studentId);
    }

    private int requests(UUID room) {
        return jdbc.queryForObject("select count(*) from classroom_join_requests where classroom_id = ?",
                Integer.class, room);
    }

    private java.util.List<String> reasons(UUID room) {
        return jdbc.queryForList("select reason from classroom_join_requests where classroom_id = ?",
                String.class, room);
    }

    private static String sub() { return "sub-" + UUID.randomUUID(); }

    private static String mail() { return "r" + UUID.randomUUID().toString().substring(0, 10) + "@escola.example"; }
}
