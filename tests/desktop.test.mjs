import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { preview } from "vite";

const key = "cozydesk_store_v1";
let server, browser;

before(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

async function openDesktop(t, raw, hidden = false, setup) {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    timezoneId: "Asia/Shanghai",
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.route("https://**/*", (route) => route.abort());
  await page.route("**/clip.mp4", (route) => route.fulfill({
    path: fileURLToPath(new URL("../data/少女窗边日落.mp4", import.meta.url)),
    contentType: "video/mp4",
  }));
  await page.addInitScript(({ key, raw, hidden }) => {
    localStorage.setItem(key, raw);
    if (hidden) Object.defineProperty(document, "hidden", { configurable: true, value: true });
  }, { key, raw, hidden });
  if (setup) await setup(page);
  await page.goto(server.resolvedUrls.local[0]);
  return page;
}

async function startupScripts(page) {
  const scripts = await page.evaluate(() => performance.getEntriesByType("resource")
    .filter((r) => r.name.endsWith(".js"))
    .map((r) => [new URL(r.name).pathname, r.decodedBodySize]));
  console.log("Startup JS bytes", scripts.reduce((sum, [, bytes]) => sum + bytes, 0));
  return scripts.map(([name]) => name);
}

test("hidden calendar skips lunar code until restored", async (t) => {
  const calendar = { x: 720, y: 120, w: 480, h: 400, visible: false };
  const page = await openDesktop(t, JSON.stringify({ layouts: { calendar } }));
  await page.getByPlaceholder(/输入今日待办/).waitFor();
  assert.equal(await page.getByLabel("上一月").count(), 0);
  assert.ok(!(await startupScripts(page)).some((url) => url.includes("vendor-lunar")));
  await page.getByRole("button", { name: "解锁排版" }).click();
  await page.getByRole("button", { name: "显示月历" }).click();
  await page.getByRole("button", { name: "锁定并保存" }).click();
  await page.getByLabel("下一月").click();
  await page.getByLabel("上一月").click();
});

test("default calendar and debounced todo save", async (t) => {
  const page = await openDesktop(t, "{}");
  await page.getByLabel("上一月").waitFor();
  assert.ok((await startupScripts(page)).some((url) => url.includes("vendor-lunar")));
  const input = page.getByPlaceholder(/输入今日待办/);
  await input.fill("回归测试");
  await input.press("Enter");
  await page.waitForFunction((key) =>
    JSON.parse(localStorage.getItem(key)).todos?.some((item) => item.text === "回归测试"), key);
});

test("large todo list bounds row count and keeps the last item editable", async (t) => {
  const todos = Array.from({ length: 2000 }, (_, i) => ({
    id: String(i), text: "任务 " + i, category: "today", done: false, createdAt: i,
  }));
  const page = await openDesktop(t, JSON.stringify({ todos }));
  const list = page.locator(".cozy-stationery-lines").filter({ has: page.locator("li") });
  await page.getByTitle("任务 1999", { exact: true }).waitFor();
  const rows = await list.locator("li").count();
  console.log("Mounted todo rows", rows);
  assert.ok(rows < 50);
  await list.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await page.getByTitle("任务 0", { exact: true }).click();
  await page.getByText("共 2000 条 · 已完成 1 条").waitFor();
  await page.getByRole("button", { name: "删除 任务 0", exact: true }).click();
  await page.getByText("共 1999 条 · 已完成 0 条").waitFor();
  await page.getByRole("button", { name: /^长期/ }).click();
  await page.getByText(/暂无长期清单事项/).waitFor();
  await page.getByRole("button", { name: /^今日 \(/ }).click();
  await page.getByTitle("任务 1999", { exact: true }).waitFor();
});

test("particles resume after hidden startup and release backing on hide", async (t) => {
  const page = await openDesktop(t, "{}", true);
  await page.getByLabel("上一月").waitFor();
  const setHidden = (hidden) => page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
  await page.waitForFunction(() => document.querySelector("canvas")?.width === 0);
  await setHidden(false);
  await page.waitForFunction(() => document.querySelector("canvas")?.width === innerWidth);
  await setHidden(true);
  await page.waitForFunction(() => document.querySelector("canvas")?.width === 0);
});

test("failed load preserves original storage and can retry", async (t) => {
  const page = await openDesktop(t, "{broken");
  await page.getByText(/读取本地数据失败/).waitFor();
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), "{broken");
  await page.evaluate((key) => localStorage.setItem(key, "{}"), key);
  await page.getByRole("button", { name: "重新读取" }).click();
  await page.getByLabel("上一月").waitFor();
});

test("switching away from video reuses and then releases the outgoing element", async (t) => {
  const wallpaper = { mode: "custom", customKind: "video", customPath: "/clip.mp4" };
  const page = await openDesktop(t, JSON.stringify({ wallpaper }));
  const video = await page.waitForSelector("video[src]");
  await page.waitForFunction((el) => !el.paused && el.currentTime > 0, video);
  await page.getByRole("button", { name: "壁纸与设置" }).click();
  await page.getByRole("button", { name: "预设主题", exact: true }).click();
  assert.ok(await video.evaluate((el) => el.isConnected && el.paused));
  await page.waitForSelector("video", { state: "detached" });
  await page.waitForFunction((el) => !el.hasAttribute("src"), video);
});

