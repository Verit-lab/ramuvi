package br.com.arenadev.team;

import br.com.arenadev.ranking.SessionRankingService;
import br.com.arenadev.session.ClassSession;
import br.com.arenadev.session.ClassSessionRepository;
import br.com.arenadev.session.SessionParticipant;
import br.com.arenadev.session.SessionParticipantRepository;
import br.com.arenadev.session.SessionStatus;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * ADR-0099 revisão 2 (Wess, 02/12): equipes são os grupos da aula com nome e identidade.
 * A formação continua nos caminhos dos grupos (equilibrada e manual); este serviço grava a
 * fonte de verdade em session_teams/session_team_members. Com a flag desligada, não faz nada.
 */
@Service
public class SessionTeamService {
    public static final int MIN_TEAMS = 2;
    public static final int MAX_TEAMS = 12;

    private final SessionTeamRepository teamRepository;
    private final SessionTeamMemberRepository memberRepository;
    private final SessionParticipantRepository participantRepository;
    private final ClassSessionRepository sessionRepository;
    private final boolean enabled;
    private final SessionRankingService rankingService;

    public SessionTeamService(
            SessionTeamRepository teamRepository,
            SessionTeamMemberRepository memberRepository,
            SessionParticipantRepository participantRepository,
            ClassSessionRepository sessionRepository,
            SessionRankingService rankingService,
            @Value("${app.session-teams.enabled:false}") boolean enabled
    ) {
        this.teamRepository = teamRepository;
        this.memberRepository = memberRepository;
        this.participantRepository = participantRepository;
        this.sessionRepository = sessionRepository;
        this.enabled = enabled;
        this.rankingService = rankingService;
    }

    public boolean isEnabled() {
        return enabled;
    }

