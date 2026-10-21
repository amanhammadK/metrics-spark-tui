import { EventEmitter } from "node:events";

export class EventBus {
  constructor() {
    this.emitter = new EventEmitter();
    this.history = [];
  }

  publish(topic, payload) {
    const event = { topic, payload, at: new Date().toISOString() };
    this.history.push(event);
    if (this.history.length > 500) this.history.shift();
    this.emitter.emit(topic, event);
    return event;
  }

  subscribe(topic, handler) {
    this.emitter.on(topic, handler);
    return () => this.emitter.off(topic, handler);
  }

  recent(topic, limit = 20) {
    return this.history.filter((e) => e.topic === topic).slice(-limit);
  }
}