test("local midnight updates calendar, countdown and quote across New Year", async (t) => {
  const data = {
    layouts: { countdown: { x: 96, y: 180, w: 280, h: 340, visible: true } },
    countdowns: [{ id: "ny", title: "新年", targetDate: "2027-01-01", color: "pink" }],
  };
  const page = await openDesktop(t, JSON.stringify(data), false, async (page) => {
    await page.clock.install({ time: new Date("2026-12-31T23:59:10+08:00") });
  });
  const current = page.locator('[aria-current="date"]');
  await current.waitFor();
  assert.match(await current.getAttribute("title"), /^2026-12-31/);
  const quote = page.getByLabel("每日治愈语录贴片");
  const before = await quote.textContent();
  await page.getByText("还有", { exact: true }).waitFor();
  await page.clock.fastForward(60_000);
  await page.getByText("就是今天！").waitFor();
  assert.match(await current.getAttribute("title"), /^2027-01-01/);
  assert.notEqual(await quote.textContent(), before);
  await page.getByLabel("上一月").click();
  await page.clock.setSystemTime(new Date("2027-02-03T11:00:00+08:00"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.getByText("已过", { exact: true }).waitFor();
  await page.getByText("12月", { exact: true }).waitFor();
  await page.getByText("回到今天").click();
  assert.match(await current.getAttribute("title"), /^2027-02-03/);
});

// Exercise the production WebView state machine with controllable IPC timing.
// Disk writes, validation, recovery and process locking are covered in Rust.
async function setupIpc(page, initialTodos = []) {
  await page.addInitScript((initialTodos) => {
    const callbacks = new Map();
    const listeners = new Map();
    const fixture = (content) => ({
      version: 1, todos: [], plans: [], calendarCheckIns: {}, activeMemoId: "m",
      memos: [{ id: "m", title: "便签", content, theme: "cream", updatedAt: 1 }],
    });
    const ipc = window.testIpc = {
      saved: fixture("原文"), calls: [], fail: false, hold: false,
      importData: null, notifications: [],
      quit: () => callbacks.get(listeners.get("prepare-quit"))({ payload: null }),
      shortcut: (action) => callbacks.get(listeners.get("shortcut-action"))({ payload: action }),
    };
    ipc.saved.todos = initialTodos;
    window.__TAURI_INTERNALS__ = {
      convertFileSrc: (path) => path,
      transformCallback(fn) {
        const id = callbacks.size + 1;
        callbacks.set(id, fn);
        return id;
      },
      async invoke(cmd, args) {
        switch (cmd) {
          case "plugin:event|listen":
            listeners.set(args.event, args.handler);
            return args.handler;
          case "get_desktop_state":
            return {
              layoutLocked: true,
              clickThrough: false,
              particlesEnabled: false,
              wallpaperBehindIcons: true,
              widgetsHidden: false,
            };
          case "set_widgets_hidden":
            return {
              layoutLocked: true,
              clickThrough: false,
              particlesEnabled: false,
              wallpaperBehindIcons: true,
              widgetsHidden: Boolean(args?.hidden),
            };
          case "list_history_backups":
          case "create_history_backup":
            return [];
          case "apply_global_shortcuts":
            return { registered: [], conflicts: [] };
          case "get_fullscreen_state":
          case "get_autostart_enabled": return false;
          case "list_builtin_wallpapers": return ipc.library ?? [];
          case "send_gentle_notification": ipc.notifications.push(args.body); return;
          case "load_store": return structuredClone(ipc.saved);
          case "save_store":
            ipc.calls.push("writing");
            if (ipc.hold) await new Promise((resolve) => { ipc.release = resolve; });
            if (ipc.fail) throw new Error("磁盘空间不足");
            ipc.saved = structuredClone(args.data);
            ipc.calls.push(ipc.saved.memos[0].content);
            return;
          case "finish_quit": ipc.calls.push(args.saved ? "quit" : "discard"); return;
          case "import_store_backup":
            return args.undo ? ipc.undo : (ipc.importData ?? fixture("恢复的便签"));
          case "restore_store_backup":
            ipc.undo = ipc.saved;
            ipc.saved = args.data;
            ipc.calls.push("restored");
            return;
          default: return null;
        }
      },
    };
  }, initialTodos);
}

test("quit waits for the active save and drains edits made during it", async (t) => {
  const page = await openDesktop(t, "{}", false, setupIpc);
  const memo = page.getByLabel("便签正文");
  await page.evaluate(() => { window.testIpc.hold = true; });
  await memo.fill("第一版");
  await page.waitForFunction(() => !!window.testIpc.release);
  await memo.fill("最终版");
  await page.evaluate(() => {
    window.testIpc.quit();
    window.testIpc.quit();
  });
  assert.deepEqual(await page.evaluate(() => window.testIpc.calls), ["writing"]);
  await page.evaluate(() => { window.testIpc.hold = false; window.testIpc.release(); });
  await page.waitForFunction(() => window.testIpc.calls.includes("quit"));
  assert.deepEqual(await page.evaluate(() => window.testIpc.calls),
    ["writing", "第一版", "writing", "最终版", "quit"]);
});

test("failed quit retains edits, retry saves before acknowledging", async (t) => {
  const page = await openDesktop(t, "{}", false, setupIpc);
  await page.getByLabel("便签正文").fill("不能丢失的内容");
  await page.evaluate(() => { window.testIpc.fail = true; window.testIpc.quit(); });
  await page.getByRole("alertdialog").waitFor();
  assert.equal(await page.evaluate(() => window.testIpc.saved.memos[0].content), "原文");
  assert.ok(!(await page.evaluate(() => window.testIpc.calls)).includes("quit"));
  await page.evaluate(() => { window.testIpc.fail = false; });
  await page.getByRole("button", { name: "重试并退出" }).click();
  await page.waitForFunction(() => window.testIpc.calls.includes("quit"));
  assert.equal(await page.evaluate(() => window.testIpc.saved.memos[0].content), "不能丢失的内容");
});

test("backup preview cancels without writing, then restores and undoes", async (t) => {
  const page = await openDesktop(t, "{}", false, setupIpc);
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  await click("壁纸与设置");
  await click("数据安全");
  await click("导入 JSON 恢复");
  await page.getByRole("dialog", { name: "确认恢复手账" }).waitFor();
  await click("取消");
  assert.deepEqual(await page.evaluate(() => window.testIpc.calls), []);
  await click("导入 JSON 恢复");
  await click("确认替换");
  await page.waitForFunction(() => window.testIpc.saved.memos[0].content === "恢复的便签");
  await click("恢复导入前的数据");
  await click("确认替换");
  await page.waitForFunction(() => window.testIpc.saved.memos[0].content === "原文");
  await click("关闭设置");
  assert.equal(await page.getByLabel("便签正文").inputValue(), "原文");
});

test("cancelled quit keeps the draft and discard does not write again", async (t) => {
  const page = await openDesktop(t, "{}", false, setupIpc);
  const memo = page.getByLabel("便签正文");
  await memo.fill("暂不保存");
  await page.evaluate(() => { window.testIpc.fail = true; window.testIpc.quit(); });
  await page.getByRole("button", { name: "继续编辑" }).click();
  assert.equal(await memo.inputValue(), "暂不保存");
  await page.evaluate(() => window.testIpc.quit());
  await page.getByRole("button", { name: "放弃更改并退出" }).click();
  const result = await page.evaluate(() => {
    window.dispatchEvent(new Event("beforeunload"));
    return window.testIpc.calls;
  });
  assert.equal(result.at(-1), "discard");
  assert.equal(await page.evaluate(() => window.testIpc.saved.memos[0].content), "原文");
});

test("an unsuccessful restore leaves the active journal untouched", async (t) => {
  const page = await openDesktop(t, "{}", false, setupIpc);
  await page.evaluate(() => {
    const ipc = window.__TAURI_INTERNALS__;
    const invoke = ipc.invoke;
    ipc.invoke = async (cmd, args) => {
      if (cmd === "restore_store_backup") throw new Error("恢复点无法写入");
      return invoke(cmd, args);
    };
  });
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  await click("壁纸与设置");
  await click("数据安全");
  await click("导入 JSON 恢复");
  await click("确认替换");
  await page.getByText(/恢复点无法写入/).waitFor();
  await click("关闭设置");
  assert.equal(await page.getByLabel("便签正文").inputValue(), "原文");
  assert.deepEqual(await page.evaluate(() => window.testIpc.calls), []);
});

test("undo and redo restore deleted todo via Ctrl+Z and Ctrl+Shift+Z", async (t) => {
  const todos = [{ id: "u1", text: "可撤销任务", category: "today", done: false, createdAt: 1 }];
  const page = await openDesktop(t, JSON.stringify({ todos }));
  await page.getByTitle("可撤销任务", { exact: true }).waitFor();
  await page.getByRole("button", { name: "删除 可撤销任务", exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('[title="可撤销任务"]'));
  // Click outside native inputs so global Undo/Redo shortcut fires.
  await page.getByRole("heading", { name: /CozyDesk/ }).click();
  await page.keyboard.press("Control+z");
  await page.getByTitle("可撤销任务", { exact: true }).waitFor();
  await page.keyboard.press("Control+Shift+z");
  await page.waitForFunction(() => !document.querySelector('[title="可撤销任务"]'));
  await page.getByRole("button", { name: "撤销", exact: true }).click();
  await page.getByTitle("可撤销任务", { exact: true }).waitFor();
});

test("soft-deleted todo moves to trash, restores cleanly, and expired trash prunes on load", async (t) => {
  const now = Date.now();
  const expiredAt = now - 31 * 86_400_000;
  const initial = {
    todos: [{ id: "t1", text: "误删测试项", category: "today", done: false, createdAt: now }],
    trash: [
      {
        id: "old-1",
        kind: "todo",
        title: "已过期回收项",
        deletedAt: expiredAt,
        payload: { id: "t-old", text: "已过期回收项", category: "today", done: false, createdAt: expiredAt },
      },
    ],
  };
  const page = await openDesktop(t, JSON.stringify(initial));
  await page.getByTitle("误删测试项", { exact: true }).waitFor();
  await page.getByRole("button", { name: "删除 误删测试项", exact: true }).click();
  await page.getByRole("button", { name: "壁纸与设置", exact: true }).click();
  await page.getByRole("button", { name: "数据安全", exact: true }).click();
  await page.getByText("误删测试项", { exact: true }).waitFor();
  assert.equal(await page.getByText("已过期回收项", { exact: true }).count(), 0);
  await page.getByRole("button", { name: "恢复", exact: true }).click();
  await page.getByRole("button", { name: "关闭设置", exact: true }).click();
  await page.getByTitle("误删测试项", { exact: true }).waitFor();
});

test("quick capture modal creates todo and memo", async (t) => {
  const page = await openDesktop(t, "{}");
  await page.getByRole("button", { name: "速记", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "快速记录" });
  await dialog.waitFor();
  const todoInput = dialog.getByPlaceholder("输入想做的事情，回车立即记录...");
  await todoInput.fill("速记买牛奶");
  await todoInput.press("Enter");
  await page.getByTitle("速记买牛奶", { exact: true }).waitFor();

  await page.getByRole("button", { name: "速记", exact: true }).click();
  await dialog.getByRole("button", { name: "便签", exact: true }).click();
  await dialog.getByPlaceholder("便签标题（可选）").fill("灵感卡片");
  await dialog.getByRole("button", { name: "新建便签", exact: true }).click();
  await page.waitForFunction((key) =>
    JSON.parse(localStorage.getItem(key)).memos?.some((m) => m.title === "灵感卡片"), key);
});

test("privacy mode hides all widgets and restores via floating pill", async (t) => {
  const page = await openDesktop(t, "{}", false, setupIpc);
  await page.getByLabel("上一月").waitFor();
  await page.getByTitle(/隐私模式/).click();
  await page.getByRole("button", { name: "显示手账组件", exact: true }).waitFor();
  assert.equal(await page.getByLabel("上一月").count(), 0);
  await page.getByRole("button", { name: "显示手账组件", exact: true }).click();
  await page.getByLabel("上一月").waitFor();
});

test("shortcut settings render all six bindings and reset cleanly", async (t) => {
  const page = await openDesktop(t, "{}", false, setupIpc);
  await page.getByRole("button", { name: "壁纸与设置", exact: true }).click();
  await page.getByRole("button", { name: "组件与系统", exact: true }).click();
  for (const label of [
    "快速记录弹窗",
    "快捷新建便签",
    "快捷添加待办",
    "开始/暂停番茄钟",
    "隐私隐藏/显示全部组件",
    "切换鼠标穿透",
  ]) {
    await page.getByText(label, { exact: true }).waitFor();
  }
  await page.getByRole("button", { name: "恢复默认", exact: true }).click();
});

test("hidden pomodoro starts immediately on first toggleFocus shortcut and toggles pause", async (t) => {
  const page = await openDesktop(t, "{}", false, setupIpc);
  await page.getByLabel("上一月").waitFor();
  assert.equal(await page.getByText("正在温热专注中...").count(), 0);
  await page.evaluate(() => window.testIpc.shortcut("toggleFocus"));
  await page.getByText("正在温热专注中...").waitFor();
  await page.evaluate(() => window.testIpc.shortcut("toggleFocus"));
  await page.getByText("点击开始泡一杯热可可").waitFor();
});

test("restoring backup preserves local mirror directory and shortcuts", async (t) => {
  const page = await openDesktop(t, "{}", false, async (page) => {
    await setupIpc(page);
    await page.addInitScript(() => {
      window.testIpc.saved.backupConfig = { customDir: "C:\\UserChosen\\Backup" };
      window.testIpc.saved.shortcuts = { enabled: false, bindings: {} };
      window.testIpc.importData = {
        version: 1,
        todos: [],
        plans: [],
        calendarCheckIns: {},
        activeMemoId: "m",
        memos: [{ id: "m", title: "便签", content: "外部备份", theme: "cream", updatedAt: 1 }],
        backupConfig: { customDir: "C:\\Untrusted\\Mirror" },
        shortcuts: { enabled: true, bindings: { quickCapture: "Ctrl+Alt+K" } },
      };
    });
  });
  const click = (name) => page.getByRole("button", { name, exact: true }).click();
  await click("壁纸与设置");
  await click("数据安全");
  await click("导入 JSON 恢复");
  await click("确认替换");
  await page.waitForFunction(() => window.testIpc.saved.memos[0].content === "外部备份");
  assert.equal(
    await page.evaluate(() => window.testIpc.saved.backupConfig?.customDir),
    "C:\\UserChosen\\Backup",
  );
  assert.equal(
    await page.evaluate(() => window.testIpc.saved.shortcuts?.enabled),
    false,
  );
});

test("natural language parser extracts schedule, reminder, repeat, priority, and tag", async (t) => {
  const page = await openDesktop(t, "{}", false, async (page) => {
    await page.clock.install({ time: new Date("2026-12-26T10:00:00+08:00") });
  });
  const input = page.getByPlaceholder(/输入今日待办/);
  await input.fill("明天下午3点提醒我交报告 #工作 重要");
  const preview = page.getByLabel("自然语言解析预览");
  await preview.waitFor();
  await preview.getByText("交报告", { exact: true }).waitFor();
  await preview.getByText("明天 15:00", { exact: true }).waitFor();
  await input.press("Enter");

  await page.waitForFunction((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    const item = data?.todos?.find((x) => x.text === "交报告");
    return (
      item &&
      item.dueDate === "2026-12-27" &&
      item.dueTime === "15:00" &&
      item.reminderEnabled === true &&
      item.priority === "important" &&
      item.tag === "工作"
    );
  }, key);

  await input.fill("每周一早上9点部门例会");
  await input.press("Enter");
  await page.getByTitle("部门例会", { exact: true }).waitFor();
  // Completing a repeating task spawns the next occurrence and records completion history.
  await page.getByTitle("部门例会", { exact: true }).click();
  await page.waitForFunction((key) => {
    const data = JSON.parse(localStorage.getItem(key));
    const items = (data?.todos ?? []).filter((x) => x.text === "部门例会");
    return (
      items.length === 2 &&
      items.some((x) => x.done && typeof x.completedAt === "number") &&
      items.some((x) => !x.done && x.repeat === "weekly" && x.dueDate === "2027-01-04")
    );
  }, key);

  await page.getByRole("button", { name: "记录" }).click();
  await page.getByTitle("部门例会", { exact: true }).waitFor();
});

test("overdue banner postpones tasks to today and detail editor manages subtasks", async (t) => {
  const initial = {
    todos: [
      {
        id: "od-1",
        text: "旅行准备",
        done: false,
        category: "today",
        createdAt: 1000,
        dueDate: "2026-12-25",
      },
    ],
  };
  const page = await openDesktop(t, JSON.stringify(initial), false, async (page) => {
    await page.clock.install({ time: new Date("2026-12-26T10:00:00+08:00") });
  });
  await page.getByText("还有 1 件逾期事项未完成").waitFor();
  await page.getByRole("button", { name: "顺延到今天", exact: true }).click();
  await page.waitForFunction(() => !document.body.textContent.includes("逾期事项未完成"));

  await page.getByRole("button", { name: "编辑 旅行准备", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "编辑待办 旅行准备" });
  await dialog.waitFor();
  const subInput = dialog.getByPlaceholder("添加子任务，如：订机票...");
  await subInput.fill("订机票");
  await subInput.press("Enter");
  await dialog.getByText("子任务（0/1）").waitFor();
  await dialog.getByText("订机票", { exact: true }).click();
  await dialog.getByText("子任务（1/1）").waitFor();
  await dialog.getByRole("button", { name: "关闭任务详情", exact: true }).click();
  await page.getByText("1/1", { exact: true }).waitFor();
});

test("timed reminder triggers alert toast on schedule and marks todo done", async (t) => {
  const initial = {
    todos: [
      {
        id: "rem-1",
        text: "晚上吃药",
        done: false,
        category: "today",
        createdAt: 1000,
        dueDate: "2026-12-26",
        dueTime: "20:00",
        remindAt: "20:00",
        reminderEnabled: true,
        tag: "生活",
      },
    ],
  };
  const page = await openDesktop(t, JSON.stringify(initial), false, async (page) => {
    await page.clock.install({ time: new Date("2026-12-26T19:59:30+08:00") });
  });
  await page.getByTitle("晚上吃药", { exact: true }).waitFor();
  assert.equal(await page.getByText(/定时提醒 · 20:00/).count(), 0);
  await page.clock.fastForward(35_000);
  await page.getByText(/定时提醒 · 20:00/).waitFor();
  await page.getByRole("button", { name: "标记完成", exact: true }).click();
  await page.waitForFunction(() => !document.body.textContent.includes("定时提醒 · 20:00"));
});

test("optional ScheduleWidget displays custom blocks and timed todos in order", async (t) => {
  const initial = {
    todos: [
      {
        id: "t-sch",
        text: "下午茶休息",
        done: false,
        category: "today",
        createdAt: 1000,
        dueDate: "2026-12-26",
        dueTime: "15:00",
        reminderEnabled: true,
      },
    ],
  };
  const page = await openDesktop(t, JSON.stringify(initial), false, async (page) => {
    await page.clock.install({ time: new Date("2026-12-26T09:00:00+08:00") });
  });
  await page.getByRole("button", { name: "壁纸与设置", exact: true }).click();
  await page.getByRole("button", { name: "组件与系统", exact: true }).click();
  await page.getByRole("button", { name: "今日日程", exact: true }).click();
  await page.getByRole("button", { name: "关闭设置", exact: true }).click();

  await page.getByRole("heading", { name: "今日日程", exact: true }).waitFor();
  const input = page.getByPlaceholder("添加今日日程安排...");
  await input.fill("晨间复盘");
  await input.press("Enter");
  await page.getByText("晨间复盘", { exact: true }).waitFor();
  await page.getByText("下午茶休息").first().waitFor();
});

test("monthly reminders keep the original 31st across February and repeated completion", async (t) => {
  const page = await openDesktop(t, JSON.stringify({ todos: [] }), false, async (page) => {
    await page.clock.install({ time: new Date("2027-01-30T10:00:00+08:00") });
  });
  const input = page.getByPlaceholder(/输入今日待办/);
  await input.fill("每月31日结账");
  await input.press("Enter");
  const row = page.getByTitle("结账", { exact: true });
  await row.click();
  const dates = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).todos.map(t => t.dueDate).sort(), key);
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key))?.todos?.length === 2, key);
  assert.deepEqual(await dates(), ["2027-01-31", "2027-02-28"]);
  await page.getByRole("button", { name: "记录", exact: true }).click();
  await row.click();
  await page.getByRole("button", { name: /^今日 \(/ }).click();
  await row.last().click();
  await row.first().click();
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).todos.some(t => t.dueDate === "2027-03-31"), key);
  assert.deepEqual(await dates(), ["2027-01-31", "2027-02-28", "2027-03-31"]);
});

