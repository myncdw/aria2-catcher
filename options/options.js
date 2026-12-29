/*
 * options/options.js —— 设置页逻辑
 * 功能：动态多下载器配置（添加/删除，至少保留一个）、杂项配置、
 *       保存、恢复默认、输入校验、深色模式
 */

document.addEventListener("DOMContentLoaded", init);

const $ = (id) => document.getElementById(id);
let loadedCfg = null;

async function init() {
  loadedCfg = await getStoredConfig();
  populate(loadedCfg);
  applyTheme(loadedCfg.darkMode);

  // 深色模式实时预览
  $("darkMode").addEventListener("change", () => {
    applyTheme($("darkMode").checked);
  });

  // 添加下载器
  $("btnAddDownloader").addEventListener("click", () => {
    const index = $("downloaderList").children.length + 1;
    addCard(createDownloader(index));
  });

  $("btnSave").addEventListener("click", save);
  $("btnReset").addEventListener("click", resetAll);
}

// 将配置填充到表单
function populate(cfg) {
  const list = (Array.isArray(cfg.downloaders) && cfg.downloaders.length)
    ? cfg.downloaders
    : [createDownloader(1)];
  renderDownloaders(list);

  $("darkMode").checked = !!cfg.darkMode;
  $("notifyOnComplete").checked = !!cfg.notifyOnComplete;
  $("popupType").value = cfg.popupType;
}

// 渲染下载器列表
function renderDownloaders(list) {
  const container = $("downloaderList");
  container.textContent = "";
  list.forEach((d) => addCard(d));
  refreshDownloaders();
}

// 追加一个下载器卡片
function addCard(data) {
  const container = $("downloaderList");
  const card = $("downloaderTemplate").content.firstElementChild.cloneNode(true);
  const id = (data && typeof data.id === "string" && data.id.trim() !== "")
    ? data.id.trim()
    : generateDownloaderId();

  card.dataset.id = id;
  card.querySelector('[data-field="name"]').value = data.name || "";
  card.querySelector('[data-field="protocol"]').value = data.protocol || "http";
  card.querySelector('[data-field="host"]').value = data.host || "";
  card.querySelector('[data-field="port"]').value =
    (data.port === undefined || data.port === null) ? "" : data.port;
  card.querySelector('[data-field="path"]').value = data.path || "jsonrpc";
  card.querySelector('[data-field="secret"]').value = data.secret || "";

  // 关联 label 与输入框，便于点击标签聚焦
  card.querySelectorAll("[data-field]").forEach((input) => {
    const field = input.dataset.field;
    input.id = "f-" + id + "-" + field;
    const label = card.querySelector('[data-label="' + field + '"]');
    if (label) label.htmlFor = input.id;
  });

  card.querySelector(".remove-downloader").addEventListener("click", () => {
    if (container.children.length <= 1) {
      showToast("至少保留一个下载器", "err");
      return;
    }
    card.remove();
    refreshDownloaders();
  });

  container.appendChild(card);
  refreshDownloaders();
  return card;
}

// 更新序号与删除按钮状态（至少保留一个下载器）
function refreshDownloaders() {
  const cards = Array.from($("downloaderList").children);
  cards.forEach((card, i) => {
    const title = card.querySelector(".downloader-title");
    if (title) title.textContent = "下载器 " + (i + 1);
    const btn = card.querySelector(".remove-downloader");
    if (btn) {
      const onlyOne = cards.length <= 1;
      btn.disabled = onlyOne;
      btn.title = onlyOne ? "至少保留一个下载器" : "删除该下载器";
    }
  });
}

// 读取单个下载器卡片
function readCard(card, index) {
  const val = (field) => {
    const el = card.querySelector('[data-field="' + field + '"]');
    return el ? el.value : "";
  };
  return {
    id: card.dataset.id,
    name: val("name").trim() || "下载器" + (index + 1),
    protocol: val("protocol"),
    host: val("host").trim(),
    port: val("port").trim(),
    path: val("path").trim() || "jsonrpc",
    secret: val("secret").trim()
  };
}

// ---------- 输入校验 ----------
const HOST_RE =
  /^(?=.{1,253}$)([a-zA-Z0-9_]([a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?\.)*[a-zA-Z0-9_]([a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?$/;

function isValidHost(host) {
  host = host.trim();
  if (!host) return false;
  if (host.includes(":")) {
    // IPv6：仅含十六进制与冒号
    return /^[0-9a-fA-F:]+$/.test(host) && host.length > 2;
  }
  return HOST_RE.test(host);
}

function isValidPort(port) {
  const p = Number(port);
  return port !== "" && Number.isInteger(p) && p >= 1 && p <= 65535;
}

function isValidPath(path) {
  const p = (path || "").trim();
  return p !== "" && !/\.\./.test(p) && !/[\\\s?#]/.test(p);
}

function validateCard(card, index, errors) {
  const d = readCard(card, index);
  const hint = card.querySelector(".hint");
  if (hint) hint.textContent = "";
  const prefix = "下载器" + (index + 1) + "：";

  const mark = (field, msg) => {
    const el = card.querySelector('[data-field="' + field + '"]');
    if (el) el.classList.add("error");
    errors.push(prefix + msg);
    if (hint && !hint.textContent) hint.textContent = msg;
  };

  if (!d.host) {
    mark("host", "地址不能为空");
  } else if (!isValidHost(d.host)) {
    mark("host", "地址格式无效（IPv4 / IPv6 / 域名）");
  }

  if (!isValidPort(d.port)) {
    mark("port", "端口需为 1-65535");
  }

  if (!isValidPath(d.path)) {
    mark("path", "路径不能为空且不能包含 ../ 或 \\ 等特殊字符");
  }
  return d;
}

function clearErrors() {
  document.querySelectorAll(".downloader-item [data-field].error").forEach((el) => {
    el.classList.remove("error");
  });
  document.querySelectorAll(".downloader-item .hint").forEach((el) => {
    el.textContent = "";
  });
}

// ---------- 保存 ----------
async function save() {
  clearErrors();
  const errors = [];
  const cards = Array.from($("downloaderList").children);
  if (cards.length === 0) {
    showToast("至少保留一个下载器", "err");
    return;
  }
  const downloaders = cards.map((card, i) => validateCard(card, i, errors));

  if (errors.length) {
    showToast(errors.join("；"), "err");
    return;
  }

  const cfg = {
    enabled: (loadedCfg && loadedCfg.enabled !== undefined) ? loadedCfg.enabled : true,
    downloaders: downloaders,
    darkMode: $("darkMode").checked,
    notifyOnComplete: $("notifyOnComplete").checked,
    popupType: $("popupType").value
  };

  await setStoredConfig(cfg);
  loadedCfg = cfg;
  applyTheme(cfg.darkMode);
  showToast("保存成功", "ok");
}

// ---------- 恢复默认 ----------
function resetAll() {
  const defaults = normalizeConfig(DEFAULT_CONFIG);
  defaults.enabled = (loadedCfg && loadedCfg.enabled !== undefined) ? loadedCfg.enabled : true;
  populate(defaults);
  applyTheme(defaults.darkMode);
  clearErrors();
  showToast("已恢复默认配置", "ok");
}

// ---------- Toast 提示 ----------
let toastTimer = null;
function showToast(message, type) {
  const el = $("toast");
  el.textContent = message;
  el.className = "toast " + type;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), 2600);
}
