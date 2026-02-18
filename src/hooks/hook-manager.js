class HookManager {
  constructor() {
    this.hooks = new Map();
  }

  register(name, handler) {
    if (!name || typeof handler !== 'function') {
      throw new Error('register(name, handler) requires valid arguments');
    }

    if (!this.hooks.has(name)) {
      this.hooks.set(name, []);
    }

    this.hooks.get(name).push(handler);
    return () => this.unregister(name, handler);
  }

  unregister(name, handler) {
    const handlers = this.hooks.get(name);
    if (!handlers) return false;

    const next = handlers.filter((h) => h !== handler);
    if (next.length === 0) {
      this.hooks.delete(name);
    } else {
      this.hooks.set(name, next);
    }

    return next.length !== handlers.length;
  }

  async trigger(name, context = {}) {
    const handlers = this.hooks.get(name) || [];
    let currentContext = context;

    for (const handler of handlers) {
      const result = handler(currentContext);
      const resolved = result instanceof Promise ? await result : result;

      if (resolved && typeof resolved === 'object') {
        currentContext = { ...currentContext, ...resolved };
      }
    }

    return currentContext;
  }
}

module.exports = { HookManager };