test("privacy hides overdue alerts and completing a task clears its stale reminder", async (t) => {
  const todos = [{ id: "p", text: "私人待办", category: "today", done: false, createdAt: 1,
    dueDate: "2027-01-01", dueTime: "09:00", reminderEnabled: true }];
  const page = await openDesktop(t, JSON.stringify({ todos }), false, async (page) => {
    await page.clock.install({ time: new Date("2027-01-01T09:01:00+08:00") });
  });
  const alert = page.getByText(/定时提醒 · 09:00/);
  await alert.waitFor();
  await page.getByTitle(/隐私模式/).click();
  await alert.waitFor({state: "detached"});
  await page.getByRole("button", {name: "显示手账组件"}).click();
  await alert.waitFor();
  await page.getByTitle("私人待办", {exact: true}).click();
  await alert.waitFor({state: "detached"});
});

test("day and night switches follow local time, catch up after sleep and stop on manual choice", async (t) => {
  const page = await openDesktop(t, "{}", false, async (page) => {
    await page.clock.install({ time: new Date("2027-01-31T18:59:40+08:00") });
  });
  const button = (name) => page.getByRole("button", {name, exact: true});
  await button("壁纸与设置").click();
  await button("昼夜切换").click();
  await page.getByLabel("白天壁纸").selectOption("preset:spring-sakura");
  const selected = (name) => page.waitForFunction(({key,name}) =>
    JSON.parse(localStorage.getItem(key))?.wallpaper?.presetId === name, {key,name});
  await selected("spring-sakura");
  await page.clock.fastForward(25000);
  await selected("starry-latte");
  await page.clock.setSystemTime(new Date("2027-02-01T08:00:00+08:00"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await selected("spring-sakura");
  await page.getByRole("button", {name: /^暖冬奶油粉/}).click();
  await selected("warm-winter");
  assert.equal(await button("手动").getAttribute("aria-pressed"), "true");
  await page.clock.fastForward(12 * 3600000);
  assert.equal(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).wallpaper.presetId, key), "warm-winter");
});

