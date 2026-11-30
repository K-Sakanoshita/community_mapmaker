"use strict";

// Keep a window of variable-height rows mounted while preserving the full scroll range.
class ListViewport {
    #pane;
    #group;
    #ids;
    #indices = new Map();
    #mount;
    #unmount;
    #rows = new Map();
    #heights;
    #offsets;
    #estimate = 80;
    #width;
    #addedTabIndex;
    #observer;
    #frame = null;

    constructor(pane, group, ids, mount, unmount, scrollTop) {
        this.#pane = pane;
        this.#group = group;
        this.#ids = ids;
        this.#mount = mount;
        this.#unmount = unmount;
        ids.forEach((id, index) => {
            if (!this.#indices.has(id)) this.#indices.set(id, index);
        });
        this.#heights = new Float64Array(ids.length);
        this.#offsets = new Float64Array(ids.length + 1);
        this.#width = pane.clientWidth;
        this.#addedTabIndex = !pane.hasAttribute("tabindex");
        if (this.#addedTabIndex) pane.tabIndex = 0;
        group.classList.add("virtual-list-rows");
        group.setAttribute("role", "list");
        this.#updateOffsets();
        group.style.paddingBottom = `${this.#offsets[ids.length]}px`;
        pane.scrollTop = scrollTop;
        this.#observer = new ResizeObserver(this.#measure);
        this.#observer.observe(pane);
        pane.addEventListener("scroll", this.#schedule, { passive: true });
        pane.addEventListener("keydown", this.#handleTab);
        this.#render();
    }

    destroy() {
        if (this.#addedTabIndex) this.#pane.removeAttribute("tabindex");
        for (const row of this.#rows.values()) {
            delete row.dataset.virtualIndex;
            row.removeAttribute("role");
            row.removeAttribute("aria-posinset");
            row.removeAttribute("aria-setsize");
        }
        this.#observer.disconnect();
        cancelAnimationFrame(this.#frame);
        this.#pane.removeEventListener("scroll", this.#schedule);
        this.#pane.removeEventListener("keydown", this.#handleTab);
    }

    get startIndex() {
        const { scrollTop, clientHeight, scrollHeight } = this.#pane;
        if (scrollTop < 1) return 0;
        if (scrollTop + clientHeight >= scrollHeight - 1) return this.#ids.length - 1;
        return this.#indexAt(scrollTop + 1);
    }

    scrollTo(id, behavior) {
        const index = this.#indices.get(id);
        if (index === undefined) return false;
        this.#pane.scrollTo({ top: this.#offsets[index], behavior });
        return true;
    }

    #indexAt(top) {
        let start = 0, end = this.#ids.length - 1;
        while (start < end) {
            const middle = Math.floor((start + end) / 2);
            if (this.#offsets[middle + 1] <= top) start = middle + 1;
            else end = middle;
        }
        return start;
    }

    #updateOffsets() {
        for (let index = 0; index < this.#ids.length; index++) {
            this.#offsets[index + 1] = this.#offsets[index] + (this.#heights[index] || this.#estimate);
        }
    }

    #measure = (entries) => {
        const pane = this.#pane;
        if (!pane.clientWidth || !pane.clientHeight) return;
        const top = pane.scrollTop;
        const atEnd = top + pane.clientHeight >= pane.scrollHeight - 1;
        const anchor = this.#indexAt(top);
        const anchorOffset = top - this.#offsets[anchor];
        let changed = false;
        if (this.#width !== pane.clientWidth) {
            this.#width = pane.clientWidth;
            this.#heights.fill(0);
            for (const [index, row] of this.#rows) this.#heights[index] = row.getBoundingClientRect().height;
            changed = true;
        }
        for (const { target, borderBoxSize } of entries) {
            if (target === pane) continue;
            const index = Number(target.dataset.virtualIndex);
            if (this.#rows.get(index) !== target) continue;
            const height = borderBoxSize?.[0]?.blockSize ?? target.getBoundingClientRect().height;
            if (height > 0 && this.#heights[index] !== height) {
                this.#heights[index] = height;
                changed = true;
            }
        }
        if (changed) {
            this.#updateOffsets();
            this.#setPadding();
            const restoredTop = this.#offsets[anchor] + anchorOffset;
            if (atEnd) pane.scrollTop = pane.scrollHeight;
            else if (Math.abs(restoredTop - top) >= 1) pane.scrollTop = restoredTop;
        }
        this.#schedule();
    };

    #schedule = () => {
        if (this.#frame !== null) return;
        this.#frame = requestAnimationFrame(() => {
            this.#frame = null;
            this.#render();
        });
    };

    #setPadding() {
        const first = this.#group.firstElementChild, last = this.#group.lastElementChild;
        if (!first || !last) return;
        const top = this.#offsets[Number(first.dataset.virtualIndex)];
        const bottom = this.#offsets[this.#ids.length] - this.#offsets[Number(last.dataset.virtualIndex) + 1];
        this.#group.style.paddingTop = `${top}px`;
        this.#group.style.paddingBottom = `${bottom}px`;
    }

    #render() {
        const { scrollTop, clientHeight } = this.#pane;
        const buffer = Math.max(320, clientHeight);
        const start = this.#indexAt(Math.max(0, scrollTop - buffer));
        const end = this.#indexAt(scrollTop + clientHeight + buffer);
        for (const [index, row] of this.#rows) {
            if (index >= start && index <= end) continue;
            if (row.contains(document.activeElement)) this.#pane.focus({ preventScroll: true });
            this.#observer.unobserve(row);
            row.remove();
            this.#rows.delete(index);
            this.#unmount(index);
        }
        let next = null;
        for (let index = end; index >= start; index--) {
            let row = this.#rows.get(index);
            if (!row) {
                row = this.#mount(index);
                row.dataset.virtualIndex = index;
                row.setAttribute("role", "listitem");
                row.setAttribute("aria-posinset", String(index + 1));
                row.setAttribute("aria-setsize", String(this.#ids.length));
                this.#rows.set(index, row);
                this.#observer.observe(row);
            }
            if (row.parentNode !== this.#group || row.nextElementSibling !== next) {
                this.#group.insertBefore(row, next);
            }
            next = row;
        }
        this.#setPadding();
    }

    #handleTab = (event) => {
        if (event.key !== "Tab") return;
        const row = event.target.closest("[data-virtual-index]");
        if (!row) return;
        const focusable = "button:not(:disabled), a[href]";
        const controls = row.querySelectorAll(focusable);
        if (event.target !== controls[event.shiftKey ? 0 : controls.length - 1]) return;
        const index = Number(row.dataset.virtualIndex);
        const next = index + (event.shiftKey ? -1 : 1);
        if (next < 0 || next >= this.#ids.length || this.#rows.has(next)) return;
        event.preventDefault();
        this.#pane.scrollTop = this.#offsets[next];
        this.#render();
        const nextControls = this.#rows.get(next)?.querySelectorAll(focusable);
        const target = nextControls?.[event.shiftKey ? nextControls.length - 1 : 0] ?? this.#pane;
        target.focus({ preventScroll: true });
    };
}
