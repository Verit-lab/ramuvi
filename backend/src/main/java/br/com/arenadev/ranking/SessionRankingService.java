package br.com.arenadev.ranking;

import br.com.arenadev.dynamic.DynamicType;
import br.com.arenadev.dynamic.SessionDynamic;
import br.com.arenadev.dynamic.SessionDynamicRepository;
import br.com.arenadev.identity.DisplayNamePolicy;
import br.com.arenadev.identity.DisplayNameService;
import br.com.arenadev.realtime.SessionRealtimeGateway;
import br.com.arenadev.scoring.ScoreEvent;
import br.com.arenadev.scoring.ScoreEventRepository;
import br.com.arenadev.session.ClassSession;
import br.com.arenadev.session.ClassSessionRepository;
import br.com.arenadev.session.SessionParticipant;
import br.com.arenadev.session.SessionParticipantRepository;
import br.com.arenadev.session.SessionStatus;
import br.com.arenadev.shared.ResourceNotFoundException;
import br.com.arenadev.team.SessionTeam;
import br.com.arenadev.team.SessionTeamMember;
import br.com.arenadev.team.SessionTeamMemberRepository;
import br.com.arenadev.team.SessionTeamRepository;
import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class SessionRankingService {
    private final ClassSessionRepository sessionRepository;
    private final SessionParticipantRepository participantRepository;
    private final ScoreEventRepository scoreEventRepository;
    private final SessionDynamicRepository dynamicRepository;
    private final DisplayNameService displayNameService;
    private final SessionRealtimeGateway realtimeGateway;
    private final JsonMapper json;
    private final SessionTeamRepository teamRepository;
    private final SessionTeamMemberRepository teamMemberRepository;
    private final boolean teamsEnabled;

    /** ADR-0099: com menos membros, o placar da equipe revelaria a contribuição individual. */
    static final int MIN_MEMBERS_TO_PROJECT_TEAM = 2;

    /** Construtor legado: equipes desligadas, comportamento idêntico ao anterior à ADR-0099. */
    public SessionRankingService(
            ClassSessionRepository sessionRepository,
            SessionParticipantRepository participantRepository,
            ScoreEventRepository scoreEventRepository,
            SessionDynamicRepository dynamicRepository,
            DisplayNameService displayNameService,
            SessionRealtimeGateway realtimeGateway,
            JsonMapper json
    ) {
        this(sessionRepository, participantRepository, scoreEventRepository, dynamicRepository,
                displayNameService, realtimeGateway, json, null, null, false);
    }

    @org.springframework.beans.factory.annotation.Autowired
    public SessionRankingService(
            ClassSessionRepository sessionRepository,
            SessionParticipantRepository participantRepository,
            ScoreEventRepository scoreEventRepository,
            SessionDynamicRepository dynamicRepository,
            DisplayNameService displayNameService,
            SessionRealtimeGateway realtimeGateway,
            JsonMapper json,
            SessionTeamRepository teamRepository,
            SessionTeamMemberRepository teamMemberRepository,
            @Value("${app.session-teams.enabled:false}") boolean teamsEnabled
    ) {
        if (teamsEnabled && (teamRepository == null || teamMemberRepository == null)) {
            throw new IllegalStateException("Equipes ligadas exigem os repositórios de equipe.");
        }
        this.teamRepository = teamRepository;
        this.teamMemberRepository = teamMemberRepository;
        this.teamsEnabled = teamsEnabled;
        this.sessionRepository = sessionRepository;
        this.participantRepository = participantRepository;
        this.scoreEventRepository = scoreEventRepository;
        this.dynamicRepository = dynamicRepository;
        this.displayNameService = displayNameService;
        this.realtimeGateway = realtimeGateway;
        this.json = json;
    }

    @Transactional(readOnly = true)
    public RankingStateView state(UUID sessionId) {
        ClassSession session = requireSession(sessionId);
        StoredPresentation presentation = readPresentation(sessionId);
        return buildTeacherState(session, presentation, projection(session));
    }

    @Transactional(readOnly = true)
    public PublicRankingStateView publicState(UUID sessionId) {
        ClassSession session = requireSession(sessionId);
        StoredPresentation presentation = readPresentation(sessionId);
        return presentation.visible()
                ? buildPublicState(session, presentation, projection(session))
                : hiddenPublicState(sessionId, presentation);
    }

    public PublicRankingStateView hiddenPublicState(UUID sessionId) {
        return hiddenPublicState(sessionId, defaults());
    }

    private PublicRankingStateView hiddenPublicState(UUID sessionId, StoredPresentation presentation) {
        return new PublicRankingStateView(
                sessionId,
                false,
                presentation.anonymized(),
                presentation.limit(),
                false,
                0,
                List.of(),
                Instant.now(),
                teamsEnabled ? presentation.mode() : null,
                teamsEnabled ? List.of() : null
        );
    }

    @Transactional
    public RankingStateView updatePresentation(UUID sessionId, PresentationCommand command) {
        ClassSession session = requireActiveSession(sessionId);
        StoredPresentation current = readPresentation(sessionId);
        RankingMode mode = command.mode() == null ? current.mode() : command.mode();
        if (mode == RankingMode.TEAMS && !teamsEnabled) {
            throw new IllegalArgumentException("O placar por equipes não está disponível.");
        }
        // Consent to project one mode does not authorize projecting another.
        boolean visible = command.visible() == null
                ? mode == current.mode() && current.visible() : command.visible();
        if (mode == RankingMode.OFF && Boolean.TRUE.equals(command.visible())) {
            throw new IllegalArgumentException("Ative o placar antes de projetá-lo.");
        }
        boolean individualTeamsPolicy = teamsEnabled && mode == RankingMode.INDIVIDUAL;
        StoredPresentation next = new StoredPresentation(
                mode == RankingMode.OFF ? false : visible,
                (teamsEnabled && mode != RankingMode.OFF) || (command.anonymized() == null ? current.anonymized() : command.anonymized()),
                teamsEnabled && mode == RankingMode.TEAMS ? RankingLimit.ALL
                        : individualTeamsPolicy ? RankingLimit.TOP_5 : (command.limit() == null ? current.limit() : command.limit()),
                mode
        );
        savePresentation(session, next);

        ProjectionData projection = projection(session);
        RankingStateView teacher = buildTeacherState(session, next, projection);
        PublicRankingStateView projector = next.visible()
                ? buildPublicState(session, next, projection)
                : hiddenPublicState(sessionId, next);
        realtimeGateway.broadcastTeachersAfterCommit(sessionId, "SESSION_RANKING_STATE", teacher);
        realtimeGateway.broadcastProjectorsAfterCommit(sessionId, "PUBLIC_RANKING_STATE", projector);
        return teacher;
    }

    /** Called only with the participant id resolved by the authenticated session channel.
     * The participant gets no member list, rank, team id or other teams. Null = feature disabled. */
    @Transactional(readOnly = true)
    public OwnTeamState ownTeam(UUID sessionId, UUID participantId) {
        if (!teamsEnabled) return null;
        var team = teamMemberRepository.findOwnTeam(sessionId, participantId)
                .map(row -> new OwnTeamView(row.getName(), row.getColorKey(), row.getShapeKey(), row.getScore()))
                .orElse(null);
        return new OwnTeamState(sessionId, team);
    }

    public record OwnTeamState(UUID sessionId, OwnTeamView team) {}
    public record OwnTeamView(String name, String colorKey, String shapeKey, long score) {}

    public void publishScoreChange(UUID sessionId) {
        if (sessionId == null) return;
        ClassSession session = requireSession(sessionId);
        StoredPresentation presentation = readPresentation(sessionId);
        ProjectionData projection = projection(session);
        RankingStateView teacher = buildTeacherState(session, presentation, projection);
        realtimeGateway.broadcastTeachersAfterCommit(sessionId, "SESSION_RANKING_STATE", teacher);
        // Invalidation only: never broadcast a participant's private team view.
        if (teamsEnabled) realtimeGateway.broadcastParticipantsAfterCommit(sessionId, "SESSION_TEAM_CHANGED", Map.of());
        if (presentation.visible()) {
            PublicRankingStateView projector = buildPublicState(session, presentation, projection);
            realtimeGateway.broadcastProjectorsAfterCommit(sessionId, "PUBLIC_RANKING_STATE", projector);
        }
    }

    private RankingStateView buildTeacherState(
            ClassSession session,
            StoredPresentation presentation,
            ProjectionData projection
    ) {
        return new RankingStateView(
                session.getId(),
                new PresentationView(
                        presentation.visible(),
                        presentation.anonymized(),
                        presentation.limit(),
                        teamsEnabled ? presentation.mode() : null
                ),
                projection.hasScoreEvents(),
                projection.scoredParticipantCount(),
                projection.entries(),
                Instant.now(),
                teamsEnabled ? projection.teams() : null
        );
    }

    private PublicRankingStateView buildPublicState(
            ClassSession session,
            StoredPresentation presentation,
            ProjectionData projection
    ) {
        // The projected list never shows participants without score events: a
        // public row of zeros exposes who has not participated (rc.4 audit).
        // The teacher view keeps every participant.
        if (teamsEnabled && presentation.mode() == RankingMode.TEAMS) {
            return buildPublicTeamState(session, presentation, projection);
        }
        List<RankingEntryView> scored = projection.entries().stream()
                .filter(RankingEntryView::hasScoreEvents)
                .toList();
        List<RankingEntryView> source = presentation.limit() == RankingLimit.TOP_5
                ? scored.stream().limit(5).toList()
                : scored;

        List<PublicRankingEntryView> entries = new ArrayList<>();
        for (int index = 0; index < source.size(); index++) {
            RankingEntryView entry = source.get(index);
            entries.add(new PublicRankingEntryView(entry.position(),
                    teamsEnabled ? "Participante " + (index + 1)
                            : presentation.anonymized() ? initial(entry.displayName()) : entry.displayName(),
                    entry.score()));
        }

        return new PublicRankingStateView(
                session.getId(),
                true,
                presentation.anonymized(),
                presentation.limit(),
                projection.hasScoreEvents(),
                projection.scoredParticipantCount(),
                entries,
                Instant.now(),
                teamsEnabled ? presentation.mode() : null,
                teamsEnabled ? List.of() : null
        );
    }

    /**
     * ADR-0099: só equipes com pelo menos 2 membros e com pontos na aula. Nunca inclui membros,
     * nomes de alunos nem contribuição individual; a lista individual vai vazia.
     */
    private PublicRankingStateView buildPublicTeamState(
            ClassSession session,
            StoredPresentation presentation,
            ProjectionData projection
    ) {
        // Posições recalculadas só entre as projetáveis: uma equipe oculta não deixa "buraco" no placar.
        List<TeamEntryView> projectable = rank(projection.teams().stream()
                .filter(TeamEntryView::projectable)
                .filter(TeamEntryView::hasScoreEvents)
                .toList());
        if (projectable.isEmpty()) return hiddenPublicState(session.getId(), presentation);
        List<PublicTeamEntryView> teams = projectable.stream()
                .map(team -> new PublicTeamEntryView(
                        team.position(), team.name(), team.colorKey(), team.shapeKey(), team.score()))
                .toList();
        return new PublicRankingStateView(
                session.getId(),
                true,
                presentation.anonymized(),
                presentation.limit(),
                !projectable.isEmpty(),
                0,
                List.of(),
                Instant.now(),
                RankingMode.TEAMS,
                teams
        );
    }

    private List<TeamEntryView> teamProjection(UUID sessionId, List<ScoreEvent> events) {
        if (!teamsEnabled) return List.of();
        List<SessionTeam> teams = teamRepository.findBySessionIdAndArchivedAtIsNullOrderByPositionAsc(sessionId);
        if (teams.isEmpty()) return List.of();
        Map<UUID, Integer> members = new HashMap<>();
        for (SessionTeamMember member : teamMemberRepository.findBySessionId(sessionId)) {
            members.merge(member.getTeam().getId(), 1, Integer::sum);
        }
        Map<UUID, Integer> totals = new HashMap<>();
        Set<UUID> scoredTeams = new HashSet<>();
        for (ScoreEvent event : events) {
            if (event.getTeam() == null) continue;
            totals.merge(event.getTeam().getId(), event.getPoints(), Integer::sum);
            scoredTeams.add(event.getTeam().getId());
        }
        List<TeamEntryView> entries = new ArrayList<>(teams.size());
        for (SessionTeam team : teams) {
            int memberCount = members.getOrDefault(team.getId(), 0);
            entries.add(new TeamEntryView(
                    team.getId(), team.getName(), team.getColorKey(), team.getShapeKey(),
                    totals.getOrDefault(team.getId(), 0), 0, memberCount,
                    scoredTeams.contains(team.getId()),
                    memberCount >= MIN_MEMBERS_TO_PROJECT_TEAM
            ));
        }
        return rank(entries);
    }

    private static List<TeamEntryView> rank(List<TeamEntryView> source) {
        List<TeamEntryView> entries = new ArrayList<>(source);
        entries.sort(Comparator.comparingInt(TeamEntryView::score).reversed()
                .thenComparing(entry -> entry.name().toLowerCase(Locale.ROOT))
                .thenComparing(entry -> entry.teamId().toString()));
        List<TeamEntryView> ranked = new ArrayList<>(entries.size());
        Integer previousScore = null;
        int currentPosition = 0;
        for (int index = 0; index < entries.size(); index++) {
            TeamEntryView entry = entries.get(index);
            if (previousScore == null || entry.score() != previousScore) {
                currentPosition = index + 1;
                previousScore = entry.score();
            }
            ranked.add(entry.withPosition(currentPosition));
        }
        return List.copyOf(ranked);
    }

    private ProjectionData projection(ClassSession session) {
        UUID sessionId = session.getId();
        UUID classroomId = session.getClassroom().getId();
        List<SessionParticipant> participants = participantRepository.findBySessionIdOrderByStudentNameAsc(sessionId);
        List<ScoreEvent> events = scoreEventRepository.findBySessionIdOrderByCreatedAtAsc(sessionId);
        Map<UUID, String> displayNames = displayNameService.resolveAll(
                classroomId,
                participants.stream().map(SessionParticipant::getStudent).toList(),
                DisplayNamePolicy.PREFERRED_NAME
        );

        Map<UUID, Integer> totals = new HashMap<>();
        Set<UUID> scoredStudentIds = new HashSet<>();
        for (ScoreEvent event : events) {
            UUID studentId = event.getStudent().getId();
            totals.merge(studentId, event.getPoints(), Integer::sum);
            scoredStudentIds.add(studentId);
        }

        List<RankingEntryView> entries = new ArrayList<>();
        for (SessionParticipant participant : participants) {
            var student = participant.getStudent();
            entries.add(new RankingEntryView(
                    participant.getId(),
                    student.getId(),
                    student.getName(),
                    displayNames.getOrDefault(student.getId(), student.getName()),
                    totals.getOrDefault(student.getId(), 0),
                    0,
                    scoredStudentIds.contains(student.getId()),
                    participant.isPresent(),
                    participant.isConnected()
            ));
        }

        entries.sort(
                Comparator.comparingInt(RankingEntryView::score).reversed()
                        .thenComparing(entry -> entry.displayName().toLowerCase(Locale.ROOT))
                        .thenComparing(entry -> entry.studentId().toString())
        );

        List<RankingEntryView> ranked = new ArrayList<>(entries.size());
        Integer previousScore = null;
        int currentPosition = 0;
        for (int index = 0; index < entries.size(); index++) {
            RankingEntryView entry = entries.get(index);
            if (previousScore == null || entry.score() != previousScore) {
                currentPosition = index + 1;
                previousScore = entry.score();
            }
            ranked.add(entry.withPosition(currentPosition));
        }

        return new ProjectionData(
                !events.isEmpty(),
                scoredStudentIds.size(),
                List.copyOf(ranked),
                teamProjection(sessionId, events)
        );
    }

    private StoredPresentation readPresentation(UUID sessionId) {
        return dynamicRepository.findBySessionIdAndType(sessionId, DynamicType.RANKING)
                .map(SessionDynamic::getStateJson)
                .map(raw -> {
                    try {
                        StoredPresentation stored = json.readValue(raw, StoredPresentation.class);
                        return stored == null ? defaults() : restrict(stored.normalized());
                    } catch (RuntimeException ignored) {
                        return defaults();
                    }
                })
                .orElseGet(this::defaults);
    }

    /** ADR-0099: TEAMS é o padrão só com a flag ligada; sempre oculto até o professor projetar. */
    private StoredPresentation defaults() {
        StoredPresentation base = StoredPresentation.defaults();
        return teamsEnabled ? new StoredPresentation(false, true, RankingLimit.ALL, RankingMode.TEAMS) : base;
    }

    /** Rollback seguro: autorização para projetar equipes não autoriza projetar alunos. */
    private StoredPresentation restrict(StoredPresentation stored) {
        if (!teamsEnabled) return stored.mode() == RankingMode.TEAMS ? StoredPresentation.defaults() : stored;
        if (stored.mode() == RankingMode.INDIVIDUAL) {
            // Old named/all-participant consent does not authorize the new public mode.
            boolean safe = stored.anonymized() && stored.limit() == RankingLimit.TOP_5;
            return new StoredPresentation(safe && stored.visible(), true, RankingLimit.TOP_5, RankingMode.INDIVIDUAL);
        }
        if (stored.mode() == RankingMode.TEAMS) {
            return new StoredPresentation(stored.visible(), true, RankingLimit.ALL, RankingMode.TEAMS);
        }
        return stored;
    }

    private void savePresentation(ClassSession session, StoredPresentation state) {
        SessionDynamic dynamic = dynamicRepository
                .findBySessionIdAndType(session.getId(), DynamicType.RANKING)
                .orElseGet(() -> new SessionDynamic(session, DynamicType.RANKING));
        try {
            dynamic.updateState(json.writeValueAsString(state.normalized()));
        } catch (RuntimeException error) {
            throw new IllegalArgumentException("Estado do ranking não pôde ser serializado.");
        }
        dynamicRepository.save(dynamic);
    }

    private ClassSession requireSession(UUID sessionId) {
        return sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Sessão não encontrada."));
    }

    private ClassSession requireActiveSession(UUID sessionId) {
        ClassSession session = teamsEnabled
                ? sessionRepository.findByIdForUpdate(sessionId)
                    .orElseThrow(() -> new ResourceNotFoundException("Sessão não encontrada."))
                : requireSession(sessionId);
        if (session.getStatus() != SessionStatus.ACTIVE) {
            throw new IllegalArgumentException("Sessão não está ativa.");
        }
        return session;
    }

    private static String initial(String displayName) {
        String normalized = displayName == null ? "" : displayName.trim();
        if (normalized.isBlank()) return "P.";
        int codePoint = normalized.codePointAt(0);
        return new String(Character.toChars(codePoint)).toUpperCase(Locale.ROOT) + ".";
    }

    private record StoredPresentation(
            boolean visible,
            boolean anonymized,
            RankingLimit limit,
            RankingMode mode
    ) {
        static StoredPresentation defaults() {
            // Hidden and anonymized by default: projecting names is an explicit choice.
            return new StoredPresentation(false, true, RankingLimit.TOP_5, RankingMode.INDIVIDUAL);
        }

        StoredPresentation normalized() {
            // JSON gravado antes da ADR-0099 não tem mode: é lido como INDIVIDUAL.
            RankingMode normalizedMode = mode == null ? RankingMode.INDIVIDUAL : mode;
            return new StoredPresentation(
                    normalizedMode != RankingMode.OFF && visible,
                    anonymized,
                    limit == null ? RankingLimit.TOP_5 : limit,
                    normalizedMode
            );
        }

        StoredPresentation withMode(RankingMode next) {
            return new StoredPresentation(visible, anonymized, limit, next).normalized();
        }
    }

    private record ProjectionData(
            boolean hasScoreEvents,
            int scoredParticipantCount,
            List<RankingEntryView> entries,
            List<TeamEntryView> teams
    ) {
    }

    public record PresentationCommand(
            Boolean visible,
            Boolean anonymized,
            RankingLimit limit,
            RankingMode mode
    ) {
        public PresentationCommand(Boolean visible, Boolean anonymized, RankingLimit limit) {
            this(visible, anonymized, limit, null);
        }
    }

    public record PresentationView(
            boolean visible,
            boolean anonymized,
            RankingLimit limit,
            @JsonInclude(JsonInclude.Include.NON_NULL) RankingMode mode
    ) {
        public PresentationView(boolean visible, boolean anonymized, RankingLimit limit) {
            this(visible, anonymized, limit, null);
        }
    }

    public record RankingStateView(
            UUID sessionId,
            PresentationView presentation,
            boolean hasScoreEvents,
            int scoredParticipantCount,
            List<RankingEntryView> entries,
            Instant generatedAt,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<TeamEntryView> teams
    ) {
        /** Forma anterior à ADR-0099 (sem equipes). */
        public RankingStateView(UUID sessionId, PresentationView presentation, boolean hasScoreEvents,
                                int scoredParticipantCount, List<RankingEntryView> entries, Instant generatedAt) {
            this(sessionId, presentation, hasScoreEvents, scoredParticipantCount, entries, generatedAt, null);
        }
    }

    /** Visão do professor: inclui a contagem de membros para explicar por que uma equipe não é projetável. */
    public record TeamEntryView(
            UUID teamId,
            String name,
            String colorKey,
            String shapeKey,
            int score,
            int position,
            int memberCount,
            boolean hasScoreEvents,
            boolean projectable
    ) {
        TeamEntryView withPosition(int nextPosition) {
            return new TeamEntryView(teamId, name, colorKey, shapeKey, score, nextPosition,
                    memberCount, hasScoreEvents, projectable);
        }
    }

    /** Visão pública: sem ids internos, sem membros, sem contagem. */
    public record PublicTeamEntryView(
            int position,
            String name,
            String colorKey,
            String shapeKey,
            int score
    ) {
    }

    public record RankingEntryView(
            UUID participantId,
            UUID studentId,
            String fullName,
            String displayName,
            int score,
            int position,
            boolean hasScoreEvents,
            boolean present,
            boolean connected
    ) {
        RankingEntryView withPosition(int nextPosition) {
            return new RankingEntryView(
                    participantId,
                    studentId,
                    fullName,
                    displayName,
                    score,
                    nextPosition,
                    hasScoreEvents,
                    present,
                    connected
            );
        }
    }

    public record PublicRankingStateView(
            UUID sessionId,
            boolean visible,
            boolean anonymized,
            RankingLimit limit,
            boolean hasScoreEvents,
            int scoredParticipantCount,
            List<PublicRankingEntryView> entries,
            Instant generatedAt,
            @JsonInclude(JsonInclude.Include.NON_NULL) RankingMode mode,
            @JsonInclude(JsonInclude.Include.NON_NULL) List<PublicTeamEntryView> teams
    ) {
        /** Forma anterior à ADR-0099 (sem modo nem equipes). */
        public PublicRankingStateView(UUID sessionId, boolean visible, boolean anonymized, RankingLimit limit,
                                      boolean hasScoreEvents, int scoredParticipantCount,
                                      List<PublicRankingEntryView> entries, Instant generatedAt) {
            this(sessionId, visible, anonymized, limit, hasScoreEvents, scoredParticipantCount,
                    entries, generatedAt, null, null);
        }
    }

    public record PublicRankingEntryView(
            int position,
            String displayName,
            int score
    ) {
    }
}
