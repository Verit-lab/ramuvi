package br.com.arenadev.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnClass;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.convert.ConversionService;
import org.springframework.core.convert.converter.Converter;
import org.springframework.core.convert.support.GenericConversionService;
import org.springframework.core.io.ResourceLoader;
import org.springframework.core.serializer.support.DeserializingConverter;
import org.springframework.core.serializer.support.SerializingConverter;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;

/**
 * v0.12.4 PR D (R-04): persistent sessions via Spring Session JDBC (auto-configured by Boot; the
 * schema belongs to Flyway V74). The only customization is how attributes are read back.
 *
 * Attributes are JDK-serialized, the same default Spring Session uses. A session written by an
 * older build may no longer deserialize after a Spring Security upgrade (its serialVersionUID
 * follows the release line) or after a removed class. The default converter would then fail every
 * request of that browser with HTTP 500 until the row expired. Here an unreadable attribute is
 * dropped instead: the request continues as anonymous (401 on protected APIs) and the user signs in
 * again, never as anyone else. The log carries only the exception type, never the session ID,
 * cookie or attribute contents.
 */
@Configuration(proxyBeanMethods = false)
@ConditionalOnClass(JdbcIndexedSessionRepository.class)
public class SessionPersistenceConfig {
    /** Bean name looked up by Spring Session's JdbcHttpSessionConfiguration. */
    public static final String CONVERSION_SERVICE_BEAN = "springSessionConversionService";

    @Bean(CONVERSION_SERVICE_BEAN)
    ConversionService springSessionConversionService(ResourceLoader resourceLoader) {
        GenericConversionService conversion = new GenericConversionService();
        conversion.addConverter(Object.class, byte[].class, new SerializingConverter());
        conversion.addConverter(byte[].class, Object.class,
                new TolerantDeserializingConverter(new DeserializingConverter(resourceLoader.getClassLoader())));
        return conversion;
    }

    static final class TolerantDeserializingConverter implements Converter<byte[], Object> {
        private static final Logger log = LoggerFactory.getLogger(TolerantDeserializingConverter.class);
        private final Converter<byte[], Object> delegate;

        TolerantDeserializingConverter(Converter<byte[], Object> delegate) {
            this.delegate = delegate;
        }

        @Override
        public Object convert(byte[] source) {
            try {
                return delegate.convert(source);
            } catch (RuntimeException unreadable) {
                Throwable cause = unreadable.getCause() != null ? unreadable.getCause() : unreadable;
                log.warn("Atributo de sessão persistida ilegível foi descartado ({}); será exigido novo login.",
                        cause.getClass().getSimpleName());
                return null;
            }
        }
    }
}
