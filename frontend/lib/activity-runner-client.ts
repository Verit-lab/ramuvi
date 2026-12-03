import {
  fetchParticipantActivities, startParticipantActivity, saveParticipantSubmissionItem,
  submitParticipantActivity, recordParticipantPaste,
  type ParticipantActivity, type ParticipantSubmissionKind,
} from "./participant-submission-api";

export type RunnerItemInput = { kind: ParticipantSubmissionKind; questionId?: string | null; position: number; content: unknown };

/** Transport contract only. No account adapter or new write permission in R5e.3. */
export interface ActivityRunnerClient {
  list(): Promise<ParticipantActivity[]>;
  start(activityId: string): Promise<ParticipantActivity>;
  saveItem(activityId: string, submissionId: string, itemId: string, input: RunnerItemInput): Promise<ParticipantActivity>;
  submit(activityId: string, submissionId: string): Promise<ParticipantActivity>;
  recordPaste(activityId: string, submissionId: string, itemId: string | null, characterCount: number): Promise<void>;
}

export function arenaActivityRunnerClient(code: string, token: string): ActivityRunnerClient {
  return {
    list: () => fetchParticipantActivities(code, token),
    start: id => startParticipantActivity(code, token, id),
    saveItem: (activity, submission, item, input) => saveParticipantSubmissionItem(code, token, activity, submission, item, input),
    submit: (activity, submission) => submitParticipantActivity(code, token, activity, submission),
    recordPaste: (activity, submission, item, count) => recordParticipantPaste(code, token, activity, submission, item, count),
  };
}