test("rotation follows favorites, handles next and persists the display settings", async (t) => {
  const page = await openDesktop(t, "{}", false, async (page) => {
    await page.clock.install({ time: new Date("2027-01-31T15:00:00+08:00") });
  });
  const click = (name) => page.getByRole("button", {name, exact:true}).click();
  await click("壁纸与设置");
  await click("收藏 晚安拿铁星夜");
  await click("收藏 春日樱花米");
  await click("定时轮换");
  await page.getByLabel("轮换间隔").selectOption("5");
  await page.getByLabel("壁纸跨屏铺满").check();
  await page.getByLabel("自动匹配文字颜色").check();
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key))?.wallpaper?.autoInk, key);
  const wp = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).wallpaper, key);
  assert.equal((await wp()).spanMonitors, true);
  assert.equal((await wp()).presetId, "starry-latte");
  await page.clock.fastForward(301000);
  await page.getByText(/当前为「春日樱花米」/).waitFor();
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).wallpaper.presetId === "spring-sakura", key);
  assert.equal((await wp()).presetId, "spring-sakura");
  await click("下一张");
  await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).wallpaper.presetId === "starry-latte", key);
  assert.deepEqual((await wp()).plan.favorites, ["preset:starry-latte","preset:spring-sakura"]);
});

test("built-in wallpaper search and favorites filter use the current catalog", async (t) => {
  const page = await openDesktop(t, "{}", false, setupIpc);
  await page.evaluate(() => {
    window.testIpc.library = ["冬日", "夏日"].map(name => ({
      id:"builtin:" + name + ".jpg", path: "/test.jpg", type: "static", name, fileName:name+".jpg", canSyncSystem: true,
    }));
  });
  await page.getByRole("button",{name:"壁纸与设置"}).click();
  const search = page.getByLabel("搜索内置壁纸");
  await search.fill("冬日");
  await page.getByRole("button",{name:"收藏 冬日.jpg"}).click();
  assert.equal(await page.getByRole("button",{name:"收藏 夏日.jpg"}).count(),0);
  await search.clear();
  await page.getByRole("button",{name:"收藏 夏日.jpg"}).waitFor();
  await page.getByLabel("仅看收藏").check();
  assert.equal(await page.getByRole("button",{name:"收藏 夏日.jpg"}).count(),0);
  await page.getByRole("button",{name:"取消收藏 冬日.jpg"}).waitFor();
});

