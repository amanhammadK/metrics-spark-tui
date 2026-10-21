import fs from "node:fs";
import path from "node:path";
import { nowIso } from "./util.js";

export class JsonStore {
  constructor({ dir = process.env.DATA_DIR || path.join(process.cwd(), "data"), name = "store" }) {
    this.dir = dir;
    this.file = path.join(dir, `${name}.json`);
    this.data = {};
    this._load();
  }

  _load() {
    try {
      if (fs.existsSync(this.file)) {
        const raw = fs.readFileSync(this.file, "utf8");
        this.data = JSON.parse(raw);
      }
    } catch (err) {
      this.data = {};
    }
  }

  _persist() {
    if (!fs.existsSync(this.dir)) fs.mkdirSync(this.dir, { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), "utf8");
    fs.renameSync(tmp, this.file);
  }

  get(key) {
    return this.data[key];
  }

  set(key, value) {
    this.data[key] = value;
    this._persist();
    return value;
  }

  delete(key) {
    delete this.data[key];
    this._persist();
  }

  list(prefix) {
    const out = [];
    for (const [k, v] of Object.entries(this.data)) {
      if (!prefix || k.startsWith(prefix)) out.push([k, v]);
    }
    return out;
  }

  push(key, item) {
    if (!Array.isArray(this.data[key])) this.data[key] = [];
    this.data[key].push(item);
    this._persist();
    return item;
  }

  touch(key, patch) {
    const current = this.data[key] || {};
    this.data[key] = { ...current, ...patch, updatedAt: nowIso() };
    this._persist();
    return this.data[key];
  }
}