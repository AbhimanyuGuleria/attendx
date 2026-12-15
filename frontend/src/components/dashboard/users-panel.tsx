"use client";

import { useState, type FormEvent } from "react";

import {
  Alert,
  Avatar,
  Button,
  Card,
  CopyButton,
  EmptyState,
  Field,
  Input,
  Modal,
  RoleBadge,
  SectionHeader,
  Select,
  StatusBadge,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useAction, useApiData } from "@/lib/hooks";
import type { Role, UserRow } from "@/lib/types";
import { passwordPolicyError, requiredText } from "@/lib/validation";

type RoleFilter = Role | "";
type ActiveFilter = "ALL" | "ACTIVE" | "INACTIVE";

export function UsersPanel({ currentUserId }: { currentUserId: string }) {
  const [role, setRole] = useState<RoleFilter>("");
  const [active, setActive] = useState<ActiveFilter>("ALL");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [resetUser, setResetUser] = useState<UserRow | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const action = useAction();

  const users = useApiData(
    `users:${role}:${active}:${appliedQuery}:${page}`,
    () =>
      api.users.list({
        role: role || undefined,
        q: appliedQuery || undefined,
        is_active:
          active === "ALL" ? undefined : active === "ACTIVE" ? true : false,
        page,
        page_size: 20,
      }),
  );

  async function setUserActive(user: UserRow, nextActive: boolean) {
    if (
      !window.confirm(
        `${nextActive ? "Reactivate" : "Deactivate"} ${user.full_name}? ${
          nextActive
            ? "They can sign in again."
            : "Their refresh tokens are revoked."
        }`,
      )
    ) {
      return;
    }
    setBusyId(user.id);
    action.reset();
    await action.run(async () => {
      await api.users.setActive(user.id, nextActive);
      users.reload();
    }, `User ${nextActive ? "reactivated" : "deactivated"}.`);
    setBusyId(null);
  }

  async function resetPassword() {
    if (!resetUser) return;
    setTemporaryPassword(null);
    action.reset();
    await action.run(async () => {
      const response = await api.users.resetPassword(resetUser.id);
      setTemporaryPassword(response.temporary_password);
      users.reload();
    });
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setAppliedQuery(query.trim());
  }

  const items = users.data?.items ?? [];
  const totalPages = users.data?.total_pages ?? 1;

  return (
    <div className="space-y-4">
      {action.error ? <Alert tone="error">{action.error}</Alert> : null}
      {action.success ? <Alert tone="success">{action.success}</Alert> : null}
      {users.error ? <Alert tone="error">{users.error}</Alert> : null}

      <Card>
        <SectionHeader
          title="Users"
          description="Create faculty, student and administrator accounts. The last active administrator cannot be deactivated."
          actions={
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={users.reload}
                loading={users.loading}
              >
                Refresh
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  action.reset();
                  setCreateOpen(true);
                }}
              >
                New user
              </Button>
            </>
          }
        />

        <form
          className="mt-5 grid gap-3 md:grid-cols-[1fr_12rem_12rem_auto]"
          onSubmit={search}
        >
          <Field label="Search" htmlFor="user-search">
            <Input
              id="user-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name, email, roll or employee ID"
            />
          </Field>
          <Field label="Role" htmlFor="user-role-filter">
            <Select
              id="user-role-filter"
              value={role}
              onChange={(event) => {
                setRole(event.target.value as RoleFilter);
                setPage(1);
              }}
            >
              <option value="">All roles</option>
              <option value="STUDENT">Student</option>
              <option value="FACULTY">Faculty</option>
              <option value="ADMIN">Administrator</option>
            </Select>
          </Field>
          <Field label="Status" htmlFor="user-active-filter">
            <Select
              id="user-active-filter"
              value={active}
              onChange={(event) => {
                setActive(event.target.value as ActiveFilter);
                setPage(1);
              }}
            >
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
            </Select>
          </Field>
          <div className="flex items-end">
            <Button type="submit" variant="secondary">
              Search
            </Button>
          </div>
        </form>

        <div className="mt-5">
          {users.loading && !users.data ? (
            <p className="text-sm text-slate-400">Loading users…</p>
          ) : null}
          {!users.loading && items.length === 0 ? (
            <EmptyState
              title="No users match"
              description="Try clearing the search or filters."
            />
          ) : null}

          {items.length > 0 ? (
            <Table minWidth="min-w-[860px]">
              <thead>
                <tr>
                  <Th>User</Th>
                  <Th>Role</Th>
                  <Th>Identifier</Th>
                  <Th>Status</Th>
                  <Th>Last login</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {items.map((user) => (
                  <tr key={user.id}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <Avatar name={user.full_name} size="sm" />
                        <div>
                          <p className="font-medium text-white">
                            {user.full_name}
                            {user.id === currentUserId ? (
                              <span className="ml-2 text-xs text-emerald-300">
                                You
                              </span>
                            ) : null}
                          </p>
                          <p className="text-xs text-slate-500">{user.email}</p>
                          {user.department ? (
                            <p className="text-xs text-slate-600">
                              {user.department}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <RoleBadge role={user.role} />
                    </Td>
                    <Td className="text-slate-300">
                      {user.role === "STUDENT"
                        ? (user.roll_number ?? "—")
                        : user.role === "FACULTY"
                          ? (user.employee_id ?? "—")
                          : "—"}
                    </Td>
                    <Td>
                      <StatusBadge value={user.is_active ? "ACTIVE" : "DROPPED"} />
                    </Td>
                    <Td className="text-slate-400">
                      {formatDateTime(user.last_login_at)}
                    </Td>
                    <Td>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            action.reset();
                            setTemporaryPassword(null);
                            setResetUser(user);
                          }}
                        >
                          Reset password
                        </Button>
                        {user.is_active ? (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            disabled={user.id === currentUserId}
                            loading={busyId === user.id}
                            onClick={() => void setUserActive(user, false)}
                          >
                            Deactivate
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={busyId === user.id}
                            onClick={() => void setUserActive(user, true)}
                          >
                            Reactivate
                          </Button>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : null}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-400">
          <p>
            {users.data
              ? `${users.data.total} users · page ${users.data.page} of ${Math.max(totalPages, 1)}`
              : ""}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={page <= 1 || users.loading}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={page >= totalPages || users.loading}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </Card>

      <CreateUserModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false);
          setPage(1);
          users.reload();
        }}
      />

      <Modal
        open={resetUser !== null}
        onClose={() => {
          setResetUser(null);
          setTemporaryPassword(null);
          action.reset();
        }}
        title="Reset password"
        description={
          resetUser
            ? `Generate a one-time temporary password for ${resetUser.full_name}.`
            : undefined
        }
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setResetUser(null);
                setTemporaryPassword(null);
                action.reset();
              }}
            >
              Close
            </Button>
            {!temporaryPassword ? (
              <Button
                type="button"
                loading={action.busy}
                onClick={() => void resetPassword()}
              >
                Generate password
              </Button>
            ) : null}
          </div>
        }
      >
        <div className="space-y-4">
          {action.error ? <Alert tone="error">{action.error}</Alert> : null}
          <Alert tone="warning">
            Resetting revokes all refresh tokens for this user. Share the temporary
            password once over a secure channel; it is not shown again.
          </Alert>
          {temporaryPassword ? (
            <div className="rounded-2xl border border-emerald-300/20 bg-black/30 p-4">
              <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-300">
                Temporary password
              </p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <code className="break-all font-mono text-sm text-white">
                  {temporaryPassword}
                </code>
                <CopyButton value={temporaryPassword} label="Copy" />
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-400">
              No password has been generated yet.
            </p>
          )}
        </div>
      </Modal>
    </div>
  );
}

function CreateUserModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("STUDENT");
  const [rollNumber, setRollNumber] = useState("");
  const [employeeId, setEmployeeId] = useState("");
  const [department, setDepartment] = useState("");
  const [phone, setPhone] = useState("");
  const action = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    action.reset();

    const validation =
      requiredText(fullName, "Full name") ??
      requiredText(email, "Email") ??
      passwordPolicyError(password) ??
      (role === "STUDENT"
        ? requiredText(rollNumber, "Roll number")
        : role === "FACULTY"
          ? requiredText(employeeId, "Employee ID")
          : null);
    if (validation) {
      action.setError(validation);
      return;
    }

    const ok = await action.run(async () => {
      await api.users.create({
        full_name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        role,
        roll_number: role === "STUDENT" ? rollNumber.trim() : null,
        employee_id: role === "FACULTY" ? employeeId.trim() : null,
        department: department.trim() || null,
        phone: phone.trim() || null,
      });
    }, "User created.");
    if (ok) {
      setFullName("");
      setEmail("");
      setPassword("");
      setRollNumber("");
      setEmployeeId("");
      setDepartment("");
      setPhone("");
      onCreated();
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New user"
      description="Students also self-register. Faculty and administrators are created here."
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="create-user-form" loading={action.busy}>
            Create user
          </Button>
        </div>
      }
    >
      <form id="create-user-form" className="space-y-4" onSubmit={submit}>
        {action.error ? <Alert tone="error">{action.error}</Alert> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="new-user-name">
            <Input
              id="new-user-name"
              required
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              maxLength={120}
            />
          </Field>
          <Field label="Email" htmlFor="new-user-email">
            <Input
              id="new-user-email"
              type="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Role" htmlFor="new-user-role">
            <Select
              id="new-user-role"
              value={role}
              onChange={(event) => setRole(event.target.value as Role)}
            >
              <option value="STUDENT">Student</option>
              <option value="FACULTY">Faculty</option>
              <option value="ADMIN">Administrator</option>
            </Select>
          </Field>
          <Field label="Initial password" htmlFor="new-user-password" hint="12–128 characters, at least one letter and one number.">
            <Input
              id="new-user-password"
              type="password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
        </div>

        {role === "STUDENT" ? (
          <Field label="Roll number" htmlFor="new-user-roll">
            <Input
              id="new-user-roll"
              required
              value={rollNumber}
              onChange={(event) => setRollNumber(event.target.value)}
              maxLength={40}
            />
          </Field>
        ) : null}
        {role === "FACULTY" ? (
          <Field label="Employee ID" htmlFor="new-user-employee">
            <Input
              id="new-user-employee"
              required
              value={employeeId}
              onChange={(event) => setEmployeeId(event.target.value)}
              maxLength={40}
            />
          </Field>
        ) : null}
        {role === "ADMIN" ? (
          <Alert tone="info">
            Administrator accounts must not have a roll number or employee ID.
          </Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Department" htmlFor="new-user-department" hint="Optional">
            <Input
              id="new-user-department"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              maxLength={80}
            />
          </Field>
          <Field label="Phone" htmlFor="new-user-phone" hint="Optional">
            <Input
              id="new-user-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              maxLength={20}
            />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
