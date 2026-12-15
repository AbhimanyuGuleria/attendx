"use client";

import { useMemo, useState } from "react";

import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  SectionHeader,
  Select,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { api, getInstallationId, isNativeRuntime } from "@/lib/api";
import { formatDateTime, shortId } from "@/lib/format";
import { useAction, useApiData } from "@/lib/hooks";
import type { Device, Role } from "@/lib/types";

type ActiveFilter = "ALL" | "ACTIVE" | "REVOKED";

export function DevicesPanel({
  role,
  currentUserId,
}: {
  role: Role;
  currentUserId: string;
}) {
  const [filter, setFilter] = useState<ActiveFilter>("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);
  const action = useAction();

  const devices = useApiData(`devices:${role}:${filter}`, async () => {
    if (role === "ADMIN") {
      const params =
        filter === "ALL"
          ? { page_size: 100 }
          : { page_size: 100, is_active: filter === "ACTIVE" };
      return api.devices.list(params);
    }
    const page = await api.devices.mine();
    return {
      ...page,
      items:
        filter === "ALL"
          ? page.items
          : page.items.filter(
              (device) => device.is_active === (filter === "ACTIVE"),
            ),
    };
  });

  const users = useApiData("device-users", () =>
    role === "ADMIN" ? api.users.list({ page_size: 100 }) : Promise.resolve(null),
  );

  const userNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const user of users.data?.items ?? []) {
      map.set(user.id, user.full_name);
    }
    return map;
  }, [users.data]);

  async function setActive(device: Device, active: boolean) {
    const verb = active ? "reactivate" : "revoke";
    if (
      !window.confirm(
        `${verb === "revoke" ? "Revoke" : "Reactivate"} this device? ${
          active
            ? "The user can sign in and check in from it again."
            : "The user will not be able to refresh or check in until an administrator reactivates it."
        }`,
      )
    ) {
      return;
    }

    setBusyId(device.id);
    action.reset();
    await action.run(async () => {
      await api.devices.setActive(device.id, active);
      devices.reload();
    }, `Device ${active ? "reactivated" : "revoked"}.`);
    setBusyId(null);
  }

  const items = devices.data?.items ?? [];
  const installationId = getInstallationId();
  const native = isNativeRuntime();

  return (
    <div className="space-y-4">
      {action.error ? <Alert tone="error">{action.error}</Alert> : null}
      {action.success ? <Alert tone="success">{action.success}</Alert> : null}
      {devices.error ? <Alert tone="error">{devices.error}</Alert> : null}

      {role !== "ADMIN" ? (
        <Alert tone={native ? "success" : "info"}>
          {native
            ? "This is the native Android runtime. Student check-in uses the installation binding created at login."
            : "GPS check-in requires the Android app. Sign in there to create the device binding used by the server."}
          {installationId ? (
            <span className="mt-1 block font-mono text-xs opacity-80">
              Installation {shortId(installationId)}…
            </span>
          ) : null}
        </Alert>
      ) : null}

      <Card>
        <SectionHeader
          title={role === "ADMIN" ? "Bound devices" : "My devices"}
          description={
            role === "ADMIN"
              ? "Review installation bindings. Revoking a device blocks refresh and check-in until it is reactivated."
              : "Devices bound to your account. Check-in is allowed only from an active binding."
          }
          actions={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={devices.reload}
              loading={devices.loading}
            >
              Refresh
            </Button>
          }
        />

        <div className="mt-5 max-w-xs">
          <Field label="Status" htmlFor="device-status-filter">
            <Select
              id="device-status-filter"
              value={filter}
              onChange={(event) => setFilter(event.target.value as ActiveFilter)}
            >
              <option value="ALL">All devices</option>
              <option value="ACTIVE">Active</option>
              <option value="REVOKED">Revoked</option>
            </Select>
          </Field>
        </div>

        <div className="mt-5">
          {devices.loading && !devices.data ? (
            <p className="text-sm text-slate-400">Loading devices…</p>
          ) : null}

          {!devices.loading && items.length === 0 ? (
            <EmptyState
              title="No devices match"
              description={
                role === "ADMIN"
                  ? "No bound installation matches this filter."
                  : "No device is bound yet. Sign in from the Android app to create a binding."
              }
            />
          ) : null}

          {items.length > 0 ? (
            <Table minWidth="min-w-[760px]">
              <thead>
                <tr>
                  <Th>Device</Th>
                  {role === "ADMIN" ? <Th>User</Th> : null}
                  <Th>Status</Th>
                  <Th>Bound</Th>
                  <Th>Last seen</Th>
                  {role === "ADMIN" ? <Th className="text-right">Actions</Th> : null}
                </tr>
              </thead>
              <tbody>
                {items.map((device) => (
                  <tr key={device.id}>
                    <Td>
                      <p className="font-medium text-white">
                        {[device.manufacturer, device.model]
                          .filter(Boolean)
                          .join(" ") || "Android device"}
                      </p>
                      <p className="text-xs text-slate-500">
                        {device.platform}
                        {device.os_version ? ` · ${device.os_version}` : ""}
                        {device.app_version ? ` · app ${device.app_version}` : ""}
                      </p>
                      <p className="mt-1 font-mono text-[11px] text-slate-600">
                        {shortId(device.id)}
                      </p>
                    </Td>
                    {role === "ADMIN" ? (
                      <Td>
                        <p className="text-slate-200">
                          {userNames.get(device.user_id) ?? shortId(device.user_id)}
                        </p>
                        {device.user_id === currentUserId ? (
                          <p className="text-xs text-emerald-300">You</p>
                        ) : null}
                      </Td>
                    ) : null}
                    <Td>
                      <Badge tone={device.is_active ? "emerald" : "rose"}>
                        {device.is_active ? "Active" : "Revoked"}
                      </Badge>
                    </Td>
                    <Td className="text-slate-400">
                      {formatDateTime(device.bound_at)}
                    </Td>
                    <Td className="text-slate-400">
                      {formatDateTime(device.last_seen_at)}
                    </Td>
                    {role === "ADMIN" ? (
                      <Td>
                        <div className="flex justify-end">
                          {device.is_active ? (
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              loading={busyId === device.id}
                              onClick={() => void setActive(device, false)}
                            >
                              Revoke
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              loading={busyId === device.id}
                              onClick={() => void setActive(device, true)}
                            >
                              Reactivate
                            </Button>
                          )}
                        </div>
                      </Td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : null}
        </div>

        <p className="mt-4 text-xs text-slate-500">
          {devices.data
            ? `${devices.data.total} device${devices.data.total === 1 ? "" : "s"}`
            : " "}
        </p>
      </Card>
    </div>
  );
}
