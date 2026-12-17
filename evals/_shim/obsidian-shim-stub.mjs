// Minimal Obsidian API runtime for running the real obsidian-task-center
// plugin CLI handlers directly against a filesystem vault in Node.js.

export class TAbstractFile {
  constructor(path, name) {
    this.path = path;
    this.name = name;
    this.parent = null;
  }
}

export class TFile extends TAbstractFile {
  constructor(path, stat = { ctime: 0, mtime: Date.now(), size: 0 }) {
    const parts = path.split("/");
    const name = parts[parts.length - 1] ?? path;
    const dot = name.lastIndexOf(".");
    super(path, name);
    this.basename = dot > 0 ? name.slice(0, dot) : name;
    this.extension = dot > 0 ? name.slice(dot + 1) : "";
    this.stat = stat;
  }
}

export class TFolder extends TAbstractFile {
  constructor(path) {
    const parts = path.split("/").filter(Boolean);
    const name = parts[parts.length - 1] ?? "";
    super(path, name);
    this.children = [];
  }
}

export class App {}
export class Modal {}
export class PluginSettingTab {}
export class Setting {}
export class TextComponent {}
export class Notice {
  constructor() {}
}
export class Menu {}
export class ItemView {}
export class Scope {
  register() {}
  unregister() {}
}
export class Plugin {
  constructor(app) {
    this.app = app;
  }
}
export class MarkdownView {}
export class WorkspaceSplit {
  containerEl = {};
}

export function setIcon() {}

export function normalizePath(p) {
  return String(p ?? "")
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

export const Platform = {
  isMobile: false,
  isMobileApp: false,
  isDesktop: true,
};

export function getLanguage() {
  if (typeof process !== "undefined" && process.env?.OBSIDIAN_LANGUAGE) {
    return process.env.OBSIDIAN_LANGUAGE;
  }
  return "zh";
}

export function moment(input) {
  const d = input ? new Date(input) : new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return {
    format(pattern = "YYYY-MM-DD") {
      const tokens = {
        YYYY: String(d.getFullYear()),
        YY: String(d.getFullYear()).slice(-2),
        MM: pad(d.getMonth() + 1),
        DD: pad(d.getDate()),
        D: String(d.getDate()),
        ddd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getDay()],
        HH: pad(d.getHours()),
        mm: pad(d.getMinutes()),
      };
      return pattern.replace(/YYYY|YY|MM|DD|ddd|HH|mm|D/g, (token) => tokens[token]);
    },
  };
}
