import { beforeEach, describe, expect, it, vi } from "vitest";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import { readFileSync } from "node:fs";
import type { TrpcContext } from "./_core/context";

const state = vi.hoisted(() => ({
  getDb: vi.fn(),
  categories: [] as { id: number; name: string; sortOrder: number }[],
  videos: [] as {
    id: number;
    category: string;
    title?: string;
    accessTier?: string;
  }[],
  calls: [] as string[],
  error: null as unknown,
}));
vi.mock("./db", () => ({ getDb: state.getDb }));
import {
  assertVideoCategory,
  createVideoCategory,
  deleteVideoCategory,
  listVideoCategories,
  renameVideoCategory,
  upsertVideoWithCategory,
  videoCategoryNameSchema,
  videoCategoryRouter,
} from "./videoCategories";
const dialect = new MySqlDialect();
const tableName = (table: any) => table[Symbol.for("drizzle:Name")] as string;
const whereFilter = (table: string, condition: any) => {
  if (!condition) return (_row: any) => true;
  const compiled = dialect.sqlToQuery(condition);
  const key = compiled.sql.includes("`category`")
    ? "category"
    : compiled.sql.includes("`name`")
      ? "name"
      : "id";
  return (row: any) => row[key] === compiled.params[0];
};
function fakeDb() {
  const executor: any = {
    select(shape?: any) {
      let table = "";
      let condition: any;
      let limit: number | undefined;
      const evaluate = () => {
        state.calls.push(`select:${table}`);
        const rows = (
          table === "video_categories" ? state.categories : state.videos
        ).filter(whereFilter(table, condition));
        const sliced = limit === undefined ? rows : rows.slice(0, limit);
        if (shape?.videoCount)
          return sliced.map(row => ({
            ...row,
            videoCount: String(
              state.videos.filter(video => video.category === (row as any).name)
                .length
            ),
          }));
        return sliced.map(row => ({ ...row }));
      };
      const query: any = {
        from(value: any) {
          table = tableName(value);
          return query;
        },
        where(value: any) {
          condition = value;
          return query;
        },
        limit(value: number) {
          limit = value;
          return query;
        },
        orderBy() {
          return query;
        },
        for(mode: string) {
          state.calls.push(`lock:${table}:${mode}`);
          return query;
        },
        then(resolve: any, reject: any) {
          return Promise.resolve().then(evaluate).then(resolve, reject);
        },
      };
      return query;
    },
    insert(table: any) {
      return {
        values: async (value: any) => {
          const name = tableName(table);
          state.calls.push(`insert:${name}`);
          if (state.error) throw state.error;
          if (name === "video_categories") {
            if (
              state.categories.some(
                category =>
                  category.name.toLowerCase() === value.name.toLowerCase()
              )
            )
              throw { cause: { code: "ER_DUP_ENTRY", errno: 1062 } };
            state.categories.push({
              id:
                Math.max(0, ...state.categories.map(category => category.id)) +
                1,
              sortOrder: 0,
              ...value,
            });
          } else
            state.videos.push({
              id: Math.max(0, ...state.videos.map(video => video.id)) + 1,
              ...value,
            });
          return [{ affectedRows: 1 }];
        },
      };
    },
    update(table: any) {
      return {
        set: (value: any) => ({
          where: async (condition: any) => {
            const name = tableName(table);
            state.calls.push(`update:${name}`);
            if (state.error) throw state.error;
            const rows =
              name === "video_categories" ? state.categories : state.videos;
            const affected = rows.filter(whereFilter(name, condition));
            if (
              name === "video_categories" &&
              state.categories.some(
                category =>
                  !affected.includes(category) &&
                  category.name.toLowerCase() === value.name.toLowerCase()
              )
            )
              throw { cause: { code: "ER_DUP_ENTRY", errno: 1062 } };
            affected.forEach(row => Object.assign(row, value));
            return [{ affectedRows: affected.length }];
          },
        }),
      };
    },
    delete(table: any) {
      return {
        where: async (condition: any) => {
          const name = tableName(table);
          state.calls.push(`delete:${name}`);
          if (name === "videos") throw new Error("Must never delete videos");
          state.categories = state.categories.filter(
            row => !whereFilter(name, condition)(row)
          );
          return [{ affectedRows: 1 }];
        },
      };
    },
    execute: async (statement: any) => {
      const compiled = dialect.sqlToQuery(statement);
      state.calls.push(`execute:${compiled.sql.replace(/\s+/g, " ").trim()}`);
      for (const video of state.videos) {
        if (
          video.category.trim() &&
          video.category.trim().length <= 128 &&
          !state.categories.some(category => category.name === video.category)
        )
          state.categories.push({
            id:
              Math.max(0, ...state.categories.map(category => category.id)) + 1,
            name: video.category,
            sortOrder: 0,
          });
      }
    },
  };
  executor.transaction = async (work: any) => {
    state.calls.push("begin");
    const previous = structuredClone({
      categories: state.categories,
      videos: state.videos,
    });
    try {
      const result = await work(executor);
      state.calls.push("commit");
      return result;
    } catch (error) {
      state.categories = previous.categories;
      state.videos = previous.videos;
      state.calls.push("rollback");
      throw error;
    }
  };
  return executor;
}
function caller(role: "admin" | "user" | null) {
  return videoCategoryRouter.createCaller({
    user: role ? ({ id: 7, role } as TrpcContext["user"]) : null,
    req: { headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  });
}
const deleteInput = {
  id: 1,
  expectedName: "基礎知識",
  expectedVideoCount: 2,
  confirmed: true as const,
};
beforeEach(() => {
  vi.clearAllMocks();
  state.categories = [
    { id: 1, name: "基礎知識", sortOrder: 0 },
    { id: 2, name: "実践", sortOrder: 1 },
  ];
  state.videos = [
    { id: 10, category: "基礎知識", accessTier: "wa" },
    { id: 11, category: "基礎知識", accessTier: "wc125" },
  ];
  state.calls = [];
  state.error = null;
  state.getDb.mockResolvedValue(fakeDb());
});

describe("動画カテゴリAPIの認可・入力検証", () => {
  it.each([null, "user"] as const)(
    "管理者以外(%s)は一覧・追加・名称変更・削除を利用できない",
    async role => {
      const api = caller(role);
      await expect(api.list()).rejects.toThrow();
      await expect(api.create({ name: "新規" })).rejects.toThrow();
      await expect(
        api.rename({ id: 1, name: "変更", expectedName: "基礎知識" })
      ).rejects.toThrow();
      await expect(api.delete(deleteInput)).rejects.toThrow();
      expect(state.getDb).not.toHaveBeenCalled();
    }
  );
  it("管理者はtrim済みカテゴリを追加できる", async () => {
    await expect(caller("admin").create({ name: "  応用  " })).resolves.toEqual(
      { id: 3, name: "応用" }
    );
    expect(state.calls).toContain("commit");
  });
  it.each(["", "   ", "a".repeat(129)])(
    "空白・129文字のカテゴリ名を拒否(%s)",
    async name => {
      await expect(caller("admin").create({ name })).rejects.toMatchObject({
        code: "BAD_REQUEST",
      });
      expect(state.getDb).not.toHaveBeenCalled();
    }
  );
  it("128文字は有効", () => {
    expect(
      videoCategoryNameSchema.parse(" あ".trim().repeat(128))
    ).toHaveLength(128);
  });
  it.each([0, -1, 1.5, 2_147_483_648])("不正ID(%s)を拒否", async id => {
    await expect(
      caller("admin").rename({ id, name: "変更", expectedName: "基礎知識" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller("admin").delete({ ...deleteInput, id })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(state.getDb).not.toHaveBeenCalled();
  });
  it("確認なしの削除と負の確認件数を拒否", async () => {
    await expect(
      caller("admin").delete({ ...deleteInput, confirmed: false } as any)
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller("admin").delete({ ...deleteInput, expectedVideoCount: -1 })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it("重複名をDB unique制約も用いて拒否しrollbackする", async () => {
    await expect(createVideoCategory("基礎知識")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(state.categories).toHaveLength(2);
    expect(state.calls).toContain("rollback");
  });
  it("DB取得失敗を空一覧として隠さない", async () => {
    state.getDb.mockResolvedValue(null);
    await expect(caller("admin").list()).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
  });
});

describe("カテゴリ整合性・トランザクション", () => {
  it("listは同期由来カテゴリのみ補完し、件数をnumberで返す・重複を増やさない", async () => {
    state.videos.push({ id: 12, category: "同期カテゴリ" });
    const result = await listVideoCategories();
    expect(
      result.find(category => category.name === "基礎知識")?.videoCount
    ).toBe(2);
    expect(
      result.find(category => category.name === "同期カテゴリ")?.videoCount
    ).toBe(1);
    await listVideoCategories();
    expect(state.categories).toHaveLength(3);
    expect(
      state.calls.some(call =>
        /INSERT INTO video_categories.*SELECT DISTINCT category FROM videos.*ON DUPLICATE KEY UPDATE name = video_categories.name/.test(
          call
        )
      )
    ).toBe(true);
    expect(state.calls.indexOf("lock:video_categories:update")).toBeLessThan(
      state.calls.findIndex(call => call.startsWith("execute:"))
    );
  });
  it("renameは動画カテゴリだけを更新しWA/WC制限を保持する", async () => {
    await expect(
      renameVideoCategory({ id: 1, name: " 基礎編 ", expectedName: "基礎知識" })
    ).resolves.toMatchObject({ name: "基礎編", updatedVideos: 2 });
    expect(state.videos.map(video => video.category)).toEqual([
      "基礎編",
      "基礎編",
    ]);
    expect(state.videos.map(video => video.accessTier)).toEqual([
      "wa",
      "wc125",
    ]);
    expect(state.calls.indexOf("lock:video_categories:update")).toBeLessThan(
      state.calls.indexOf("lock:videos:update")
    );
    expect(state.calls.at(-1)).toBe("commit");
  });
  it("renameの未知ID・古いカテゴリ名・重複を拒否し動画を保持", async () => {
    await expect(
      renameVideoCategory({ id: 99, name: "新規", expectedName: "基礎知識" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      renameVideoCategory({ id: 1, name: "新規", expectedName: "古い名前" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      renameVideoCategory({ id: 1, name: "実践", expectedName: "基礎知識" })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(state.videos.every(video => video.category === "基礎知識")).toBe(
      true
    );
  });
  it("使用中は移動先必須、未知・自分自身の移動先も拒否", async () => {
    await expect(deleteVideoCategory(deleteInput)).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(
      deleteVideoCategory({ ...deleteInput, targetCategoryId: 99 })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      deleteVideoCategory({ ...deleteInput, targetCategoryId: 1 })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(state.videos).toHaveLength(2);
    expect(state.categories).toHaveLength(2);
  });
  it("使用中カテゴリ削除は動画を移動した後にカテゴリだけを削除する", async () => {
    await expect(
      caller("admin").delete({ ...deleteInput, targetCategoryId: 2 })
    ).resolves.toEqual({
      success: true,
      movedVideos: 2,
      targetCategoryName: "実践",
    });
    expect(state.categories.map(category => category.id)).toEqual([2]);
    expect(state.videos).toHaveLength(2);
    expect(
      state.videos.map(video => [video.category, video.accessTier])
    ).toEqual([
      ["実践", "wa"],
      ["実践", "wc125"],
    ]);
    expect(state.calls.indexOf("update:videos")).toBeLessThan(
      state.calls.indexOf("delete:video_categories")
    );
    expect(state.calls).not.toContain("delete:videos");
  });
  it("未使用カテゴリは移動先なしで確認後に削除", async () => {
    await expect(
      deleteVideoCategory({
        ...deleteInput,
        id: 2,
        expectedName: "実践",
        expectedVideoCount: 0,
      })
    ).resolves.toMatchObject({ movedVideos: 0, targetCategoryName: null });
    expect(state.videos).toHaveLength(2);
  });
  it("確認後に動画が増えた場合は削除せず新しい注意確認を要求", async () => {
    await expect(
      deleteVideoCategory({
        ...deleteInput,
        expectedVideoCount: 0,
        targetCategoryId: 2,
      })
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(state.categories).toHaveLength(2);
    expect(state.calls).not.toContain("update:videos");
  });
  it("削除の未知ID・古いカテゴリ名を拒否", async () => {
    await expect(
      deleteVideoCategory({ ...deleteInput, id: 99 })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      deleteVideoCategory({
        ...deleteInput,
        expectedName: "古い名前",
        targetCategoryId: 2,
      })
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("動画保存はカテゴリをlockし同じtransactionで書き込む", async () => {
    await upsertVideoWithCategory({ id: 10, category: "実践", title: "更新" });
    expect(state.videos.find(video => video.id === 10)).toMatchObject({
      category: "実践",
      title: "更新",
      accessTier: "wa",
    });
    expect(state.calls).toEqual([
      "begin",
      "lock:video_categories:update",
      "select:video_categories",
      "lock:videos:update",
      "select:videos",
      "update:videos",
      "commit",
    ]);
  });
  it("別クライアントが削除済みカテゴリを送信しても再作成・保存しない", async () => {
    await deleteVideoCategory({ ...deleteInput, targetCategoryId: 2 });
    state.calls = [];
    await expect(
      upsertVideoWithCategory({ category: "基礎知識", title: "古いフォーム" })
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(state.calls).not.toContain("insert:videos");
    expect(state.categories).toHaveLength(1);
    await expect(assertVideoCategory("未知")).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(assertVideoCategory("   ")).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
  it("新規動画もカテゴリlock付きで作成、未知動画IDは拒否", async () => {
    await upsertVideoWithCategory({
      category: "実践",
      title: "新規",
      videoUrl: "https://example.invalid",
    });
    expect(state.videos).toHaveLength(3);
    await expect(
      upsertVideoWithCategory({ id: 99, category: "実践" })
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("deadlockはSQLを露出せずCONFLICTを返す", async () => {
    state.error = {
      cause: { code: "ER_LOCK_DEADLOCK", errno: 1213, sql: "secret sql" },
    };
    await expect(createVideoCategory("新規")).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(state.categories).toHaveLength(2);
    expect(state.calls.at(-1)).toBe("rollback");
  });
});

describe("動画カテゴリUIの回帰チェック", () => {
  it("動画カテゴリ自由記述を廃止し、空SelectItemを作らない", () => {
    const page = readFileSync(
      new URL("../client/src/pages/admin/AdminVideos.tsx", import.meta.url),
      "utf8"
    );
    const manager = readFileSync(
      new URL(
        "../client/src/components/VideoCategoryManager.tsx",
        import.meta.url
      ),
      "utf8"
    );
    expect(page).toContain("<VideoCategoryManager");
    expect(page).toContain(
      "<SelectItem key={category.id} value={category.name}>"
    );
    expect(page).not.toMatch(/onChange=.*category: e.target.value/);
    expect(page + manager).not.toMatch(/<SelectItem[^>]*value=["']{2}/);
    expect(page).toContain("カテゴリ一覧を読み込めませんでした");
    expect(manager).toContain("はい、動画を移動して削除");
    expect(manager).toContain("utils.videoCategory.list.invalidate()");
  });
});
