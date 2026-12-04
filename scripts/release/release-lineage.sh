# shellcheck shell=bash
# Ramuvi release lineage (ADR-0079). Sourced by the contract verifiers; never executed.
#
# Historical contracts (v0.10 … v0.12.3) pin the artifact versions they were
# written for. A later release must still pass ALL of their structural checks,
# but its artifacts carry its own version. Instead of widening each pin, a
# successor ("heir") is registered here with its schema head and its own exact
# contract; that contract runs the historical chain with RAMUVI_CONTRACT_HEIR set.
# An ancestor accepts a foreign artifact version ONLY when it is exactly the
# registered heir that invoked it. Every other pin keeps failing closed.
#
# Format: "<version>|<last Flyway migration>|<contract script in this directory>"
RAMUVI_RELEASE_HEIRS=(
  "0.12.7|75|verify-v0.12.7-contract.sh"
  "0.13.0|76|verify-v0.13.0-contract.sh"
  # v0.13.1 shares schema head V76 with v0.13.0: the version, not the schema, selects the contract.
  "0.13.1|76|verify-v0.13.1-contract.sh"
  "0.13.2|76|verify-v0.13.2-contract.sh"
  "0.13.3|76|verify-v0.13.3-contract.sh"
  "0.13.4|83|verify-v0.13.4-contract.sh"
  "0.13.5|84|verify-v0.13.5-contract.sh"
  "0.13.6|86|verify-v0.13.6-contract.sh"
  "0.13.7|86|verify-v0.13.7-contract.sh"
  # v0.14.0 candidate: V87, V89 and V90 on top of V86. V88 intentionally unused; V91 reserved for teams.
  "0.14.0|90|verify-v0.14.0-contract.sh"
)

# ramuvi_heir_entry <version> -> prints the registry entry, or fails.
ramuvi_heir_entry() {
  local version="$1" entry
  for entry in "${RAMUVI_RELEASE_HEIRS[@]}"; do
    if [[ "${entry%%|*}" == "$version" ]]; then
      printf '%s\n' "$entry"
      return 0
    fi
  done
  return 1
}

# ramuvi_inherited_version_ok <artifact-version>
# True only when the chain runs on behalf of a registered heir whose version
# equals the artifact version and whose own contract script exists.
ramuvi_inherited_version_ok() {
  local version="$1" heir="${RAMUVI_CONTRACT_HEIR:-}" entry contract lineage_dir
  [[ -n "$heir" && "$heir" == "$version" ]] || return 1
  entry="$(ramuvi_heir_entry "$heir")" || return 1
  contract="${entry##*|}"
  lineage_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  [[ -x "$lineage_dir/$contract" ]]
}

# ADR-0097: the explicitly requested four-hour age policy supersedes only
# the timer prohibition of ADR-0076 for this registered successor.
# Other schedulers remain prohibited; future heirs must register their policy.
ramuvi_session_schedule_ok() {
  local source="$1" artifact="$2" scheduled status
  [[ -d "$source" ]] || return 1
  if scheduled="$(grep -rl --include='*.java' '@Scheduled' "$source")"; then
    :
  else
    status=$?
    [[ "$status" == 1 ]] || return 1
  fi
  if [[ "${RAMUVI_CONTRACT_HEIR:-}" == "0.13.4" || "${RAMUVI_CONTRACT_HEIR:-}" == "0.13.6" || "${RAMUVI_CONTRACT_HEIR:-}" == "0.13.7" || "${RAMUVI_CONTRACT_HEIR:-}" == "0.14.0" ]] && ramuvi_inherited_version_ok "$artifact"; then
    [[ "$scheduled" == "$source/LiveSessionExpirySweep.java" ]] &&
      [[ "$(grep -c '@Scheduled' "$scheduled")" == 1 ]] &&
      grep -Fq '@Scheduled(fixedDelay = 15_000, initialDelay = 15_000)' "$scheduled" &&
      grep -Fq 'service.expireIfDue(id, now)' "$scheduled" &&
      grep -Fq 'Duration.ofHours(4)' "$source/SessionService.java" &&
      grep -Fq 'finishLocked(session, SessionEventActor.SYSTEM)' "$source/SessionService.java"
  else
    [[ -z "$scheduled" ]]
  fi
}
