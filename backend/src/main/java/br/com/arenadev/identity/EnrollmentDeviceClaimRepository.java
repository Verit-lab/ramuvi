package br.com.arenadev.identity;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;
import java.util.UUID;

public interface EnrollmentDeviceClaimRepository extends JpaRepository<EnrollmentDeviceClaim, UUID> {
    Optional<EnrollmentDeviceClaim> findByTokenHash(String tokenHash);

    /**
     * Same link proof as the declared join (ADR-0076 D4/D5): the FK {@code student_accounts.student_id}
     * with an ACTIVE account. Never inferred from name or e-mail.
     */
    @Query(value = """
            select exists(select 1 from student_accounts
                           where student_id = :studentId and status = 'ACTIVE')
            """, nativeQuery = true)
    boolean hasActiveLinkedAccount(@Param("studentId") UUID studentId);
}