test("wallpaper brightness uses the image, respects module overrides and restores manual ink", async (t) => {
  const initial = {
    wallpaper: {mode:"custom", customPath:"/dark.svg", customKind:"image", autoInk:true},
    typography: {global:{primary:"#654321"}, modules:{memo:{primary:"#146382"}}},
    layouts: {todo: {x:1100,y:10,w:330,h:430,visible:true,opacity:0}},
  };
  const page = await openDesktop(t, JSON.stringify(initial), false, async (page) => {
    await page.route("**/dark.svg", (route) => route.fulfill({contentType:"image/svg+xml",
      body:'<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="#231C36"/></svg>'}));
  });
  const ink = (id) => page.locator('[data-cozy-guide-target="'+id+'"] .cozy-widget-surface')
    .first().evaluate(el => el.style.getPropertyValue("--cozy-cocoa").toUpperCase());
  await page.waitForFunction(() => document.querySelector('[data-cozy-guide-target="todo"] .cozy-widget-surface')?.style.getPropertyValue("--cozy-cocoa") === "#FFF9EA");
  assert.equal(await ink("memo"), "#146382");
  await page.getByRole("button",{name:"壁纸与设置"}).click();
  await page.getByLabel("自动匹配文字颜色").uncheck();
  await page.waitForFunction(() => document.querySelector('[data-cozy-guide-target="todo"] .cozy-widget-surface')?.style.getPropertyValue("--cozy-cocoa") === "#654321");
  assert.equal(await ink("memo"), "#146382");
});

