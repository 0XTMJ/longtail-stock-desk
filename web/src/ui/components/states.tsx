import * as React from "react";
import { AlertTriangle, Inbox } from "lucide-react";
import { cn } from "../lib/cn";

/** Centered message frame shared by error/empty states. */
function StateFrame({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card p-10 text-center",
        className,
      )}
    >
      <div className="text-muted-foreground">{icon}</div>
      <div className="space-y-1">
        <p className="text-sm text-foreground">{title}</p>
        {description ? (
          <p className="text-xs text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  description,
  action,
  className,
}: {
  title?: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <StateFrame
      icon={<AlertTriangle size={28} />}
      title={title}
      description={description}
      action={action}
      className={className}
    />
  );
}

export function EmptyState({
  title = "No data",
  description,
  action,
  className,
}: {
  title?: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <StateFrame
      icon={<Inbox size={28} />}
      title={title}
      description={description}
      action={action}
      className={className}
    />
  );
}