    /**
     * Sincroniza as equipes com a formação de grupos recém-gravada (ids de alunos).
     * Reaproveita as equipes ativas por posição (nomes editados pelo professor sobrevivem),
     * arquiva as que sobram e cria as que faltam. Fora de 2 a 12 grupos, a aula fica sem equipes.
     * O ledger não muda: pontos já lançados mantêm a equipe do momento do lançamento.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void syncFromGroups(ClassSession session, List<List<String>> studentGroups) {
        if (!enabled) return;
        UUID sessionId = session.getId();
        Map<UUID, UUID> participantByStudent = new HashMap<>();
        for (SessionParticipant participant : participantRepository.findBySessionIdOrderByStudentNameAsc(sessionId)) {
            participantByStudent.put(participant.getStudent().getId(), participant.getId());
        }

        // Atualiza as linhas existentes em vez de apagar e reinserir: a PK (aula, participante)
        // continua gerenciada pelo contexto de persistência da transação dos grupos.
        Map<UUID, SessionTeamMember> current = new HashMap<>();
        for (SessionTeamMember member : memberRepository.findBySessionId(sessionId)) {
            current.put(member.getParticipantId(), member);
        }

        List<SessionTeam> active = new ArrayList<>(
                teamRepository.findBySessionIdAndArchivedAtIsNullOrderByPositionAsc(sessionId));
        int count = studentGroups == null ? 0 : studentGroups.size();
        // Individual mode (all singleton groups) never creates collective identities.
        boolean formsTeams = count >= MIN_TEAMS && count <= MAX_TEAMS
                && studentGroups.stream().anyMatch(group -> group.size() > 1);
        int keep = formsTeams ? Math.min(count, active.size()) : 0;
        for (SessionTeam extra : active.subList(keep, active.size())) {
            extra.archive();
        }
        if (!formsTeams) {
            memberRepository.deleteAll(current.values());
            memberRepository.flush();
            teamRepository.flush();
            rankingService.publishScoreChange(sessionId);
            return;
        }

        List<SessionTeam> teams = new ArrayList<>(active.subList(0, keep));
        Set<TeamIdentity> used = new HashSet<>();
        Set<String> usedNames = new HashSet<>();
        for (SessionTeam team : teams) {
            used.add(team.getIdentity());
            usedNames.add(team.getName().toLowerCase(java.util.Locale.ROOT));
        }
        List<TeamIdentity> palette = TeamIdentity.sequence(MAX_TEAMS * 3);
        int nextPosition = teams.stream().mapToInt(SessionTeam::getPosition).max().orElse(-1) + 1;
        for (int index = teams.size(); index < count; index++) {
            TeamIdentity identity = palette.stream().filter(candidate -> !used.contains(candidate)).findFirst()
                    .orElseThrow(() -> new IllegalStateException("Sem identidade livre para a equipe."));
            used.add(identity);
            String name = "Equipe " + (index + 1);
            for (int suffix = index + 2; usedNames.contains(name.toLowerCase(java.util.Locale.ROOT)); suffix++) {
                name = "Equipe " + suffix;
            }
            usedNames.add(name.toLowerCase(java.util.Locale.ROOT));
            teams.add(teamRepository.save(new SessionTeam(session, name, identity, nextPosition++)));
        }
        teamRepository.flush();

        List<SessionTeamMember> created = new ArrayList<>();
        Set<UUID> assigned = new HashSet<>();
        for (int index = 0; index < count; index++) {
            for (String studentId : studentGroups.get(index)) {
                UUID participantId = participantByStudent.get(UUID.fromString(studentId));
                if (participantId == null || !assigned.add(participantId)) {
                    throw new IllegalArgumentException("A composição contém participante ausente ou desconhecido.");
                }
                SessionTeamMember existing = current.get(participantId);
                if (existing == null) {
                    created.add(new SessionTeamMember(sessionId, participantId, teams.get(index)));
                } else if (!existing.getTeam().getId().equals(teams.get(index).getId())) {
                    existing.moveTo(teams.get(index));
                }
            }
        }
        memberRepository.deleteAll(current.values().stream()
                .filter(member -> !assigned.contains(member.getParticipantId()))
                .toList());
        memberRepository.saveAll(created);
        memberRepository.flush();
        rankingService.publishScoreChange(sessionId);
    }

    @Transactional(readOnly = true)
    public List<TeamView> list(UUID sessionId) {
        requireEnabled();
        requireSession(sessionId);
        Map<UUID, List<UUID>> membersByTeam = new HashMap<>();
        for (SessionTeamMember member : memberRepository.findBySessionId(sessionId)) {
            membersByTeam.computeIfAbsent(member.getTeam().getId(), ignored -> new ArrayList<>())
                    .add(member.getParticipantId());
        }
        Map<UUID, UUID> studentByParticipant = new HashMap<>();
        for (SessionParticipant participant : participantRepository.findBySessionIdOrderByStudentNameAsc(sessionId)) {
            studentByParticipant.put(participant.getId(), participant.getStudent().getId());
        }
        return teamRepository.findBySessionIdAndArchivedAtIsNullOrderByPositionAsc(sessionId).stream()
                .map(team -> new TeamView(
                        team.getId(), team.getName(), team.getColorKey(), team.getShapeKey(), team.getPosition(),
                        membersByTeam.getOrDefault(team.getId(), List.of()).stream()
                                .map(studentByParticipant::get)
                                .toList()))
                .toList();
    }

    @Transactional
    public TeamView update(UUID sessionId, UUID teamId, String name, String colorKey, String shapeKey) {
        requireEnabled();
        ClassSession session = sessionRepository.findByIdForUpdate(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Sessão não encontrada."));
        if (session.getStatus() != SessionStatus.ACTIVE) {
            throw new IllegalArgumentException("Sessão não está ativa.");
        }
        SessionTeam team = teamRepository.findById(teamId)
                .filter(candidate -> candidate.getSession().getId().equals(sessionId))
                .filter(candidate -> !candidate.isArchived())
                .orElseThrow(() -> new ResourceNotFoundException("Equipe não encontrada."));
        List<SessionTeam> others = teamRepository.findBySessionIdAndArchivedAtIsNullOrderByPositionAsc(sessionId).stream()
                .filter(other -> !other.getId().equals(teamId))
                .toList();
        if (name != null) {
            String normalized = SessionTeam.normalizeName(name);
            if (others.stream().anyMatch(other -> other.getName().equalsIgnoreCase(normalized))) {
                throw new IllegalArgumentException("Já existe uma equipe com esse nome nesta aula.");
            }
            team.rename(normalized);
        }
        if (colorKey != null || shapeKey != null) {
            TeamIdentity next = TeamIdentity.of(
                    colorKey == null ? team.getColorKey() : colorKey,
                    shapeKey == null ? team.getShapeKey() : shapeKey);
            if (others.stream().anyMatch(other -> other.getIdentity().equals(next))) {
                throw new IllegalArgumentException("Outra equipe já usa essa combinação de cor e forma.");
            }
            team.changeIdentity(next);
        }
        teamRepository.flush();
        rankingService.publishScoreChange(sessionId);
        return list(sessionId).stream().filter(view -> view.id().equals(teamId)).findFirst().orElseThrow();
    }

    private void requireEnabled() {
        if (!enabled) throw new ResourceNotFoundException("Recurso não encontrado.");
    }

    private ClassSession requireSession(UUID sessionId) {
        return sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Sessão não encontrada."));
    }

    /** Visão do professor. `studentIds` só sai pela API do professor, nunca pelo projetor. */
    public record TeamView(
            UUID id,
            String name,
            String colorKey,
            String shapeKey,
            int position,
            List<UUID> studentIds
    ) {
    }
}
