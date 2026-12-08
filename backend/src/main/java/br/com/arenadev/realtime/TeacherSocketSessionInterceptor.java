package br.com.arenadev.realtime;

import jakarta.servlet.http.HttpSession;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.Session;
import org.springframework.session.SessionRepository;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

import java.util.Map;
import java.util.function.BooleanSupplier;

/** A teacher handshake is not a perpetual grant. Bind it to the originating
 * HTTP session, without extending the login's idle timeout on WebSocket traffic. */
@Component
public class TeacherSocketSessionInterceptor implements HandshakeInterceptor {
    private final ObjectProvider<SessionRepository<?>> repositories;

    public TeacherSocketSessionInterceptor(ObjectProvider<SessionRepository<?>> repositories) {
        this.repositories = repositories;
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response,
                                   WebSocketHandler handler, Map<String, Object> attributes) {
        if (!(request instanceof ServletServerHttpRequest servlet)
                || request.getURI().getPath().startsWith("/ws/projector/")
                || !SessionSocketHandler.isTeacher(request.getPrincipal())) return true;
        HttpSession http = servlet.getServletRequest().getSession(false);
        if (http == null) return false;
        String id = http.getId();
        String name = request.getPrincipal().getName();
        SessionRepository<?> repository = repositories.getIfAvailable();
        BooleanSupplier current = repository != null
                ? () -> persistentCurrent(repository, id, name)
                : () -> containerCurrent(http, id, name);
        if (!current.getAsBoolean()) return false;
        attributes.put(SessionRealtimeGateway.ATTR_TEACHER_AUTHORIZATION, current);
        return true;
    }

    private static boolean persistentCurrent(SessionRepository<?> repository, String id, String name) {
        try {
            Session session = repository.findById(id);
            return session != null && !session.isExpired()
                    && teacherContext(session.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY), name);
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    // Documented emergency mode without Spring Session JDBC. A native
    // container session throws after invalidation, and rejects rotated IDs.
    private static boolean containerCurrent(HttpSession session, String id, String name) {
        try {
            return id.equals(session.getId())
                    && teacherContext(session.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY), name);
        } catch (IllegalStateException invalidated) {
            return false;
        }
    }

    private static boolean teacherContext(Object attribute, String name) {
        return attribute instanceof SecurityContext context
                && SessionSocketHandler.isTeacher(context.getAuthentication())
                && name.equals(context.getAuthentication().getName());
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response,
                               WebSocketHandler handler, Exception exception) {
        // No server-side registry or raw session identifier exposed to clients.
    }
}
