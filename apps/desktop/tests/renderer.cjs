// Run only under Electron. No test code is loaded by the production app.
const { app, BrowserWindow } = require("electron");
const assert = require("node:assert/strict");
const path = require("node:path");

app.enableSandbox();
app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: {
    sandbox: true, contextIsolation: true, nodeIntegration: false,
  } });
  const evaluate = code => win.webContents.executeJavaScript(code);
  const wait = async condition => {
    for (let i = 0; i < 150; i++) {
      if (await evaluate(condition)) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw Error("Timed out: " + condition + " " + await evaluate("document.body.textContent"));
  };
  await win.loadFile(path.resolve("dist/ui/index.html"));
  // Start with a missing bridge, then fake its responses and track focus subscriptions.
  await wait('!!document.querySelector("[role=alert]")');
  await evaluate(`
    window.focusHandlers = new Set();
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    window.addEventListener = (name, fn, ...args) => {
      if (name === "focus") focusHandlers.add(fn);
      add(name, fn, ...args);
    };
    window.removeEventListener = (name, fn, ...args) => {
      if (name === "focus") focusHandlers.delete(fn);
      remove(name, fn, ...args);
    };
    window.polyspan = Object.freeze({
      status: () => new Promise((resolve, reject) => { window.done = resolve; window.fail = reject; }),
      listTemplates: () => new Promise((resolve, reject) => { window.done = resolve; window.fail = reject; })
    });
    window.click = label => [...document.querySelectorAll("button")].find(b => b.textContent === label).click();
    click("Try again");
  `);
  const press = (keyCode, modifiers = []) => {
    win.webContents.sendInputEvent({ type: "keyDown", keyCode, modifiers });
    if (keyCode === "Return") win.webContents.sendInputEvent({ type: "char", keyCode: "\r", modifiers });
    win.webContents.sendInputEvent({ type: "keyUp", keyCode, modifiers });
  };
  const busyText = "Another Polyspan job is running. This is normal during the scheduled refresh.";
  const checks = [
    { id: "database", ok: true, message: "Database ready" },
    { id: "google_client", ok: true, message: "Google OAuth client found" },
    { id: "google_sign_in", ok: true, message: "Signed in to Google" },
    { id: "tracking", ok: false, message: "Check the tracking settings." },
  ];
  for (const name of ["Status", "Templates"]) {
    if (name === "Templates") await evaluate('click("Templates")');
    await wait('document.querySelector("main [role=status]")?.textContent === "Loading…" && !!document.querySelector("main .skeleton [aria-hidden=true]") && focusHandlers.size === 1');
    await evaluate('fail(Error("private details"))');
    await wait('!!document.querySelector("[role=alert]")');
    assert.equal(await evaluate('document.body.textContent.includes("private details")'), false);
    await evaluate('click("Try again")');
    await wait('!!document.querySelector("main [role=status]")');
    const status = name === "Status";
    const empty = status ? { ready: false, busy: false, safety: {}, checks: [] } : { items: [], total: 0, next_cursor: null };
    await evaluate("done(" + JSON.stringify(empty) + ")");
    await wait('document.body.textContent.includes("' + (status ? "No checks available" : "No templates yet") + '")');
    if (status) {
      assert.equal(await evaluate('document.body.textContent.includes("Setup required")'), true);
      assert.equal(await evaluate('document.body.textContent.includes(' + JSON.stringify(busyText) + ')'), false);
    }
    await evaluate('click("Refresh")');
    await wait('!!document.querySelector("main [role=status]")');
    const data = status ? { ...empty, ready: true, busy: true, checks }
      : { ...empty, items: [{ name: "Welcome", subject: "<b>Hi</b>", variable_count: 1 }], total: 1 };
    await evaluate("done(" + JSON.stringify(data) + ")");
    await wait('document.body.textContent.includes("' + (status ? "Database ready" : "<b>Hi</b>") + '")');
    if (status) {
      assert.equal(await evaluate('document.body.textContent.includes("Workspace ready")'), true);
      assert.equal(await evaluate('document.body.textContent.includes(' + JSON.stringify(busyText) + ')'), true);
      assert.equal(await evaluate('document.body.textContent.includes("Passed")'), true);
      assert.equal(await evaluate('document.body.textContent.includes("Review")'), true);
      for (const check of checks) {
        assert.equal(await evaluate('!!document.querySelector("[data-icon=' + check.id + ']")'), true);
      }
    }
    await evaluate("window.previous = [...focusHandlers][0]; void 0");
    if (!status) await evaluate('click("Status")');
    else await evaluate('click("Templates")');
    await wait('focusHandlers.size === 1 && !focusHandlers.has(previous)');
  }
  await evaluate('document.querySelector("nav button")?.focus()');
  assert.equal(await evaluate('document.activeElement?.textContent'), "Status");
  press("Tab");
  await wait('document.activeElement?.textContent === "Templates"');
  press("Return");
  await wait('document.querySelector("h1")?.textContent === "Templates"');
  assert.equal(await evaluate('document.querySelector("nav button[aria-current=page]")?.textContent'), "Templates");
  press("Tab", ["shift"]);
  await wait('document.activeElement?.textContent === "Status"');
  press("Return");
  await wait('document.querySelector("h1")?.textContent === "Status"');
  assert.equal(await evaluate('document.querySelector("nav button[aria-current=page]")?.textContent'), "Status");
  console.log("Both routes passed loading, failure, retry, empty, busy/ready, keyboard and listener cleanup checks");
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
