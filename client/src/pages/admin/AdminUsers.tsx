import AdminLayout from "@/components/AdminLayout";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CalendarDays, Search, Shield, User } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { membershipLabels } from "@shared/videoAccess";

type AccessForm = {
  membershipType: "" | "WA" | "WC";
  wc125Access: boolean;
  mamaAccess: boolean;
  wc125Code: string;
  mamaCode: string;
  teamId: string;
};
const emptyAccessForm: AccessForm = {
  membershipType: "",
  wc125Access: false,
  mamaAccess: false,
  wc125Code: "",
  mamaCode: "",
  teamId: "none",
};
const formatBirthday = (birthday: Date | string | null) => {
  if (!birthday) return "未登録";
  const date = new Date(birthday);
  if (Number.isNaN(date.getTime())) return "未登録";
  return date.toLocaleDateString("ja-JP", {
    timeZone: "UTC",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
};

export default function AdminUsers() {
  const { data: users, refetch: refetchUsers } = trpc.admin.users.useQuery();
  const { data: teams } = trpc.team.list.useQuery();
  const utils = trpc.useUtils();
  const [search, setSearch] = useState("");
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [accessForm, setAccessForm] = useState<AccessForm>(emptyAccessForm);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [roleConfirmTarget, setRoleConfirmTarget] = useState<{
    userId: number;
    name: string;
    currentRole: "user" | "admin";
    nextRole: "user" | "admin";
  } | null>(null);
  const selectedUser = useMemo(
    () => (users ?? []).find(user => user.id === editingUserId) ?? null,
    [users, editingUserId]
  );
  const teamNames = new Map((teams ?? []).map(team => [team.id, team.name]));
  const setRoleMutation = trpc.admin.setRole.useMutation({
    onSuccess: () => {
      toast.success("会員・管理者の設定を変更しました");
      refetchUsers();
      setRoleConfirmTarget(null);
    },
    onError: error => toast.error(error.message),
  });
  const updateAccessMutation = trpc.admin.updateMemberPermissions.useMutation({
    onSuccess: () => {
      toast.success("会員種別・閲覧許可・チームを変更しました");
      refetchUsers();
      utils.video.list.invalidate();
      utils.video.favorites.invalidate();
      utils.auth.me.invalidate();
      setConfirmOpen(false);
      setEditingUserId(null);
      setAccessForm(emptyAccessForm);
    },
    onError: error => {
      toast.error(error.message);
      setConfirmOpen(false);
    },
  });
  const filtered = (users ?? []).filter(
    user =>
      (user.name ?? "").includes(search) || (user.email ?? "").includes(search)
  );
  const openAccessEditor = (user: NonNullable<typeof users>[number]) => {
    setEditingUserId(user.id);
    setAccessForm({
      membershipType:
        user.membershipType === "unassigned" ? "" : user.membershipType,
      wc125Access: user.wc125Access,
      mamaAccess: user.mamaAccess,
      wc125Code: "",
      mamaCode: "",
      teamId: user.teamId ? String(user.teamId) : "none",
    });
  };
  const requestRoleChange = (user: NonNullable<typeof users>[number]) =>
    setRoleConfirmTarget({
      userId: user.id,
      name: user.name ?? "未設定の会員",
      currentRole: user.role,
      nextRole: user.role === "admin" ? "user" : "admin",
    });
  const requestAccessUpdate = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedUser) return;
    if (!accessForm.membershipType) {
      toast.error("WA専用またはWC専用を選択してください");
      return;
    }
    const new125 =
      accessForm.wc125Access &&
      !(selectedUser.membershipType === "WC" && selectedUser.wc125Access);
    const newMama =
      accessForm.mamaAccess &&
      !(selectedUser.membershipType === "WC" && selectedUser.mamaAccess);
    if (new125 && !accessForm.wc125Code.trim()) {
      toast.error("125PV以上の許可コードを入力してください");
      return;
    }
    if (newMama && !accessForm.mamaCode.trim()) {
      toast.error("ママ育講座の許可コードを入力してください");
      return;
    }
    const nextTeam =
      accessForm.teamId === "none" ? null : Number(accessForm.teamId);
    if (
      selectedUser.membershipType === accessForm.membershipType &&
      selectedUser.wc125Access === accessForm.wc125Access &&
      selectedUser.mamaAccess === accessForm.mamaAccess &&
      selectedUser.teamId === nextTeam
    ) {
      toast.message("会員種別・チームに変更はありません");
      return;
    }
    setConfirmOpen(true);
  };
  const applyAccessUpdate = () => {
    if (!selectedUser || !accessForm.membershipType) return;
    updateAccessMutation.mutate({
      userId: selectedUser.id,
      ...accessForm,
      membershipType: accessForm.membershipType,
      wc125Code: accessForm.wc125Code || undefined,
      mamaCode: accessForm.mamaCode || undefined,
      teamId: accessForm.teamId === "none" ? null : Number(accessForm.teamId),
    });
  };
  const AccessBadges = ({
    user,
  }: {
    user: NonNullable<typeof users>[number];
  }) => (
    <div className="mt-1.5 flex flex-wrap gap-1">
      <Badge
        variant={user.membershipType === "WA" ? "default" : "secondary"}
        className="text-[10px]"
      >
        {membershipLabels[user.membershipType]}
      </Badge>
      {user.membershipType === "WC" && user.wc125Access && (
        <Badge variant="outline" className="text-[10px]">
          125PV以上 許可済み
        </Badge>
      )}
      {user.membershipType === "WC" && user.mamaAccess && (
        <Badge variant="outline" className="text-[10px]">
          ママ育 許可済み
        </Badge>
      )}
      {user.teamId && (
        <Badge variant="outline" className="text-[10px]">
          {teamNames.get(user.teamId) ?? "チーム未設定"}
        </Badge>
      )}
    </div>
  );
  const RoleButton = ({
    user,
  }: {
    user: NonNullable<typeof users>[number];
  }) => (
    <Button
      size="sm"
      variant="outline"
      className="h-9 rounded-xl text-xs"
      onClick={() => requestRoleChange(user)}
      disabled={setRoleMutation.isPending}
    >
      {user.role === "admin" ? <User size={12} /> : <Shield size={12} />}
      {user.role === "admin" ? "会員に変更" : "管理者に変更"}
    </Button>
  );

  return (
    <AdminLayout>
      <div className="max-w-5xl space-y-5">
        <div>
          <h1 className="text-xl font-serif font-semibold">会員管理</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            管理者のみがWA・WCの種別とWC限定動画の閲覧許可を設定できます。登録直後は共通動画のみです。
          </p>
        </div>
        <div className="relative">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="名前・メールで検索"
            className="h-10 rounded-xl pl-9"
          />
        </div>
        <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="px-4 py-3 text-left">会員</th>
                  <th className="px-4 py-3 text-left">メール</th>
                  <th className="px-4 py-3 text-left">誕生日</th>
                  <th className="px-4 py-3 text-left">閲覧・チーム</th>
                  <th className="px-4 py-3 text-left">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map(user => (
                  <tr key={user.id} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <p className="text-xs font-medium">
                        {user.name ?? "未設定"}
                      </p>
                      <Badge variant="secondary" className="mt-1 text-[10px]">
                        {user.role === "admin" ? "管理者" : "会員"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {user.email}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                      {formatBirthday(user.birthday)}
                    </td>
                    <td className="px-4 py-3">
                      <AccessBadges user={user} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-9 rounded-xl text-xs"
                          onClick={() => openAccessEditor(user)}
                        >
                          権限・チーム
                        </Button>
                        <RoleButton user={user} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="space-y-3 md:hidden">
          {filtered.map(user => (
            <article
              key={user.id}
              className="rounded-2xl border border-border bg-card p-4 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  {(user.name ?? "?")[0]}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-semibold">
                    {user.name ?? "未設定"}{" "}
                    <Badge variant="secondary" className="text-[10px]">
                      {user.role === "admin" ? "管理者" : "会員"}
                    </Badge>
                  </h2>
                  <p className="mt-1 break-all text-xs text-muted-foreground">
                    {user.email}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                    <CalendarDays size={12} />
                    <span>誕生日：{formatBirthday(user.birthday)}</span>
                  </p>
                  <AccessBadges user={user} />
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 border-t pt-3">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-9 rounded-xl text-xs"
                  onClick={() => openAccessEditor(user)}
                >
                  権限・チーム
                </Button>
                <RoleButton user={user} />
              </div>
            </article>
          ))}
        </div>
        {filtered.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            会員が見つかりません
          </p>
        )}
      </div>
      <Dialog
        open={editingUserId !== null}
        onOpenChange={open => {
          if (!open && !updateAccessMutation.isPending) {
            setEditingUserId(null);
            setAccessForm(emptyAccessForm);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle>会員種別・チームを変更</DialogTitle>
          </DialogHeader>
          {selectedUser && (
            <form onSubmit={requestAccessUpdate} className="mt-2 space-y-5">
              <div className="rounded-xl bg-cream-100 p-3 text-sm text-brown-700">
                <p className="font-medium">{selectedUser.name}</p>
                <p className="mt-1 text-xs">{selectedUser.email}</p>
                <p className="mt-1 text-xs">
                  誕生日：{formatBirthday(selectedUser.birthday)}
                </p>
              </div>
              <div className="space-y-2">
                <Label>会員種別</Label>
                <Select
                  value={accessForm.membershipType}
                  onValueChange={value =>
                    setAccessForm(current => ({
                      ...current,
                      membershipType: value as AccessForm["membershipType"],
                      wc125Access: value === "WC" ? current.wc125Access : false,
                      mamaAccess: value === "WC" ? current.mamaAccess : false,
                      wc125Code: "",
                      mamaCode: "",
                    }))
                  }
                >
                  <SelectTrigger className="h-11 rounded-xl">
                    <SelectValue placeholder="WA専用またはWC専用を選択" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="WA">WA専用</SelectItem>
                    <SelectItem value="WC">WC専用</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  WA専用またはWC専用を選択してください。WCの限定動画は、下で個別に閲覧を許可できます。
                </p>
              </div>
              {accessForm.membershipType === "WC" && (
                <div className="space-y-4 rounded-xl border border-cream-300 p-4">
                  <p className="text-sm font-semibold">WC限定動画の閲覧許可</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    条件達成を管理者が確認してから、指定されたコードを入力してください。125PVの自動判定は行いません。
                  </p>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="wc125-access">125PV以上</Label>
                      <Switch
                        id="wc125-access"
                        checked={accessForm.wc125Access}
                        onCheckedChange={checked =>
                          setAccessForm(current => ({
                            ...current,
                            wc125Access: checked,
                            wc125Code: "",
                          }))
                        }
                      />
                    </div>
                    {accessForm.wc125Access &&
                      !(
                        selectedUser.membershipType === "WC" &&
                        selectedUser.wc125Access
                      ) && (
                        <Input
                          aria-label="125PV以上の許可コード"
                          type="password"
                          inputMode="numeric"
                          autoComplete="off"
                          value={accessForm.wc125Code}
                          onChange={event =>
                            setAccessForm(current => ({
                              ...current,
                              wc125Code: event.target.value,
                            }))
                          }
                          placeholder="許可コード"
                          className="mt-2 h-11 rounded-xl"
                        />
                      )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="mama-access">ママ育講座</Label>
                      <Switch
                        id="mama-access"
                        checked={accessForm.mamaAccess}
                        onCheckedChange={checked =>
                          setAccessForm(current => ({
                            ...current,
                            mamaAccess: checked,
                            mamaCode: "",
                          }))
                        }
                      />
                    </div>
                    {accessForm.mamaAccess &&
                      !(
                        selectedUser.membershipType === "WC" &&
                        selectedUser.mamaAccess
                      ) && (
                        <Input
                          aria-label="ママ育講座の許可コード"
                          type="password"
                          inputMode="numeric"
                          autoComplete="off"
                          value={accessForm.mamaCode}
                          onChange={event =>
                            setAccessForm(current => ({
                              ...current,
                              mamaCode: event.target.value,
                            }))
                          }
                          placeholder="許可コード"
                          className="mt-2 h-11 rounded-xl"
                        />
                      )}
                  </div>
                </div>
              )}
              {selectedUser.membershipType === "WC" &&
                accessForm.membershipType !== "WC" && (
                  <p className="rounded-xl bg-butter-100 p-3 text-xs text-brown-700">
                    WC以外に変更すると125PV・ママ育講座の許可は取り消されます。WCに戻す場合は再度コードで許可してください。
                  </p>
                )}
              <div className="space-y-2">
                <Label>所属チーム</Label>
                <Select
                  value={accessForm.teamId}
                  onValueChange={value =>
                    setAccessForm(current => ({ ...current, teamId: value }))
                  }
                >
                  <SelectTrigger className="h-11 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">所属なし</SelectItem>
                    {(teams ?? [])
                      .filter(
                        team =>
                          team.isActive || String(team.id) === accessForm.teamId
                      )
                      .map(team => (
                        <SelectItem key={team.id} value={String(team.id)}>
                          {team.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex gap-3">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 flex-1 rounded-xl"
                  onClick={() => setEditingUserId(null)}
                >
                  キャンセル
                </Button>
                <Button
                  type="submit"
                  className="h-11 flex-1 rounded-xl"
                  disabled={updateAccessMutation.isPending}
                >
                  変更内容を確認
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              会員種別・チームを変更しますか？
            </AlertDialogTitle>
            <AlertDialogDescription>
              変更後は学習動画・お気に入り・チーム情報の閲覧権限が切り替わります。「はい、変更する」を押した場合のみ保存します。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="rounded-xl bg-cream-100 p-3 text-sm">
            <p>対象：{selectedUser?.name}</p>
            <p className="mt-1">
              {selectedUser
                ? membershipLabels[selectedUser.membershipType]
                : ""}{" "}
              →{" "}
              {accessForm.membershipType
                ? membershipLabels[accessForm.membershipType]
                : "種別未選択"}
            </p>
            <p className="mt-1">
              125PV以上：{accessForm.wc125Access ? "許可" : "許可なし"} ／
              ママ育：{accessForm.mamaAccess ? "許可" : "許可なし"}
            </p>
            <p className="mt-1">
              所属チーム：
              {accessForm.teamId === "none"
                ? "所属なし"
                : teamNames.get(Number(accessForm.teamId))}
            </p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={updateAccessMutation.isPending}>
              戻る
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={event => {
                event.preventDefault();
                applyAccessUpdate();
              }}
              disabled={updateAccessMutation.isPending}
            >
              {updateAccessMutation.isPending ? "変更中…" : "はい、変更する"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={roleConfirmTarget !== null}
        onOpenChange={open => !open && setRoleConfirmTarget(null)}
      >
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {roleConfirmTarget?.nextRole === "admin"
                ? "会員を管理者に変更しますか？"
                : "管理者を会員に変更しますか？"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {roleConfirmTarget?.nextRole === "admin"
                ? "すべての管理画面と会員の権限を操作できるようになります。"
                : "管理画面へのアクセス権限が失われます。"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <p className="rounded-xl bg-cream-100 p-3 text-sm">
            {roleConfirmTarget?.name}：
            {roleConfirmTarget?.currentRole === "admin" ? "管理者" : "会員"} →{" "}
            {roleConfirmTarget?.nextRole === "admin" ? "管理者" : "会員"}
          </p>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={setRoleMutation.isPending}>
              戻る
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={setRoleMutation.isPending}
              onClick={event => {
                event.preventDefault();
                if (roleConfirmTarget)
                  setRoleMutation.mutate({
                    userId: roleConfirmTarget.userId,
                    role: roleConfirmTarget.nextRole,
                  });
              }}
            >
              {setRoleMutation.isPending ? "変更中…" : "はい、変更する"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AdminLayout>
  );
}
