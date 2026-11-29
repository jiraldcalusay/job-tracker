/**
 * Job Tracker page: your job list as an editable table, with columns you can move and resize.
 * Uses icons.js, job.js (clean-up rules), store.js (the list) and export.js (CSV / Excel / copy).
 */
(function () {
    "use strict";

    const $ = (sel, root) => (root || document).querySelector(sel);
    /* the table starts with the most useful columns; exports follow however you arrange it */
    const DEFAULT_ORDER = [
        "company",
        "title",
        "status",
        "dateApplied",
        "interviewDate",
        "salary",
        "workSetup",
        "source",
        "link",
        "contactPerson",
        "contactEmail",
        "notes",
    ];
    /* columns that saved layouts from before them don't have (see readLayout) */
    const ADDED_LATER = ["workSetup"];
    /* the table's layout: column order, widths, hidden columns and row height */
    const defaultLayout = () => ({
        order: DEFAULT_ORDER.slice(),
        widths: {},
        hidden: [],
        compact: false,
        endKey: "",
    });
    const state = {
        jobs: [],
        settings: Object.assign({}, JT_SETTINGS),
        query: "",
        status: null,
        sort: { key: "", dir: 0 },
        selected: new Set(),
        editing: null,
        renderQueued: false,
        renderTimer: null,
        pendingFocus: null,
        pendingImport: [],
        selectAll: null,
        picker: null,
        rowMenu: null,
        layout: defaultLayout(),
        headStale: true,
        dragging: false,
        dragged: false,
    };
    const WIDTHS = {
        company: 230,
        title: 340,
        status: 196,
        dateApplied: 144,
        interviewDate: 154,
        salary: 172,
        workSetup: 148,
        source: 120,
        link: 236,
        contactPerson: 164,
        contactEmail: 214,
        notes: 300,
    };
    /* the checkbox column, the limits when resizing, and the most a double-click widens to (notes can be very long) */
    const SEL_WIDTH = 44;
    const MIN_WIDTH = 64;
    const MAX_WIDTH = 1600;
    const MAX_FIT = 800;
    const LAYOUT_KEY =
        "tableLayout"; /* chrome.storage.local: { order: [field, ...], widths: { field: px }, hidden: [field, ...], compact, endKey } */
    const MENUS = [
        ["#statusBtn", "#statusFilterMenu"],
        ["#viewBtn", "#viewMenu"],
        ["#exportBtn", "#exportMenu"],
    ];
    /* "Add a job" form: [field, columns out of 6] so every row is full */
    const FORM_LAYOUT = [
        ["link", 6],
        ["company", 3],
        ["title", 3],
        ["status", 3],
        ["source", 3],
        ["salary", 3],
        ["workSetup", 3],
        ["dateApplied", 3],
        ["interviewDate", 3],
        ["contactPerson", 3],
        ["contactEmail", 3],
        ["notes", 6],
    ];
    const COLUMN_ICONS = {
        company: "building",
        title: "briefcase",
        source: "globe",
        link: "link",
        salary: "banknote",
        workSetup: "home",
        dateApplied: "calendar",
        status: "status",
        contactPerson: "user",
        contactEmail: "mail",
        interviewDate: "clock",
        notes: "notes",
    };
    const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
    });

    function h(tag, attrs, ...kids) {
        const node = document.createElement(tag);
        Object.entries(attrs || {}).forEach(([k, v]) => {
            if (v == null || v === false) return;
            if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
            else node.setAttribute(k, v === true ? "" : v);
        });
        kids.forEach((c) => {
            if (c != null && c !== false) node.append(c);
        });
        return node;
    }
    const icon = (name, cls) => {
        const svg = jtIcon(name);
        if (cls) svg.setAttribute("class", "icon " + cls);
        return svg;
    };
    const today = () => {
        const d = new Date();
        return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
            .toISOString()
            .slice(0, 10);
    };
    const isWebLink = (s) => /^https?:\/\//i.test(s || "");
    const jobById = (id) => state.jobs.find((j) => j.id === id) || null;
    const fieldOf = (td) => JT_FIELDS.find((f) => f.key === td.dataset.field);
    /* picked from a menu rather than typed */
    const hasMenu = (f) => f.type === "status" || f.type === "choice";
    const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");
    const describe = (j) =>
        [j.title, j.company].filter(Boolean).join(" at ") ||
        j.link ||
        "the job";
    const prettyDate = (v) => {
        const iso = isoDate_(v);
        if (!iso) return v;
        const [y, m, d] = iso.split("-").map(Number);
        return DATE_FORMAT.format(Date.UTC(y, m - 1, d));
    };
    const initials = (name) => {
        const words = String(name || "")
            .split(/\s+/)
            .filter((w) => /[a-z0-9]/i.test(w));
        return words.length
            ? (words[0][0] + (words[1] ? words[1][0] : "")).toUpperCase()
            : "";
    };
    /** The window's visible size, without the page's scrollbars. */
    const viewSize = () => ({
        width: document.documentElement.clientWidth || window.innerWidth,
        height: document.documentElement.clientHeight || window.innerHeight,
    });
    /** Status choices: the usual ones, plus any others your jobs use. */
    function statusOptions() {
        const seen = new Set();
        const out = [];
        JT_STATUSES.concat(state.jobs.map((j) => j.status)).forEach((s) => {
            const v = String(s || "").trim();
            if (v && !seen.has(v.toLowerCase())) {
                seen.add(v.toLowerCase());
                out.push(v);
            }
        });
        return out;
    }

    function visibleJobs() {
        const q = state.query.trim().toLowerCase();
        let list = state.jobs.filter((j) => {
            if (
                state.status !== null &&
                String(j.status || "")
                    .trim()
                    .toLowerCase() !== state.status
            )
                return false;
            return (
                !q ||
                JT_FIELDS.some((f) =>
                    String(j[f.key] || "")
                        .toLowerCase()
                        .includes(q),
                )
            );
        });
        if (state.sort.key) {
            const { key, dir } = state.sort;
            list = list.slice().sort((a, b) => {
                const x = String(a[key] || "");
                const y = String(b[key] || "");
                if (!x !== !y) return x ? -1 : 1; /* blanks last either way */
                return (
                    x.localeCompare(y, undefined, {
                        numeric: true,
                        sensitivity: "base",
                    }) * dir
                );
            });
        }
        return list;
    }

    /* --------------------------------------------------------------- layout */

    const shownKeys = () =>
        state.layout.order.filter((key) => !state.layout.hidden.includes(key));
    const fieldByKey = (key) => JT_FIELDS.find((f) => f.key === key);
    const columns = () => shownKeys().map(fieldByKey);
    const widthOf = (key) => state.layout.widths[key] || WIDTHS[key];
    const clampWidth = (px) =>
        Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, px)));
    const totalWidth = () =>
        shownKeys().reduce((sum, key) => sum + widthOf(key), SEL_WIDTH);
    const lastKey = () => shownKeys()[shownKeys().length - 1];
    /* the last column fills the window until its edge is dragged or fitted (layout.endKey); then the table ends there */
    const endsAtLast = () => state.layout.endKey === lastKey();
    const layoutText = (l) =>
        JSON.stringify([
            l.order,
            DEFAULT_ORDER.map((k) => l.widths[k] || 0),
            DEFAULT_ORDER.filter((k) => l.hidden.includes(k)),
            l.compact,
            l.endKey,
        ]);

    /**
     * The saved layout, ignoring anything unknown; columns it doesn't mention go last, shown.
     * Columns added since layouts were first saved show beside their neighbor instead.
     */
    function readLayout(saved) {
        saved = saved || {};
        const known = (k) => DEFAULT_ORDER.includes(k);
        const order = [
            ...new Set([
                ...(Array.isArray(saved.order) ? saved.order : []).filter(
                    known,
                ),
                ...DEFAULT_ORDER.filter((k) => !ADDED_LATER.includes(k)),
            ]),
        ];
        ADDED_LATER.forEach((key) => {
            if (order.includes(key)) return;
            const before = DEFAULT_ORDER[DEFAULT_ORDER.indexOf(key) - 1];
            order.splice(order.indexOf(before) + 1, 0, key);
        });
        const widths = {};
        Object.entries(saved.widths || {}).forEach(([k, px]) => {
            if (known(k) && Number(px) > 0) widths[k] = clampWidth(Number(px));
        });
        let hidden = order.filter(
            (k) => Array.isArray(saved.hidden) && saved.hidden.includes(k),
        );
        if (hidden.length === order.length)
            hidden = []; /* at least one column shows */
        return {
            order,
            widths,
            hidden,
            compact: saved.compact === true,
            endKey: known(saved.endKey) ? saved.endKey : "",
        };
    }

    function saveLayout() {
        chrome.storage.local.set({ [LAYOUT_KEY]: state.layout });
    }

    /** After moving, hiding or showing columns, or changing the row height: save and redraw. */
    function changeLayout() {
        saveLayout();
        state.headStale = true;
        render();
    }

    function showColumn(key, show) {
        const hidden = new Set(state.layout.hidden);
        if (show) hidden.delete(key);
        else if (shownKeys().length > 1) hidden.add(key);
        state.layout.hidden = state.layout.order.filter((k) => hidden.has(k));
        if (hidden.has(state.sort.key))
            state.sort = {
                key: "",
                dir: 0,
            }; /* don't sort by a column you can't see */
        changeLayout();
    }

    /** The table is as wide as its columns; when the window is wider, a filling last column takes the rest. */
    function sizeTable(atLeast) {
        /* a table that ends at its last column never gets extra width: that would stretch every column */
        $("#grid").style.width =
            Math.max(totalWidth(), (!endsAtLast() && atLeast) || 0) + "px";
    }

    /** Give the table and every column their widths. */
    function applyWidths() {
        const ends = endsAtLast();
        $("#grid").classList.toggle("ends", ends);
        shownKeys().forEach((key) => {
            $('#cols col[data-field="' + key + '"]').style.width =
                key === lastKey() && !ends ? "" : widthOf(key) + "px";
        });
        sizeTable();
    }

    function setWidth(key, px, atLeast) {
        state.layout.widths[key] = clampWidth(px);
        $('#cols col[data-field="' + key + '"]').style.width =
            widthOf(key) + "px";
        sizeTable(atLeast);
    }

    /** The bars at the top and the footer stay put: tell app.css how much room they and the selection bar take. */
    function watchBars() {
        const head = $("#appHead");
        const foot = $("#tableFoot");
        const selection = $("#selectionBar");
        const measure = () => {
            const box = head.getBoundingClientRect();
            if (!box.height) return; /* the page isn't laid out */
            const style = document.documentElement.style;
            style.setProperty("--head-h", box.height + "px");
            style.setProperty("--view-w", box.width + "px");
            style.setProperty(
                "--foot-h",
                foot.getBoundingClientRect().height + "px",
            );
            style.setProperty(
                "--sel-w",
                selection.offsetWidth + "px",
            ); /* messages sit beside it */
        };
        measure();
        if (!window.ResizeObserver) return;
        const watch = new ResizeObserver(
            measure,
        ); /* wrapping, the update bar, the footer or the selection bar showing */
        watch.observe(head);
        watch.observe(foot);
        watch.observe(selection);
    }

    /* --------------------------------------------------------------- render */

    function render() {
        if (state.headStale)
            renderHead(); /* only after sorting or a column change, so headings stay put */
        renderStatusFilter();
        renderRows();
        renderSelection();
    }

    /* a redraw would replace the row being edited, dragged across or right-clicked */
    const busyRows = () => state.editing || state.dragging || state.rowMenu;

    function queueRender() {
        if (busyRows()) {
            state.renderQueued = true;
            return;
        }
        if (state.renderTimer) return;
        state.renderTimer = setTimeout(() => {
            state.renderTimer = null;
            if (busyRows()) state.renderQueued = true;
            else render();
        }, 30);
    }

    function flushRender() {
        if (state.renderQueued) {
            state.renderQueued = false;
            queueRender();
        }
    }

    /** The status filter: a dropdown of the statuses in use, each with how many jobs have it. */
    function renderStatusFilter() {
        const counts = new Map();
        state.jobs.forEach((j) => {
            const k = String(j.status || "")
                .trim()
                .toLowerCase();
            counts.set(k, (counts.get(k) || 0) + 1);
        });
        if (state.status !== null && !counts.get(state.status))
            state.status = null;
        /* value: null shows every job, '' those without a status */
        const choices = [
            { value: null, label: "All statuses", n: state.jobs.length },
        ];
        statusOptions().forEach((s) => {
            const n = counts.get(s.toLowerCase());
            if (n) choices.push({ value: s.toLowerCase(), label: s, n });
        });
        if (counts.get(""))
            choices.push({ value: "", label: "No status", n: counts.get("") });
        const dot = ({ value, label }) =>
            h("span", {
                class:
                    "status-dot " +
                    (value === null
                        ? "blank"
                        : value
                          ? "tone-" + jtToneOf(label)
                          : "none"),
                "aria-hidden": "true",
            });

        const menu = $("#statusFilterMenu");
        const focused = Array.from(menu.querySelectorAll("button")).indexOf(
            document.activeElement,
        );
        const items = choices.map((c) =>
            h(
                "button",
                {
                    type: "button",
                    role: "menuitemradio",
                    "aria-checked": String(state.status === c.value),
                    onclick: () => chooseStatus(c.value),
                },
                dot(c),
                h("span", {}, c.label),
                h("span", { class: "n" }, String(c.n)),
                icon("check", "check"),
            ),
        );
        if (items.length > 1)
            items.splice(
                1,
                0,
                h("div", { class: "menu-sep", role: "separator" }),
            );
        menu.replaceChildren(...items);
        if (focused >= 0) {
            /* the jobs changed while it was open */
            const buttons = menu.querySelectorAll("button");
            buttons[Math.min(focused, buttons.length - 1)].focus({
                preventScroll: true,
            });
        }

        const current =
            choices.find((c) => c.value === state.status) || choices[0];
        $("#statusBtnValue").replaceChildren(
            current.value === null ? icon("filter") : dot(current),
            h("span", {}, current.label),
        );
        $("#statusBtn").setAttribute(
            "aria-label",
            "Filter by status: " + current.label,
        );
        $("#statusFilter").hidden = !state.jobs.length;
    }

    function chooseStatus(value) {
        state.status = value;
        closeMenus();
        render();
        $("#statusBtn").focus();
    }

    function onStatusFilterKey(e) {
        if (moveInMenu($("#statusFilterMenu"), e)) return;
        if (e.key === "Escape") {
            e.preventDefault();
            closeMenus();
            $("#statusBtn").focus();
        } else if (e.key === "Tab") {
            $("#statusBtn").focus();
            closeMenus();
        } /* Tab carries on from the button */ else if (e.key === "Delete")
            e.preventDefault(); /* not "delete the selected rows" while choosing */
    }

    /** Up, Down, Home and End move between a menu's choices. */
    function moveInMenu(menu, e) {
        const items = Array.from(menu.querySelectorAll("button"));
        const i = items.indexOf(document.activeElement);
        const to = {
            ArrowDown: i + 1,
            ArrowUp: i < 0 ? -1 : i - 1,
            Home: 0,
            End: -1,
        }[e.key];
        if (to === undefined) return false;
        e.preventDefault();
        items[(to + items.length) % items.length].focus();
        return true;
    }

    /** "How to add jobs" says when saving on Apply is switched off. */
    function renderHelp() {
        $("#helpApplyOff").hidden = !!state.settings.autoOnApply;
    }

    /** The View menu: which columns show, and the row height. Updated in place, so keyboard focus stays. */
    function renderViewMenu() {
        const list = $("#columnList");
        if (list.dataset.order !== state.layout.order.join()) {
            list.dataset.order = state.layout.order.join();
            list.replaceChildren(
                ...state.layout.order.map((key) =>
                    h(
                        "label",
                        { class: "menu-check" },
                        h("input", {
                            type: "checkbox",
                            value: key,
                            onchange: (e) => showColumn(key, e.target.checked),
                        }),
                        icon(COLUMN_ICONS[key]),
                        h(
                            "span",
                            {},
                            JT_FIELDS.find((f) => f.key === key).label,
                        ),
                    ),
                ),
            );
        }
        const shown = shownKeys();
        list.querySelectorAll("input").forEach((box) => {
            box.checked = shown.includes(box.value);
            box.disabled =
                box.checked &&
                shown.length === 1; /* the table keeps at least one column */
        });
        const hidden = state.layout.hidden.length;
        $("#showAllColumns").hidden = !hidden;
        $("#rowHeight")
            .querySelectorAll("button")
            .forEach((b) =>
                b.setAttribute(
                    "aria-pressed",
                    String(
                        (b.dataset.rows === "compact") === state.layout.compact,
                    ),
                ),
            );
    }

    function renderHead() {
        const cols = columns();
        $("#grid").classList.toggle("compact", state.layout.compact);
        renderViewMenu();
        $("#cols").replaceChildren(
            h("col", { style: "width:" + SEL_WIDTH + "px" }),
            ...cols.map((f) => h("col", { "data-field": f.key })),
        );
        applyWidths();
        const all = h("input", {
            type: "checkbox",
            "aria-label": "Select all shown jobs",
            onchange: (e) => selectAllShown(e.target.checked),
        });
        state.selectAll = all;
        const head = [h("th", { class: "c-sel" }, tickArea(all))];
        cols.forEach((f, i) => {
            const on = state.sort.key === f.key;
            /* z-index falls from left to right, so each resize handle can overlap the next heading */
            head.push(
                h(
                    "th",
                    {
                        "data-field": f.key,
                        style: "z-index:" + (3 + cols.length - i),
                        "aria-sort": on
                            ? state.sort.dir > 0
                                ? "ascending"
                                : "descending"
                            : "none",
                    },
                    h(
                        "button",
                        {
                            type: "button",
                            class: "th",
                            title: "Sort by " + f.label + " (drag to move)",
                            onpointerdown: (e) => startMove(e, f),
                            onclick: (e) => {
                                if (!(e.detail && state.dragged))
                                    toggleSort(f.key);
                            },
                        } /* letting go after a drag doesn't sort */,
                        icon(COLUMN_ICONS[f.key], "col-icon"),
                        h("span", {}, f.label),
                        icon(
                            on
                                ? state.sort.dir > 0
                                    ? "chevronUp"
                                    : "chevronDown"
                                : "chevronsUpDown",
                            "sort",
                        ),
                    ),
                    h("span", {
                        class: "resizer",
                        title: "Drag to resize, double-click to fit",
                        onpointerdown: (e) => startResize(e, f.key),
                        ondblclick: () => fitColumn(f.key),
                    }),
                ),
            );
        });
        $("#headRow").replaceChildren(...head);
        state.headStale = false;
    }

    function renderRows() {
        const list = visibleJobs();
        const cols = columns();
        const focus = rememberFocus();
        $("#rows").replaceChildren(...list.map((job) => rowFor(job, cols)));
        restoreFocus(focus);
        const empty = $("#empty");
        const has = state.jobs.length > 0;
        $("#gridWrap").hidden = !has;
        $("#tableFoot").hidden = !has;
        $("#countNote").hidden = !has;
        if (!has) {
            empty.hidden = false;
            empty.className = "empty";
            empty.replaceChildren(
                h("div", { class: "empty-icon" }, icon("inbox")),
                h("h2", {}, "No jobs yet"),
                h(
                    "p",
                    {},
                    "Jobs you save show up here. Add your first one in any of these ways:",
                ),
                h(
                    "div",
                    { class: "ways" },
                    h(
                        "div",
                        { class: "way" },
                        icon("pointer"),
                        h(
                            "span",
                            {},
                            "Click Apply on JobStreet, Indeed, LinkedIn or a company career site.",
                        ),
                    ),
                    h(
                        "div",
                        { class: "way" },
                        icon("menu"),
                        h(
                            "span",
                            {},
                            "Right-click a job page and choose Job Tracker > Add this job.",
                        ),
                    ),
                ),
                h(
                    "div",
                    { class: "empty-actions" },
                    h(
                        "button",
                        {
                            type: "button",
                            class: "btn btn-secondary",
                            onclick: () => $("#importFile").click(),
                        },
                        icon("upload"),
                        "Import CSV",
                    ),
                    h(
                        "button",
                        {
                            type: "button",
                            class: "btn btn-secondary",
                            onclick: openJobDialog,
                        },
                        icon("plus"),
                        "Add manually",
                    ),
                ),
                h(
                    "p",
                    { class: "fine" },
                    "Moving from Google Sheets? In your sheet choose File > Download > Comma-separated values (.csv), then Import CSV.",
                ),
            );
        } else if (!list.length) {
            empty.hidden = false;
            empty.className = "no-match";
            empty.replaceChildren(
                h("span", {}, "No jobs match your search or filter. "),
                h(
                    "button",
                    {
                        type: "button",
                        class: "link-btn",
                        onclick: () => {
                            state.query = "";
                            state.status = null;
                            $("#search").value = "";
                            render();
                        },
                    },
                    "Show all jobs",
                ),
            );
        } else {
            empty.hidden = true;
        }
        $("#countNote").textContent =
            list.length === state.jobs.length
                ? plural(list.length, "job")
                : "Showing " +
                  list.length +
                  " of " +
                  plural(state.jobs.length, "job");
        const shown = list.filter((j) => state.selected.has(j.id)).length;
        if (state.selectAll) {
            state.selectAll.checked = !!list.length && shown === list.length;
            state.selectAll.indeterminate = shown > 0 && shown < list.length;
        }
        if (state.pendingFocus) {
            const tr = rowEl(state.pendingFocus);
            if (tr) {
                state.pendingFocus = null;
                if (tr.scrollIntoView) tr.scrollIntoView({ block: "center" });
            }
        }
    }

    function rowEl(id) {
        return (
            Array.from($("#rows").children).find(
                (tr) => tr.dataset.id === id,
            ) || null
        );
    }

    /** A checkbox in a cell that is clickable all over, with a gray circle on hover. */
    const tickArea = (box) => h("label", { class: "tick" }, box);

    function rowFor(job, cols) {
        const box = h("input", {
            type: "checkbox",
            "aria-label": "Select " + describe(job),
            onchange: (e) => toggleSelect(job.id, e.target.checked),
        });
        box.checked = state.selected.has(job.id);
        return h(
            "tr",
            {
                "data-id": job.id,
                class: state.selected.has(job.id) ? "selected" : null,
            },
            h("td", { class: "c-sel" }, tickArea(box)),
            ...cols.map((f) =>
                h(
                    "td",
                    {
                        class: "cell " + (f.type || "text"),
                        tabindex: "-1",
                        "data-field": f.key,
                        "aria-haspopup": hasMenu(f) ? "menu" : null,
                    },
                    display(job, f),
                ),
            ),
        );
    }

    const statusPill = (status) =>
        h(
            "span",
            { class: "pill tone-" + jtToneOf(status) },
            h("span", {}, status),
        );

    function display(job, f) {
        const v = String(job[f.key] || "");
        if (f.type === "status")
            return v
                ? h("span", { class: "v" }, statusPill(v))
                : h("span", { class: "v missing" }, "Set status");
        if (f.type === "link" && isWebLink(v)) {
            const u = parseUrl_(v);
            const text = u
                ? u.host.replace(/^www\./, "") +
                  (u.path.length > 1 ? u.path : "")
                : v;
            return h(
                "span",
                { class: "v", title: v },
                h(
                    "a",
                    {
                        class: "link",
                        href: v,
                        target: "_blank",
                        rel: "noopener",
                    },
                    h("span", {}, text),
                    icon("external"),
                ),
            );
        }
        if (f.key === "company") {
            return h(
                "span",
                {
                    class: "v company" + (v ? "" : " missing"),
                    "data-initials": v ? initials(v) : "?",
                    style: "--hue:" + jtHueOf(v),
                    title: v.length > 24 ? v : null,
                },
                v || "Add company",
            );
        }
        if (!v && f.key === "title")
            return h("span", { class: "v missing" }, "Add job title");
        const shown = f.type === "date" ? prettyDate(v) : v;
        return h(
            "span",
            { class: "v", title: v.length > 24 ? v : null },
            shown,
        );
    }

    function rememberFocus() {
        const td =
            document.activeElement && document.activeElement.closest
                ? document.activeElement.closest("td.cell")
                : null;
        return td && td.parentElement
            ? { id: td.parentElement.dataset.id, field: td.dataset.field }
            : null;
    }

    function restoreFocus(f) {
        if (!f) return;
        const tr = rowEl(f.id);
        const td = tr && tr.querySelector('td[data-field="' + f.field + '"]');
        if (td) td.focus({ preventScroll: true });
    }

    function toggleSort(key) {
        const s = state.sort;
        if (s.key !== key) {
            s.key = key;
            s.dir = 1;
        } else if (s.dir === 1) {
            s.dir = -1;
        } else {
            s.key = "";
            s.dir = 0;
        }
        state.headStale = true;
        render();
    }

    /* ------------------------------------------- moving and resizing columns */

    /**
     * Follow the mouse from a press until the button is let go. `move` runs on every movement,
     * then `done(keep)` once; keep is false if Esc or switching windows cancelled it.
     */
    function trackPointer(move, done) {
        const listeners = {
            pointermove: (e) => (e.buttons ? move(e) : end(true)),
            pointerup: () => end(true),
            pointercancel: () => end(false),
            blur: () => end(false),
            keydown: (e) => {
                if (e.key === "Escape") {
                    e.preventDefault();
                    end(false);
                }
            },
        };
        function end(keep) {
            Object.entries(listeners).forEach(([type, fn]) =>
                window.removeEventListener(type, fn),
            );
            done(keep);
        }
        Object.entries(listeners).forEach(([type, fn]) =>
            window.addEventListener(type, fn),
        );
    }

    /** Dragging a heading moves its column; a plain click still sorts. */
    function startMove(e, f) {
        if (e.button !== 0 || e.pointerType === "touch" || state.dragging)
            return;
        const startX = e.clientX;
        let drag = null;
        state.dragged = false;
        trackPointer(
            (ev) => {
                if (!drag && Math.abs(ev.clientX - startX) < 5) return;
                drag = drag || beginMove(f);
                drag.x = ev.clientX;
                drag.y = ev.clientY;
                showDrop(drag);
            },
            (keep) => {
                if (drag) endMove(drag, keep);
            },
        );
    }

    const cellsOf = (key) =>
        document.querySelectorAll(
            '#grid th[data-field="' +
                key +
                '"], #grid td[data-field="' +
                key +
                '"]',
        );

    function beginMove(f) {
        state.dragging = state.dragged = true;
        const drag = {
            key: f.key,
            x: 0,
            y: 0,
            to: null,
            frame: 0,
            ghost: h(
                "div",
                { class: "col-ghost", "aria-hidden": "true" },
                icon(COLUMN_ICONS[f.key]),
                f.label,
            ),
            line: h("div", { class: "drop-line", "aria-hidden": "true" }),
        };
        document.body.append(drag.ghost, drag.line);
        document.body.classList.add("col-moving");
        cellsOf(f.key).forEach((cell) => cell.classList.add("moving"));
        const tick = () => {
            autoScroll(drag);
            drag.frame = requestAnimationFrame(tick);
        };
        drag.frame = requestAnimationFrame(tick);
        return drag;
    }

    /** Whether letting go now would move the column: dropping it just before or after itself wouldn't. */
    const wouldMove = (drag) => {
        const from = shownKeys().indexOf(
            drag.key,
        ); /* drag.to counts the columns on screen */
        return drag.to !== from && drag.to !== from + 1;
    };

    /**
     * The column goes before the first one whose middle is right of the mouse. The line marks that
     * place, and shows only when it is somewhere new.
     */
    function showDrop(drag) {
        const boxes = Array.from(
            document.querySelectorAll("#headRow th[data-field]"),
            (th) => th.getBoundingClientRect(),
        );
        const found = boxes.findIndex((b) => drag.x < b.left + b.width / 2);
        drag.to = found < 0 ? boxes.length : found;
        drag.line.hidden = !wouldMove(drag);
        const edge =
            drag.to < boxes.length
                ? boxes[drag.to].left
                : boxes[boxes.length - 1].right;
        /* from the headings down to the last row, or to the footer */
        const bottom = Math.min(
            $("#grid").getBoundingClientRect().bottom,
            $("#tableFoot").getBoundingClientRect().top,
        );
        drag.line.style.left =
            Math.min(viewSize().width - 3, Math.max(SEL_WIDTH, edge - 2)) +
            "px";
        drag.line.style.top = boxes[0].top + "px";
        drag.line.style.height = Math.max(0, bottom - boxes[0].top) + "px";
        drag.ghost.style.transform =
            "translate(" + (drag.x + 14) + "px, " + (drag.y + 14) + "px)";
    }

    /** Dragging near either side of the window scrolls the page, so a column can travel the whole way. */
    function autoScroll(drag) {
        const pastLeft = SEL_WIDTH + 48 - drag.x;
        const pastRight = drag.x - (viewSize().width - 48);
        const step =
            pastLeft > 0
                ? -Math.min(24, Math.ceil(pastLeft / 3))
                : pastRight > 0
                  ? Math.min(24, Math.ceil(pastRight / 3))
                  : 0;
        if (!step) return;
        const before = window.scrollX;
        window.scrollBy(step, 0);
        if (window.scrollX !== before) showDrop(drag);
    }

    function endMove(drag, keep) {
        cancelAnimationFrame(drag.frame);
        drag.ghost.remove();
        drag.line.remove();
        document.body.classList.remove("col-moving");
        cellsOf(drag.key).forEach((cell) => cell.classList.remove("moving"));
        state.dragging = false;
        if (keep && wouldMove(drag)) moveColumn(drag.key, shownKeys()[drag.to]);
        flushRender();
    }

    /** Put a column in front of another one, or last when there's none. */
    function moveColumn(key, before) {
        const order = state.layout.order.filter((k) => k !== key);
        order.splice(before ? order.indexOf(before) : order.length, 0, key);
        state.layout.order = order;
        changeLayout();
    }

    /** Drag a column's right edge to resize it, as in a spreadsheet. */
    function startResize(e, key) {
        if (e.button !== 0 || state.dragging) return;
        e.preventDefault(); /* no text selection while dragging */
        state.dragging = true;
        if (state.editing) commitEdit();
        const handle = e.currentTarget;
        const last = key === lastKey();
        const before = {
            width: state.layout.widths[key],
            endKey: state.layout.endKey,
        };
        /* a filling last column shows wider than its own width: start from what's on screen */
        const startWidth =
            (last && handle.parentElement.getBoundingClientRect().width) ||
            widthOf(key);
        const startTotal = totalWidth();
        const startX = e.clientX;
        let x = startX;
        let extra = 0; /* width added by holding the last column's edge at the side of the window */
        let moved = false;
        let frame = 0;
        /* nor does the page get narrower until release, so it doesn't scroll back under the mouse */
        const sheet = $(".job-table");
        const sheetWidth = sheet.getBoundingClientRect().width;
        sheet.style.minWidth = sheetWidth ? sheetWidth + "px" : "";
        handle.classList.add("active");
        document.body.classList.add("col-resizing");
        const resize = () => {
            if (last) {
                state.layout.endKey = key;
                $("#grid").classList.add("ends");
            }
            setWidth(
                key,
                startWidth + x - startX + extra,
                startTotal,
            ); /* the table doesn't shrink yet either */
        };
        /* the last column's edge can't be dragged past the window, so holding it there widens and scrolls */
        const push = () => {
            if (
                x > startX &&
                x > viewSize().width - 8 &&
                widthOf(key) < MAX_WIDTH
            ) {
                extra += 12;
                resize();
                window.scrollBy(12, 0);
            }
            frame = requestAnimationFrame(push);
        };
        if (last) frame = requestAnimationFrame(push);
        trackPointer(
            (ev) => {
                x = ev.clientX;
                moved = moved || x !== startX;
                if (moved)
                    resize(); /* a press without moving changes nothing (it may be a double-click) */
            },
            (keep) => {
                cancelAnimationFrame(frame);
                state.dragging = false;
                handle.classList.remove("active");
                document.body.classList.remove("col-resizing");
                sheet.style.minWidth = "";
                if (!keep) {
                    if (before.width) state.layout.widths[key] = before.width;
                    else delete state.layout.widths[key];
                    state.layout.endKey = before.endKey;
                }
                applyWidths();
                if (
                    state.layout.widths[key] !== before.width ||
                    state.layout.endKey !== before.endKey
                )
                    saveLayout();
                flushRender();
            },
        );
    }

    /** Double-click on a column's right edge: as wide as its longest entry shown, or its heading. */
    function fitColumn(key) {
        const parts = Array.from(
            document.querySelectorAll(
                '#headRow th[data-field="' +
                    key +
                    '"] .th, #rows td[data-field="' +
                    key +
                    '"] > .v',
            ),
        );
        parts.forEach((el) => {
            el.style.width = "max-content";
        });
        const widest = Math.max(
            0,
            ...parts.map((el) => el.getBoundingClientRect().width),
        );
        parts.forEach((el) => {
            el.style.width = "";
        });
        if (!widest) return; /* the page isn't laid out */
        if (key === lastKey()) state.layout.endKey = key;
        setWidth(
            key,
            Math.min(MAX_FIT, Math.ceil(widest) + 1),
        ); /* 1px for the column's border */
        applyWidths();
        saveLayout();
    }

    /* -------------------------------------------------------------- editing */

    function startEdit(td, typed) {
        if (state.editing) commitEdit();
        const id = td.parentElement.dataset.id;
        const job = jobById(id);
        const f = fieldOf(td);
        if (!job || !f) return;
        if (hasMenu(f)) {
            openChoiceMenu(td, job, f);
            return;
        }
        let editor;
        if (f.type === "long") {
            editor = h("textarea", {
                class: "float-editor",
                "aria-label": f.label,
            });
        } else {
            editor = h("input", {
                class: "editor",
                type: f.type === "date" ? "date" : "text",
                "aria-label": f.label,
                spellcheck:
                    f.type === "link" || f.type === "email" ? "false" : null,
            });
        }
        editor.value =
            typed != null && f.type !== "date" ? typed : job[f.key] || "";
        td.classList.add("editing");
        state.editing = { td, id, f, editor, original: job[f.key] || "" };
        if (f.type === "long") state.editing.close = floatOver(editor, td);
        else td.replaceChildren(editor);
        editor.addEventListener("keydown", onEditorKey);
        editor.addEventListener("blur", () => {
            if (state.editing && state.editing.editor === editor) commitEdit();
        });
        editor.focus();
        if (typed == null && editor.select && f.type !== "date")
            editor.select();
    }

    /**
     * Notes are written in a box over the page, lined up with the cell: inside the row it would
     * stretch it. It follows the cell as you scroll, between the bars and the footer. Returns how
     * to remove it.
     */
    function floatOver(editor, cell) {
        const place = () => {
            const r = cell.getBoundingClientRect();
            const view = viewSize();
            const width = Math.min(
                Math.max(cell.clientWidth, 240),
                view.width - 16,
            );
            editor.style.width = width + "px";
            const height = editor.offsetHeight;
            const maxTop =
                view.height -
                $("#tableFoot").offsetHeight -
                4 -
                height; /* clear of the footer */
            const minTop = Math.max(
                8,
                Math.min($("#appHead").offsetHeight + 4, maxTop),
            ); /* and of the bars */
            /* down from the cell's top, or up from its bottom when there isn't room below */
            const top = r.top > maxTop ? r.bottom - height : r.top;
            editor.style.top = Math.max(minTop, Math.min(top, maxTop)) + "px";
            editor.style.left =
                Math.max(8, Math.min(r.left, view.width - width)) +
                "px"; /* the last column runs to the edge */
        };
        document.body.append(editor);
        place();
        document.addEventListener("scroll", place, true);
        window.addEventListener("resize", place);
        return () => {
            document.removeEventListener("scroll", place, true);
            window.removeEventListener("resize", place);
            editor.remove();
        };
    }

    /**
     * The menu used instead of the browser's dropdown: statuses by default (or `choices`), each
     * drawn by `show` (with its color by default). Arrows, Home and End move between them;
     * `escape` and `tab` handle those keys.
     */
    function choiceMenu(
        label,
        current,
        pick,
        { escape, tab },
        show = statusPill,
        choices = statusOptions(),
    ) {
        const now = String(current || "")
            .trim()
            .toLowerCase();
        const onkeydown = (e) => {
            if (moveInMenu(menu, e)) return;
            if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                escape();
            } else if (e.key === "Tab") tab(e);
        };
        const menu = h("div", {
            class: "menu menu-float",
            role: "menu",
            tabindex: "-1",
            "aria-label": label,
            onkeydown,
        });
        const item = (value, content) => {
            const on = value.toLowerCase() === now;
            return h(
                "button",
                {
                    type: "button",
                    role: "menuitemradio",
                    "aria-checked": String(on),
                    "data-status": value,
                    onclick: () => pick(value),
                },
                content,
                on ? icon("check", "check") : null,
            );
        };
        menu.append(...choices.map((s) => item(s, show(s))));
        return { menu, item };
    }

    const focusChoice = (menu) =>
        (
            menu.querySelector('[aria-checked="true"]') ||
            menu.querySelector("button")
        ).focus({ preventScroll: true });

    /** A status or choice cell's menu. It counts as editing the cell: the list waits to redraw until it closes, and `value` is what gets saved. */
    function openChoiceMenu(td, job, f) {
        const status = f.type === "status";
        const { menu, item } = choiceMenu(
            f.label + " of " + describe(job),
            job[f.key],
            (value) => {
                menu.value = value;
                commitEdit();
                td.focus();
            },
            {
                escape: cancelEdit,
                tab: (e) => {
                    e.preventDefault();
                    commitEdit(e.shiftKey ? "left" : "right");
                },
            },
            status ? statusPill : (s) => h("span", {}, s),
            status ? statusOptions() : f.options,
        );
        menu.append(
            h("div", { class: "menu-sep", role: "separator" }),
            item(
                "",
                status
                    ? h("span", { class: "pill menu-none" }, "No status")
                    : h("span", { class: "menu-blank" }, "Not set"),
            ),
        );
        menu.value = job[f.key] || "";
        document.body.append(menu);
        td.classList.add("menu-open");
        state.editing = {
            td,
            id: job.id,
            f,
            editor: menu,
            menu,
            original: job[f.key] || "",
            close: () => {
                menu.remove();
                td.classList.remove("menu-open");
            },
        };
        /* as wide as the cell, but not wider than the column itself: as the last column it is stretched */
        placeMenu(menu, td, Math.min(td.clientWidth, widthOf(f.key)));
        focusChoice(menu);
    }

    /** Settings > Status for new jobs: the same menu under its button, with plain labels. */
    function toggleDefaultStatusMenu() {
        if (state.picker) {
            closeDefaultStatusMenu();
            return;
        }
        const button = $("#setStatus");
        const back = () => closeDefaultStatusMenu(true);
        const { menu } = choiceMenu(
            "Status for new jobs",
            state.settings.defaultStatus,
            (value) => {
                back();
                state.settings.defaultStatus = value;
                renderDefaultStatus();
                chrome.storage.sync.set({ defaultStatus: value });
            },
            { escape: back, tab: back },
            (s) => h("span", {}, s),
        );
        /* inside the dialog: an open dialog covers everything outside it */
        $("#settingsDialog").append(menu);
        placeMenu(menu, button, button.offsetWidth);
        state.picker = menu;
        button.setAttribute("aria-expanded", "true");
        focusChoice(menu);
    }

    function closeDefaultStatusMenu(focusButton) {
        if (!state.picker) return;
        state.picker.remove();
        state.picker = null;
        $("#setStatus").setAttribute("aria-expanded", "false");
        if (focusButton) $("#setStatus").focus();
    }

    function renderDefaultStatus() {
        $("#setStatusValue").textContent = state.settings.defaultStatus;
    }

    /** Lined up with the left and right edges of `anchor`, under it, or above when there isn't room below. */
    function placeMenu(menu, anchor, width) {
        /* measure it at its full size: as wide as the anchor, unless that is too narrow for the labels */
        Object.assign(menu.style, {
            left: "0px",
            top: "0px",
            minWidth: Math.max(180, width) + "px",
        });
        const r = anchor.getBoundingClientRect();
        const height = menu.offsetHeight;
        const view = viewSize();
        let top = r.bottom + 2;
        if (top + height > view.height - 8)
            top =
                r.top - 2 - height >= 8
                    ? r.top - 2 - height
                    : Math.max(8, view.height - 8 - height);
        menu.style.top = top + "px";
        menu.style.left =
            Math.max(8, Math.min(r.left, view.width - menu.offsetWidth)) +
            "px"; /* flush with an edge cell */
    }

    function onEditorKey(e) {
        const ed = state.editing;
        if (!ed) return;
        if (e.key === "Escape") {
            e.preventDefault();
            cancelEdit();
        } else if (e.key === "Enter" && !(ed.f.type === "long" && e.shiftKey)) {
            e.preventDefault();
            commitEdit("down");
        } else if (e.key === "Tab") {
            e.preventDefault();
            commitEdit(e.shiftKey ? "left" : "right");
        }
    }

    async function commitEdit(move) {
        const ed = state.editing;
        if (!ed) return;
        state.editing = null;
        if (ed.close) ed.close();
        const value = ed.editor.value.trim();
        const job = jobById(ed.id);
        ed.td.classList.remove("editing");
        if (job && value !== ed.original)
            job[ed.f.key] =
                value; /* shows right away; storage confirms below */
        ed.td.replaceChildren(display(job || {}, ed.f));
        if (move) moveFrom(ed.td, move);
        if (job && value !== ed.original) {
            try {
                await jtUpdateJob(ed.id, { [ed.f.key]: value });
            } catch (err) {
                toast(err.message, { kind: "error" });
            }
        }
        flushRender();
    }

    function cancelEdit() {
        const ed = state.editing;
        if (!ed) return;
        state.editing = null;
        if (ed.close) ed.close();
        ed.td.classList.remove("editing");
        ed.td.replaceChildren(display(jobById(ed.id) || {}, ed.f));
        ed.td.focus();
        flushRender();
    }

    function moveFrom(td, dir) {
        const tr = td.parentElement;
        if (!tr) return;
        const cells = Array.from(tr.querySelectorAll("td.cell"));
        const i = cells.indexOf(td);
        let target = null;
        if (dir === "left") target = cells[i - 1];
        else if (dir === "right") target = cells[i + 1];
        else {
            const next =
                dir === "up"
                    ? tr.previousElementSibling
                    : tr.nextElementSibling;
            if (next) target = next.querySelectorAll("td.cell")[i];
        }
        const to = target || td;
        /* scroll just enough to show it, clear of the bars (see scroll-margin in app.css) */
        to.focus({ preventScroll: true });
        if (to.scrollIntoView)
            to.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    function onGridKey(e) {
        if (state.editing) return;
        const td = e.target.closest ? e.target.closest("td.cell") : null;
        if (!td || e.target !== td) return;
        const moves = {
            ArrowUp: "up",
            ArrowDown: "down",
            ArrowLeft: "left",
            ArrowRight: "right",
        };
        if (e.key === "Enter" || e.key === "F2") {
            e.preventDefault();
            startEdit(td);
        } else if (moves[e.key]) {
            e.preventDefault();
            moveFrom(td, moves[e.key]);
        } else if (
            e.key.length === 1 &&
            !e.ctrlKey &&
            !e.metaKey &&
            !e.altKey
        ) {
            const f = fieldOf(td);
            if (f.type !== "date" && !hasMenu(f)) {
                e.preventDefault();
                startEdit(td, e.key);
            }
        }
    }

    /* ------------------------------------------------------- select/delete */

    function toggleSelect(id, on) {
        if (on) state.selected.add(id);
        else state.selected.delete(id);
        const tr = rowEl(id);
        if (tr) tr.classList.toggle("selected", on);
        renderSelection();
        const list = visibleJobs();
        const shown = list.filter((j) => state.selected.has(j.id)).length;
        state.selectAll.checked = !!list.length && shown === list.length;
        state.selectAll.indeterminate = shown > 0 && shown < list.length;
    }

    function selectAllShown(on) {
        visibleJobs().forEach((j) =>
            on ? state.selected.add(j.id) : state.selected.delete(j.id),
        );
        renderRows();
        renderSelection();
    }

    function clearSelection() {
        state.selected.clear();
        render();
    }

    /** Row shortcuts leave text fields, cell editors and dialogs in charge of their keys. */
    function onSelectionKey(e) {
        if (
            e.defaultPrevented ||
            e.isComposing ||
            !state.selected.size ||
            state.editing ||
            state.dragging ||
            state.rowMenu ||
            $("dialog[open]")
        )
            return;
        const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
        const copy =
            (e.ctrlKey || e.metaKey) &&
            !e.altKey &&
            !e.shiftKey &&
            e.key.toLowerCase() === "c";
        const clear = plain && e.key === "Escape";
        const remove = plain && e.key === "Delete" && !e.repeat;
        if (!copy && !clear && !remove) return;
        const target = e.target.closest ? e.target : document.activeElement;
        if (
            target &&
            (target.isContentEditable ||
                target.closest(
                    'input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable]:not([contenteditable="false"])',
                ))
        )
            return;
        const selection = window.getSelection();
        if (copy && selection && !selection.isCollapsed) return;
        e.preventDefault();
        if (clear) clearSelection();
        else if (remove) removeJobs(Array.from(state.selected));
        else exportAs("copy");
    }

    function renderSelection() {
        Array.from(state.selected).forEach((id) => {
            if (!jobById(id)) state.selected.delete(id);
        });
        const n = state.selected.size;
        $("#selectionBar").hidden = !n;
        $("#selCount").textContent = n + " selected";
        $("#selSheet").hidden = !state.settings.appUrl;
        $("#sendSheetItem").hidden = !state.settings.appUrl;
    }

    async function removeJobs(ids) {
        if (!ids.length) return;
        const gone = await jtDeleteJobs(ids);
        ids.forEach((id) => state.selected.delete(id));
        toast(
            gone.length === 1
                ? "Deleted " + describe(gone[0]) + "."
                : "Deleted " + plural(gone.length, "job") + ".",
            { kind: "deleted", action: "Undo", run: () => jtRestoreJobs(gone) },
        );
    }

    /* ------------------------------------------------------- the row menu */

    /**
     * Right-click on a row (or the Menu key or Shift+F10 on a cell): Copy and Delete, for that
     * row, or for every checked row when it is one of them. Links and text boxes keep the
     * browser's own menu.
     */
    function onRowMenu(e) {
        if (
            e.target.closest(
                'a, input:not([type="checkbox"]), textarea, select',
            )
        )
            return;
        const tr = e.target.closest("tr");
        const job = tr && jobById(tr.dataset.id);
        if (!job) return;
        e.preventDefault();
        openRowMenu(job, tr, e);
    }

    function openRowMenu(job, tr, e) {
        if (state.editing) commitEdit(); /* an open status menu */
        closeRowMenu();
        closeMenus();
        const ids = state.selected.has(job.id)
            ? state.jobs
                  .filter((j) => state.selected.has(j.id))
                  .map((j) => j.id)
            : [job.id];
        const rows = ids.length > 1 ? " " + ids.length + " rows" : "";
        const cell = e.target.closest("td.cell");
        /* closing it puts the focus back where it came from */
        const back = () => {
            closeRowMenu();
            if (cell && cell.isConnected) cell.focus({ preventScroll: true });
        };
        const item = (name, label, run, kind) =>
            h(
                "button",
                {
                    type: "button",
                    role: "menuitem",
                    class: kind,
                    onclick: () => {
                        back();
                        run();
                    },
                },
                icon(name),
                label + rows,
            );
        const menu = h(
            "div",
            {
                class: "menu row-menu",
                role: "menu",
                tabindex: "-1",
                "aria-label": "Actions for " + (rows.trim() || describe(job)),
                oncontextmenu: (event) => event.preventDefault(),
                onkeydown: (event) => {
                    if (moveInMenu(menu, event)) return;
                    if (event.key !== "Escape" && event.key !== "Tab") return;
                    event.preventDefault();
                    event.stopPropagation();
                    back();
                },
            },
            item("copy", "Copy", () =>
                copyRows(ids.map(jobById).filter(Boolean)),
            ),
            item("trash", "Delete", () => removeJobs(ids), "danger"),
        );
        tr.classList.add("context"); /* gray, like a hovered row */
        document.body.append(menu);
        state.rowMenu = { menu, tr };
        placeAtPointer(menu, e, cell || tr);
        menu.querySelector("button").focus({ preventScroll: true });
    }

    /** At the pointer, or on its other side where the window ends; under `from` if there is no pointer. */
    function placeAtPointer(menu, e, from) {
        let { clientX: x, clientY: y } = e;
        if (!x && !y) ({ left: x, bottom: y } = from.getBoundingClientRect());
        Object.assign(menu.style, { left: "0px", top: "0px" });
        const view = viewSize();
        if (x + menu.offsetWidth > view.width - 8) x -= menu.offsetWidth;
        if (y + menu.offsetHeight > view.height - 8) y -= menu.offsetHeight;
        menu.style.left = Math.max(8, x) + "px";
        menu.style.top = Math.max(8, y) + "px";
    }

    function closeRowMenu() {
        const open = state.rowMenu;
        if (!open) return;
        state.rowMenu = null;
        open.menu.remove();
        open.tr.classList.remove("context");
        flushRender();
    }

    /* ------------------------------------------------------------ adding */

    function openJobDialog() {
        const form = $("#jobForm");
        delete form.dataset.force;
        $("#jobFields").replaceChildren(
            ...FORM_LAYOUT.map(([key, span]) => {
                const f = JT_FIELDS.find((x) => x.key === key);
                let input;
                if (hasMenu(f)) {
                    input = h("select", { name: f.key, class: "input" });
                    input.append(
                        ...(f.type === "status"
                            ? statusOptions()
                            : ["", ...f.options]
                        ).map((o) => h("option", { value: o }, o || "Not set")),
                    );
                } else if (f.type === "long") {
                    input = h("textarea", {
                        name: f.key,
                        rows: "3",
                        class: "input",
                    });
                } else {
                    input = h("input", {
                        name: f.key,
                        class: "input",
                        type:
                            f.type === "date"
                                ? "date"
                                : f.type === "email"
                                  ? "email"
                                  : "text",
                        spellcheck: f.type === "link" ? "false" : null,
                    });
                }
                input.value =
                    f.key === "dateApplied"
                        ? today()
                        : f.key === "status"
                          ? state.settings.defaultStatus
                          : "";
                return h(
                    "label",
                    { style: "grid-column: span " + span },
                    f.label,
                    input,
                );
            }),
            h("div", { class: "alert warn", id: "jobFormMsg", hidden: true }),
        );
        $("#jobDialog").showModal();
        form.elements.company.focus();
    }

    async function saveDialogJob(e) {
        e.preventDefault();
        const form = $("#jobForm");
        const data = {};
        JT_FIELDS.forEach((f) => {
            data[f.key] = form.elements[f.key].value;
        });
        const job = sanitizeJob_(data);
        const note = $("#jobFormMsg");
        if (!job.company && !job.title && !job.link) {
            note.hidden = false;
            note.textContent = "Add at least a company, a job title or a link.";
            return;
        }
        if (!job.source && job.link)
            job.source = sourceName_((parseUrl_(job.link) || {}).host || "");
        const dup = jtFindDuplicate(state.jobs, job.link);
        if (dup && !form.dataset.force) {
            form.dataset.force = "1";
            note.hidden = false;
            note.textContent =
                "Already in your list: " +
                describe(dup) +
                ". Click Add job again to add it anyway.";
            return;
        }
        const saved = await jtAddJob(job);
        $("#jobDialog").close();
        state.pendingFocus = saved.id;
        queueRender();
        toast("Added " + describe(saved) + ".", {
            kind: "added",
            action: "Undo",
            run: () => jtDeleteJobs([saved.id]),
        });
    }

    /* ------------------------------------------------------ export/import */

    /** Selected jobs, or else every job the table shows. */
    function jobsToExport() {
        return state.selected.size
            ? state.jobs.filter((j) => state.selected.has(j.id))
            : visibleJobs();
    }

    function download(name, data, type) {
        const url = URL.createObjectURL(new Blob([data], { type }));
        const a = h("a", { href: url, download: name });
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    async function exportAs(kind) {
        closeMenus();
        const list = jobsToExport();
        if (!list.length) {
            toast("There are no jobs to export.", { kind: "warning" });
            return;
        }
        const fields = exportFields();
        if (kind === "csv") {
            download(
                "job-tracker-" + today() + ".csv",
                jtCsv(list, fields),
                "text/csv;charset=utf-8",
            );
            toast("Downloaded " + plural(list.length, "job") + " as CSV.", {
                kind: "downloaded",
            });
        } else if (kind === "xlsx") {
            download(
                "job-tracker-" + today() + ".xlsx",
                jtXlsx(list, "Job Updates", fields),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            toast(
                "Downloaded " +
                    plural(list.length, "job") +
                    " as an Excel file.",
                { kind: "downloaded" },
            );
        } else if (kind === "copy") {
            await copyRows(list);
        } else if (kind === "sheet") {
            sendToSheet(list.map((j) => j.id));
        }
    }

    /* every export has the table's column order, hidden columns included in their places */
    const exportFields = () => state.layout.order.map(fieldByKey);

    /** Copy jobs to paste into Google Sheets. */
    async function copyRows(list) {
        try {
            await navigator.clipboard.writeText(
                jtRowsForSheets(list, exportFields()),
            );
            toast("Copied successfully.", { kind: "copied" });
        } catch (e) {
            toast("Couldn’t copy. Try Download CSV instead.", {
                kind: "error",
            });
        }
    }

    async function sendToSheet(ids, msgBox) {
        toast(
            "Sending " + plural(ids.length, "job") + " to your Google Sheet…",
            { kind: "sending" },
        );
        const res = await chrome.runtime.sendMessage({
            type: "sheet-send",
            ids,
        });
        if (!res || res.error) {
            toast((res && res.error) || "Couldn’t reach your Google Sheet.", {
                kind: "error",
            });
            return;
        }
        const extra = [
            res.duplicates ? res.duplicates + " already there" : "",
            res.skipped ? res.skipped + " without a company or title" : "",
        ]
            .filter(Boolean)
            .join(", ");
        const text =
            "Added " +
            plural(res.added, "job") +
            " to your Google Sheet" +
            (extra ? " (" + extra + ")" : "") +
            ".";
        /* nothing new (all were there already): just information */
        toast(text, { kind: res.added ? "sent" : "info" });
        if (msgBox) note(msgBox, "ok", text);
    }

    /** Close the toolbar's menus (except `keep`). */
    function closeMenus(keep) {
        MENUS.forEach(([button, menu]) => {
            if (menu === keep) return;
            $(menu).hidden = true;
            $(button).setAttribute("aria-expanded", "false");
        });
    }

    /** Open or close one of them; returns whether it's now open. */
    function toggleMenu(button, menu) {
        closeMenus(menu);
        $(menu).hidden = !$(menu).hidden;
        $(button).setAttribute("aria-expanded", String(!$(menu).hidden));
        return !$(menu).hidden;
    }

    async function onImportFile() {
        const input = $("#importFile");
        const file = input.files[0];
        input.value = "";
        if (!file) return;
        const parsed = jtJobsFromCsv(await file.text());
        if (parsed.error) {
            toast(parsed.error, { kind: "error" });
            return;
        }
        const seen = new Set(state.jobs.map((j) => j.key).filter(Boolean));
        const fresh = [];
        let dups = 0;
        parsed.jobs.forEach((j) => {
            const key = j.link ? jobKey_(j.link) : "";
            if (key && seen.has(key)) {
                dups++;
                return;
            }
            if (key) seen.add(key);
            if (!j.source && j.link)
                j.source = sourceName_((parseUrl_(j.link) || {}).host || "");
            fresh.push(j);
        });
        state.pendingImport = fresh;
        $("#importSummary").textContent =
            "Found " +
            plural(parsed.jobs.length, "job") +
            " in " +
            file.name +
            "." +
            (dups
                ? " " +
                  plural(dups, "job") +
                  (dups === 1 ? " is" : " are") +
                  " already in your list and will be skipped."
                : "");
        const confirm = $("#importConfirm");
        confirm.textContent = fresh.length
            ? "Import " + plural(fresh.length, "job")
            : "Nothing new to import";
        confirm.disabled = !fresh.length;
        $("#importDialog").showModal();
    }

    async function confirmImport() {
        const added = await jtAddJobs(state.pendingImport);
        state.pendingImport = [];
        $("#importDialog").close();
        toast("Imported " + plural(added.length, "job") + ".", {
            kind: "imported",
            action: "Undo",
            run: () => jtDeleteJobs(added.map((j) => j.id)),
        });
    }

    /* the developer button (see dev.js) */
    async function addDummyJobs() {
        const added = await jtAddJobs(jtDummyJobs(50));
        toast("Added " + plural(added.length, "dummy job") + ".", {
            kind: "added",
            action: "Undo",
            run: () => jtDeleteJobs(added.map((j) => j.id)),
        });
    }

    /* ------------------------------------------------------------ settings */

    function note(box, kind, text) {
        box.hidden = !text;
        box.className = "alert" + (kind ? " " + kind : "");
        box.textContent = text || "";
    }

    /** Disable the buttons that talk to the Google Sheet while one of them is working. */
    function busy(on) {
        document.querySelectorAll("[data-busy]").forEach((b) => {
            b.disabled = on;
        });
    }

    function openSettings() {
        const s = state.settings;
        $("#setAuto").checked = !!s.autoOnApply;
        renderDefaultStatus();
        renderSheetSettings();
        note($("#sheetMsg"), "", "");
        $("#dataNote").textContent =
            plural(state.jobs.length, "job") +
            " saved in this browser profile only. Removing the extension deletes them, so download a copy (Export) now and then.";
        if (!$("#settingsDialog").open) $("#settingsDialog").showModal();
    }

    function renderSheetSettings() {
        const s = state.settings;
        $("#sheetOff").hidden = !!s.appUrl;
        $("#sheetOn").hidden = !s.appUrl;
        $("#setSheetSync").checked = !!s.sheetSync;
        const where = s.tableName
            ? "“" + s.tableName + "” on " + (s.sheetName || "your sheet")
            : s.sheetName || "your sheet";
        $("#sheetStatus").replaceChildren(
            "Connected to " + where + ". ",
            isWebLink(s.sheetUrl)
                ? h(
                      "a",
                      { href: s.sheetUrl, target: "_blank", rel: "noopener" },
                      "Open sheet",
                  )
                : "",
        );
    }

    async function ask(msg, box) {
        const res = await chrome.runtime.sendMessage(msg);
        if (res && res.error) {
            if (box) note(box, "err", res.error);
            throw new Error(res.error);
        }
        return res;
    }

    /* ------------------------------------------------------------- updates */

    /**
     * This page is read from disk on every visit, but Chrome keeps running the background
     * script and content scripts it loaded earlier until the extension is reloaded. Offer that
     * when they have changed since (versions loaded before this was added never noted them).
     */
    async function checkForUpdate() {
        const [now, loaded] = await Promise.all([
            jtFilesFingerprint(),
            chrome.storage.local.get(JT_FILES_KEY),
        ]);
        $("#updateBar").hidden = loaded[JT_FILES_KEY] === now;
    }

    async function reloadExtension() {
        await chrome.storage.local.set({ [JT_REOPEN_KEY]: true });
        chrome.runtime.reload();
    }

    /* -------------------------------------------------------------- toasts */

    /* each kind of message: its color (a class, see app.css) and its icon */
    const TOAST_KINDS = {
        added: ["ok", "checkCircle"],
        imported: ["ok", "upload"],
        sent: ["ok", "sheet"],
        deleted: ["deleted", "trash"],
        downloaded: ["info", "download"],
        copied: ["info", "copy"],
        sending: ["info", "sheet"],
        info: ["info", "info"],
        warning: ["warn", "info"],
        error: ["err", "alert"],
    };

    /** A message at the bottom right, colored and marked by what happened (opts.kind). */
    function toast(text, opts) {
        opts = opts || {};
        const kind = opts.kind || "info";
        const [tone, symbol] = TOAST_KINDS[kind];
        const el = h(
            "div",
            {
                class: "toast " + tone,
                role: kind === "error" ? "alert" : "status",
            },
            icon(symbol),
            h("span", {}, text),
        );
        if (opts.action)
            el.append(
                h(
                    "button",
                    {
                        type: "button",
                        onclick: () => {
                            el.remove();
                            opts.run();
                        },
                    },
                    opts.action,
                ),
            );
        el.append(
            h(
                "button",
                {
                    type: "button",
                    class: "x",
                    "aria-label": "Dismiss",
                    onclick: () => el.remove(),
                },
                icon("x"),
            ),
        );
        $("#toasts").append(el);
        setTimeout(() => el.remove(), kind === "error" ? 12000 : 8000);
    }

    /* --------------------------------------------------------------- wiring */

    function onStorageChange(changes, area) {
        if (area === "sync") {
            Object.keys(changes).forEach((k) => {
                state.settings[k] =
                    changes[k].newValue === undefined
                        ? JT_SETTINGS[k]
                        : changes[k].newValue;
            });
            renderSelection();
            renderHelp();
            if ($("#settingsDialog").open) {
                renderSheetSettings();
                renderDefaultStatus();
            }
            return;
        }
        if (area !== "local") return;
        if (changes[JT_FILES_KEY]) checkForUpdate().catch(() => {});
        if (changes[LAYOUT_KEY] && !state.dragging) {
            /* columns moved or resized in another Job Tracker tab (our own saves match what we have) */
            const layout = readLayout(changes[LAYOUT_KEY].newValue);
            if (layoutText(layout) !== layoutText(state.layout)) {
                state.layout = layout;
                state.headStale = true;
                queueRender();
            }
        }
        let touched = false;
        Object.keys(changes).forEach((key) => {
            if (key.indexOf(JT_PREFIX) !== 0) return;
            touched = true;
            const id = key.slice(JT_PREFIX.length);
            const i = state.jobs.findIndex((j) => j.id === id);
            const next = changes[key].newValue;
            if (next) {
                if (i >= 0) state.jobs[i] = next;
                else state.jobs.push(next);
            } else if (i >= 0) {
                state.jobs.splice(i, 1);
                state.selected.delete(id);
            }
        });
        if (touched) {
            state.jobs.sort(jtNewestFirst);
            queueRender();
        }
    }

    function wire() {
        $("#manualBtn").addEventListener("click", openJobDialog);
        $("#devAddBtn").hidden = !new URLSearchParams(location.search).has(
            "dev",
        );
        $("#devAddBtn").addEventListener("click", addDummyJobs);
        $("#jobForm").addEventListener("submit", saveDialogJob);
        $("#search").addEventListener("input", (e) => {
            state.query = e.target.value;
            renderRows();
        });
        $("#rows").addEventListener("click", (e) => {
            if (e.target.closest("a, input, select, textarea, button")) return;
            const td = e.target.closest("td.cell");
            if (!td) return;
            if (state.editing && state.editing.td === td) {
                if (state.editing.menu)
                    commitEdit(); /* clicking the status again closes its menu */
                return;
            }
            startEdit(td);
        });
        $("#rows").addEventListener("keydown", onGridKey);
        $("#rows").addEventListener("contextmenu", onRowMenu);
        /* the status and row menus close when you press, scroll or resize anywhere else */
        const leaveStatusMenus = (e) => {
            const press =
                e.type ===
                "pointerdown"; /* the cell's or button's own click toggles its menu */
            const ed = state.editing;
            if (
                ed &&
                ed.menu &&
                !ed.menu.contains(e.target) &&
                !(press && ed.td.contains(e.target))
            )
                commitEdit();
            if (
                state.picker &&
                !state.picker.contains(e.target) &&
                !(
                    press &&
                    e.target.closest &&
                    e.target.closest("#setStatus, #setStatusLabel")
                )
            )
                closeDefaultStatusMenu();
            if (state.rowMenu && !state.rowMenu.menu.contains(e.target))
                closeRowMenu();
        };
        document.addEventListener("pointerdown", leaveStatusMenus, true);
        document.addEventListener("scroll", leaveStatusMenus, true);
        window.addEventListener("resize", () => {
            if (state.editing && state.editing.menu) commitEdit();
            closeDefaultStatusMenu();
            closeRowMenu();
        });

        $("#statusBtn").addEventListener("click", () => {
            if (toggleMenu("#statusBtn", "#statusFilterMenu"))
                focusChoice($("#statusFilterMenu"));
        });
        $("#statusFilterMenu").addEventListener("keydown", onStatusFilterKey);
        $("#viewBtn").addEventListener("click", () =>
            toggleMenu("#viewBtn", "#viewMenu"),
        );
        $("#showAllColumns").addEventListener("click", () => {
            state.layout.hidden = [];
            changeLayout();
        });
        $("#rowHeight").addEventListener("click", (e) => {
            const b = e.target.closest("[data-rows]");
            if (b) {
                state.layout.compact = b.dataset.rows === "compact";
                changeLayout();
            }
        });
        $("#resetView").addEventListener("click", () => {
            state.layout = defaultLayout();
            changeLayout();
        });
        $("#exportBtn").addEventListener("click", () => {
            if (!toggleMenu("#exportBtn", "#exportMenu")) return;
            const n = jobsToExport().length;
            $("#exportNote").textContent = state.selected.size
                ? "Exports the " + plural(n, "selected job") + "."
                : "Exports the " + plural(n, "job") + " shown.";
        });
        $("#exportMenu").addEventListener("click", (e) => {
            const b = e.target.closest("[data-export]");
            if (b) exportAs(b.dataset.export);
        });
        document.addEventListener("click", (e) => {
            if (!e.target.closest(".menu-wrap")) closeMenus();
        });
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") closeMenus();
        });
        document.addEventListener("keydown", onSelectionKey);
        $("#importBtn").addEventListener("click", () =>
            $("#importFile").click(),
        );
        $("#importFile").addEventListener("change", onImportFile);
        $("#importConfirm").addEventListener("click", confirmImport);
        $("#selDelete").addEventListener("click", () =>
            removeJobs(Array.from(state.selected)),
        );
        $("#selCopy").addEventListener("click", () => exportAs("copy"));
        $("#selSheet").addEventListener("click", () =>
            sendToSheet(Array.from(state.selected)),
        );
        $("#selClear").addEventListener("click", clearSelection);
        document
            .querySelectorAll("dialog [data-close]")
            .forEach((b) =>
                b.addEventListener("click", () => b.closest("dialog").close()),
            );

        $("#reloadExtension").addEventListener("click", reloadExtension);
        $("#helpBtn").addEventListener("click", () => {
            renderHelp();
            $("#helpDialog").showModal();
        });
        $("#helpTurnOn").addEventListener("click", () =>
            chrome.storage.sync.set({ autoOnApply: true }),
        );
        $("#settingsBtn").addEventListener("click", openSettings);
        $("#setAuto").addEventListener("change", () =>
            chrome.storage.sync.set({ autoOnApply: $("#setAuto").checked }),
        );
        $("#setStatus").addEventListener("click", toggleDefaultStatusMenu);
        $("#settingsDialog").addEventListener("close", () =>
            closeDefaultStatusMenu(),
        );
        $("#sheetForm").addEventListener("submit", async (e) => {
            e.preventDefault();
            note($("#sheetMsg"), "loading", "Connecting…");
            busy(true);
            try {
                await ask(
                    { type: "sheet-connect", appUrl: $("#sheetUrl").value },
                    $("#sheetMsg"),
                );
                state.settings = await jtSettings();
                renderSheetSettings();
                renderSelection();
                note($("#sheetMsg"), "ok", "Connected.");
            } catch (err) {
                /* shown in #sheetMsg */
            } finally {
                busy(false);
            }
        });
        $("#setSheetSync").addEventListener("change", () =>
            ask({
                type: "sheet-auto",
                value: $("#setSheetSync").checked,
            }).catch(() => {}),
        );
        $("#sheetDisconnect").addEventListener("click", () =>
            ask({ type: "sheet-disconnect" })
                .then(async () => {
                    state.settings = await jtSettings();
                    renderSheetSettings();
                    renderSelection();
                })
                .catch(() => {}),
        );
        $("#sheetSendAll").addEventListener("click", () =>
            sendToSheet(
                state.jobs.map((j) => j.id),
                $("#sheetMsg"),
            ),
        );

        chrome.storage.onChanged.addListener(onStorageChange);
        chrome.runtime.onMessage.addListener((msg) => {
            if (msg && msg.type === "focus-job") {
                state.pendingFocus = msg.id;
                queueRender();
            }
        });
    }

    async function init() {
        jtHydrateIcons(document);
        wire();
        watchBars();
        state.settings = await jtSettings();
        state.layout = readLayout(
            (await chrome.storage.local.get(LAYOUT_KEY))[LAYOUT_KEY],
        );
        await jtMigrate(); /* before showing them: jobs saved by an older version */
        state.jobs = await jtListJobs();
        const focus = new URLSearchParams(location.search).get("focus");
        if (focus) state.pendingFocus = focus;
        state.headStale = true;
        render();
        if (location.hash === "#settings") openSettings();
        checkForUpdate().catch(() => {});
    }

    init();
})();
