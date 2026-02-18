const fs = require('fs').promises;

class TTLCleaner {
  constructor({ eventStore, vectorIndex, logger = console } = {}) {
    if (!eventStore) throw new Error('eventStore is required');
    if (!vectorIndex) throw new Error('vectorIndex is required');

    this.eventStore = eventStore;
    this.vectorIndex = vectorIndex;
    this.logger = logger;
  }

  isExpired(event, now = Date.now()) {
    const ttl = event?.metadata?.ttl;
    if (ttl == null) return false;

    const ttlMs = Number(ttl);
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) return false;

    const ts = Number(event.timestamp || 0);
    return now >= ts + ttlMs;
  }

  async cleanExpired({ now = Date.now() } = {}) {
    const events = await this.eventStore.readAll();
    const kept = [];
    const expired = [];

    for (const event of events) {
      if (this.isExpired(event, now)) {
        expired.push(event);
      } else {
        kept.push(event);
      }
    }

    if (expired.length > 0) {
      const lines = kept.map((evt) => JSON.stringify(evt)).join('\n');
      await fs.writeFile(
        this.eventStore.eventsPath,
        lines ? `${lines}\n` : '',
        'utf8'
      );

      for (const evt of expired) {
        await this.vectorIndex.remove(evt.event_id);
      }
    }

    const summary = {
      scanned: events.length,
      deleted: expired.length,
      deleted_event_ids: expired.map((e) => e.event_id)
    };

    this.logger.info?.('[ttl-cleaner] cleanExpired', summary);
    return summary;
  }
}

module.exports = { TTLCleaner };
