const TONES: Record<string, string> = {
  // positive
  Active: "success", Completed: "success", Resolved: "success", Verified: "success", Signed: "success", ClientApproved: "success", Approved: "success",
  // in flight
  InProgress: "info", Implemented: "info", UnderVerification: "info", Submitted: "info", UnderReview: "info", QuotationSent: "info", Sent: "info", PendingApproval: "info", WaitingOnClient: "info", Invited: "info",
  // attention
  Blocked: "danger", Rejected: "danger", ClientRejected: "danger", Expired: "danger", Terminated: "danger", Critical: "danger", Cancelled: "danger", Revoked: "danger",
  OnHold: "warning", ChangeRequested: "warning", Reopened: "warning", High: "warning", Open: "warning",
};

const CLASS: Record<string, string> = {
  success: "bg-success/15 text-success",
  info: "bg-info/15 text-info",
  warning: "bg-warning/20 text-warning",
  danger: "bg-danger/15 text-danger",
  neutral: "bg-brand/10 text-primary",
};

/** Splits PascalCase enum values for display: "UnderVerification" → "Under Verification". */
export const humanize = (v: string) => v.replace(/([a-z])([A-Z])/g, "$1 $2");

export function StatusBadge({ value }: { value?: string | null }) {
  if (!value) return null;
  return <span className={`badge ${CLASS[TONES[value] ?? "neutral"]}`}>{humanize(value)}</span>;
}
