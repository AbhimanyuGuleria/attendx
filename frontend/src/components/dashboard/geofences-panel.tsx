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
  Modal,
  SectionHeader,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useAction, useApiData } from "@/lib/hooks";
import type { Geofence, Role } from "@/lib/types";

export function GeofencesPanel({ role }: { role: Extract<Role, "FACULTY" | "ADMIN"> }) {
  const [includeInactive, setIncludeInactive] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const action = useAction();

  const geofences = useApiData(`geofences:${includeInactive}`, () =>
    api.geofences.list({ page_size: 100, include_inactive: includeInactive }),
  );

  async function deactivate(geofence: Geofence) {
    if (
      !window.confirm(
        `Deactivate “${geofence.name}”? Existing classes and sessions keep their snapshots; new classes cannot use it.`,
      )
    ) {
      return;
    }
    setBusyId(geofence.id);
    action.reset();
    await action.run(async () => {
      await api.geofences.deactivate(geofence.id);
      geofences.reload();
    }, "Geofence deactivated.");
    setBusyId(null);
  }

  const items = geofences.data?.items ?? [];

  return (
    <div className="space-y-4">
      {action.error ? <Alert tone="error">{action.error}</Alert> : null}
      {action.success ? <Alert tone="success">{action.success}</Alert> : null}
      {geofences.error ? <Alert tone="error">{geofences.error}</Alert> : null}

      <Card>
        <SectionHeader
          title="Geofences"
          description={
            role === "ADMIN"
              ? "Circular attendance areas. Creating or deactivating a geofence does not rewrite existing session snapshots."
              : "Active geofences available to your classes. Administrators manage the list."
          }
          actions={
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={geofences.reload}
                loading={geofences.loading}
              >
                Refresh
              </Button>
              {role === "ADMIN" ? (
                <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
                  New geofence
                </Button>
              ) : null}
            </>
          }
        />

        {role === "ADMIN" ? (
          <label className="mt-5 flex w-fit items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(event) => setIncludeInactive(event.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-black/30 accent-emerald-300"
            />
            Include inactive geofences
          </label>
        ) : null}

        <div className="mt-5">
          {geofences.loading && !geofences.data ? (
            <p className="text-sm text-slate-400">Loading geofences…</p>
          ) : null}

          {!geofences.loading && items.length === 0 ? (
            <EmptyState
              title="No geofences"
              description={
                role === "ADMIN"
                  ? "Create the first room geofence, then assign it to a class."
                  : "Ask an administrator to create a geofence for your class."
              }
              action={
                role === "ADMIN" ? (
                  <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
                    New geofence
                  </Button>
                ) : undefined
              }
            />
          ) : null}

          {items.length > 0 ? (
            <Table minWidth="min-w-[720px]">
              <thead>
                <tr>
                  <Th>Geofence</Th>
                  <Th>Centre</Th>
                  <Th>Radius</Th>
                  <Th>Status</Th>
                  <Th>Updated</Th>
                  {role === "ADMIN" ? <Th className="text-right">Actions</Th> : null}
                </tr>
              </thead>
              <tbody>
                {items.map((geofence) => (
                  <tr key={geofence.id}>
                    <Td>
                      <p className="font-medium text-white">{geofence.name}</p>
                      {geofence.address ? (
                        <p className="text-xs text-slate-500">{geofence.address}</p>
                      ) : null}
                    </Td>
                    <Td className="font-mono text-xs text-slate-300">
                      {geofence.latitude.toFixed(6)},{" "}
                      {geofence.longitude.toFixed(6)}
                    </Td>
                    <Td className="text-slate-200">{geofence.radius_m} m</Td>
                    <Td>
                      <Badge tone={geofence.is_active ? "emerald" : "rose"}>
                        {geofence.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </Td>
                    <Td className="text-slate-400">
                      {formatDateTime(geofence.updated_at)}
                    </Td>
                    {role === "ADMIN" ? (
                      <Td>
                        <div className="flex justify-end">
                          {geofence.is_active ? (
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              loading={busyId === geofence.id}
                              onClick={() => void deactivate(geofence)}
                            >
                              Deactivate
                            </Button>
                          ) : (
                            <span className="text-xs text-slate-500">—</span>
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
      </Card>

      {role === "ADMIN" ? (
        <CreateGeofenceModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          onCreated={() => {
            setCreateOpen(false);
            setIncludeInactive(false);
            geofences.reload();
          }}
        />
      ) : null}
    </div>
  );
}

function CreateGeofenceModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState("12.971598");
  const [longitude, setLongitude] = useState("77.594562");
  const [radius, setRadius] = useState("30");
  const action = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    action.reset();

    const lat = Number(latitude);
    const lon = Number(longitude);
    const radiusValue = Number(radius);
    if (!name.trim()) {
      action.setError("Name is required.");
      return;
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      action.setError("Latitude must be between -90 and 90.");
      return;
    }
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
      action.setError("Longitude must be between -180 and 180.");
      return;
    }
    if (!Number.isInteger(radiusValue) || radiusValue < 5 || radiusValue > 500) {
      action.setError("Radius must be a whole number between 5 and 500 metres.");
      return;
    }

    const ok = await action.run(async () => {
      await api.geofences.create({
        name: name.trim(),
        address: address.trim() || null,
        latitude: lat,
        longitude: lon,
        radius_m: radiusValue,
      });
    }, "Geofence created.");
    if (ok) {
      setName("");
      setAddress("");
      onCreated();
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New geofence"
      description="The server stores the centre as PostGIS geography using longitude first."
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="create-geofence-form" loading={action.busy}>
            Create geofence
          </Button>
        </div>
      }
    >
      <form id="create-geofence-form" className="space-y-4" onSubmit={submit}>
        {action.error ? <Alert tone="error">{action.error}</Alert> : null}

        <Field label="Name" htmlFor="geofence-name">
          <Input
            id="geofence-name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="CS Block Room 204"
            maxLength={120}
          />
        </Field>
        <Field label="Address" htmlFor="geofence-address" hint="Optional">
          <Input
            id="geofence-address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="Computer Science Block, Room 204"
            maxLength={500}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Latitude" htmlFor="geofence-latitude">
            <Input
              id="geofence-latitude"
              inputMode="decimal"
              required
              value={latitude}
              onChange={(event) => setLatitude(event.target.value)}
            />
          </Field>
          <Field label="Longitude" htmlFor="geofence-longitude">
            <Input
              id="geofence-longitude"
              inputMode="decimal"
              required
              value={longitude}
              onChange={(event) => setLongitude(event.target.value)}
            />
          </Field>
          <Field label="Radius (m)" htmlFor="geofence-radius">
            <Input
              id="geofence-radius"
              inputMode="numeric"
              required
              value={radius}
              onChange={(event) => setRadius(event.target.value)}
            />
          </Field>
        </div>

        <p className="text-xs leading-5 text-slate-500">
          Use the room centre. Sessions snapshot this centre and radius when created.
        </p>
      </form>
    </Modal>
  );
}
