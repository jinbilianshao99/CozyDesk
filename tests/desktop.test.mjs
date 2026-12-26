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
async function setupIpc(page) {
  await page.addInitScript(() => {
    const callbacks = new Map();
    const listeners = new Map();
    const fixture = (content) => ({
      version: 1, todos: [], plans: [], calendarCheckIns: {}, activeMemoId: "m",
      memos: [{ id: "m", title: "便签", content, theme: "cream", updatedAt: 1 }],
    });
    const ipc = window.testIpc = {
      saved: fixture("原文"), calls: [], fail: false, hold: false,
      importData: null,
      quit: () => callbacks.get(listeners.get("prepare-quit"))({ payload: null }),
      shortcut: (action) => callbacks.get(listeners.get("shortcut-action"))({ payload: action }),
    };
    window.__TAURI_INTERNALS__ = {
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
          case "list_builtin_wallpapers": return [];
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
  });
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
