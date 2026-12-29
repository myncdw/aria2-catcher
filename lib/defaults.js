/*
 * lib/defaults.js —— 共享默认配置与工具函数
 * 在 background / popup / options / window 弹窗页面中通过 <script> 引入
 */

// 单个下载器的默认配置
const DEFAULT_DOWNLOADER = {
  name: "下载器1",
  protocol: "http",
  host: "127.0.0.1",
  port: 6800,
  path: "jsonrpc",
  secret: ""
};

// 默认配置（与 PRD 7.2 一致）：动态多下载器列表，默认保留一个
const DEFAULT_CONFIG = {
  enabled: true,               // 全局开关：是否启用下载截获
  downloaders: [               // 下载器列表：可动态添加/删除，至少保留一个
    Object.assign({}, DEFAULT_DOWNLOADER)
  ],
  darkMode: true,              // 深色模式：默认开（深色）
  notifyOnComplete: false,     // 完成后是否提示：默认关
  popupType: "window"          // 弹窗方式：window(浏览器窗口) | overlay(页面内右上角覆盖)
};

const STORAGE_KEY = "aria2DownloaderConfig";

// 生成下载器唯一标识（用于弹窗按钮与后台配置的对应关系）
function generateDownloaderId() {
  return "dl-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

// 新建一个带默认值的下载器配置
function createDownloader(index, overrides) {
  const n = (Number(index) > 0) ? Number(index) : 1;
  const base = {
    id: generateDownloaderId(),
    name: "下载器" + n,
    protocol: "http",
    host: "127.0.0.1",
    port: 6800,
    path: "jsonrpc",
    secret: ""
  };
  return Object.assign(base, overrides || {});
}

// 规范化单个下载器配置（补齐缺失字段，确保 id 唯一）
function normalizeDownloader(raw, index, usedIds) {
  const d = (raw && typeof raw === "object") ? raw : {};
  const i = (Number(index) >= 0) ? Number(index) : 0;

  let id = (typeof d.id === "string" && d.id.trim() !== "") ? d.id.trim() : "";
  if (!id || (usedIds && usedIds.has(id))) {
    let n = 1;
    while (usedIds && usedIds.has("dl-" + n)) n++;
    id = "dl-" + n;
  }
  if (usedIds) usedIds.add(id);

  const protoRaw = String(d.protocol || "http").toLowerCase();
  const protocol = ["http", "https", "ws", "wss"].includes(protoRaw) ? protoRaw : "http";

  return {
    id: id,
    name: (typeof d.name === "string" && d.name.trim() !== "") ? d.name.trim() : "下载器" + (i + 1),
    protocol: protocol,
    host: (typeof d.host === "string") ? d.host.trim() : "",
    port: (d.port === undefined || d.port === null || d.port === "") ? "" : d.port,
    path: (typeof d.path === "string" && d.path.trim() !== "") ? d.path.trim() : "jsonrpc",
    secret: (typeof d.secret === "string") ? d.secret : ""
  };
}

/**
 * 规范化整份配置：
 *  - 新格式：{ downloaders: [...] }（可动态增删，至少保留一个）
 *  - 旧格式：{ downloader1, downloader2 }（自动迁移，未启用的下载器2 不迁移）
 */
function normalizeConfig(raw) {
  const src = (raw && typeof raw === "object") ? raw : {};
  const cfg = {
    enabled: src.enabled !== false,
    downloaders: [],
    darkMode: src.darkMode !== false,
    notifyOnComplete: !!src.notifyOnComplete,
    popupType: (src.popupType === "overlay") ? "overlay" : "window"
  };

  let list;
  if (Array.isArray(src.downloaders)) {
    list = src.downloaders;
  } else if (src.downloader1 || src.downloader2) {
    // 旧版双下载器迁移
    list = [];
    if (src.downloader1) list.push(src.downloader1);
    if (src.downloader2 && src.downloader2.enabled !== false) list.push(src.downloader2);
  } else {
    list = [Object.assign({}, DEFAULT_DOWNLOADER)];
  }

  const usedIds = new Set();
  list.forEach((item, i) => {
    if (!item || typeof item !== "object") return;
    cfg.downloaders.push(normalizeDownloader(item, i, usedIds));
  });

  // 必须至少保留一个下载器
  if (cfg.downloaders.length === 0) {
    cfg.downloaders.push(normalizeDownloader(DEFAULT_DOWNLOADER, 0, usedIds));
  }
  return cfg;
}

// 读取配置（合并默认值，防止字段缺失）
async function getStoredConfig() {
  try {
    const data = await browser.storage.local.get(STORAGE_KEY);
    const stored = data[STORAGE_KEY];
    return normalizeConfig(stored || DEFAULT_CONFIG);
  } catch (e) {
    return normalizeConfig(DEFAULT_CONFIG);
  }
}

// 保存配置
async function setStoredConfig(cfg) {
  await browser.storage.local.set({ [STORAGE_KEY]: cfg });
}

// 判断下载器是否配置完整（主机、端口、路径均有效）
function isDownloaderConfigured(d) {
  if (!d) return false;
  const host = (d.host || "").trim();
  const port = Number(d.port);
  return host !== "" &&
         Number.isInteger(port) && port >= 1 && port <= 65535 &&
         typeof d.path === "string" && d.path.trim() !== "";
}

// 深色模式切换（HTML 页面使用）：在 <html> 上添加/移除 .dark
function applyTheme(dark) {
  document.documentElement.classList.toggle("dark", !!dark);
}