test("waking with 100 simultaneous reminders batches notification and persists all markers", async (t) => {
  const page = await openDesktop(t, "{}", false, async (page) => {
    await page.clock.install({time:new Date("2027-01-02T09:01:00+08:00")});
    await setupIpc(page, Array.from({length:100}, (_,i) => ({
      id:"t"+i, text:"事项"+i, category:"today", done:false, createdAt:1,
      dueDate:"2027-01-02", dueTime:"09:00", reminderEnabled:true,
    })));
  });
  await page.waitForFunction(() => window.testIpc.saved.todos.length === 100 &&
    window.testIpc.saved.todos.every(t => t.lastRemindedKey === "2027-01-02 09:00"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  assert.equal(await page.getByText(/定时提醒 · 09:00/).count(),3);
  const notifications = await page.evaluate(() => window.testIpc.notifications);
  assert.equal(notifications.length,1);
  assert.match(notifications[0],/100 项待办/);
});

test("trash restore retains both records when an imported ID is already in use", async (t) => {
  const live = { id:"same", text:"现有事项", done:false, category:"today", createdAt:1 };
  const raw = JSON.stringify({ todos:[live], trash:[{ id:"tr", kind:"todo", title:"另一个版本",
    deletedAt:Date.now(), payload:{...live, text:"另一个版本"} }] });
  const page = await openDesktop(t, raw);
  for (const name of ["壁纸与设置", "数据安全", "恢复", "关闭设置"]) {
    await page.getByRole("button", {name, exact:true}).click();
  }
  await page.getByTitle("现有事项",{exact:true}).waitFor();
  await page.getByTitle("另一个版本",{exact:true}).waitFor();
  await page.waitForFunction(key => JSON.parse(localStorage.getItem(key)).todos.length === 2, key);
  const data = await page.evaluate(key => JSON.parse(localStorage.getItem(key)),key);
  assert.notEqual(data.todos[0].id, data.todos[1].id);
  assert.equal(data.trash.length, 0);
});

function explorerFixture() {
  return {
    onboardingCompleted: true,
    todos: [
      {id:"a",text:"发送周计划",done:false,category:"today",createdAt:1,tag:"工作",dueDate:"2026-12-28",
       dueTime:"10:00",repeat:"weekly",subtasks:[{id:"s",text:"校对 PDF",done:false}]},
      {id:"b",text:"采购咖啡豆",done:true,category:"today",createdAt:2,dueDate:"2026-12-27",
       completedAt:Date.parse("2027-01-01T01:00:00+08:00")},
      {id:"c",text:"月底对账",done:false,category:"longterm",createdAt:3,dueDate:"2026-12-31",repeat:"monthly"},
    ],
    scheduleItems:[{id:"a",title:"发布会",date:"2027-01-03",startTime:"12:00",color:"blue"}],
    plans:[{id:"a",title:"春季阅读",color:"green",stars:3.5}],
    countdowns:[{id:"a",title:"旅行出发",targetDate:"2027-01-04",color:"pink"}],
    calendarCheckIns:{"2027-01-02":{note:"私人打卡内容",stamp:"heart",updatedAt:1}},
    memos:[{id:"a",title:"采购清单",content:"私人便签内容",theme:"mint",updatedAt:1},
      {id:"m",title:"另一页",content:"打开这一页",theme:"cream",updatedAt:2}],
    activeMemoId:"a",
  };
}
async function openExplorer(t, data=explorerFixture()) {
  const page=await openDesktop(t,JSON.stringify(data),false,async (page)=>{
    await page.clock.install({time:new Date("2027-01-01T13:00:00+08:00")});
  });
  const launch = page.getByRole("button",{name:"搜索与周览",exact:true});
  await launch.waitFor();
  await page.keyboard.press("Control+k");
  const panel=page.getByRole("dialog",{name:"搜索与周览"});
  await panel.waitFor();
  return {page,panel,query:panel.getByRole("combobox",{name:"搜索手账"}),
    button:name=>panel.getByRole("button",{name,exact:true})};
}

test("explorer searches all six sources, subtasks and combined keywords without retaining queries",async t=>{
  const {page,panel,query,button}=await openExplorer(t);
  assert.ok(await query.evaluate(el=>el===document.activeElement));
  for (const [text,title] of [["#工作 ｐｄｆ","发送周计划"],["私人便签内容","采购清单"],
    ["私人打卡","爱心打卡"],["春季阅读","春季阅读"],["出发 2027-01-04","旅行出发"],["发布 12:00","发布会"]]) {
    await query.fill(text);
    await panel.getByRole("heading",{name:title,exact:true}).waitFor();
    assert.equal(await panel.getByRole("listbox").getByRole("option").count(),1);
  }
  await query.fill("没有这样的条目");
  await button("清除筛选").click();
  await button("便签").click();
  await query.fill("另一页");
  await button("打开便签").click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).activeMemoId==="m",key);
  assert.equal(await page.getByLabel("便签正文").inputValue(),"打开这一页");
  await page.keyboard.press("Control+k");
  await query.waitFor();
  assert.equal(await query.inputValue(),"");
  await page.keyboard.press("Escape");
  await panel.waitFor({state:"detached"});
});

