"use client";

import { useState, type FormEvent } from "react";

import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  SectionHeader,
  Select,
} from "@/components/ui";
import { auditLogsApi, api } from "@/lib/api";
import { formatDateTime, shortId, titleCase } from "@/lib/format";
import { useApiData } from "@/lib/hooks";

export function AuditPanel() {
  const [action, setAction] = useState("");
  const [actorId, setActorId] = useState("");
  const [entityType, setEntityType] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [applied, setApplied] = useState({
    action: "",
    actorId: "",
    entityType: "",
    fromDate: "",
    toDate: "",
  });
  const [page, setPage] = useState(1);

  const users = useApiData("audit-actors", () =>
    api.users.list({ page_size: 100 }),
  );

  const params = {
    action: applied.action || undefined,
    actor_id: applied.actorId || undefined,
    entity_type: applied.entityType || undefined,
    from_date: applied.fromDate || undefined,
    to_date: applied.toDate || undefined,
    page,
    page_size: 20,
  };

  const logs = useApiData(
    `audit-logs:${JSON.stringify(params)}`,
    () => auditLogsApi.list(params),
  );

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setApplied({
      action: action.trim(),
      actorId,
      entityType: entityType.trim(),
      fromDate,
      toDate,
    });
  }

  function clearFilters() {
    setAction("");
    setActorId("");
    setEntityType("");
    setFromDate("");
    setToDate("");
    setPage(1);
    setApplied({
      action: "",
      actorId: "",
      entityType: "",
      fromDate: "",
      toDate: "",
    });
  }

  const items = logs.data?.items ?? [];
  const totalPages = logs.data?.total_pages ?? 1;

  return (
    <div className="space-y-4">
      {logs.error ? <Alert tone="error">{logs.error}</Alert> : null}

      <Card>
        <SectionHeader
          title="Audit logs"
          description="Append-only security and administration events. There is no endpoint to edit or delete these records."
          actions={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={logs.reload}
              loading={logs.loading}
            >
              Refresh
            </Button>
          }
        />

        <form
          className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-5"
          onSubmit={applyFilters}
        >
          <Field label="Action" htmlFor="audit-action" hint="Exact action name">
            <Input
              id="audit-action"
              value={action}
              onChange={(event) => setAction(event.target.value)}
              placeholder="SESSION_OPENED"
            />
          </Field>
          <Field label="Actor" htmlFor="audit-actor">
            <Select
              id="audit-actor"
              value={actorId}
              onChange={(event) => setActorId(event.target.value)}
            >
              <option value="">All actors</option>
              {(users.data?.items ?? []).map((user) => (
                <option key={user.id} value={user.id}>
                  {user.full_name} · {user.email}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Entity type" htmlFor="audit-entity-type">
            <Input
              id="audit-entity-type"
              value={entityType}
              onChange={(event) => setEntityType(event.target.value)}
              placeholder="session"
            />
          </Field>
          <Field label="From" htmlFor="audit-from">
            <Input
              id="audit-from"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </Field>
          <Field label="To" htmlFor="audit-to">
            <Input
              id="audit-to"
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </Field>

          <div className="flex flex-wrap items-end gap-2 md:col-span-2 xl:col-span-5">
            <Button type="submit" size="sm">
              Apply filters
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={clearFilters}
            >
              Clear
            </Button>
          </div>
        </form>

        <div className="mt-5">
          {logs.loading && !logs.data ? (
            <p className="text-sm text-slate-400">Loading audit logs…</p>
          ) : null}
          {!logs.loading && items.length === 0 ? (
            <EmptyState
              title="No audit events"
              description="No events match these filters."
            />
          ) : null}

          {items.length > 0 ? (
            <div className="space-y-3">
              {items.map((entry) => (
                <article
                  key={entry.id}
                  className="rounded-2xl border border-white/10 bg-black/15 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="font-mono text-sm font-medium text-white">
                        {entry.action}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {formatDateTime(entry.created_at)} ·{" "}
                        {titleCase(entry.entity_type)}
                        {entry.entity_id ? ` · ${shortId(entry.entity_id)}…` : ""}
                      </p>
                    </div>
                    <Badge tone="violet">#{entry.id}</Badge>
                  </div>

                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Actor
                      </dt>
                      <dd className="mt-1 text-slate-200">
                        {entry.actor
                          ? `${entry.actor.full_name} · ${entry.actor.email}`
                          : "System"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        IP address
                      </dt>
                      <dd className="mt-1 text-slate-200">
                        {entry.ip_address ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Request ID
                      </dt>
                      <dd className="mt-1 font-mono text-xs text-slate-300">
                        {entry.request_id ? `${shortId(entry.request_id)}…` : "—"}
                      </dd>
                    </div>
                  </dl>

                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-medium text-emerald-300">
                      Event details
                    </summary>
                    <pre className="mt-2 max-h-56 overflow-auto rounded-xl border border-white/10 bg-black/30 p-3 font-mono text-[11px] leading-5 text-slate-300">
                      {JSON.stringify(entry.details, null, 2)}
                    </pre>
                    {entry.user_agent ? (
                      <p className="mt-2 break-all text-xs text-slate-500">
                        User agent: {entry.user_agent}
                      </p>
                    ) : null}
                  </details>
                </article>
              ))}
            </div>
          ) : null}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-400">
          <p>
            {logs.data
              ? `${logs.data.total} events · page ${logs.data.page} of ${Math.max(totalPages, 1)}`
              : ""}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={page <= 1 || logs.loading}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={page >= totalPages || logs.loading}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
