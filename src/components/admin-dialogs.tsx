"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { deleteCategory, deleteDepartment, deleteUser, saveCategory, saveDepartment, saveUser } from "@/actions/admin";
import { LABELS, ROLES } from "@/lib/constants";
import { ConfirmDialog } from "./dialogs";
import { FormDialog, Hidden } from "./form";
import { useI18n } from "./i18n";
import { Button } from "./ui/button";
import { CheckField, Field, SelectField } from "./ui/field";

export function UserDialog({ user: u, self }: { user?: { id: string; name: string; email: string; role: string; active: boolean; emailReminders: boolean }; self?: boolean }) {
  const { t } = useI18n();
  return (
    <FormDialog trigger={u ? <Button variant="ghost" size="icon" aria-label={t("Edit {name}", { name: u.name })}><Pencil /></Button> : <Button><Plus />{t("Add user")}</Button>} title={u ? t("Edit user") : t("Add user")} action={saveUser} submit={t("Save")}>
      <Hidden values={{ id: u?.id }} /><Field name="name" label={t("Name")} defaultValue={u?.name} required /><Field name="email" type="email" label={t("Email")} defaultValue={u?.email} autoComplete="off" required />
      <SelectField name="role" label={t("Role")} defaultValue={u?.role ?? "employee"} options={ROLES.map((r) => ({ value: r, label: t(LABELS.role[r]) }))} hint={t("Employees see only their assigned vehicles. Managers run the fleet. Admins also manage users and settings.")} />
      <Field name="password" type="password" label={u ? t("New password") : t("Temporary password")} hint={self ? t("Leave empty to keep the current password") : u ? t("Leave empty to keep the current password. A new one must be changed at the next sign-in.") : t("At least 10 characters. The user must change it at the first sign-in.")} autoComplete="new-password" required={!u} />
      <CheckField name="active" label={t("Can sign in")} defaultChecked={u?.active ?? true} /><CheckField name="emailReminders" label={t("Receives reminder emails")} hint={t("Admins and managers only")} defaultChecked={u?.emailReminders} />
    </FormDialog>
  );
}
export function DeleteUser({ id, name }: { id: string; name: string }) {
  const { t } = useI18n();
  return <ConfirmDialog trigger={<Button variant="ghost" size="icon" aria-label={t("Delete {name}", { name })}><Trash2 /></Button>} title={t("Delete {name}?", { name })} text={t("The account is removed. Records and activity of this person stay. To block access for a while, turn off “Can sign in” instead.")} action={deleteUser} values={{ id }} submit={t("Delete")} />;
}

type Category = { id: string; name: string; isRepair: boolean; isTires: boolean; appliesToElectric: boolean; active: boolean; intervalKm: number | null; intervalMonths: number | null };
export function CategoryDialog({ category: c }: { category?: Category }) {
  const { t } = useI18n();
  return (
    <FormDialog trigger={c ? <Button variant="ghost" size="icon" aria-label={t("Edit {name}", { name: t(c.name) })}><Pencil /></Button> : <Button size="sm"><Plus />{t("Add category")}</Button>} title={c ? t(c.name) : t("Add category")} action={saveCategory} submit={t("Save")}>
      <Hidden values={{ id: c?.id }} /><Field name="name" label={t("Name")} defaultValue={c?.name} required />
      <div className="grid grid-cols-2 gap-4"><Field name="intervalKm" label={t("Every")} suffix="km" inputMode="numeric" defaultValue={c?.intervalKm ?? ""} /><Field name="intervalMonths" label={t("Or every")} suffix={t("mo.")} inputMode="numeric" defaultValue={c?.intervalMonths ?? ""} /></div>
      <p className="-mt-2 text-[13px] text-muted">{t("Leave both empty for no reminders. Each vehicle can have its own interval.")}</p>
      <CheckField name="active" label={t("Can be selected")} defaultChecked={c?.active ?? true} /><CheckField name="isRepair" label={t("This is a repair")} hint={t("Repairs lower the health score when there are many of them.")} defaultChecked={c?.isRepair} />
      <CheckField name="isTires" label={t("Report costs as tires")} defaultChecked={c?.isTires} /><CheckField name="appliesToElectric" label={t("Also for electric vehicles")} defaultChecked={c?.appliesToElectric ?? true} />
    </FormDialog>
  );
}
export function DeleteCategory({ id, name }: { id: string; name: string }) {
  const { t } = useI18n();
  return <ConfirmDialog trigger={<Button variant="ghost" size="icon" aria-label={t("Delete {name}", { name })}><Trash2 /></Button>} title={t("Delete {name}?", { name })} text={t("Only possible while no maintenance record uses it.")} action={deleteCategory} values={{ id }} submit={t("Delete")} />;
}
export function DepartmentDialog({ department: d }: { department?: { id: string; name: string } }) {
  const { t } = useI18n();
  return <FormDialog trigger={d ? <Button variant="ghost" size="icon" aria-label={t("Edit {name}", { name: d.name })}><Pencil /></Button> : <Button size="sm"><Plus />{t("Add department")}</Button>} title={d ? t("Edit department") : t("Add department")} action={saveDepartment} submit={t("Save")}><Hidden values={{ id: d?.id }} /><Field name="name" label={t("Name")} defaultValue={d?.name} required /></FormDialog>;
}
export function DeleteDepartment({ id, name }: { id: string; name: string }) {
  const { t } = useI18n();
  return <ConfirmDialog trigger={<Button variant="ghost" size="icon" aria-label={t("Delete {name}", { name })}><Trash2 /></Button>} title={t("Delete {name}?", { name })} text={t("Vehicles of this department stay and have no department afterwards.")} action={deleteDepartment} values={{ id }} submit={t("Delete")} />;
}