test("explorer moves overdue tasks without losing recurrence and supports undo",async t=>{
  const {page,panel,query,button}=await openExplorer(t);
  await panel.getByLabel("完成状态").selectOption("overdue");
  assert.equal(await panel.getByRole("listbox").getByRole("option").count(),2);
  await query.fill("周计划");
  await panel.getByRole("checkbox",{name:"校对 PDF"}).check();
  await button("移到明天").click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).todos[0].dueDate==="2027-01-02",key);
  const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).todos[0],key);
  assert.equal(saved.repeatWeekday,1);
  assert.equal(saved.subtasks[0].done,true);
  await button("撤销").click();
  await button("移到今天").click();
  await panel.getByLabel("完成状态").selectOption("all");
  await button("标记完成").click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).todos.some(t=>t.text==="发送周计划"&&t.dueDate==="2027-01-04"),key);
  await query.fill("月底对账");
  await button("移到明天").click();
  await button("标记完成").click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).todos.some(t=>t.dueDate==="2027-02-28"&&t.repeatMonthDay===31),key);
});

test("explorer week crosses New Year, tracks actual completions and excludes private notes from reports",async t=>{
  const {page,panel,button}=await openExplorer(t);
  await button("周览").click();
  await panel.getByText("2026-12-28 至 2027-01-03").waitFor();
  await button("2027-01-01").click();
  await panel.getByRole("heading",{name:"采购咖啡豆"}).waitFor();
  assert.equal(await panel.getByRole("listbox").getByRole("option").count(),1);
  await button("2027-01-03").click();
  await button("标记完成").click();
  await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).scheduleItems[0].done,key);
  await button("预览周报").click();
  const report=await panel.getByLabel("周报预览").inputValue();
  assert.match(report,/完成待办 1 项，待完成 2 项，日程 1 项/);
  assert.equal(report.split("采购咖啡豆").length,2);
  assert.match(report,/\[已完成\] 日程 12:00 发布会/);
  assert.doesNotMatch(report,/私人|旅行出发|另一页/);
  await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async()=>{throw new Error("denied");}}}));
  await button("复制周报").click();
  await panel.getByText(/已选中全文/).waitFor();
  assert.equal(await panel.getByLabel("周报预览").evaluate(e=>e.selectionEnd-e.selectionStart),report.length);
  await button("返回周览").click();
  await button("下一周").click();
  await panel.getByRole("heading",{name:"旅行出发"}).waitFor();
  await button("本周").click();
  assert.equal(await panel.getByRole("listbox").getByRole("option").count(),5);
});

