import type { OwnTeamState } from "@/lib/runtime-snapshot";
import { TeamMark } from "@/components/arena/teams/TeamIdentityEditor";
import styles from "./OwnTeamCard.module.css";

export default function OwnTeamCard({ team }: { team: NonNullable<OwnTeamState["team"]> }) {
  return <section className={styles.card} aria-label="Sua equipe" data-testid="learner-own-team">
    <TeamMark colorKey={team.colorKey} shapeKey={team.shapeKey}/>
    <div className={styles.identity}>
      <span>Sua equipe</span>
      <strong>{team.name}</strong>
    </div>
    <div className={styles.score}>
      <strong>{team.score.toLocaleString("pt-BR")} XP</strong>
      <span>Pontuação coletiva</span>
    </div>
  </section>;
}
