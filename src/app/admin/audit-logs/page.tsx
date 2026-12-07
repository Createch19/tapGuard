import { requireSuperAdmin } from "@/lib/auth-utils";
import { prisma } from "@/lib/prisma";
import { formatDateTime } from "@/lib/format-date";

export const dynamic = "force-dynamic";

export default async function AdminAuditLogsPage() {
  await requireSuperAdmin();

  const logs = await prisma.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Audit Trail
          </h1>
          <p className="text-sm text-ink-muted mt-1">
            A permanent record of admin changes: plan prices, tenant updates and card batches.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold px-3 py-1 rounded-full bg-surface-muted text-ink">
            {logs.length} Audit Entries
          </span>
        </div>
      </div>

      <div className="bg-surface rounded-card border border-line shadow-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-surface-muted/80 border-b border-line text-ink-muted font-semibold text-xs">
                <th className="py-3.5 px-5">Timestamp</th>
                <th className="py-3.5 px-4">Action Type</th>
                <th className="py-3.5 px-4">Actor Email</th>
                <th className="py-3.5 px-4">Target Type</th>
                <th className="py-3.5 px-5 text-right">Event Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-surface-muted/60 transition-colors">
                  <td className="py-4 px-5 text-ink-muted font-mono text-xs">
                    {formatDateTime(log.createdAt)}
                  </td>

                  <td className="py-4 px-4">
                    <span className="font-semibold text-ink font-mono text-xs bg-surface-muted px-2 py-0.5 rounded-md">
                      {log.action}
                    </span>
                  </td>

                  <td className="py-4 px-4 font-semibold text-ink">
                    {log.actorEmail}
                  </td>

                  <td className="py-4 px-4 text-ink-muted font-mono">
                    {log.targetType}
                  </td>

                  <td className="py-4 px-5 text-right">
                    <span className="font-mono text-xs text-ink-subtle truncate max-w-xs inline-block">
                      {log.metadata ? JSON.stringify(log.metadata) : "None"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
