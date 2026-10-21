import { randomToken, sha256, nowIso, uid } from "./util.js";

export class ApiKeyService {
  constructor(store) {
    this.store = store;
  }

  _all() {
    return this.store.get("api_keys") || [];
  }

  create({ name, scopes = ["read"], owner = "system" }) {
    const secret = `dash_${randomToken(24)}`;
    const record = {
      id: uid("key"),
      name: name || "API key",
      scopes,
      owner,
      keyHash: sha256(secret),
      prefix: secret.slice(0, 10),
      active: true,
      createdAt: nowIso(),
      lastUsedAt: null,
    };
    const all = this._all();
    all.push(record);
    this.store.set("api_keys", all);
    return { key: record, secret };
  }

  list() {
    return this._all().map(({ keyHash, ...rest }) => rest);
  }

  revoke(id) {
    const all = this._all().filter((k) => k.id !== id);
    this.store.set("api_keys", all);
    return { revoked: id };
  }

  verify(secret) {
    const hash = sha256(secret);
    const found = this._all().find((k) => k.keyHash === hash);
    if (!found || !found.active) return null;
    found.lastUsedAt = nowIso();
    this.store.set("api_keys", this._all());
    return { id: found.id, name: found.name, scopes: found.scopes, owner: found.owner };
  }
}