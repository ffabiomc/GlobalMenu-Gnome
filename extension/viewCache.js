// SPDX-License-Identifier: GPL-3.0-or-later
export class ViewCache {
    constructor(limit, dispose) {
        if (!Number.isInteger(limit) || limit < 1) throw new RangeError('Invalid cache limit');
        this.limit = limit;
        this.dispose = dispose;
        this.entries = new Map();
    }
    get size() { return this.entries.size; }
    has(key) { return this.entries.has(key); }
    keys() { return [...this.entries.keys()]; }
    values() { return [...this.entries.values()]; }
    set(key, entry) {
        const previous = this.entries.get(key);
        this.entries.delete(key);
        if (previous && previous !== entry) this.dispose(key, previous);
        this.entries.set(key, entry);
        while (this.entries.size > this.limit) this.evict(this.entries.keys().next().value);
    }
    take(key) {
        const entry = this.entries.get(key);
        if (!entry) return null;
        this.entries.delete(key);
        return entry;
    }
    evict(key) {
        const entry = this.take(key);
        if (entry) this.dispose(key, entry);
    }
    clear() {
        for (const key of this.keys()) this.evict(key);
    }
}