test("explorer is lazy, bounds large lists, handles arrows and respects privacy mode",async t=>{
  const data=explorerFixture();
  data.todos=Array.from({length:2000},(_,i)=>({id:String(i),text:"检索测试"+i,done:false,createdAt:1,category:"today"}));
  const page=await openDesktop(t,JSON.stringify(data));
  const launch=page.getByRole("button",{name:"搜索与周览",exact:true});
  await launch.waitFor();
  assert.ok(!(await startupScripts(page)).some(url=>url.includes("JournalExplorer")));
  await launch.click();
  const panel=page.getByRole("dialog",{name:"搜索与周览"});
  const query=panel.getByRole("combobox",{name:"搜索手账"});
  await query.fill("检索测试");
  assert.equal(await panel.getByRole("listbox").getByRole("option").count(),40);
  await query.press("ArrowDown");
  await panel.getByRole("heading",{name:"检索测试1",exact:true}).waitFor();
  await panel.getByRole("button",{name:"下一页"}).click();
  await panel.getByRole("heading",{name:"检索测试40",exact:true}).waitFor();
  await query.fill("检索测试1999");
  await query.press("Enter");
  assert.ok(await panel.getByRole("article").evaluate(el=>el===document.activeElement));
  await page.keyboard.press("Escape");
  await page.getByTitle(/隐私模式/).click();
  await page.getByRole("button",{name:"显示手账组件"}).waitFor();
  await page.keyboard.press("Control+k");
  assert.equal(await panel.count(),0);
});

test("explorer and toolbar fit 1024 to 1920 pixel desktops", async t=>{
  const page=await openDesktop(t,JSON.stringify(explorerFixture()));
  const bar=page.locator('[data-cozy-guide-target="topbar"]');
  await bar.waitFor();
  for (const width of [1920,1536,1366,1280,1024]) {
    await page.setViewportSize({width,height:768});
    await page.waitForTimeout(420);
    const rect=await bar.boundingBox();
    assert.ok(rect.y+rect.height<=96,"toolbar overlaps widgets at "+width);
  }
  await page.getByRole("button",{name:"搜索与周览",exact:true}).click();
  const modal=page.getByRole("dialog",{name:"搜索与周览"});
  await modal.waitFor();
  assert.ok(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight<=el.clientHeight));
});

test("explorer highlights matching text deep in long notes and copies only a user-selected report",async t=>{
  const fixture=explorerFixture();
  fixture.memos[0].content="前文".repeat(5000)+"航班号 CZ321";
  const {page,panel,query,button}=await openExplorer(t,fixture);
  await query.fill("cz321");
  await panel.locator("mark").filter({hasText:"CZ321"}).waitFor();
  await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:{writeText:async text=>{window.testReport=text;}}}));
  await button("周览").click();
  await button("预览周报").click();
  const expected=await panel.getByLabel("周报预览").inputValue();
  assert.equal(await page.evaluate(()=>window.testReport),undefined);
  await button("复制周报").click();
  assert.equal(await page.evaluate(()=>window.testReport),expected);
  assert.doesNotMatch(expected,/CZ321/);
});

test("explorer releases focus to quick capture and failed quit protection", async t => {
  const page = await openDesktop(t, "{}", false, setupIpc);
  const launch = page.getByRole("button",{name:"搜索与周览",exact:true});
  const panel = page.getByRole("dialog",{name:"搜索与周览"});
  await launch.click();
  await panel.waitFor();
  await page.evaluate(() => window.testIpc.shortcut("quickCapture"));
  await page.getByRole("dialog",{name:"快速记录"}).waitFor();
  assert.equal(await panel.count(),0);
  await page.keyboard.press("Escape");
  await page.evaluate(() => { window.testIpc.fail = true; });
  await page.getByLabel("便签正文").fill("保留草稿");
  await launch.click();
  await panel.waitFor();
  await page.evaluate(() => window.testIpc.quit());
  await page.getByRole("alertdialog").waitFor();
  assert.equal(await panel.count(),0);
  await page.getByRole("button",{name:"继续编辑"}).click();
  assert.equal(await page.getByLabel("便签正文").inputValue(),"保留草稿");
});

test("explorer refreshes the current week on Monday after sleep",async t=>{
  const {page,panel,button}=await openExplorer(t);
  await button("周览").click();
  await button("2027-01-03").click();
  await page.clock.setSystemTime(new Date("2027-01-04T07:30:00+08:00"));
  await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
  await panel.getByText("2027-01-04 至 2027-01-10").waitFor();
  await panel.getByRole("heading",{name:"旅行出发"}).waitFor();
  assert.equal(await button("2027-01-04").getAttribute("aria-current"),"date");
});
