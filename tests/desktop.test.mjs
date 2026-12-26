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
      quit: () => callbacks.get(listeners.get("prepare-quit"))({ payload: null }),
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
            return { layoutLocked: true, clickThrough: false, particlesEnabled: false, wallpaperBehindIcons: true };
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
          case "import_store_backup": return args.undo ? ipc.undo : fixture("恢复的便签");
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
  await click("组件与系统");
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
  await click("组件与系统");
  await click("导入 JSON 恢复");
  await click("确认替换");
  await page.getByText(/恢复点无法写入/).waitFor();
  await click("关闭设置");
  assert.equal(await page.getByLabel("便签正文").inputValue(), "原文");
  assert.deepEqual(await page.evaluate(() => window.testIpc.calls), []);
});
