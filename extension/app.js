/**
 * Jobsave page: your job list as an editable table, with columns you can move and resize, or as a
 * board (board.js) or numbers (stats.js). Uses icons.js, job.js (clean-up rules), store.js (the list),
 * remind.js (what to follow up), export.js (CSV / Excel / copy), backup.js and feedback.js.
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
    /* the status filter's choice that shows the favorite jobs, whatever their status */
    const FAVORITES = Object.freeze({ favorites: true });
    /* the one that shows the jobs without a reply for long enough to follow them up (needsFollowUp) */
    const FOLLOW_UP = Object.freeze({ followUp: true });
    /* and its last choice: the jobs in the trash (trashedAt), which no other choice shows */
    const TRASH = Object.freeze({ trash: true });
    /* the table shows the jobs a page at a time */
    const PAGE_SIZE = 50;
    /* jobs added since you last looked are highlighted (isFresh). chrome.storage.local, this browser
       only: { at, ids }: jobs made after `at` are new, and so are `ids`, made before it but not seen yet */
    const FRESH_KEY = "freshJobs";
    /* whether the jobs show as a "table" or a "board" (showView): chrome.storage.local, this browser only */
    const VIEW_KEY = "pageView";
    /* how many changes Ctrl+Z can take back, one after the other (keepUndo) */
    const UNDO_STEPS = 50;
    /* the table's layout: column order, widths, hidden columns and row height */
    const defaultLayout = () => ({
        order: DEFAULT_ORDER.slice(),
        widths: {},
        hidden: [],
        compact: false,
        endKey: "",
    });
    const state = {
        all: [] /* every saved job, newest first */,
        jobs: [] /* the open sheet's (pickSheet) */,
        sheets: jtSheetsFrom(
            null,
        ) /* { list: [{ id, name }], active, updatedAt }: see store.js */,
        renaming: null /* a sheet's name being typed: { id, input } */,
        sheetMenu: null /* a sheet's Rename and Delete menu: { menu, id } */,
        sheetToDelete: null /* the sheet "Delete sheet?" asks about */,
        copied: null /* jobs copied here, to paste into a sheet: { text, jobs } (rememberCopy) */,
        settings: Object.assign({}, JT_SETTINGS),
        query: "",
        status: null,
        sort: { key: "", dir: 0 },
        page: 0 /* which page of PAGE_SIZE jobs shows, from 0 */,
        view: "table" /* or "board", or "stats" (showView) */,
        listView: "table" /* the last of the first two: where Stats leads back to */,
        day: "" /* the day the jobs were last drawn: "in 2d" and "21d" change with it */,
        undo: [] /* what Ctrl+Z takes back, the latest last: { text, run, sheet, tag, el } (keepUndo) */,
        fresh: {
            at: Date.now() /* jobs made after this are new (FRESH_KEY)... */,
            keep: new Set() /* ...and these, made before it but not on screen yet */,
            seen: new Set() /* new ones the pointer has moved over since */,
            shown: new Set() /* new ones on screen since: no longer new once you move on */,
            copying: false /* a sheet being duplicated: its copies aren't new jobs */,
        },
        selected: new Set(),
        ticking:
            null /* checkboxes being ticked by dragging across rows (startTickDrag) */,
        swallowTick: false /* the click after such a press, which would toggle the box again */,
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
        allSites: false /* access to all sites granted, for the card (see readSiteAccess) */,
        siteAsk: null /* the first ask for it (JT_SITE_ASK_KEY) */,
        siteAskOpen: false /* offered from the notification: show the bar even if answered before */,
        dialogs: [] /* the open ones, the one on top last (openModal) */,
        feedback: {
            kind: "problem" /* what the message is about (JT_FEEDBACK.kinds) */,
            sending: false,
        },
        details: null /* the job whose details are open: { id, pane, busy, error, notes, ... } (openDetails) */,
        ai: {
            signedIn: false,
            credits: null /* from the server's "status", once asked */,
            costs: JT_AI_COSTS,
            packs: [],
            loaded: false,
            paying: null /* the balance when a payment page opened (checkPaid) */,
        },
        resume: null /* { text, name, at } (JT_RESUME_KEY, writing.js) */,
    };
    const WIDTHS = {
        company: 230,
        title: 340,
        status: 196,
        dateApplied: 154,
        interviewDate: 160,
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
    /* the date picker's month ("December 2026") and each day's name for screen readers */
    const MONTH_TITLE = new Intl.DateTimeFormat("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
    });
    const DAY_NAME = new Intl.DateTimeFormat("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
    });
    const WEEKDAYS = [
        "Sunday",
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
    ];
    const DAY_MS = 86400000;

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

    /* the open sheet's jobs out of the trash, and whether the trash is what the table shows */
    const liveJobs = () => state.jobs.filter((j) => !j.trashedAt);
    const inTrashView = () => state.status === TRASH;
    /* has a job waited long enough for a reply to follow it up (remind.js; Settings > Reminders says how long)? */
    const needsFollowUp = (job) =>
        jtNeedsFollowUp(job, today(), jtFollowUpDays(state.settings));
    /** "12 jobs", or "12 jobs and 3 in the trash": what Settings says is saved, in every sheet. */
    const savedCount = () => {
        const live = state.all.filter((j) => !j.trashedAt).length;
        const trashed = state.all.length - live;
        return (
            plural(live, "job") +
            (trashed ? " and " + trashed + " in the trash" : "")
        );
    };

    /** The jobs the search and filter let through, on every page, in the table's order. */
    function visibleJobs() {
        const q = state.query.trim().toLowerCase();
        const trash = inTrashView();
        let list = state.jobs.filter((j) => {
            if (!!j.trashedAt !== trash) return false;
            if (state.status === FAVORITES) {
                if (!j.favorite) return false;
            } else if (state.status === FOLLOW_UP) {
                if (!needsFollowUp(j)) return false;
            } else if (
                state.status !== null &&
                !trash &&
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
        } else if (trash) {
            /* the last ones deleted first */
            list = list
                .slice()
                .sort((a, b) =>
                    String(b.trashedAt).localeCompare(String(a.trashedAt)),
                );
        }
        if (trash) return list;
        /* favorites are pinned at the top, in the same order among themselves */
        return list
            .filter((j) => j.favorite)
            .concat(list.filter((j) => !j.favorite));
    }

    const pageCount = (n) => Math.max(1, Math.ceil(n / PAGE_SIZE));

    /** The page of `list` the table shows (state.page, kept within the pages there are). */
    function pageOf(list) {
        state.page = Math.min(
            Math.max(0, state.page),
            pageCount(list.length) - 1,
        );
        return list.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE);
    }

    function goToPage(page) {
        moveOn();
        state.page = page;
        renderRows();
        renderSelection();
        window.scrollTo(
            window.scrollX,
            0,
        ); /* the new page from its first row */
    }

    /* ------------------------------------------------------------ new jobs */

    /*
     * A job added since you last looked is highlighted (asked 2026-12-12) until the pointer moves
     * over it, or you move to another sheet, page or filter, or away from the page, having had it
     * on screen. One you haven't had on screen yet (on another page, say) stays new.
     */
    const isFresh = (job) =>
        !job.trashedAt &&
        !state.fresh.seen.has(job.id) &&
        (state.fresh.keep.has(job.id) ||
            Date.parse(job.createdAt) > state.fresh.at);

    const FRESH_JOBS = "#rows tr.fresh, #board .job-card.fresh";

    /** The new jobs in the table or on the board count as seen once you move on, if the page is showing. */
    function noteShown() {
        if (document.visibilityState !== "visible") return;
        document
            .querySelectorAll(FRESH_JOBS)
            .forEach((el) => state.fresh.shown.add(el.dataset.id));
    }

    /**
     * Another sheet, page, filter or view, or away from the page: the new jobs that were on screen are
     * new no longer; the others stay new, here and when the page next opens.
     */
    function moveOn() {
        const f = state.fresh;
        const keep = state.all
            .filter((j) => isFresh(j) && !f.shown.has(j.id))
            .map((j) => j.id);
        f.at = Date.now();
        f.keep = new Set(keep);
        f.seen.clear();
        f.shown.clear();
        chrome.storage.local
            .set({ [FRESH_KEY]: { at: f.at, ids: keep } })
            .catch(() => {});
    }

    /** The pointer moved over a new job, or the keyboard reached it: it fades to an ordinary row or card. */
    function seeFresh(e) {
        const el = e.target.closest && e.target.closest(FRESH_JOBS);
        if (!el) return;
        state.fresh.seen.add(el.dataset.id);
        el.classList.replace("fresh", "unfresh");
    }

    /** Leaving the page (another tab or window) is moving on; coming back puts the new ones on screen. */
    function onVisibility() {
        if (document.visibilityState === "visible") {
            noteShown();
            /* left open overnight: interviews and waits are a day further */
            if (state.day && state.day !== today()) queueRender();
            rateAsk().catch(() => {});
        } else {
            moveOn();
            queueRender(); /* nothing to fade while hidden */
        }
    }

    async function readFresh() {
        const saved = (await chrome.storage.local.get(FRESH_KEY))[FRESH_KEY];
        /* the first time, none of the jobs saved so far is new */
        if (!saved || !Number.isFinite(saved.at)) {
            chrome.storage.local
                .set({ [FRESH_KEY]: { at: state.fresh.at, ids: [] } })
                .catch(() => {});
            return;
        }
        state.fresh.at = Math.min(saved.at, Date.now());
        state.fresh.keep = new Set(Array.isArray(saved.ids) ? saved.ids : []);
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
        renderViews();
        if (state.headStale)
            renderHead(); /* only after sorting or a column change, so headings stay put */
        renderStatusFilter();
        renderRows();
        renderSelection();
    }

    /* a redraw would replace the row (or card) being edited, dragged across, ticked by dragging or right-clicked */
    const busyRows = () =>
        state.editing ||
        state.dragging ||
        state.ticking ||
        state.rowMenu ||
        (state.picker && $("#board").contains(state.picker.button));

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
        const live = liveJobs();
        const counts = new Map();
        live.forEach((j) => {
            const k = String(j.status || "")
                .trim()
                .toLowerCase();
            counts.set(k, (counts.get(k) || 0) + 1);
        });
        if (typeof state.status === "string" && !counts.get(state.status))
            state.status = null;
        const due = live.filter(needsFollowUp).length;
        /* value: null shows every job, FAVORITES the favorites (even none), FOLLOW_UP those to follow
           up (listed while there are any), '' those without a status, TRASH the deleted ones (even
           none); only Trash shows jobs in the trash */
        const choices = [
            { value: null, label: "All jobs", n: live.length },
            {
                value: FAVORITES,
                label: "Favorites",
                n: live.filter((j) => j.favorite).length,
            },
        ];
        if (due || state.status === FOLLOW_UP)
            choices.push({ value: FOLLOW_UP, label: "Needs follow-up", n: due });
        const top = choices.length;
        statusOptions().forEach((s) => {
            const n = counts.get(s.toLowerCase());
            if (n) choices.push({ value: s.toLowerCase(), label: s, n });
        });
        if (counts.get(""))
            choices.push({ value: "", label: "No status", n: counts.get("") });
        const trash = {
            value: TRASH,
            label: "Trash",
            n: state.jobs.length - live.length,
        };
        choices.push(trash);
        const dot = ({ value, label }) =>
            value === FAVORITES
                ? icon("star", "fav")
                : value === FOLLOW_UP
                  ? icon("clock", "due-dot")
                  : value === TRASH
                    ? icon("trash", "trash-dot")
                    : h("span", {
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
        /* All, Favorites and Needs follow-up, then the statuses, then Trash, each group set apart */
        const sep = () => h("div", { class: "menu-sep", role: "separator" });
        items.splice(items.length - 1, 0, sep());
        if (choices.length > top + 1) items.splice(top, 0, sep());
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
            ([FAVORITES, FOLLOW_UP, TRASH].includes(current.value)
                ? "Filter: "
                : "Filter by status: ") + current.label,
        );
    }

    function chooseStatus(value) {
        filterBy(value);
        $("#statusBtn").focus();
    }

    /** Show the jobs of one of the filter's choices (not in Stats, which counts the whole sheet). */
    function filterBy(value) {
        if (value !== state.status) moveOn();
        /* ticked jobs stay ticked between statuses, but not into or out of the trash */
        if ((value === TRASH) !== inTrashView()) state.selected.clear();
        if (state.view === "stats") state.view = state.listView;
        state.status = value;
        state.page = 0;
        closeMenus();
        render();
    }

    function clearSearch() {
        state.query = "";
        $("#search").value = "";
    }

    /** The id of a sheet with a job for which `test` holds, the open one first; "" when none has. */
    function sheetWith(test) {
        const has = (id) =>
            state.all.some((j) => jtSheetOf(j, state.sheets) === id && test(j));
        if (has(state.sheets.active)) return state.sheets.active;
        const other = state.sheets.list.find((s) => has(s.id));
        return other ? other.id : "";
    }

    /** The jobs to follow up, listed: from Stats, or from a reminder's notification (then in whichever sheet has some). */
    function showFollowUps() {
        const sheet = sheetWith(needsFollowUp);
        if (!sheet) {
            toast("Nothing needs a follow-up right now.");
            return;
        }
        const fromStats = $("#stats").contains(document.activeElement);
        chooseSheet(sheet);
        clearSearch();
        filterBy(FOLLOW_UP);
        if (fromStats) $("#statusBtn").focus(); /* the button pressed there is gone */
    }

    /** Stats, which lists what's coming up, in a sheet with an interview today or tomorrow: from a reminder's notification. */
    function showComingUp() {
        const soon = (j) => {
            const days = jtInterviewIn(j, today());
            return days === 0 || days === 1;
        };
        chooseSheet(sheetWith(soon) || state.sheets.active);
        showView("stats");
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

    /** The open sheet's jobs in the view that shows: the table's rows, the board's cards or Stats' numbers. */
    function renderRows() {
        const list = visibleJobs();
        const view = viewNow();
        const trash = inTrashView();
        const live = liveJobs().length;
        const trashed = state.jobs.length - live;
        /* no jobs at all (or all of them deleted): how to add some, unless the trash is being looked at;
           the footer stays, for its sheets, without the keys for editing */
        const has = trash || live > 0;
        state.day = today();
        $("#gridWrap").hidden = !has || view !== "table";
        $("#board").hidden = !has || view !== "board" || !list.length;
        $("#stats").hidden = !has || view !== "stats";
        if (view === "table") {
            const cols = columns();
            const focus = rememberFocus();
            /* a job to point out (a new one, or ?focus=) is on its own page */
            const wanted = state.pendingFocus
                ? list.findIndex((j) => j.id === state.pendingFocus)
                : -1;
            if (wanted >= 0) state.page = Math.floor(wanted / PAGE_SIZE);
            $("#rows").replaceChildren(
                ...pageOf(list).map((job) => rowFor(job, cols)),
            );
            restoreFocus(focus);
        } else $("#rows").replaceChildren();
        if ($("#board").hidden) board.clear();
        else drawBoard(list);
        if ($("#stats").hidden) clearStats();
        else drawStats();
        noteShown();
        const empty = $("#empty");
        const sheets = state.sheets.list.length > 1;
        $("#countNote").hidden = !has;
        $("#tableFoot").classList.toggle("bare", !has);
        $("#tableFoot").classList.toggle("in-trash", trash);
        if (!has) {
            empty.hidden = false;
            empty.className = "empty";
            empty.replaceChildren(
                h("div", { class: "empty-icon" }, icon("inbox")),
                h(
                    "h2",
                    {},
                    sheets
                        ? "No jobs in " + openSheet().name + " yet"
                        : "No jobs yet",
                ),
                h(
                    "p",
                    {},
                    sheets
                        ? "Jobs you save while this sheet is open go here. Add one in any of these ways:"
                        : "Jobs you save show up here. Add your first one in any of these ways:",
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
                            "Right-click a job page and choose Jobsave > Add this job.",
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
                /* (replaceChildren shows a null as the text "null") */
                ...(trashed
                    ? [
                          h(
                              "p",
                              { class: "fine" },
                              plural(trashed, "deleted job") +
                                  (trashed === 1 ? " is" : " are") +
                                  " in the trash. ",
                              h(
                                  "button",
                                  {
                                      type: "button",
                                      class: "link-btn",
                                      onclick: () => chooseStatus(TRASH),
                                  },
                                  "Open the trash",
                              ),
                          ),
                      ]
                    : []),
            );
        } else if (!list.length && view !== "stats") {
            empty.hidden = false;
            empty.className = "no-match";
            const noFavorites =
                state.status === FAVORITES &&
                !liveJobs().some((j) => j.favorite);
            const noneDue =
                state.status === FOLLOW_UP && !liveJobs().some(needsFollowUp);
            const searched = !!state.query.trim();
            empty.replaceChildren(
                h(
                    "span",
                    {},
                    trash && !trashed
                        ? "The trash is empty. Jobs you delete stay here until you delete them forever. "
                        : trash
                          ? "No jobs in the trash match your search. "
                          : noFavorites
                            ? "No favorites yet. Right-click a job, or tick jobs, and choose Favorite. "
                            : noneDue
                              ? "Nothing needs a follow-up right now. "
                              : "No jobs match your search or filter. ",
                ),
                h(
                    "button",
                    {
                        type: "button",
                        class: "link-btn",
                        onclick: () => {
                            clearSearch();
                            /* in the trash, a search is cleared and the trash stays */
                            if (!(trash && trashed && searched)) {
                                if (trash) state.selected.clear();
                                state.status = null;
                            }
                            state.page = 0;
                            render();
                        },
                    },
                    trash && trashed && searched
                        ? "Clear search"
                        : "Show all jobs",
                ),
            );
        } else {
            empty.hidden = true;
        }
        renderCount(list, trash ? trashed : live, trash);
        renderSelectAll();
        if (view === "stats") state.pendingFocus = null; /* no jobs to scroll to */
        if (state.pendingFocus) {
            const el = rowEl(state.pendingFocus) || board.card(state.pendingFocus);
            if (el) {
                state.pendingFocus = null;
                if (el.scrollIntoView)
                    el.scrollIntoView({ block: "center", inline: "nearest" });
            }
        }
    }

    /**
     * The count beside the filter: "12 jobs", "Showing 5 of 12 jobs", or with more than a page,
     * "51–100 of 230 jobs" and buttons for the page before and after. The buttons are marked
     * aria-disabled at either end rather than disabled, so a key press keeps its focus there.
     */
    function renderCount(list, total, trash) {
        const where = trash ? " in the trash" : "";
        const pages = viewNow() === "table" ? pageCount(list.length) : 1; /* the board shows more in each column */
        const all = list.length === total;
        let text;
        if (pages > 1) {
            const from = state.page * PAGE_SIZE + 1;
            const to = Math.min(list.length, from + PAGE_SIZE - 1);
            text =
                from +
                "–" +
                to +
                " of " +
                (all
                    ? plural(total, "job") + where
                    : list.length + " matching");
        } else
            text = all
                ? plural(total, "job") + where
                : "Showing " +
                  list.length +
                  " of " +
                  plural(total, "job") +
                  where;
        $("#countNote").textContent = text;
        $("#pager").hidden = pages < 2 || $("#countNote").hidden;
        $("#pagePrev").setAttribute("aria-disabled", String(state.page === 0));
        $("#pageNext").setAttribute(
            "aria-disabled",
            String(state.page >= pages - 1),
        );
    }

    /** The page before (-1) or after (1), if there is one. */
    function turnPage(step) {
        const to = state.page + step;
        if (to < 0 || to >= pageCount(visibleJobs().length)) return;
        goToPage(to);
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
                class:
                    [
                        state.selected.has(job.id) ? "selected" : "",
                        isFresh(job) ? "fresh" : "",
                    ]
                        .filter(Boolean)
                        .join(" ") || null,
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

    /* a favorite has a star by its title, or by its company while titles are hidden */
    const starFor = (job, f) =>
        job.favorite &&
        f.key === (state.layout.hidden.includes("title") ? "company" : "title")
            ? h(
                  "span",
                  {
                      class: "fav-star",
                      role: "img",
                      "aria-label": "Favorite",
                      title: "Favorite",
                  },
                  icon("star", "fav"),
              )
            : null;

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
                starFor(job, f),
                v || "Add company",
            );
        }
        if (!v && f.key === "title")
            return h(
                "span",
                { class: "v missing" },
                starFor(job, f),
                "Add job title",
            );
        if (!v && f.key === "interviewDate" && needsDate(job))
            return h("span", { class: "v missing" }, "Add date");
        const shown = f.type === "date" ? prettyDate(v) : v;
        return h(
            "span",
            { class: "v", title: v.length > 24 ? v : null },
            starFor(job, f),
            shown,
            v && f.type === "date" ? dateHint(job, f.key) : null,
        );
    }

    /* an interview is scheduled, but not when: it can't be reminded of */
    const needsDate = (job) =>
        !job.interviewDate &&
        !job.trashedAt &&
        jtSameStatus(job.status, "Interview scheduled");

    /**
     * What a date calls for, beside it: "in 3d" in blue for an interview in the next two weeks, "21d" in
     * amber for an application to follow up, by the date its wait counts from. Null for most.
     */
    function dateHint(job, key) {
        const hint = (kind, text, words) =>
            h(
                "span",
                {
                    class: "date-hint " + kind,
                    role: "img",
                    "aria-label": words,
                    title: words,
                },
                text,
            );
        const ahead =
            key === "interviewDate" ? jtInterviewIn(job, today()) : NaN;
        if (ahead >= 0 && ahead <= JT_SOON_DAYS)
            return ahead
                ? hint(
                      "soon",
                      "in " + ahead + "d",
                      ahead === 1
                          ? "Interview tomorrow"
                          : "Interview in " + ahead + " days",
                  )
                : hint("soon", "today", "Interview today");
        if (!needsFollowUp(job)) return null;
        const interviewed =
            !isNaN(jtDayTime(job.interviewDate)) &&
            (jtStageOf(job) === "interview" ||
                !(job.dateApplied > job.interviewDate));
        if (key !== (interviewed ? "interviewDate" : "dateApplied")) return null;
        const days = jtDaysBetween(jtWaitingSince(job), today());
        return hint("due", days + "d", waitText(job, days));
    }

    /** "No reply in 21 days", and since what when it was followed up. */
    function waitText(job, days) {
        const since = jtWaitingSince(job);
        return (
            "No reply in " +
            plural(days, "day") +
            (since > job.dateApplied && since !== job.interviewDate
                ? " since you followed up"
                : "")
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
        state.page = 0;
        render();
    }

    /* ----------------------------------------------- the board and Stats */

    /* what shows: the trash is always a table */
    const viewNow = () => (inTrashView() ? "table" : state.view);

    /**
     * Show the open sheet's jobs as a table, on a board or as numbers. The table or the board is there
     * again on the next visit, Stats isn't. The trash is only ever a table, so another view leaves it.
     */
    function showView(name) {
        const before = viewNow();
        state.view = name;
        if (name !== "stats") {
            state.listView = name;
            chrome.storage.local.set({ [VIEW_KEY]: name }).catch(() => {});
        }
        if (name === before) return;
        moveOn();
        closeMenus();
        state.selected.clear(); /* only the table has checkboxes */
        if (inTrashView()) state.status = null;
        state.page = 0;
        window.scrollTo(0, 0);
        render();
    }

    /** The three buttons in the top bar; and app.css leaves out what a view has no use for. */
    function renderViews() {
        const view = viewNow();
        document.body.dataset.view = view;
        $("#views")
            .querySelectorAll("[data-view]")
            .forEach((b) =>
                b.setAttribute("aria-pressed", String(b.dataset.view === view)),
            );
    }

    const board = jtBoard({
        box: $("#board"),
        h,
        icon,
        statusPill,
        initials,
        isFresh,
        dateFor: cardDate,
        open: (id) => openDetails(id),
        pickStatus: (button, job) =>
            openStatusMenu(
                button,
                "Status of " + describe(job),
                job.status,
                (value) => changeStatus([job.id], value),
            ),
        setStatus: (id, status) => changeStatus([id], status),
        trackPointer,
        edgeStep,
        width: () => viewSize().width,
        hold: (on) => {
            state.dragging = on;
            if (!on) flushRender();
        },
        redraw: renderRows,
    });

    function drawBoard(list) {
        const everything = state.status === null && !state.query.trim();
        const filter =
            typeof state.status === "string"
                ? "status:" + state.status
                : state.status;
        board.draw(
            list,
            JSON.stringify([state.sheets.active, filter, state.query]),
            state.pendingFocus,
            everything,
        );
    }

    /**
     * A card's date: the interview's (or a button to add it), when the job was applied to, or when it was
     * saved for later.
     */
    function cardDate(job) {
        const stage = jtStageOf(job);
        const interview =
            stage === "applied" || stage === "saved"
                ? jtInterviewIn(job, today()) >= 0
                : !!job.interviewDate;
        const date = (key, label) =>
            h(
                "span",
                {
                    class: "card-date",
                    title: label + " " + prettyDate(job[key]),
                },
                jtShortDay(isoDate_(job[key]) || job[key], today()),
                dateHint(job, key),
            );
        if (interview) return date("interviewDate", "Interview:");
        if (needsDate(job))
            return h(
                "button",
                {
                    type: "button",
                    class: "card-add",
                    tabindex: "-1",
                    "aria-haspopup": "dialog",
                    "aria-expanded": "false",
                    title: "Add the interview’s date",
                    onclick: (e) => addInterviewDate(e.currentTarget, job),
                },
                "Add date",
            );
        if (job.dateApplied) return date("dateApplied", "Applied:");
        const saved = stage === "saved" && jtLocalDay(job.createdAt || "");
        return saved
            ? h(
                  "span",
                  { class: "card-date", title: "Saved: " + prettyDate(saved) },
                  "Saved " + jtShortDay(saved, today()),
              )
            : null;
    }

    /** The calendar under a card's Add date. */
    function addInterviewDate(button, job) {
        if (pickerOf(button)) {
            closePicker();
            return;
        }
        const { picker, focusDay } = datePicker(
            "Interview Date of " + describe(job),
            "",
            {
                pick: (value) => {
                    closePicker(true);
                    saveField(job, "interviewDate", value);
                    render();
                },
                escape: () => closePicker(true),
            },
        );
        openPicker(button, picker, 0);
        focusDay();
    }

    function drawStats() {
        jtDrawStats(
            $("#stats"),
            jtStats(state.jobs, jtFollowUpDays(state.settings), today()),
            { h, icon, open: (id) => openDetails(id), followUps: showFollowUps },
        );
    }

    function clearStats() {
        const box = $("#stats");
        if (!box.firstChild) return;
        box.replaceChildren();
        delete box.dataset.drawn;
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

    /** How far to scroll while a drag is before `start` or past `end`: more the further it is, 0 between them. */
    function edgeStep(at, start, end) {
        if (at < start) return -Math.min(24, Math.ceil((start - at) / 3));
        return at > end ? Math.min(24, Math.ceil((at - end) / 3)) : 0;
    }

    /** Dragging near either side of the window scrolls the page, so a column can travel the whole way. */
    function autoScroll(drag) {
        const step = edgeStep(drag.x, SEL_WIDTH + 48, viewSize().width - 48);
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
        if (!job || !f || job.trashedAt)
            return; /* restored first, then edited */
        if (hasMenu(f)) {
            openChoiceMenu(td, job, f);
            return;
        }
        if (f.type === "date") {
            openDatePicker(td, job, f);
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
                type: "text",
                "aria-label": f.label,
                spellcheck:
                    f.type === "link" || f.type === "email" ? "false" : null,
            });
        }
        editor.value = typed != null ? typed : job[f.key] || "";
        td.classList.add("editing");
        state.editing = { td, id, f, editor, original: job[f.key] || "" };
        if (f.type === "long") state.editing.close = floatOver(editor, td);
        else td.replaceChildren(editor);
        editor.addEventListener("keydown", onEditorKey);
        editor.addEventListener("blur", () => {
            if (state.editing && state.editing.editor === editor) commitEdit();
        });
        editor.focus();
        if (typed == null && editor.select) editor.select();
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
     * `escape` and `tab` handle those keys. `current` is ticked; null ticks nothing (jobs with
     * different statuses).
     */
    function choiceMenu(
        label,
        current,
        pick,
        { escape, tab },
        show = statusPill,
        choices = statusOptions(),
    ) {
        const now =
            current === null
                ? null
                : String(current || "")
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

    /* days in the date picker are UTC midnights, so stepping by a day never meets a daylight-saving change */
    const dayOf = (iso) => {
        const [y, m, d] = iso.split("-").map(Number);
        return Date.UTC(y, m - 1, d);
    };
    const isoOf = (t) => new Date(t).toISOString().slice(0, 10);
    /** The same day n months on, or that month's last day when it is shorter (Jan 31 + 1 = Feb 28). */
    function addMonths(t, n) {
        const d = new Date(t);
        const y = d.getUTCFullYear();
        const m = d.getUTCMonth() + n;
        const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        return Date.UTC(y, m, Math.min(d.getUTCDate(), last));
    }

    let calendars = 0; /* each calendar's month heading gets its own id */

    /**
     * A calendar to pick a date from (asked 2026-12-12: the table's date cells, then Add manually's),
     * drawn like the status menu: the month of `value` (or of today), weeks from Sunday like the
     * table's US dates, the date filled, today in blue. A day or Today gives pick() its "yyyy-mm-dd",
     * Clear gives it "". From the keyboard: arrows go a day or a week, Home and End to the week's
     * ends, Page Up and Page Down a month (with Shift a year), Enter or Space picks, Esc calls
     * escape(), and Tab goes round its buttons. Returns it, and how to put the keyboard on its day.
     */
    function datePicker(label, value, { pick, escape }) {
        const chosen = isoDate_(
            value,
        ); /* "" when blank, or an imported date it can't read */
        const now = dayOf(today());
        let focus = chosen ? dayOf(chosen) : now; /* the day the keyboard is on: its month shows */
        const titleId = "dpTitle" + ++calendars;
        const title = h("div", {
            class: "dp-title",
            id: titleId,
            "aria-live": "polite",
        });
        const step = (months, label, name) =>
            h(
                "button",
                {
                    type: "button",
                    class: "dp-nav",
                    "aria-label": label,
                    title: label,
                    onclick: () => {
                        focus = addMonths(focus, months);
                        draw();
                    },
                },
                icon(name),
            );
        const prev = step(-1, "Previous month", "chevronLeft");
        const next = step(1, "Next month", "chevronRight");
        const days = h("tbody");
        const todayBtn = h(
            "button",
            { type: "button", onclick: () => pick(today()) },
            "Today",
        );
        const clear = h(
            "button",
            {
                type: "button",
                class: "dp-clear",
                "aria-disabled": value ? null : "true",
                onclick: () => {
                    if (value) pick("");
                },
            },
            "Clear",
        );
        const picker = h(
            "div",
            {
                class: "menu menu-float date-picker",
                role: "dialog",
                tabindex: "-1" /* a press on its blank parts keeps the keyboard in it */,
                "aria-label": label,
                onkeydown: onKey,
            },
            h("div", { class: "dp-head" }, title, prev, next),
            h(
                "table",
                {
                    class: "dp-grid",
                    role: "grid",
                    "aria-labelledby": titleId,
                },
                h(
                    "thead",
                    {},
                    h(
                        "tr",
                        {},
                        ...WEEKDAYS.map((name) =>
                            h(
                                "th",
                                { scope: "col", abbr: name },
                                name.slice(0, 2),
                            ),
                        ),
                    ),
                ),
                days,
            ),
            h("div", { class: "menu-sep", role: "separator" }),
            h("div", { class: "dp-foot" }, todayBtn, clear),
        );

        /* six weeks from the Sunday on or before the 1st, so the calendar keeps its size */
        function draw() {
            const d = new Date(focus);
            const month = d.getUTCMonth();
            const first = Date.UTC(d.getUTCFullYear(), month, 1);
            const start = first - new Date(first).getUTCDay() * DAY_MS;
            const name = MONTH_TITLE.format(first);
            if (title.textContent !== name) title.textContent = name;
            const weeks = [];
            for (let w = 0; w < 6; w++) {
                const cells = [];
                for (let i = 0; i < 7; i++) {
                    const t = start + (w * 7 + i) * DAY_MS;
                    const iso = isoOf(t);
                    const on = iso === chosen;
                    const out = new Date(t).getUTCMonth() !== month;
                    cells.push(
                        h(
                            "td",
                            { "aria-selected": on ? "true" : null },
                            h(
                                "button",
                                {
                                    type: "button",
                                    class:
                                        "dp-day" +
                                        (out ? " out" : "") +
                                        (on ? " on" : ""),
                                    tabindex: t === focus ? "0" : "-1",
                                    "aria-label": DAY_NAME.format(t),
                                    "aria-current": t === now ? "date" : null,
                                    "data-date": iso,
                                    onclick: () => pick(iso),
                                },
                                String(new Date(t).getUTCDate()),
                            ),
                        ),
                    );
                }
                weeks.push(h("tr", {}, ...cells));
            }
            days.replaceChildren(...weeks);
        }
        const focusDay = () =>
            days.querySelector('[tabindex="0"]').focus({ preventScroll: true });

        function onKey(e) {
            if (e.key === "Escape") {
                e.preventDefault(); /* in Add manually, not the dialog's Esc too */
                e.stopPropagation();
                escape();
                return;
            }
            if (e.key === "Tab") {
                /* round its own buttons, like a dialog: the day you're on, Today, Clear, then the month's arrows */
                e.preventDefault();
                const stops = [
                    prev,
                    next,
                    days.querySelector('[tabindex="0"]'),
                    todayBtn,
                    clear,
                ].filter((b) => !b.hasAttribute("aria-disabled"));
                const i = stops.indexOf(document.activeElement);
                stops[
                    (i + (e.shiftKey ? -1 : 1) + stops.length) % stops.length
                ].focus();
                return;
            }
            if (!e.target.classList.contains("dp-day")) return;
            const weekday = new Date(focus).getUTCDay();
            const to = {
                ArrowLeft: () => focus - DAY_MS,
                ArrowRight: () => focus + DAY_MS,
                ArrowUp: () => focus - 7 * DAY_MS,
                ArrowDown: () => focus + 7 * DAY_MS,
                Home: () => focus - weekday * DAY_MS,
                End: () => focus + (6 - weekday) * DAY_MS,
                PageUp: () => addMonths(focus, e.shiftKey ? -12 : -1),
                PageDown: () => addMonths(focus, e.shiftKey ? 12 : 1),
            }[e.key];
            if (to) {
                e.preventDefault();
                e.stopPropagation();
                focus = to();
                draw();
                focusDay();
            } else if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                pick(e.target.dataset.date);
            }
        }

        draw();
        return { picker, focusDay };
    }

    /**
     * A date cell's calendar, opened under the cell at once. Like the status menu it counts as
     * editing the cell: the list waits to redraw until it closes, and `value` is what gets saved.
     */
    function openDatePicker(td, job, f) {
        const original = job[f.key] || "";
        const { picker, focusDay } = datePicker(
            f.label + " of " + describe(job),
            original,
            {
                pick: (value) => {
                    picker.value = value;
                    commitEdit();
                    td.focus();
                },
                escape: cancelEdit,
            },
        );
        picker.value = original;
        document.body.append(picker);
        td.classList.add("menu-open");
        state.editing = {
            td,
            id: job.id,
            f,
            editor: picker,
            menu: picker,
            original,
            close: () => {
                picker.remove();
                td.classList.remove("menu-open");
            },
        };
        placeMenu(picker, td, 0); /* its own width: a widened column doesn't stretch the calendar */
        focusDay();
    }

    /**
     * A menu or calendar under a button that looks like a box (Settings' Status for new jobs, Add
     * manually's status, Work Setup and dates). In a dialog it goes inside it: an open dialog covers
     * everything outside. One at a time; pressing elsewhere, scrolling or resizing closes it (wire).
     */
    function openPicker(button, menu, width) {
        closePicker();
        (button.closest("dialog") || document.body).append(menu);
        placeMenu(menu, button, width);
        state.picker = { menu, button };
        button.setAttribute("aria-expanded", "true");
    }

    function closePicker(focusButton) {
        const open = state.picker;
        if (!open) return;
        state.picker = null;
        open.menu.remove();
        open.button.setAttribute("aria-expanded", "false");
        if (focusButton) open.button.focus();
        flushRender(); /* the board waits while a card's menu is open */
    }

    /** The button's own menu is open: pressing it again closes it. */
    const pickerOf = (button) => state.picker && state.picker.button === button;

    /** The statuses under a button (a card on the board, the selection bar): `pick` gets the one chosen, "" for none. */
    function openStatusMenu(button, label, current, pick) {
        if (pickerOf(button)) {
            closePicker();
            return;
        }
        const back = () => closePicker(true);
        const { menu, item } = choiceMenu(
            label,
            current,
            (value) => {
                back();
                pick(value);
            },
            { escape: back, tab: back },
        );
        menu.append(
            h("div", { class: "menu-sep", role: "separator" }),
            item("", h("span", { class: "pill menu-none" }, "No status")),
        );
        openPicker(button, menu, 0);
        focusChoice(menu);
    }

    /** Settings > Status for new jobs: the same menu under its button, with plain labels. */
    function toggleDefaultStatusMenu() {
        const button = $("#setStatus");
        if (pickerOf(button)) {
            closePicker();
            return;
        }
        const back = () => closePicker(true);
        const { menu, item } = choiceMenu(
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
        menu.append(
            h("div", { class: "menu-sep", role: "separator" }),
            item("", h("span", {}, "No status")),
        );
        openPicker(button, menu, button.offsetWidth);
        focusChoice(menu);
    }

    function renderDefaultStatus() {
        $("#setStatusValue").textContent =
            state.settings.defaultStatus || "No status";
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
        /* on whole pixels, so its text stays sharp: a dialog in the middle of the window can sit between two */
        menu.style.top = Math.round(top) + "px";
        menu.style.left =
            Math.round(
                Math.max(8, Math.min(r.left, view.width - menu.offsetWidth)),
            ) + "px"; /* flush with an edge cell */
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
        const saving =
            job && value !== ed.original
                ? saveField(job, ed.f.key, value)
                : null;
        ed.td.replaceChildren(display(job || {}, ed.f));
        if (move) moveFrom(ed.td, move);
        await saving;
        flushRender();
    }

    /**
     * Save what was typed or picked in one of a job's columns (or its posting, "description"). `job`, as the
     * page has it, shows it right away; storage confirms. Ctrl+Z puts back what was there: `tag` makes one
     * step of several saves of a box being typed in (keepUndo). Returns the job as saved, or null.
     */
    async function saveField(job, key, value, tag) {
        const was = Object.assign({}, job);
        const patch =
            key === "status"
                ? jtStatusPatch(job, value, today())
                : { [key]: value };
        Object.assign(job, patch);
        let saved;
        try {
            saved = await jtUpdateJob(job.id, patch);
        } catch (err) {
            toast(err.message, { error: true });
            return null;
        }
        const f = fieldByKey(key);
        keepUndo(
            "Changed the " +
                (f ? f.label.toLowerCase() : "posting") +
                " of " +
                describe(was) +
                ".",
            () =>
                key === "status"
                    ? putBack([was])
                    : jtUpdateJob(was.id, { [key]: was[key] || "" }),
            tag,
        );
        if (
            key === "status" &&
            jtToneOf(value) === "offer" &&
            jtToneOf(was.status) !== "offer"
        )
            offerAsk().catch(() => {});
        return saved;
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

    /** Tick or untick a row on the page, and its checkbox. */
    function setTicked(tr, on) {
        const id = tr.dataset.id;
        if (on) state.selected.add(id);
        else state.selected.delete(id);
        tr.classList.toggle("selected", on);
        const box = tr.querySelector(".c-sel input");
        if (box) box.checked = on;
    }

    /** The heading's checkbox: ticked when every row on the page is, partly when some are. */
    function renderSelectAll() {
        if (!state.selectAll) return;
        const rows = Array.from($("#rows").children);
        const ticked = rows.filter((tr) =>
            state.selected.has(tr.dataset.id),
        ).length;
        state.selectAll.checked = !!rows.length && ticked === rows.length;
        state.selectAll.indeterminate = ticked > 0 && ticked < rows.length;
    }

    /* a row's checkbox changed from the keyboard (Space); presses go through startTickDrag */
    function toggleSelect(id, on) {
        const tr = rowEl(id);
        if (tr) setTicked(tr, on);
        else if (on) state.selected.add(id);
        else state.selected.delete(id);
        renderSelection();
        renderSelectAll();
    }

    /** The heading's checkbox ticks the jobs on this page; the selection bar then offers the rest. */
    function selectAllShown(on) {
        pageOf(visibleJobs()).forEach((j) =>
            on ? state.selected.add(j.id) : state.selected.delete(j.id),
        );
        renderRows();
        renderSelection();
    }

    /** "Select all 230": every job the search and filter let through, on every page. */
    function selectWholeList() {
        visibleJobs().forEach((j) => state.selected.add(j.id));
        renderRows();
        renderSelection();
    }

    /**
     * Pressing a row's checkbox ticks the row (or unticks it); dragging up or down from there does
     * the same to every row between, and moving back gives the rows left behind their old state.
     * Near the headings or the footer the page scrolls, so a drag can go on past the window's edge.
     * Esc puts everything back. The click that ends a press is swallowed (see wire), so the box
     * isn't toggled twice; Space still toggles a focused box the usual way.
     */
    function startTickDrag(e) {
        if (e.button !== 0 || state.ticking) return;
        const cell = e.target.closest ? e.target.closest("td.c-sel") : null;
        const anchor = cell && cell.parentElement;
        if (!anchor || !anchor.dataset.id) return;
        e.preventDefault(); /* no text selection and no focus ring while dragging */
        if (state.editing) commitEdit();
        const rows = Array.from($("#rows").children);
        const drag = {
            rows,
            from: rows.indexOf(anchor),
            to: rows.indexOf(anchor),
            on: !state.selected.has(anchor.dataset.id),
            before: new Set(state.selected),
            y: e.clientY,
            frame: 0,
        };
        state.ticking = drag;
        state.swallowTick = true;
        applyTicks(drag);
        if (window.requestAnimationFrame) {
            const tick = () => {
                tickScroll(drag);
                drag.frame = requestAnimationFrame(tick);
            };
            drag.frame = requestAnimationFrame(tick);
        }
        trackPointer(
            (ev) => {
                drag.y = ev.clientY;
                const over =
                    ev.target && ev.target.closest
                        ? ev.target.closest("#rows > tr[data-id]")
                        : null;
                tickTo(drag, over || rowNear(drag));
            },
            (keep) => {
                if (drag.frame) cancelAnimationFrame(drag.frame);
                if (!keep) {
                    /* Esc, or the window lost focus: as it was before the press */
                    state.selected = new Set(drag.before);
                    drag.rows.forEach((tr) =>
                        setTicked(tr, drag.before.has(tr.dataset.id)),
                    );
                    renderSelection();
                    renderSelectAll();
                }
                state.ticking = null;
                renderSelection(); /* now it may offer "Select all" */
                setTimeout(() => {
                    state.swallowTick = false;
                }, 0);
                flushRender();
            },
        );
    }

    function tickTo(drag, tr) {
        const i = tr ? drag.rows.indexOf(tr) : -1;
        if (i < 0 || i === drag.to) return;
        drag.to = i;
        applyTicks(drag);
    }

    /** Rows from the pressed one to the one the pointer is at take its new state; the others their old one. */
    function applyTicks(drag) {
        const lo = Math.min(drag.from, drag.to);
        const hi = Math.max(drag.from, drag.to);
        drag.rows.forEach((tr, i) => {
            if (tr.isConnected)
                setTicked(
                    tr,
                    i >= lo && i <= hi
                        ? drag.on
                        : drag.before.has(tr.dataset.id),
                );
        });
        renderSelection();
        renderSelectAll();
    }

    /** The part of the window rows show in: under the headings, above the footer. */
    function rowSpace() {
        const top = $("#headRow").getBoundingClientRect().bottom;
        const bottom = $("#tableFoot").getBoundingClientRect().top;
        return bottom > top ? { top, bottom } : null; /* null: no layout */
    }

    /** Over the headings, the footer or past the last row: the row level with the pointer, within that space. */
    function rowNear(drag) {
        const space = rowSpace();
        if (!space || !drag.rows.length) return null;
        const y = Math.min(Math.max(drag.y, space.top + 1), space.bottom - 1);
        return (
            drag.rows.find((tr) => tr.getBoundingClientRect().bottom > y) ||
            drag.rows[drag.rows.length - 1]
        );
    }

    /** Holding the pointer near the headings or the footer scrolls, faster the further in it is. */
    function tickScroll(drag) {
        const space = rowSpace();
        if (!space) return;
        const step = edgeStep(drag.y, space.top + 28, space.bottom - 28);
        if (!step) return;
        const before = window.scrollY;
        window.scrollBy(0, step);
        if (window.scrollY !== before) tickTo(drag, rowNear(drag));
    }

    function clearSelection() {
        state.selected.clear();
        render();
    }

    /* cell editors, menus, dialogs and drags keep their keys */
    const keysTaken = (e) =>
        e.defaultPrevented ||
        e.isComposing ||
        state.editing ||
        state.dragging ||
        state.ticking ||
        state.rowMenu ||
        state.sheetMenu ||
        state.picker ||
        $("dialog[open]");

    /** Is a key press (or a paste) meant for the text box it was made in? */
    function inTextBox(e) {
        const target = e.target && e.target.closest ? e.target : document.activeElement;
        return !!(
            target &&
            (target.isContentEditable ||
                target.closest(
                    'input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable]:not([contenteditable="false"])',
                ))
        );
    }

    /** Row shortcuts leave text fields, cell editors and dialogs in charge of their keys. */
    function onSelectionKey(e) {
        if (!state.selected.size || keysTaken(e)) return;
        const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
        const copy =
            (e.ctrlKey || e.metaKey) &&
            !e.altKey &&
            !e.shiftKey &&
            e.key.toLowerCase() === "c";
        const clear = plain && e.key === "Escape";
        const remove = plain && e.key === "Delete" && !e.repeat;
        if ((!copy && !clear && !remove) || inTextBox(e)) return;
        const selection = window.getSelection();
        if (copy && selection && !selection.isCollapsed) return;
        e.preventDefault();
        if (clear) clearSelection();
        else if (remove) removeJobs(Array.from(state.selected));
        else exportAs("copy");
    }

    function renderSelection() {
        const trash = inTrashView();
        Array.from(state.selected).forEach((id) => {
            const job = jobById(id);
            /* deleted, or moved into or out of the trash (here or in another tab) */
            if (!job || !!job.trashedAt !== trash) state.selected.delete(id);
        });
        const n = state.selected.size;
        $("#selectionBar").hidden = !n;
        $("#selCount").textContent = n + " selected";
        /* the whole page is ticked and more pages match: offer the rest (like the heading's box in Gmail) */
        const rows = Array.from($("#rows").children);
        let rest = 0;
        if (
            n &&
            !state.ticking &&
            rows.length === PAGE_SIZE &&
            rows.every((tr) => state.selected.has(tr.dataset.id))
        ) {
            const list = visibleJobs();
            if (list.some((j) => !state.selected.has(j.id))) rest = list.length;
        }
        $("#selAll").hidden = !rest;
        $("#selAll").textContent = "Select all " + rest;
        /* in the trash: Restore and Delete forever, instead of Status, Favorite and Delete */
        $("#selStatus").hidden = trash;
        $("#selFavorite").hidden = trash;
        $("#selRestore").hidden = !trash;
        $("#selDeleteLabel").textContent = trash ? "Delete forever" : "Delete";
        $("#selDelete").title = trash
            ? "Delete the selected jobs for good (Del)"
            : "Move the selected jobs to the trash (Del)";
        const unfavorite = allFavorites(Array.from(state.selected));
        $("#selFavorite").classList.toggle("on", unfavorite);
        $("#selFavoriteLabel").textContent = unfavorite
            ? "Unfavorite"
            : "Favorite";
    }

    /* ------------------------------------------------- statuses, in bulk */

    /** The selection bar's Status: one for every selected job. */
    function pickSelectedStatus(e) {
        const ids = Array.from(state.selected);
        const jobs = ids.map(jobById).filter(Boolean);
        const same = jobs.every((j) => jtSameStatus(j.status, jobs[0].status));
        openStatusMenu(
            e.currentTarget,
            "Status of the selected jobs",
            jobs.length && same ? jobs[0].status : null,
            (value) => changeStatus(ids, value),
        );
    }

    /** Give jobs a status (the selection bar, the board), shown at once. Undo gives each its own back. */
    async function changeStatus(ids, status) {
        const jobs = ids
            .map(jobById)
            .filter((j) => j && !jtSameStatus(j.status, status));
        if (!jobs.length) return;
        jobs.forEach((j) => Object.assign(j, jtStatusPatch(j, status, today())));
        /* with a status chosen in the filter, some may be out of the list now: no longer ticked */
        const shown = new Set(visibleJobs().map((j) => j.id));
        jobs.forEach((j) => {
            if (!shown.has(j.id)) state.selected.delete(j.id);
        });
        if (busyRows()) queueRender();
        else render();
        let before;
        try {
            before = await jtSetStatus(
                jobs.map((j) => j.id),
                status,
                today(),
            );
        } catch (err) {
            toast(err.message, { error: true });
            return;
        }
        if (!before.length) return;
        const which =
            before.length === 1
                ? describe(before[0])
                : plural(before.length, "job");
        toast(
            status
                ? "Changed " + which + " to “" + status + "”."
                : "Cleared the status of " + which + ".",
            { action: "Undo", run: () => putBack(before) },
        );
        if (
            jtToneOf(status) === "offer" &&
            before.some((j) => jtToneOf(j.status) !== "offer")
        )
            offerAsk().catch(() => {});
    }

    /** Undo a change of status or a follow-up: the jobs' status, date applied and history as they were. */
    async function putBack(before) {
        const back = await jtPutBack(before);
        if (!back.length) throw new Error("That job was deleted.");
    }

    /** Note that applications were followed up today: the wait for a reply starts again. */
    async function markFollowedUp(ids) {
        let before;
        try {
            before = await jtFollowedUp(ids);
        } catch (err) {
            toast(err.message, { error: true });
            return;
        }
        if (!before.length) return;
        toast(
            "Marked " +
                (before.length === 1
                    ? describe(before[0])
                    : plural(before.length, "job")) +
                " as followed up.",
            { action: "Undo", run: () => putBack(before) },
        );
    }

    /* ----------------------------------------------------------- favorites */

    const allFavorites = (ids) =>
        ids.length > 0 && ids.every((id) => (jobById(id) || {}).favorite);

    /** Favorite the jobs, or, when they all are already, unfavorite them. */
    async function toggleFavorite(ids) {
        const on = !allFavorites(ids);
        /* those it changes: some may be favorites already */
        const jobs = ids.map(jobById).filter((j) => j && !!j.favorite !== on);
        if (!jobs.length) return;
        jobs.forEach((j) => {
            if (on) j.favorite = true;
            else delete j.favorite;
        }); /* shows right away; storage confirms */
        queueRender();
        const changed = jobs.map((j) => j.id);
        try {
            await jtSetFavorite(changed, on);
        } catch (err) {
            toast(err.message, { error: true });
            return;
        }
        toast(on ? "Added to favorites." : "Removed from favorites.");
        const which =
            jobs.length === 1 ? describe(jobs[0]) : plural(jobs.length, "job");
        keepUndo(
            on
                ? "Added " + which + " to favorites."
                : "Removed " + which + " from favorites.",
            () => jtSetFavorite(changed, !on),
        );
    }

    /* ----------------------------------------------------------------- undo */

    /**
     * Remember how to take a change back, for Ctrl+Z: the last UNDO_STEPS changes, until the page closes.
     * `text` says what was done ("Moved 3 jobs to the trash."), and `run` takes it back. Changes with the
     * same `tag` one after the other are one step (a box saved as it's typed in): the first one's `run` has
     * what was there before.
     */
    function keepUndo(text, run, tag) {
        const last = state.undo[state.undo.length - 1];
        if (tag && last && last.tag === tag) return last;
        const step = { text, run, tag, sheet: state.sheets.active, el: null };
        state.undo.push(step);
        if (state.undo.length > UNDO_STEPS) state.undo.shift();
        return step;
    }

    /** Take a step back: the last one (Ctrl+Z), or the one of a message's Undo button. Returns whether it could. */
    async function takeBack(step) {
        state.undo = state.undo.filter((x) => x !== step);
        try {
            await step.run();
            return true;
        } catch (err) {
            toast(err.message, { error: true });
            return false;
        }
    }

    /** Ctrl+Z, outside text boxes: take back the last change, in the sheet it was made in, and say which. */
    async function onUndoKey(e) {
        if (
            !(e.ctrlKey || e.metaKey) ||
            e.altKey ||
            e.shiftKey ||
            e.key.toLowerCase() !== "z" ||
            keysTaken(e) ||
            inTextBox(e)
        )
            return;
        const step = state.undo[state.undo.length - 1];
        if (!step) return;
        e.preventDefault();
        if (e.repeat) return; /* one press, one step */
        if (step.el) dropToast(step.el);
        chooseSheet(step.sheet);
        if (await takeBack(step))
            toast("Undone: " + step.text[0].toLowerCase() + step.text.slice(1));
    }

    /**
     * Take back an add, an import, a paste or a restored backup: the jobs go for good, except those changed
     * since, which go to the trash.
     */
    async function undoAdd(added) {
        const changed = added.filter((job) => {
            const now = state.all.find((j) => j.id === job.id);
            return now && now.updatedAt !== job.updatedAt;
        });
        const same = added.filter((job) => !changed.includes(job));
        if (same.length) await jtDeleteJobs(same.map((j) => j.id));
        if (changed.length)
            await jtSetTrashed(
                changed.map((j) => j.id),
                true,
            );
    }

    /* ---------------------------------------------------------------- trash */

    /** Delete (the bar, Del, the row menu): to the trash, or out of it for good when it's open. */
    function removeJobs(ids) {
        return inTrashView() ? deleteForever(ids) : trashJobs(ids);
    }

    /** Deleted jobs go to the trash (the filter's last choice), to be restored or deleted forever. */
    async function trashJobs(ids) {
        if (!ids.length) return;
        const moved = await jtSetTrashed(ids, true);
        ids.forEach((id) => state.selected.delete(id));
        toast(
            moved.length === 1
                ? "Moved " + describe(moved[0]) + " to the trash."
                : "Moved " + plural(moved.length, "job") + " to the trash.",
            {
                action: "Undo",
                run: () =>
                    jtSetTrashed(
                        moved.map((j) => j.id),
                        false,
                    ),
            },
        );
    }

    async function restoreJobs(ids) {
        if (!ids.length) return;
        const back = await jtSetTrashed(ids, false);
        ids.forEach((id) => state.selected.delete(id));
        toast(
            back.length === 1
                ? "Restored " + describe(back[0]) + "."
                : "Restored " + plural(back.length, "job") + ".",
            {
                action: "Undo",
                run: () =>
                    jtSetTrashed(
                        back.map((j) => j.id),
                        true,
                    ),
            },
        );
    }

    /** From the trash, for good; the message still offers Undo, which puts them back in the trash. */
    async function deleteForever(ids) {
        if (!ids.length) return;
        const gone = await jtDeleteJobs(ids);
        ids.forEach((id) => state.selected.delete(id));
        toast(
            gone.length === 1
                ? "Deleted " + describe(gone[0]) + " forever."
                : "Deleted " + plural(gone.length, "job") + " forever.",
            { action: "Undo", run: () => jtRestoreJobs(gone) },
        );
    }

    /* ---------------------------------------------------------------- sheets */

    /* the most a sheet's name can have */
    const SHEET_NAME_MAX = 30;
    const sheetById = (id) =>
        state.sheets.list.find((s) => s.id === id) || null;
    const openSheet = () =>
        sheetById(state.sheets.active) || state.sheets.list[0];
    const sheetTabEl = (id) =>
        Array.from($("#sheetTabs").children).find(
            (tab) => tab.dataset.sheet === id,
        ) || null;

    /** The open sheet's jobs (state.jobs), out of every saved job (state.all). */
    function pickSheet() {
        state.jobs = state.all.filter(
            (j) => jtSheetOf(j, state.sheets) === state.sheets.active,
        );
    }

    /**
     * The tabs at the bottom left, one for each sheet, each with a button for its menu (Rename,
     * Delete). They're drawn again only when sheets are added, renamed or deleted, and otherwise
     * marked again, so both clicks of a double-click (rename) land on the same tab.
     */
    function renderSheets() {
        if (state.renaming) return; /* not while a name is being typed */
        const box = $("#sheetTabs");
        const list = state.sheets.list;
        const tabs = Array.from(box.children);
        const same =
            tabs.length === list.length &&
            tabs.every(
                (tab, i) =>
                    tab.dataset.sheet === list[i].id &&
                    tab.querySelector(".sheet-name").textContent ===
                        list[i].name,
            );
        if (!same) {
            const had = document.activeElement;
            const from =
                had && box.contains(had) ? had.closest("[data-sheet]") : null;
            box.replaceChildren(...list.map(sheetTab));
            const back = from && sheetTabEl(from.dataset.sheet);
            if (back) back.querySelector(".sheet-name").focus();
        }
        Array.from(box.children).forEach((tab) => {
            const on = tab.dataset.sheet === state.sheets.active;
            tab.classList.toggle("on", on);
            const name = tab.querySelector(".sheet-name");
            if (on) name.setAttribute("aria-current", "true");
            else name.removeAttribute("aria-current");
        });
        /* at the most: still pressable, to say why nothing is added */
        const full = list.length >= JT_MAX_SHEETS;
        $("#sheetAdd").setAttribute("aria-disabled", String(full));
        $("#sheetAdd").title = full
            ? "You can only have up to " + JT_MAX_SHEETS + " sheets"
            : "Add a sheet";
    }

    function sheetTab(sheet) {
        return h(
            "div",
            { class: "sheet-tab", "data-sheet": sheet.id },
            h(
                "button",
                {
                    type: "button",
                    class: "sheet-name",
                    onclick: () => chooseSheet(sheet.id),
                    ondblclick: () => startRename(sheet.id),
                    onkeydown: (e) => {
                        if (e.key !== "F2") return; /* like a spreadsheet */
                        e.preventDefault();
                        startRename(sheet.id);
                    },
                },
                sheet.name,
            ),
            h(
                "button",
                {
                    type: "button",
                    class: "sheet-more",
                    "aria-label": "Rename, duplicate or delete " + sheet.name,
                    "aria-haspopup": "menu",
                    "aria-expanded": "false",
                    title: "Rename, duplicate or delete",
                    onclick: (e) => {
                        if (state.sheetMenu && state.sheetMenu.id === sheet.id)
                            closeSheetMenu(true);
                        else openSheetMenu(sheet.id, e);
                    },
                },
                icon("chevronDown"),
            ),
        );
    }

    function chooseSheet(id) {
        if (id === state.sheets.active || !sheetById(id)) return;
        setSheets({ list: state.sheets.list, active: id });
    }

    /** Show a change to the sheets made here (added, renamed or another one chosen), and keep it. */
    function setSheets(next) {
        next = jtSheetsFrom(next);
        const moved = next.active !== state.sheets.active;
        state.sheets = next;
        sheetsChanged(moved);
        jtSaveSheets(next).catch((err) => toast(err.message, { error: true }));
    }

    /**
     * The sheets changed, here or in another tab. Another sheet open (`moved`) shows from its top,
     * with nothing ticked and every job (a search stays).
     */
    function sheetsChanged(moved) {
        if (moved) {
            moveOn();
            closeSheetMenu();
            state.selected.clear();
            state.status = null;
            state.page = 0;
            window.scrollTo(0, 0);
        }
        pickSheet();
        renderSheets();
        if (busyRows()) queueRender();
        else render();
    }

    /** Scroll to a job (a new one, or ?focus=), opening its sheet first if another one is open, and leaving Stats. */
    function pointOut(id) {
        state.pendingFocus = id;
        if (state.view === "stats") state.view = state.listView;
        const job = state.all.find((j) => j.id === id);
        const sheet = job && jtSheetOf(job, state.sheets);
        if (sheet && sheet !== state.sheets.active)
            setSheets({ list: state.sheets.list, active: sheet });
        else if (busyRows()) queueRender();
        else render();
    }

    /** Add a sheet ("Sheet 2", "Sheet 3") and open it. */
    function addSheet() {
        const list = state.sheets.list;
        if (list.length >= JT_MAX_SHEETS) {
            toast("You can only have up to " + JT_MAX_SHEETS + " sheets.");
            return;
        }
        const taken = new Set(list.map((s) => s.name.toLowerCase()));
        let n = list.length + 1;
        while (taken.has("sheet " + n)) n++;
        const sheet = { id: crypto.randomUUID(), name: "Sheet " + n };
        setSheets({ list: list.concat(sheet), active: sheet.id });
    }

    /** Rename a sheet in its tab (a double-click, F2 or its menu): Enter or leaving the box keeps the name, Esc doesn't. */
    function startRename(id) {
        const tab = sheetTabEl(id);
        const sheet = sheetById(id);
        if (!tab || !sheet || state.renaming) return;
        closeSheetMenu();
        const input = h("input", {
            type: "text",
            class: "sheet-input",
            value: sheet.name,
            maxlength: String(SHEET_NAME_MAX),
            "aria-label": "Sheet name",
            spellcheck: "false",
            autocomplete: "off",
            onkeydown: (e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    finishRename(true);
                } else if (e.key === "Escape") {
                    e.preventDefault();
                    e.stopPropagation();
                    finishRename(false);
                }
            },
            onblur: () => finishRename(true),
        });
        state.renaming = { id, input };
        tab.style.width = tab.offsetWidth + "px"; /* the input fills the tab, so its width doesn't change */
        tab.classList.add("renaming");
        tab.querySelector(".sheet-name").replaceWith(input);
        input.focus();
        input.select();
    }

    function finishRename(save) {
        const r = state.renaming;
        if (!r) return;
        state.renaming = null;
        const typing =
            document.activeElement ===
            r.input; /* Enter or Esc, not a click elsewhere */
        const sheet = sheetById(r.id);
        const name = r.input.value
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, SHEET_NAME_MAX);
        /* a blank name keeps the old one; another sheet's name (in any case) isn't taken */
        const changed = save && sheet && name && name !== sheet.name;
        const taken = state.sheets.list.some(
            (s) => s.id !== r.id && s.name.toLowerCase() === name.toLowerCase(),
        );
        $("#sheetTabs").replaceChildren(); /* drawn again, with the name */
        if (changed && !taken)
            setSheets({
                list: state.sheets.list.map((s) =>
                    s.id === r.id ? { id: s.id, name } : s,
                ),
                active: state.sheets.active,
            });
        else renderSheets();
        if (changed && taken)
            toast("There’s already a sheet called " + name + ".");
        const tab = typing && sheetTabEl(r.id);
        if (tab) quietFocus(tab.querySelector(".sheet-name"));
    }

    /**
     * Back on the tab after Enter or Esc, for the keyboard, without the ring Chrome would draw
     * after a key (asked: no highlight once a name is typed); the next key brings it back.
     */
    function quietFocus(el) {
        const loud = () => {
            el.classList.remove("quiet");
            el.removeEventListener("keydown", loud);
            el.removeEventListener("blur", loud);
        };
        el.classList.add("quiet");
        el.addEventListener("keydown", loud);
        el.addEventListener("blur", loud);
        el.focus();
    }

    /**
     * Delete a sheet (never the only one), asked first: its jobs, those in its trash too, are
     * deleted for good, with no Undo (asked 2026-12-11).
     */
    function askDeleteSheet(id) {
        const sheet = sheetById(id);
        if (!sheet || state.sheets.list.length < 2) return;
        const jobs = state.all.filter((j) => jtSheetOf(j, state.sheets) === id);
        const trashed = jobs.filter((j) => j.trashedAt).length;
        const live = jobs.length - trashed;
        $("#sheetDeleteTitle").textContent = "Delete “" + sheet.name + "”?";
        $("#sheetDeleteText").textContent = !jobs.length
            ? "It has no jobs."
            : (live
                  ? "Its " +
                    plural(live, "job") +
                    (trashed ? " and the " + trashed + " in its trash" : "")
                  : "The " + plural(trashed, "job") + " in its trash") +
              " will be deleted too. This can’t be undone.";
        state.sheetToDelete = id;
        openModal("#sheetDeleteDialog");
    }

    /** Delete it (Delete sheet, in the dialog). The one before it (or after it) opens if it was open. */
    async function deleteSheet() {
        const id = state.sheetToDelete;
        state.sheetToDelete = null;
        $("#sheetDeleteDialog").close();
        const list = state.sheets.list;
        const i = list.findIndex((s) => s.id === id);
        if (i < 0 || list.length < 2) return;
        const to =
            id === state.sheets.active
                ? (list[i - 1] || list[i + 1]).id
                : state.sheets.active;
        let done;
        try {
            done = await jtDeleteSheet(id, to);
        } catch (err) {
            toast(err.message, { error: true });
            return;
        }
        if (!done) return;
        state.undo = []; /* some of its steps are about jobs that are gone */
        const n = done.jobs.length;
        toast(
            "Deleted " +
                done.sheet.name +
                (n ? " and its " + plural(n, "job") : "") +
                ".",
        );
    }

    /**
     * Duplicate a sheet (its menu): "Copy of Sheet 1", right after it, with a copy of each of its
     * jobs (not those in its trash), opened when the copy is saved.
     */
    async function duplicateSheet(id) {
        const sheet = sheetById(id);
        if (!sheet) return;
        if (state.sheets.list.length >= JT_MAX_SHEETS) {
            toast("You can only have up to " + JT_MAX_SHEETS + " sheets.");
            return;
        }
        let done;
        /* the copies aren't new jobs: not highlighted (onStorageChange sees them while this is set) */
        state.fresh.copying = true;
        try {
            done = await jtCopySheet(id, freeSheetName("Copy of " + sheet.name));
        } catch (err) {
            toast(err.message, { error: true });
            return;
        } finally {
            state.fresh.copying = false;
        }
        if (!done) return;
        done.jobs.forEach((j) => state.fresh.seen.add(j.id));
        const n = done.jobs.length;
        toast(
            "Duplicated " +
                sheet.name +
                (n ? " with its " + plural(n, "job") : "") +
                ".",
        );
    }

    /** `base`, or with a number when another sheet has that name (in any case), within SHEET_NAME_MAX. */
    function freeSheetName(base) {
        const taken = new Set(
            state.sheets.list.map((s) => s.name.toLowerCase()),
        );
        base = base.slice(0, SHEET_NAME_MAX).trim();
        let name = base;
        for (let n = 2; taken.has(name.toLowerCase()); n++) {
            const end = " " + n;
            name = base.slice(0, SHEET_NAME_MAX - end.length).trim() + end;
        }
        return name;
    }

    /** Move jobs to another sheet (the row menu); Undo brings them back to this one. */
    async function moveJobs(ids, to) {
        const sheet = sheetById(to);
        const from = state.sheets.active;
        if (!ids.length || !sheet || to === from) return;
        let moved;
        try {
            moved = await jtMoveJobs(ids, to);
        } catch (err) {
            toast(err.message, { error: true });
            return;
        }
        ids.forEach((id) => state.selected.delete(id));
        toast(
            "Moved " +
                (moved.length === 1
                    ? describe(moved[0])
                    : plural(moved.length, "job")) +
                " to " +
                sheet.name +
                ".",
            {
                action: "Undo",
                run: () =>
                    jtMoveJobs(
                        moved.map((j) => j.id),
                        from,
                    ),
            },
        );
    }

    /** A sheet's menu: Rename, Duplicate and Delete, above its tab, or at the pointer after a right-click. */
    function openSheetMenu(id, e) {
        const sheet = sheetById(id);
        const tab = sheetTabEl(id);
        if (!sheet || !tab || state.renaming) return;
        if (state.editing) commitEdit();
        closeSheetMenu();
        closeRowMenu();
        closeMenus();
        /* "Delete" stays in the menu, greyed out, when it's the only sheet; "Duplicate" when there's no room */
        const only =
            state.sheets.list.length < 2
                ? "The only sheet can’t be deleted"
                : "";
        const full =
            state.sheets.list.length >= JT_MAX_SHEETS
                ? "You can only have up to " + JT_MAX_SHEETS + " sheets"
                : "";
        const item = (name, label, run, kind, off) =>
            h(
                "button",
                {
                    type: "button",
                    role: "menuitem",
                    class: kind,
                    "aria-disabled": off ? "true" : null,
                    title: off || null,
                    onclick: () => {
                        if (off) return;
                        closeSheetMenu();
                        run();
                    },
                },
                icon(name),
                label,
            );
        const menu = h(
            "div",
            {
                class: "menu sheet-menu",
                role: "menu",
                tabindex: "-1",
                "aria-label": sheet.name,
                oncontextmenu: (event) => event.preventDefault(),
                onkeydown: (event) => {
                    if (moveInMenu(menu, event)) return;
                    if (event.key !== "Escape" && event.key !== "Tab") return;
                    event.preventDefault();
                    event.stopPropagation();
                    closeSheetMenu(true);
                },
            },
            item("pencil", "Rename", () => startRename(id)),
            item("copy", "Duplicate", () => duplicateSheet(id), null, full),
            item("trash", "Delete…", () => askDeleteSheet(id), "danger", only),
        );
        const more = tab.querySelector(".sheet-more");
        document.body.append(menu);
        state.sheetMenu = { menu, id, more };
        more.setAttribute("aria-expanded", "true");
        if (e && e.type === "contextmenu" && e.button === 2)
            placeAtPointer(menu, e, tab);
        else {
            const r = tab.getBoundingClientRect();
            const view = viewSize();
            menu.style.left =
                Math.max(
                    8,
                    Math.min(r.left, view.width - menu.offsetWidth - 8),
                ) + "px";
            menu.style.top = Math.max(8, r.top - menu.offsetHeight - 6) + "px";
        }
        menu.querySelector("button").focus({ preventScroll: true });
    }

    /** Close a sheet's menu; from the keyboard, the focus goes back to its tab. */
    function closeSheetMenu(refocus) {
        const open = state.sheetMenu;
        if (!open) return;
        state.sheetMenu = null;
        open.menu.remove();
        open.more.setAttribute("aria-expanded", "false");
        const tab = sheetTabEl(open.id);
        if (refocus && tab)
            (open.more.isConnected
                ? open.more
                : tab.querySelector(".sheet-name")
            ).focus();
    }

    /* ------------------------------------------------------- the row menu */

    /* right-clicking these opens the browser's own menu instead */
    const OWN_MENU = 'a, input:not([type="checkbox"]), textarea, select';

    /** A right press doesn't focus the cell under it, so no blue border shows. */
    function onRowPress(e) {
        if (e.button === 2 && !e.target.closest(OWN_MENU)) e.preventDefault();
    }

    /**
     * Right-click on a row or a card (or the Menu key or Shift+F10 on a cell): Job details, Mark as
     * followed up, Copy, Paste (jobs copied here), Favorite, Move to each other sheet and Delete (in the
     * trash: Copy, Restore and Delete forever), for that row, or for every checked row when it is one of
     * them. Links and text boxes keep the browser's own menu.
     */
    function onRowMenu(e) {
        if (e.target.closest(OWN_MENU)) return;
        const tr = e.target.closest("tr[data-id], .job-card");
        const job = tr && jobById(tr.dataset.id);
        if (!job) return;
        e.preventDefault();
        openRowMenu(job, tr, e);
    }

    function openRowMenu(job, tr, e) {
        const ids = state.selected.has(job.id)
            ? state.jobs
                  .filter((j) => state.selected.has(j.id))
                  .map((j) => j.id)
            : [job.id];
        const rows = ids.length > 1 ? " " + ids.length + " rows" : "";
        const trash = inTrashView();
        const others = trash
            ? []
            : state.sheets.list.filter((s) => s.id !== state.sheets.active);
        const one = ids.length === 1 && !trash;
        /* those waiting for a reply since yesterday or longer */
        const waiting = trash
            ? []
            : ids.filter((id) => daysWaited(jobById(id) || {}) >= 1);
        showRowMenu(
            [
                one ? ["fileText", "Job details", () => openDetails(job.id)] : null,
                one && jtAiReady()
                    ? [
                          "sparkles",
                          "Write a cover letter",
                          () => openDetails(job.id, "letter"),
                      ]
                    : null,
                waiting.length
                    ? [
                          "reply",
                          (ids.length > 1
                              ? "Mark " + plural(waiting.length, "row")
                              : "Mark") + " as followed up",
                          () => markFollowedUp(waiting),
                      ]
                    : null,
                one && hasInterview(job)
                    ? [
                          "calendarPlus",
                          "Add interview to Google Calendar",
                          () => addToCalendar(job),
                      ]
                    : null,
                one || waiting.length ? "sep" : null,
                [
                    "copy",
                    "Copy" + rows,
                    () => copyRows(ids.map(jobById).filter(Boolean)),
                ],
                pasteItem(),
                ...(trash
                    ? [
                          ["reset", "Restore" + rows, () => restoreJobs(ids)],
                          [
                              "trash",
                              "Delete forever" + rows,
                              () => deleteForever(ids),
                              "danger",
                          ],
                      ]
                    : [
                          allFavorites(ids)
                              ? [
                                    "star",
                                    "Unfavorite" + rows,
                                    () => toggleFavorite(ids),
                                    "on",
                                ]
                              : [
                                    "star",
                                    "Favorite" + rows,
                                    () => toggleFavorite(ids),
                                ],
                          /* to each other sheet; a line above and below sets them apart */
                          ...(others.length
                              ? [
                                    "sep",
                                    ...others.map((s) => [
                                        "moveTo",
                                        "Move" + rows + " to " + s.name,
                                        () => moveJobs(ids, s.id),
                                    ]),
                                    "sep",
                                ]
                              : []),
                          [
                              "trash",
                              "Delete" + rows,
                              () => trashJobs(ids),
                              "danger",
                          ],
                      ]),
            ],
            e,
            { tr, label: "Actions for " + (rows.trim() || describe(job)) },
        );
    }

    /** Days a job has waited for a reply (jtWaitingSince): NaN when it isn't waiting for one. */
    const daysWaited = (job) => jtDaysBetween(jtWaitingSince(job), today());
    /* an interview today or later */
    const hasInterview = (job) => jtInterviewIn(job, today()) >= 0;

    /**
     * Google Calendar's page for a new event, with the job's interview filled in, to check and save there.
     * It's for the whole day (such an event ends the day after): Jobsave doesn't keep a time.
     */
    function addToCalendar(job) {
        const day = (iso) => iso.replace(/-/g, "");
        const name = [job.title, job.company].filter(Boolean).join(" at ");
        const contact = [job.contactPerson, job.contactEmail]
            .filter(Boolean)
            .join(", ");
        const event = new URLSearchParams({
            action: "TEMPLATE",
            text: "Interview" + (name ? ": " + name : ""),
            dates:
                day(job.interviewDate) +
                "/" +
                day(jtAddDays(job.interviewDate, 1)),
            details: [
                contact ? "Contact: " + contact : "",
                isWebLink(job.link) ? job.link : "",
            ]
                .filter(Boolean)
                .join("\n"),
        });
        chrome.tabs.create({
            url: "https://calendar.google.com/calendar/render?" + event,
        });
    }

    /**
     * Right-click where there's no row (a sheet without jobs, or under or beside the rows or cards): Paste,
     * when jobs were copied here. Otherwise, and on links and text boxes, the browser's own menu.
     */
    function onTableMenu(e) {
        if (
            e.defaultPrevented ||
            e.target.closest(OWN_MENU) ||
            e.target.closest("#rows, #tableFoot, #stats")
        )
            return;
        const paste = pasteItem();
        if (!paste) return;
        e.preventDefault();
        showRowMenu([paste], e, { label: "Paste" });
    }

    /**
     * The right-click menu, at the pointer: `items` are [icon, label, run, kind], "sep" for a line,
     * or null (left out). `at.tr`: the row it's for, shaded while it's open.
     */
    function showRowMenu(items, e, at) {
        if (state.editing) commitEdit(); /* an open status menu */
        closeRowMenu();
        closeMenus();
        closeSheetMenu();
        const tr = at.tr || null;
        const cell = e.target.closest("td.cell, .job-card button");
        /* opened from the keyboard, closing it puts the focus back where it came from; after a
           right-click that would outline the cell */
        const keys = e.button !== 2;
        const back = () => {
            closeRowMenu();
            if (keys && cell && cell.isConnected)
                cell.focus({ preventScroll: true });
        };
        const item = ([name, label, run, kind]) =>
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
                label,
            );
        const menu = h(
            "div",
            {
                class: "menu row-menu",
                role: "menu",
                tabindex: "-1",
                "aria-label": at.label,
                oncontextmenu: (event) => event.preventDefault(),
                onkeydown: (event) => {
                    if (moveInMenu(menu, event)) return;
                    if (event.key !== "Escape" && event.key !== "Tab") return;
                    event.preventDefault();
                    event.stopPropagation();
                    back();
                },
            },
            ...items
                .filter(Boolean)
                .map((it) =>
                    it === "sep"
                        ? h("div", { class: "menu-sep", role: "separator" })
                        : item(it),
                ),
        );
        if (tr) tr.classList.add("context"); /* gray, like a hovered row */
        document.body.append(menu);
        state.rowMenu = { menu, tr };
        placeAtPointer(menu, e, cell || tr || e.target);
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
        if (open.tr) open.tr.classList.remove("context");
        flushRender();
    }

    /* ------------------------------------------------------------ adding */

    /**
     * The box for one of a job's columns, in Add manually and in Job details. `at.ids` starts the ids of its
     * label and its value, as both can be on the page at once ("j" and "d"); `at.change(value, field)` is
     * called with what's picked from a menu or a calendar.
     */
    function formField(f, value, at) {
        if (hasMenu(f)) return formChoice(f, value, at);
        if (f.type === "date") return formDate(f, value, at);
        const box =
            f.type === "long"
                ? h("textarea", { name: f.key, rows: "3", class: "input" })
                : h("input", {
                      name: f.key,
                      class: "input",
                      type: f.type === "email" ? "email" : "text",
                      spellcheck: f.type === "link" ? "false" : null,
                  });
        box.value = value;
        return box;
    }

    /** Its label over it, `span` of the form's 6 columns wide. */
    const formLabel = (f, span, box, at) =>
        h(
            "label",
            { style: "grid-column: span " + span },
            h("span", { id: at.ids + "l-" + f.key }, f.label),
            box,
        );

    /**
     * The status, Work Setup and dates (asked 2026-12-12: the table's look, not the browser's dropdown and
     * date box): a button like the form's other boxes, opening the table's menu or calendar under it. Its
     * value attribute is what the form saves, so form.elements reads it like the box it replaced, and
     * setValue(v) shows another one. `open(button, set)` opens the menu, `show(value)` draws the value.
     */
    function formPicker(f, value, at, popup, open, show, mark) {
        const shown = h("span", {
            class: "select-value",
            id: at.ids + "v-" + f.key,
        });
        const button = h(
            "button",
            {
                type: "button",
                class: "input select-btn",
                name: f.key,
                "aria-haspopup": popup,
                "aria-expanded": "false",
                "aria-labelledby":
                    at.ids + "l-" + f.key + " " + at.ids + "v-" + f.key,
                onclick: () => {
                    if (pickerOf(button)) closePicker();
                    else open(button, pick);
                },
            },
            shown,
            icon(mark, "caret"),
        );
        button.setValue = (v) => {
            button.value = v;
            shown.replaceChildren(show(v));
        };
        const pick = (v) => {
            const same = v === button.value;
            button.setValue(v);
            closePicker(true);
            if (!same && at.change) at.change(v, f);
        };
        button.setValue(value);
        return button;
    }

    /** The status (colored labels, as in the table, and in the box too) or Work Setup (plain ones). */
    function formChoice(f, value, at) {
        const status = f.type === "status";
        const label = status ? statusPill : (s) => h("span", {}, s);
        const none = () =>
            status
                ? h("span", { class: "pill menu-none" }, "No status")
                : h("span", { class: "menu-blank" }, "Not set");
        const open = (button, pick) => {
            const back = () => closePicker(true);
            const { menu, item } = choiceMenu(
                f.label,
                button.value,
                pick,
                { escape: back, tab: back },
                label,
                status ? statusOptions() : f.options,
            );
            menu.append(
                h("div", { class: "menu-sep", role: "separator" }),
                item("", none()),
            );
            openPicker(button, menu, button.offsetWidth);
            focusChoice(menu);
        };
        return formPicker(
            f,
            value,
            at,
            "menu",
            open,
            (v) => (v ? label(v) : none()),
            "chevronDown",
        );
    }

    /** A date: the table's calendar. */
    function formDate(f, value, at) {
        const open = (button, pick) => {
            const { picker, focusDay } = datePicker(f.label, button.value, {
                pick,
                escape: () => closePicker(true),
            });
            openPicker(button, picker, 0);
            focusDay();
        };
        return formPicker(
            f,
            value,
            at,
            "dialog",
            open,
            (v) => (v ? prettyDate(v) : ""),
            "calendar",
        );
    }

    function openJobDialog() {
        const form = $("#jobForm");
        delete form.dataset.force;
        /* a job still to apply to has no date applied, unless one was picked */
        const dateFor = (status) =>
            status && jtStageOf({ status }) === "saved" ? "" : today();
        let dated = false;
        const at = {
            ids: "j",
            change: (value, f) => {
                if (f.key === "dateApplied") dated = true;
                if (f.key === "status" && !dated)
                    form.elements.dateApplied.setValue(dateFor(value));
            },
        };
        const start = {
            status: state.settings.defaultStatus,
            dateApplied: dateFor(state.settings.defaultStatus),
        };
        $("#jobFields").replaceChildren(
            ...FORM_LAYOUT.map(([key, span]) => {
                const f = fieldByKey(key);
                return formLabel(f, span, formField(f, start[key] || "", at), at);
            }),
            h("div", { class: "alert warn", id: "jobFormMsg", hidden: true }),
        );
        openModal("#jobDialog");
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
        const dup = jtFindDuplicate(state.jobs, job);
        if (dup && !form.dataset.force) {
            form.dataset.force = "1";
            note.hidden = false;
            note.textContent =
                "Already in your list: " +
                describe(dup) +
                ". Click Add job again to add it anyway.";
            return;
        }
        const saved = await jtAddJob(job, state.sheets.active);
        $("#jobDialog").close();
        state.pendingFocus = saved.id;
        queueRender();
        toast("Added " + describe(saved) + ".", {
            action: "Undo",
            run: () => undoAdd([saved]),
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
            toast("There are no jobs to export.");
            return;
        }
        /* downloads end with a Favorite column, which Import CSV reads back */
        const fields = exportFields();
        const all = fields.concat(JT_FAVORITE_COLUMN);
        if (kind === "csv") {
            download(
                "jobsave-" + today() + ".csv",
                jtCsv(list, all),
                "text/csv;charset=utf-8",
            );
            toast("Downloaded " + plural(list.length, "job") + " as CSV.");
        } else if (kind === "xlsx") {
            download(
                "jobsave-" + today() + ".xlsx",
                jtXlsx(list, "Job Updates", all),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            );
            toast(
                "Downloaded " +
                    plural(list.length, "job") +
                    " as an Excel file.",
            );
        } else if (kind === "copy") {
            await copyRows(list);
        }
    }

    /* every export has the table's column order, hidden columns included in their places */
    const exportFields = () => state.layout.order.map(fieldByKey);

    /** Copy jobs to paste into Google Sheets, or into a sheet here (pasteJobs). */
    async function copyRows(list) {
        const text = jtRowsForSheets(list, exportFields());
        try {
            await navigator.clipboard.writeText(text);
        } catch (e) {
            toast("Couldn’t copy. Try Download CSV instead.", { error: true });
            return;
        }
        rememberCopy(text, list);
        toast("Copied successfully.");
    }

    /* ---------------------------------------------------- pasting jobs */

    /* copied jobs, for the browser session (another Jobsave tab can paste them too) */
    const COPIED_KEY = "copiedJobs";

    /**
     * The jobs just copied, whole (the copied text has only the columns): Ctrl+V or Paste in the
     * right-click menu adds them to the open sheet. The text tells whether the clipboard still
     * holds them.
     */
    function rememberCopy(text, list) {
        state.copied = { text, jobs: list.map((j) => Object.assign({}, j)) };
        chrome.storage.session
            .set({ [COPIED_KEY]: state.copied })
            .catch(() => {});
    }

    /* text copied on this page instead (a cell's text, a search): the clipboard no longer holds jobs */
    function forgetCopy() {
        if (!state.copied) return;
        state.copied = null;
        chrome.storage.session.remove(COPIED_KEY).catch(() => {});
    }

    /** "Paste 2 jobs", for the right-click menus; none in the trash, or with nothing copied. */
    function pasteItem() {
        if (!state.copied || inTrashView()) return null;
        const jobs = state.copied.jobs;
        return ["paste", "Paste " + plural(jobs.length, "job"), () => pasteJobs(jobs)];
    }

    /** Ctrl+V outside text boxes: jobs copied here go into the open sheet, if the clipboard still holds them. */
    function onPaste(e) {
        if (e.defaultPrevented || !state.copied || state.editing || $("dialog[open]")) return;
        if (inTextBox(e)) return;
        const same = (t) => String(t || "").replace(/\r\n?/g, "\n").trim();
        const text = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
        if (!text || same(text) !== same(state.copied.text)) return;
        e.preventDefault();
        pasteJobs(state.copied.jobs);
    }

    /**
     * Add copies of jobs to the open sheet. Those already in it are left out, as Import CSV does;
     * when all of them are, the message offers to paste them anyway.
     */
    async function pasteJobs(jobs, anyway) {
        closeRowMenu();
        if (inTrashView()) {
            toast("Jobs can’t be pasted into the trash.");
            return;
        }
        const sheet = openSheet();
        const live = liveJobs();
        const fresh = anyway
            ? jobs
            : jobs.filter((j) => !jtFindDuplicate(live, j));
        const skipped = jobs.length - fresh.length;
        if (!fresh.length) {
            toast(
                (jobs.length === 1 ? "That job is" : "Those jobs are") +
                    " already in " +
                    sheet.name +
                    ".",
                { action: "Paste anyway", run: () => pasteJobs(jobs, true) },
            );
            return;
        }
        let added;
        try {
            added = await jtAddJobs(fresh, sheet.id);
        } catch (err) {
            toast(err.message, { error: true });
            return;
        }
        state.pendingFocus = added[0].id;
        queueRender();
        toast(
            "Pasted " +
                (added.length === 1
                    ? describe(added[0])
                    : plural(added.length, "job")) +
                " into " +
                sheet.name +
                "." +
                (skipped
                    ? " " +
                      plural(skipped, "job") +
                      (skipped === 1 ? " was" : " were") +
                      " already there."
                    : ""),
            { action: "Undo", run: () => undoAdd(added) },
        );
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
            toast(parsed.error, { error: true });
            return;
        }
        /* jobs in the trash don't count: importing one adds it again */
        const seen = new Set(
            liveJobs()
                .map((j) => j.key)
                .filter(Boolean),
        );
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
        openModal("#importDialog");
    }

    async function confirmImport() {
        const added = await jtAddJobs(state.pendingImport, state.sheets.active);
        state.pendingImport = [];
        $("#importDialog").close();
        toast("Imported " + plural(added.length, "job") + ".", {
            action: "Undo",
            run: () => undoAdd(added),
        });
    }

    /* the developer button (see dev.js) */
    async function addDummyJobs() {
        const added = await jtAddJobs(jtDummyJobs(50), state.sheets.active);
        toast("Added " + plural(added.length, "dummy job") + ".", {
            action: "Undo",
            run: () => undoAdd(added),
        });
    }

    /* ------------------------------------------------------------ account */

    /* cloud-config.js names the Supabase project; cloud.js (in the background) does the saving */
    const cloudReady = () =>
        typeof JT_CLOUD !== "undefined" && !!(JT_CLOUD.url && JT_CLOUD.anonKey);
    const savedWhen = (iso) =>
        new Date(iso).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
        });

    const KEEP_A_COPY =
        "Removing the extension deletes them, so download a backup now and then.";

    /** Settings > Account: Google sign-in, and where the jobs are kept. With "failed", a sign-in error to show. */
    async function renderAccount(failed) {
        const st =
            (await chrome.runtime.sendMessage({ type: "cloud-status" })) || {};
        const problem = failed || st.error;
        const alert = problem
            ? h(
                  "div",
                  { class: "alert err", role: "alert" },
                  icon("alert"),
                  h("span", { class: "alert-text" }, problem),
              )
            : null;
        /* jobs over the account's 100 kB a job: kept here, not saved there until they're shorter */
        const big = (st.tooBig || [])
            .map((id) => state.all.find((j) => j.id === id))
            .filter(Boolean);
        const tooBig = big.length
            ? h(
                  "div",
                  { class: "alert warn", role: "status" },
                  icon("alert"),
                  h(
                      "span",
                      { class: "alert-text" },
                      big.length === 1
                          ? describe(big[0]) +
                                " is too long to save to your account. Shorten its notes, or its posting in Job details, and it will be saved."
                          : big.length +
                                " jobs are too long to save to your account, such as " +
                                describe(big[0]) +
                                ". Shorten their notes, or their postings in Job details, and they will be saved.",
                  ),
              )
            : null;
        const button = (id, cls, label, run, ...kids) =>
            h(
                "button",
                { type: "button", class: "btn " + cls, id, onclick: run },
                ...kids,
                label,
            );
        let note =
            savedCount() + " saved in this browser profile only. " + KEEP_A_COPY;
        if (!st.ready) {
            $("#accountBox").replaceChildren(
                h(
                    "p",
                    { class: "desc" },
                    "Signing in to keep your jobs in an account isn’t set up in this copy of Jobsave. Whoever installs it fills in extension/cloud-config.js (see the README, “Saving to an account”).",
                ),
            );
        } else if (!st.signedIn) {
            $("#accountBox").replaceChildren(
                h(
                    "p",
                    { class: "desc" },
                    "Sign in with Google to keep your job list in your account. It’s saved there as you go and appears on any computer where you sign in. The jobs already here come along.",
                ),
                button(
                    "cloudSignIn",
                    "btn-primary",
                    "Sign in with Google",
                    cloudSignIn,
                    googleMark(),
                ),
                ...(alert ? [alert] : []),
            );
        } else {
            $("#accountBox").replaceChildren(
                h(
                    "div",
                    { class: "setting" },
                    h(
                        "div",
                        { class: "setting-text" },
                        h("label", {}, st.email || "Signed in"),
                        h(
                            "p",
                            { id: "cloudWhen" },
                            st.busy
                                ? "Saving…"
                                : st.syncedAt
                                  ? "Saved to your account " +
                                    savedWhen(st.syncedAt) +
                                    "."
                                  : "Not saved yet.",
                        ),
                    ),
                    h(
                        "div",
                        { class: "account-actions" },
                        button(
                            "cloudSignOut",
                            "btn-ghost",
                            "Sign out",
                            cloudSignOut,
                        ),
                    ),
                ),
                ...(alert ? [alert] : []),
                ...(tooBig ? [tooBig] : []),
                accountDeleteRow(st),
            );
            note =
                savedCount() +
                ", kept in this browser and in your account (" +
                (st.email || "signed in") +
                "). Signing out keeps them here.";
        }
        $("#dataNote").textContent = note;
        state.ai.signedIn = !!st.signedIn;
        drawCredits();
    }

    /** Google's colored "G", as Google asks sign-in buttons to show it. */
    function googleMark() {
        const NS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(NS, "svg");
        Object.entries({
            viewBox: "0 0 48 48",
            width: 16,
            height: 16,
            "aria-hidden": "true",
            class: "icon google-mark",
        }).forEach(([k, v]) => svg.setAttribute(k, v));
        [
            [
                "#EA4335",
                "M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z",
            ],
            [
                "#4285F4",
                "M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z",
            ],
            [
                "#FBBC05",
                "M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z",
            ],
            [
                "#34A853",
                "M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z",
            ],
        ].forEach(([fill, d]) => {
            const path = document.createElementNS(NS, "path");
            path.setAttribute("fill", fill);
            path.setAttribute("d", d);
            svg.appendChild(path);
        });
        return svg;
    }

    /* this tab goes to Google and comes back through signin.html (cloud.js); no pop-up window */
    async function cloudSignIn(e) {
        const btn = e.currentTarget;
        btn.disabled = true;
        const res =
            (await chrome.runtime.sendMessage({ type: "cloud-sign-in" })) || {};
        if (res.url) location.assign(res.url);
        else if (res.error) await renderAccount(res.error);
    }

    /** Delete account, asked twice: first the button, then "Delete your account?" with Cancel. */
    function accountDeleteRow(st) {
        const asking = !!state.confirmDeleteAccount;
        const button = (id, cls, label, run) =>
            h(
                "button",
                { type: "button", class: "btn " + cls, id, onclick: run },
                label,
            );
        const ask = (yes) => async () => {
            state.confirmDeleteAccount = yes;
            await renderAccount();
            $(yes ? "#cloudDeleteNo" : "#cloudDelete")?.focus();
        };
        return h(
            "div",
            { class: "setting account-delete" },
            h(
                "div",
                { class: "setting-text" },
                h(
                    "label",
                    {},
                    asking ? "Delete your account?" : "Delete account",
                ),
                h(
                    "p",
                    {},
                    asking
                        ? "This deletes " +
                              (st.email || "your account") +
                              " and the copy of your jobs saved in it. Jobs in this browser, or on your other computers, stay there. It can’t be undone."
                        : "Deletes your account and the copy of your jobs saved in it. The jobs in this browser stay.",
                ),
            ),
            h(
                "div",
                { class: "account-actions" },
                ...(asking
                    ? [
                          button(
                              "cloudDeleteNo",
                              "btn-ghost",
                              "Cancel",
                              ask(false),
                          ),
                          button(
                              "cloudDeleteYes",
                              "btn-secondary btn-danger",
                              "Delete account",
                              cloudDeleteAccount,
                          ),
                      ]
                    : [
                          button(
                              "cloudDelete",
                              "btn-secondary btn-danger",
                              "Delete account…",
                              ask(true),
                          ),
                      ]),
            ),
        );
    }

    async function cloudDeleteAccount(e) {
        e.currentTarget.disabled = true;
        const res =
            (await chrome.runtime.sendMessage({
                type: "cloud-delete-account",
            })) || {};
        state.confirmDeleteAccount = false;
        await renderAccount(res.error);
        if (!res.error)
            toast("Account deleted. Your jobs stay in this browser.");
    }

    async function cloudSignOut() {
        await chrome.runtime.sendMessage({ type: "cloud-sign-out" });
        await renderAccount();
        toast("Signed out. Your jobs stay in this browser.");
    }

    /* ------------------------------------------------------------ settings */

    /** Settings shows one section at a time, chosen in its sidebar. */
    function showSettingsPane(name) {
        state.settingsPane = name;
        document
            .querySelectorAll("#settingsDialog .settings-nav [data-pane]")
            .forEach((b) =>
                b.setAttribute("aria-current", String(b.dataset.pane === name)),
            );
        document.querySelectorAll("#settingsPane > section").forEach((sec) => {
            sec.hidden = sec.dataset.pane !== name;
        });
        $("#settingsPane").scrollTop = 0;
    }

    function openSettings() {
        const s = state.settings;
        state.confirmDeleteAccount = false;
        const ai = jtAiReady();
        $('#settingsDialog .settings-nav [data-pane="resume"]').hidden = !ai;
        if (state.settingsPane === "resume" && !ai) state.settingsPane = "";
        showSettingsPane(
            state.settingsPane || (cloudReady() ? "account" : "appearance"),
        );
        renderAccount();
        if (ai) {
            renderResume();
            refreshSignIn()
                .then((inside) => {
                    drawCredits();
                    if (inside) return refreshCredits();
                })
                .catch(() => {});
        }
        renderThemes();
        $("#setAuto").checked = !!s.autoOnApply;
        renderCardStyles();
        readSiteAccess();
        renderDefaultStatus();
        renderReminders();
        $("#remindTestNote").textContent = REMIND_TEST_NOTE;
        renderAbout();
        $("#dataNote").textContent =
            savedCount() + " saved in this browser profile only. " + KEEP_A_COPY;
        openModal("#settingsDialog");
    }

    /* Settings > Theme: System, Light or Dark (base.css has the colors; theme.js applies them) */
    function renderThemes() {
        const current = (/(light|dark)$/.exec(state.settings.theme || "") || [
            "system",
        ])[0]; /* older "slate-dark" counts as dark */
        const preview = (mode) =>
            h(
                "span",
                { class: "theme-preview", "data-mode": mode },
                h("span", { class: "tp-bar" }, h("span", { class: "tp-logo" })),
                h(
                    "span",
                    { class: "tp-card" },
                    h("span", { class: "tp-line" }),
                    h("span", { class: "tp-line short" }),
                    h("span", { class: "tp-chip" }),
                ),
            );
        const option = (choice, name, label, ...previews) =>
            h(
                "button",
                {
                    type: "button",
                    class: "theme-option",
                    "data-choice": choice,
                    "aria-label": label,
                    "aria-pressed": String(choice === current),
                    onclick: () => chooseTheme(choice),
                },
                h(
                    "span",
                    { class: "theme-look", "aria-hidden": "true" },
                    ...previews,
                ),
                h("span", { class: "theme-name", "aria-hidden": "true" }, name),
            );
        const list = $("#themeList");
        if (!list.children.length)
            list.replaceChildren(
                option(
                    "system",
                    "System",
                    "System: light or dark like your computer",
                    preview("light"),
                    preview("dark"),
                ),
                option("light", "Light", "Light", preview("light")),
                option("dark", "Dark", "Dark", preview("dark")),
            );
        pressChoice(list, current);
    }

    /** Mark the chosen tile; drawn once and then updated, so a redraw keeps keyboard focus there. */
    function pressChoice(list, current) {
        list.querySelectorAll("[data-choice]").forEach((b) =>
            b.setAttribute(
                "aria-pressed",
                String(b.dataset.choice === current),
            ),
        );
    }

    function chooseTheme(choice) {
        state.settings.theme = choice;
        window.jtTheme.apply(
            choice,
        ); /* at once; other open pages follow the saved setting */
        chrome.storage.sync.set({ theme: choice });
        renderThemes();
        $('#themeList [data-choice="' + choice + '"]').focus();
    }

    /* Settings > Confirmation card > Card style (cardStyle): the card with the job, one line, or
       nothing but the toolbar icon's tick. background.js shows it (toast.js draws it); jobs added
       by hand always get the full card. The third item is the button's tooltip. */
    const CARD_STYLES = [
        [
            "full",
            "Default",
            "Default: a card with the job’s title and company, Undo and Open Jobsave",
        ],
        [
            "minimal",
            "Minimal",
            "Minimal: one line saying the job was added, with Undo",
        ],
        [
            "hidden",
            "Hidden",
            "Hidden: nothing on the page, only a tick on the Jobsave icon",
        ],
    ];

    function renderCardStyles() {
        renderCardStyle();
        renderCardLook();
    }

    /** A row of buttons like Card appearance's; drawn once, then re-marked (pressChoice) to keep focus. */
    function renderCardStyle() {
        const current = CARD_STYLES.some(
            ([c]) => c === state.settings.cardStyle,
        )
            ? state.settings.cardStyle
            : "full";
        $("#cardTest").disabled = current === "hidden"; /* nothing to show */
        const box = $("#cardStyle");
        if (!box.children.length)
            box.replaceChildren(
                ...CARD_STYLES.map(([choice, name, tip]) =>
                    h(
                        "button",
                        {
                            type: "button",
                            "data-choice": choice,
                            title: tip,
                            onclick: () => chooseCardStyle(choice),
                        },
                        name,
                    ),
                ),
            );
        pressChoice(box, current);
    }

    /* Settings > Confirmation card > Card appearance: System, Light or Dark (cardMode); toast.js draws it */
    const CARD_LOOKS = [
        ["system", "System"],
        ["light", "Light"],
        ["dark", "Dark"],
    ];

    function renderCardLook() {
        const mode = ["light", "dark"].includes(state.settings.cardMode)
            ? state.settings.cardMode
            : "system";
        const box = $("#cardLook");
        if (!box.children.length)
            box.replaceChildren(
                ...CARD_LOOKS.map(([choice, name]) =>
                    h(
                        "button",
                        {
                            type: "button",
                            "data-choice": choice,
                            onclick: () => chooseCardLook(choice),
                        },
                        name,
                    ),
                ),
            );
        const hidden =
            state.settings.cardStyle === "hidden"; /* no card to style */
        box.querySelectorAll("button").forEach((b) => {
            b.setAttribute("aria-pressed", String(b.dataset.choice === mode));
            b.disabled = hidden;
        });
    }

    function chooseCardLook(choice) {
        state.settings.cardMode = choice;
        chrome.storage.sync.set({ cardMode: choice });
        renderCardLook();
        $('#cardLook [data-choice="' + choice + '"]').focus();
    }

    /** Test: draw a sample card as a job site would show it (toast.js), in the chosen style, above Settings. */
    async function testCard() {
        const res =
            (await chrome.runtime.sendMessage({ type: "test-card" })) || {};
        if (!res.view) return; /* Hidden: the button is off then */
        jobTrackerToast(res.view, res.font, false, $("#settingsDialog"));
    }

    function chooseCardStyle(choice) {
        state.settings.cardStyle = choice;
        chrome.storage.sync.set({ cardStyle: choice });
        renderCardStyles();
        renderSiteAccess();
        $('#cardStyle [data-choice="' + choice + '"]').focus();
    }

    /* ------------------------------------------------------------ reminders */

    /* Settings > Reminders: background.js shows them (remind.js says which) */
    const REMIND_TEST_NOTE =
        "Shows a sample notification. If nothing appears, turn on notifications for your browser in your computer’s settings.";

    function renderReminders() {
        $("#setInterviews").checked = !!state.settings.remindInterviews;
        $("#setFollowUps").checked = !!state.settings.remindFollowUps;
        const box = $("#followUpDays");
        if (!box.children.length)
            box.replaceChildren(
                ...JT_FOLLOW_UP_DAYS.map((n) =>
                    h(
                        "button",
                        {
                            type: "button",
                            "data-choice": String(n),
                            "aria-label": n + " days",
                            onclick: () => chooseFollowUpDays(n),
                        },
                        String(n),
                    ),
                ),
            );
        pressChoice(box, String(jtFollowUpDays(state.settings)));
    }

    /** Days without a reply before a job is marked, listed and reminded of. */
    function chooseFollowUpDays(n) {
        state.settings.followUpDays = n;
        chrome.storage.sync.set({ followUpDays: n });
        renderReminders();
        queueRender();
    }

    async function testReminder() {
        const res =
            (await chrome.runtime.sendMessage({ type: "test-reminder" })) || {};
        $("#remindTestNote").textContent = res.blocked
            ? "Your browser doesn’t let Jobsave show notifications. Turn them on in the browser’s settings for Jobsave, then test again."
            : "Sent. If nothing appeared, turn on notifications for your browser in your computer’s settings.";
    }

    /* --------------------------------------------------------------- backups */

    /** Settings > Your data > Download: every sheet and its jobs, whole, in one file (backup.js). */
    function downloadBackup() {
        download(
            "jobsave-backup-" + today() + ".json",
            jtBackup(
                state.sheets,
                state.all,
                chrome.runtime.getManifest().version,
            ),
            "application/json",
        );
        toast("Downloaded a backup of " + savedCount() + ".");
    }

    /** Restore: the file's jobs that aren't here are added, to their own sheets. */
    async function onRestoreFile() {
        const input = $("#restoreFile");
        const file = input.files[0];
        input.value = "";
        if (!file) return;
        const backup = jtReadBackup(await file.text());
        if (backup.error) {
            toast(backup.error, { error: true });
            return;
        }
        let done;
        try {
            done = await jtRestoreBackup(backup);
        } catch (err) {
            toast(err.message, { error: true });
            return;
        }
        if (!done.jobs.length) {
            toast(
                backup.jobs.length
                    ? "Every job in that backup is already here."
                    : "That backup has no jobs in it.",
            );
            return;
        }
        $("#settingsDialog").close(); /* to see them */
        const names = (list) => list.map((s) => "“" + s + "”").join(" and ");
        toast(
            "Restored " +
                plural(done.jobs.length, "job") +
                (done.sheets.length
                    ? ", with the sheet" +
                      (done.sheets.length > 1 ? "s " : " ") +
                      names(done.sheets.map((s) => s.name))
                    : "") +
                "." +
                (done.noRoom.length
                    ? " There was no room for " +
                      names(done.noRoom) +
                      ", so " +
                      (done.noRoom.length > 1 ? "their" : "its") +
                      " jobs are in " +
                      openSheet().name +
                      "."
                    : ""),
            { action: "Undo", run: () => undoRestore(done) },
        );
    }

    /** The restored jobs go again, then the sheets added for them, unless something else is in them by now. */
    async function undoRestore(done) {
        await undoAdd(done.jobs);
        const added = new Set(done.sheets.map((s) => s.id));
        if (!added.size) return;
        const [sheets, jobs] = await Promise.all([jtSheets(), jtListJobs()]);
        const used = new Set(jobs.map((j) => jtSheetOf(j, sheets)));
        const list = sheets.list.filter((s) => !added.has(s.id) || used.has(s.id));
        if (list.length < sheets.list.length)
            await jtSaveSheets({ list, active: sheets.active });
    }

    /* -------------------------------------------------- the card on every site */

    /**
     * Access to all sites is optional (manifest.json): it lets the card show on the company sites
     * Apply leads to. The first time a card couldn't be shown there, background.js said so in a
     * notification and noted the ask (JT_SITE_ASK_KEY); this page then offers it in a bar until it
     * is answered, and Settings > Confirmation card has it as a switch. Chrome asks only after a click.
     */
    async function readSiteAccess() {
        const [granted, saved] = await Promise.all([
            jtHasAllSites(),
            chrome.storage.local.get(JT_SITE_ASK_KEY),
        ]);
        state.allSites = granted;
        state.siteAsk = saved[JT_SITE_ASK_KEY] || null;
        renderSiteAccess();
    }

    function renderSiteAccess() {
        const asked =
            state.siteAskOpen ||
            (!!state.siteAsk && state.siteAsk.answered === "");
        $("#siteBar").hidden =
            !!state.allSites || !asked || state.settings.cardStyle === "hidden";
        $("#setAllSites").checked = !!state.allSites;
    }

    /** Chrome's own question; it must start straight from the click, before anything is awaited. */
    function askForAllSites() {
        return chrome.permissions
            .request({ origins: JT_ALL_SITES })
            .catch(() => false);
    }

    async function answerSiteAccess(answer) {
        state.siteAskOpen = false;
        await chrome.storage.local.set({
            [JT_SITE_ASK_KEY]: {
                at:
                    (state.siteAsk && state.siteAsk.at) ||
                    new Date().toISOString(),
                answered: answer,
            },
        });
        await readSiteAccess();
    }

    async function allowAllSites() {
        const granted = await askForAllSites();
        await answerSiteAccess(granted ? "yes" : "no");
        if (granted) toast("The card now shows on every site.");
    }

    async function onSiteSwitch(e) {
        const sw = e.currentTarget;
        if (sw.checked) {
            const granted = await askForAllSites();
            if (granted) await answerSiteAccess("yes");
            else sw.checked = false;
        } else {
            await chrome.permissions
                .remove({ origins: JT_ALL_SITES })
                .catch(() => false);
            await readSiteAccess();
        }
    }

    /** From the notification's "Show the card on every site" (or #site-access): offer it here. */
    async function offerSiteAccess() {
        state.siteAskOpen = true;
        await readSiteAccess();
        if (state.allSites) {
            state.siteAskOpen = false;
            toast("Jobsave already shows its card on every site.");
        } else if (state.settings.cardStyle !== "hidden")
            $("#siteAllow").focus();
    }

    /* ------------------------------------------------------------- about */

    /** Jobsave's website and tip page (links.js): buttons in the top bar, each once it has an address. */
    function renderTopLinks() {
        const links = window.JT_LINKS || {};
        for (const [id, href] of [
            ["#homeLink", links.home],
            ["#tipLink", links.tip],
        ]) {
            $(id).hidden = !href;
            if (href) $(id).href = href;
        }
    }

    /** Settings > About: the version, the tip page and Jobsave's own pages (links.js). */
    function renderAbout() {
        const links = window.JT_LINKS || {};
        const link = (href, label, ...kids) =>
            h("a", { href, target: "_blank", rel: "noopener" }, ...kids, label);
        const pages = [
            links.home ? link(links.home, "Website") : null,
            links.privacy ? link(links.privacy, "Privacy policy") : null,
        ].filter(Boolean);
        $("#aboutBox").replaceChildren(
            h(
                "p",
                { class: "about-version" },
                "Jobsave " + chrome.runtime.getManifest().version,
            ),
            h(
                "p",
                { class: "desc" },
                "Free to use. Saves the jobs you apply to, in your browser and, if you sign in, in your account.",
            ),
            ...(links.tip
                ? [
                      h(
                          "div",
                          { class: "setting" },
                          h(
                              "div",
                              { class: "setting-text" },
                              h("label", {}, "Leave a tip"),
                              h(
                                  "p",
                                  {},
                                  "If Jobsave helped your job hunt, a tip keeps it free and going.",
                              ),
                          ),
                          h(
                              "a",
                              {
                                  class: "btn btn-secondary",
                                  id: "aboutTip",
                                  href: links.tip,
                                  target: "_blank",
                                  rel: "noopener",
                              },
                              icon("heart"),
                              "Leave a tip",
                          ),
                      ),
                  ]
                : []),
            h(
                "div",
                { class: "setting" },
                h(
                    "div",
                    { class: "setting-text" },
                    h("label", {}, "Send feedback"),
                    h(
                        "p",
                        {},
                        "Report a problem or share an idea. It goes straight to Jobsave’s inbox.",
                    ),
                ),
                h(
                    "button",
                    {
                        type: "button",
                        class: "btn btn-secondary",
                        id: "aboutFeedback",
                        onclick: () => openFeedback(),
                    },
                    icon("message"),
                    "Write a message",
                ),
            ),
            ...(pages.length
                ? [h("p", { class: "about-links" }, ...pages)]
                : []),
        );
    }

    /* ------------------------------------------------------------ feedback */

    /*
     * The feedback form (the top bar's Feedback, Settings > About, or Report it on the card that found no
     * job details): feedback.js sends it. What's typed stays in the form until it's sent, or the page closes.
     */
    const FEEDBACK_HINTS = {
        problem:
            "What happened, and on which site? What did you expect instead?",
        idea: "What would you like Jobsave to do, and when would you use it?",
        other: "Anything you’d like to say or ask",
    };

    function openFeedback() {
        renderFeedback();
        openModal("#feedbackDialog");
        $("#feedbackText").focus();
    }

    function renderFeedback() {
        const box = $("#feedbackKind");
        if (!box.children.length)
            box.replaceChildren(
                ...Object.entries(JT_FEEDBACK.kinds).map(([choice, name]) =>
                    h(
                        "button",
                        {
                            type: "button",
                            "data-choice": choice,
                            onclick: () => {
                                state.feedback.kind = choice;
                                renderFeedback();
                                showFeedbackError("");
                            },
                        },
                        name,
                    ),
                ),
            );
        pressChoice(box, state.feedback.kind);
        $("#feedbackText").placeholder = FEEDBACK_HINTS[state.feedback.kind];
        $("#feedbackDetailsText").textContent = jtFeedbackDetails();
        countFeedback();
    }

    /** How long the message is, once it nears the most it can be. */
    function countFeedback() {
        const n = $("#feedbackText").value.length;
        $("#feedbackCount").textContent =
            n < JT_FEEDBACK.max - 300
                ? ""
                : n.toLocaleString("en-US") +
                  " of " +
                  JT_FEEDBACK.max.toLocaleString("en-US");
    }

    /** "Report it", on the card that found no job details: the form, with that page's address in it. */
    async function reportPage() {
        const saved = await chrome.storage.session
            .get(JT_REPORT_KEY)
            .catch(() => ({}));
        const url = saved[JT_REPORT_KEY];
        const box = $("#feedbackText");
        if (url) {
            chrome.storage.session.remove(JT_REPORT_KEY).catch(() => {});
            const draft = box.value.trimEnd();
            box.value =
                (draft ? draft + "\n\n" : "") +
                "Jobsave found no job details on this page:\n" +
                url +
                "\n\n";
            state.feedback.kind = "problem";
        }
        openFeedback();
        box.setSelectionRange(box.value.length, box.value.length);
        box.scrollTop = box.scrollHeight;
    }

    async function sendFeedback(e) {
        e.preventDefault();
        if (state.feedback.sending) return;
        const text = $("#feedbackText");
        const email = $("#feedbackEmail");
        const message = {
            kind: state.feedback.kind,
            message: text.value,
            email: email.value.trim(),
            details: $("#feedbackDetails").checked ? jtFeedbackDetails() : "",
        };
        const length = message.message.trim().length;
        const wrong =
            length < JT_FEEDBACK.min || length > JT_FEEDBACK.max
                ? ["message", text]
                : message.email && !jtIsEmail(message.email)
                  ? ["email", email]
                  : null;
        if (wrong) {
            showFeedbackError(wrong[0]);
            wrong[1].focus();
            return;
        }
        const button = $("#feedbackSend");
        const busy = (on) => {
            state.feedback.sending = on;
            button.setAttribute("aria-disabled", String(on)); /* not disabled, which would drop the focus */
            button.textContent = on ? "Sending…" : "Send";
        };
        showFeedbackError("");
        busy(true);
        const code = await jtSendFeedback(message);
        busy(false);
        const dialog = $("#feedbackDialog");
        if (code === "sent") {
            /* unless it was changed while it was being sent */
            if (text.value === message.message) {
                text.value = "";
                dialog.close();
            }
            toast("Thanks! Your message was sent.");
            return;
        }
        showFeedbackError(code, message);
        /* closed meanwhile: the message is still in the form */
        if (!dialog.open)
            toast("Your message wasn’t sent.", {
                error: true,
                action: "Show",
                run: openFeedback,
            });
    }

    /** Why the message wasn't sent, by its code (feedback.js); with the `message`, ways to send it as an email instead. */
    function showFeedbackError(code, message) {
        const box = $("#feedbackError");
        box.hidden = !code;
        if (!code) {
            box.replaceChildren();
            return;
        }
        const copy = () =>
            copyWriting(jtFeedbackText(message), "Your message was");
        box.replaceChildren(
            icon("alert"),
            h(
                "span",
                { class: "alert-text" },
                JT_FEEDBACK.why[code] || JT_FEEDBACK.why.other,
                message ? h("b", {}, " " + JT_FEEDBACK.email) : null,
            ),
            ...(message
                ? [
                      h(
                          "a",
                          {
                              class: "btn btn-secondary",
                              href: jtFeedbackMail(message),
                              onclick: copy,
                          },
                          icon("mail"),
                          "Write an email",
                      ),
                      h(
                          "button",
                          {
                              type: "button",
                              class: "btn btn-secondary",
                              onclick: copy,
                          },
                          icon("copy"),
                          "Copy message",
                      ),
                  ]
                : []),
        );
        if (box.scrollIntoView) box.scrollIntoView({ block: "nearest" });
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

    /* the most messages shown at once (asked 2026-12-11): a new one pushes out the oldest */
    const MAX_TOASTS = 3;
    /* how long a message stays (asked 2026-12-12: 2 seconds; the card on job sites keeps its own
       time); an error longer, to be read. Not while the pointer is on it or its buttons have the
       keyboard, so Undo can still be reached. */
    const TOAST_MS = 2000;
    const ERROR_TOAST_MS = 12000;

    /**
     * A message at the bottom right, the same whatever happened: dark in a light theme and light in
     * a dark one, like the selection bar. An error (opts.error) is announced at once and stays longer.
     * What its Undo takes back, Ctrl+Z does too (keepUndo).
     */
    function toast(text, opts) {
        opts = opts || {};
        const el = h(
            "div",
            { class: "toast", role: opts.error ? "alert" : "status" },
            h("span", {}, text),
        );
        const step = opts.action === "Undo" ? keepUndo(text, opts.run) : null;
        if (step) step.el = el;
        if (opts.action)
            el.append(
                h(
                    "button",
                    {
                        type: "button",
                        onclick: () => {
                            dropToast(el);
                            if (step) takeBack(step);
                            else opts.run();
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
                    onclick: () => dropToast(el),
                },
                icon("x"),
            ),
        );
        placeToasts();
        const box = $("#toasts");
        box.append(el);
        /* past MAX_TOASTS the oldest go, except one being used from the keyboard (its Undo focused) */
        const staying = Array.from(box.children).filter(
            (t) => !t.classList.contains("leaving"),
        );
        const extra = staying.length - MAX_TOASTS;
        if (extra > 0)
            staying
                .filter((t) => !t.contains(document.activeElement))
                .slice(0, extra)
                .forEach(dropToast);
        let timer = 0;
        const held = { pointer: false, keys: false };
        const wait = () => {
            clearTimeout(timer);
            if (!held.pointer && !held.keys)
                timer = setTimeout(
                    () => dropToast(el),
                    opts.error ? ERROR_TOAST_MS : TOAST_MS,
                );
        };
        const hold = (why, on) => {
            held[why] = on;
            wait();
        };
        el.addEventListener("pointerenter", () => hold("pointer", true));
        el.addEventListener("pointerleave", () => hold("pointer", false));
        el.addEventListener("focusin", () => hold("keys", true));
        el.addEventListener("focusout", (e) => {
            if (!el.contains(e.relatedTarget)) hold("keys", false);
        });
        wait();
    }

    /** A message fades out, then goes (and goes anyway where nothing is drawn, as in a hidden tab). */
    function dropToast(el) {
        if (el.classList.contains("leaving")) return;
        el.classList.add("leaving");
        const gone = () => el.remove();
        el.addEventListener("animationend", gone, { once: true });
        setTimeout(gone, 400);
    }

    /* ------------------------------------------------------------- dialogs */

    /**
     * Open a dialog, over any other. An open dialog covers the rest of the page and makes it unclickable,
     * messages and their Undo too, so they show inside the one on top.
     */
    function openModal(id) {
        const dialog = $(id);
        if (dialog.open) return;
        dialog.showModal();
        state.dialogs = state.dialogs.filter((d) => d !== dialog);
        state.dialogs.push(dialog);
        placeToasts();
    }

    /** Messages go inside the dialog on top, or back on the page. */
    function placeToasts() {
        const box = $("#toasts");
        state.dialogs = state.dialogs.filter((d) => d.open);
        const home = state.dialogs[state.dialogs.length - 1] || document.body;
        if (box.parentElement === home) return;
        /* moved where Chrome can (133), so messages showing don't slide in again */
        if (home.moveBefore) home.moveBefore(box, null);
        else home.append(box);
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
            if (changes.cardStyle) renderSiteAccess();
            if (changes.followUpDays) queueRender(); /* which jobs are marked */
            if ($("#settingsDialog").open) {
                renderThemes();
                renderCardStyles();
                renderDefaultStatus();
                renderReminders();
            }
            return;
        }
        if (area === "session") {
            /* jobs copied (or other text copied) in another Jobsave tab */
            if (changes[COPIED_KEY])
                state.copied = changes[COPIED_KEY].newValue || null;
            return;
        }
        if (area !== "local") return;
        if (changes.cloudStatus && $("#settingsDialog").open) renderAccount();
        if (changes[JT_RESUME_KEY]) syncResume().catch(() => {});
        if (changes[JT_SITE_ASK_KEY]) readSiteAccess().catch(() => {});
        if (changes[JT_FILES_KEY]) checkForUpdate().catch(() => {});
        if (changes[LAYOUT_KEY] && !state.dragging) {
            /* columns moved or resized in another Jobsave tab (our own saves match what we have) */
            const layout = readLayout(changes[LAYOUT_KEY].newValue);
            if (layoutText(layout) !== layoutText(state.layout)) {
                state.layout = layout;
                state.headStale = true;
                queueRender();
            }
        }
        /* sheets added, renamed, deleted or chosen, in another tab or on another computer (our
           own changes are already shown; they come back with only the time they were made) */
        let moved = null;
        if (changes[JT_SHEETS_KEY]) {
            const next = jtSheetsFrom(changes[JT_SHEETS_KEY].newValue);
            if (
                jtSheetsText(next.list) !== jtSheetsText(state.sheets.list) ||
                next.active !== state.sheets.active
            ) {
                moved = next.active !== state.sheets.active;
                state.sheets = next;
                /* "Delete sheet?" about a sheet deleted meanwhile */
                if (state.sheetToDelete && !sheetById(state.sheetToDelete))
                    $("#sheetDeleteDialog").close();
            } else state.sheets.updatedAt = next.updatedAt;
        }
        let touched = false;
        Object.keys(changes).forEach((key) => {
            if (key.indexOf(JT_PREFIX) !== 0) return;
            touched = true;
            const id = key.slice(JT_PREFIX.length);
            const i = state.all.findIndex((j) => j.id === id);
            const next = changes[key].newValue;
            if (next) {
                if (i >= 0) state.all[i] = next;
                else {
                    state.all.push(next);
                    if (state.fresh.copying) state.fresh.seen.add(id);
                }
            } else if (i >= 0) {
                state.all.splice(i, 1);
                state.selected.delete(id);
            }
        });
        if (touched) state.all.sort(jtNewestFirst);
        /* the job whose details are open: changed, or deleted (Delete forever, or on another computer) */
        if (
            state.details &&
            changes[JT_PREFIX + state.details.id] &&
            $("#detailsDialog").open
        ) {
            if (detailsJob()) refreshDetails();
            else $("#detailsDialog").close();
        }
        if (moved !== null) sheetsChanged(moved);
        else if (touched) {
            pickSheet();
            queueRender();
        }
    }

    /* ---------------------------------------------- job details and writing */

    /*
     * Job details (the row menu, a card on the board, the card's Cover letter): the job's columns to edit,
     * what to do next and its history; the posting's text, kept with the job; and with writing set up
     * (writing.js, jtAiReady) what Jobsave's server writes for the job from the user's resume. A section
     * is drawn when it's shown, and again when writing ends; typing in it saves the text (saveSoon)
     * without drawing it again.
     */
    const WRITING = {
        letter: {
            label: "Cover letter",
            button: "Write a cover letter",
            about: "A cover letter for this job, written from your resume and the posting. Read it before you send it: it says only what your resume says.",
            note: "Anything to mention (optional)",
            hint: "For example: I can start in January.",
        },
        prep: {
            label: "Interview prep",
            button: "Write interview prep",
            about: "The questions this interviewer is likely to ask and how to answer them from your experience, gaps to be ready for, and questions to ask them.",
            note: "Anything to focus on (optional)",
            hint: "For example: a technical interview with the team lead.",
        },
        followUp: {
            label: "Follow-up email",
            button: "Write a follow-up email",
            about: "A short, polite email asking about your application, for when a week or two has passed without a reply.",
            note: "Anything to mention (optional)",
            hint: "For example: I’m available to start right away.",
        },
        thankYou: {
            label: "Thank-you email",
            button: "Write a thank-you email",
            about: "An email thanking the interviewer, to send within a day of the interview.",
            note: "What you talked about (optional)",
            hint: "For example: their new mobile app, and my work on a similar one.",
        },
    };
    /* its sections: these always, and what's written for the job once writing is set up */
    const DETAIL_PANES = ["details", "posting"];
    const WRITING_PANES = [...Object.keys(WRITING), "answers"];
    let detailVisits = 0;
    const costOf = (kind) => (state.ai.costs || JT_AI_COSTS)[kind] || 1;
    const detailsJob = () =>
        (state.details && state.all.find((j) => j.id === state.details.id)) ||
        null;
    /* the resume as it's sent: without personal details */
    const resumeText = () =>
        state.resume && state.resume.text
            ? jtResumeClean(state.resume.text).text
            : "";

    /** Open a job's details at a section: "details" (the default), "posting", a kind of text, or "answers". */
    async function openDetails(id, pane, tries = 0) {
        const job = state.all.find((j) => j.id === id);
        if (!job) {
            /* just saved: it may not have arrived here yet */
            if (tries < 10) setTimeout(() => openDetails(id, pane, tries + 1), 200);
            return;
        }
        closeMenus();
        flushDetails();
        const ai = jtAiReady();
        if (!DETAIL_PANES.concat(ai ? WRITING_PANES : []).includes(pane))
            pane = "details";
        state.details = {
            id,
            pane,
            visit: ++detailVisits /* what's typed in a box on one visit is one step to undo */,
            busy: null,
            error: null,
            notes: {},
            question: "",
            interviewer: null,
            timers: {},
            pending: {},
        };
        document
            .querySelectorAll("#detailsDialog .settings-nav [data-ai]")
            .forEach((b) => {
                b.hidden = !ai;
            });
        renderDetailsHead(job);
        if (ai) await refreshSignIn().catch(() => {});
        if (!state.details || state.details.id !== id) return;
        showDetailsPane(pane);
        openModal("#detailsDialog");
        if (ai && state.ai.signedIn) refreshCredits().catch(() => {});
    }

    function renderDetailsHead(job) {
        $("#detailsTitle").textContent = job.title || "Job details";
        $("#detailsSub").textContent = [job.company, job.status]
            .filter(Boolean)
            .join(" · ");
    }

    function showDetailsPane(name) {
        state.details.pane = name;
        document
            .querySelectorAll("#detailsDialog .settings-nav [data-pane]")
            .forEach((b) =>
                b.setAttribute("aria-current", String(b.dataset.pane === name)),
            );
        renderDetailsPane();
        $("#detailsPane").scrollTop = 0;
    }

    function renderDetailsPane() {
        const d = state.details;
        const job = detailsJob();
        if (!d || !job) return;
        const parts =
            d.pane === "details"
                ? detailsPane(job)
                : d.pane === "posting"
                  ? postingPane(job)
                  : d.pane === "answers"
                    ? answersPane(job)
                    : writingPane(job, d.pane);
        closePicker(); /* a menu or calendar of the section before */
        $("#detailsPane").replaceChildren(...parts.filter(Boolean));
    }

    /** The job changed: here, in another tab or on another computer. Show it, but leave what's being typed alone. */
    function refreshDetails() {
        const job = detailsJob();
        const { pane, pending } = state.details;
        const show = (box, value, key) => {
            if (box.setValue) {
                if (box.value !== value) box.setValue(value);
            } else if (
                box.value !== value &&
                box !== document.activeElement &&
                !pending[key]
            )
                box.value = value;
        };
        renderDetailsHead(job);
        if (pane === "details") {
            redraw($("#detailsActions"), detailActions(job), $("#detailsHead"));
            $("#detailsFields")
                .querySelectorAll("[name]")
                .forEach((box) => show(box, job[box.name] || "", box.name));
            redraw($("#detailsHistory"), historyLines(job), $("#historyHead"));
        } else if (pane === "posting")
            show($("#postingText"), job.description || "", "description");
        /* waiting for its posting: nothing is typed there */
        else if ($("#detailsPane .note.gate")) renderDetailsPane();
    }

    /** Draw a list of buttons again if it changed. The keyboard's place in it is kept, or goes to `heading`. */
    function redraw(box, parts, heading) {
        const next = h("div", {}, ...parts);
        if (next.innerHTML === box.innerHTML) return;
        const at = document.activeElement;
        const key = box.contains(at) ? at.dataset.key || "" : null;
        box.replaceChildren(...next.childNodes);
        if (key === null) return;
        const same = Array.from(box.querySelectorAll("[data-key]")).find(
            (b) => b.dataset.key === key,
        );
        (same || heading).focus({ preventScroll: true });
    }

    /** The first section: what to do next, the job's columns, and its history. */
    function detailsPane(job) {
        const at = { ids: "d", change: (value, f) => saveDetail(job.id, f.key, value) };
        const field = ([key, span]) => {
            const f = fieldByKey(key);
            const box = formField(f, job[key] || "", at);
            if (!box.setValue)
                box.addEventListener("input", () =>
                    typeDetail(job.id, key, () => box.value.trim()),
                );
            return formLabel(f, span, box, at);
        };
        return [
            /* where the keyboard starts when the details open (not on their close button) */
            h("h3", { id: "detailsHead", tabindex: "-1", autofocus: "" }, "Details"),
            h(
                "div",
                { class: "detail-actions", id: "detailsActions" },
                ...detailActions(job),
            ),
            h(
                "div",
                { class: "form-grid", id: "detailsFields" },
                ...FORM_LAYOUT.map(field),
            ),
            h("h3", { id: "historyHead", tabindex: "-1" }, "History"),
            h(
                "ol",
                {
                    class: "history",
                    id: "detailsHistory",
                    "aria-labelledby": "historyHead",
                },
                ...historyLines(job),
            ),
        ];
    }

    /** Save one of the job's columns (or its posting), if it changed. */
    async function saveDetail(id, key, value, tag) {
        const job = state.all.find((j) => j.id === id);
        if (!job || value === (job[key] || "")) return;
        keepSaved(await saveField(job, key, value, tag));
    }

    /** The same for a box being typed in: once typing stops. */
    function typeDetail(id, key, read) {
        const tag = "details " + state.details.visit + " " + key;
        saveSoon(key, () => saveDetail(id, key, read(), tag));
    }

    /** What to do next with the job, as far as Jobsave can tell. */
    function detailActions(job) {
        const waited = daysWaited(job);
        const button = (key, name, label, run) =>
            h(
                "button",
                {
                    type: "button",
                    class: "btn btn-secondary",
                    "data-key": key,
                    onclick: run,
                },
                icon(name),
                label,
            );
        return [
            isWebLink(job.link)
                ? h(
                      "a",
                      {
                          class: "btn btn-secondary",
                          "data-key": "page",
                          href: job.link,
                          target: "_blank",
                          rel: "noopener",
                      },
                      icon("external"),
                      "Open the job’s page",
                  )
                : null,
            hasInterview(job)
                ? button("calendar", "calendarPlus", "Add to Google Calendar", () =>
                      addToCalendar(detailsJob()),
                  )
                : null,
            ...(waited >= 1
                ? [
                      button("follow", "reply", "Mark as followed up", () =>
                          markFollowedUp([job.id]),
                      ),
                      h(
                          "span",
                          {
                              class:
                                  "detail-wait" +
                                  (needsFollowUp(job) ? " due" : ""),
                          },
                          waitText(job, waited),
                      ),
                  ]
                : []),
        ].filter(Boolean);
    }

    /** The job's history, the latest first: when it was saved, its statuses since, and its follow-ups. */
    function historyLines(job) {
        const list = (job.history || []).slice();
        /* a job whose status never changed has only the one it was saved with */
        if (!list.some((x) => !x.followUp))
            list.unshift({ status: job.status, at: job.createdAt });
        const saved = list.find((x) => !x.followUp);
        const line = (x) => {
            const status = x.status ? statusPill(x.status) : null;
            const what = x.followUp
                ? ["Followed up"]
                : x === saved
                  ? status
                      ? ["Saved as ", status]
                      : ["Saved"]
                  : status
                    ? ["Changed to ", status]
                    : ["Status cleared"];
            return h(
                "li",
                {},
                h("span", { class: "history-what" }, ...what),
                h(
                    "time",
                    { datetime: x.at, title: savedWhen(x.at) },
                    prettyDate(jtLocalDay(x.at)),
                ),
                job.history && jtCanDrop(job.history, x)
                    ? h(
                          "button",
                          {
                              type: "button",
                              class: "icon-btn",
                              "data-key": x.at,
                              title: "Remove from the history",
                              "aria-label":
                                  "Remove “" +
                                  (x.followUp
                                      ? "Followed up"
                                      : x.status
                                        ? "Changed to " + x.status
                                        : "Status cleared") +
                                  "” from the history",
                              onclick: () => dropHistory(job.id, x),
                          },
                          icon("x"),
                      )
                    : null,
            );
        };
        return list.map(line).reverse();
    }

    /** Take out a status chosen by mistake, or a follow-up: Stats counts with the history. */
    async function dropHistory(id, line) {
        let was;
        try {
            was = await jtDropHistory(id, line);
        } catch (err) {
            toast(err.message, { error: true });
            return;
        }
        if (was)
            toast("Removed from the history.", {
                action: "Undo",
                run: () => putBack([was]),
            });
    }

    /** The details closed: the keyboard goes back to the job, where it's drawn anew since. */
    function leaveDetails() {
        flushDetails();
        closePicker();
        if (document.activeElement !== document.body) return;
        const { id } = state.details || {};
        const card = board.card(id);
        const back = card
            ? card.querySelector(".card-open")
            : Array.from($("#stats").querySelectorAll("[data-key]")).find(
                  (b) => b.dataset.key === "next-" + id,
              );
        if (back) back.focus({ preventScroll: true });
    }

    /** Save typing half a second after it stops (and when the details close). */
    function saveSoon(key, run) {
        const d = state.details;
        clearTimeout(d.timers[key]);
        d.pending[key] = run;
        d.timers[key] = setTimeout(() => {
            delete d.timers[key];
            delete d.pending[key];
            run().catch((e) => toast(e.message, { error: true }));
        }, 500);
    }

    function flushDetails() {
        const d = state.details;
        if (!d) return;
        Object.keys(d.pending).forEach((key) => {
            clearTimeout(d.timers[key]);
            d.pending[key]().catch((e) => toast(e.message, { error: true }));
        });
        d.pending = {};
        d.timers = {};
    }

    /* the job as a save left it, here at once (the storage change follows) */
    function keepSaved(saved) {
        const job = saved && state.all.find((j) => j.id === saved.id);
        if (!job) return;
        Object.keys(job).forEach((k) => {
            if (!(k in saved)) delete job[k];
        });
        Object.assign(job, saved);
    }

    function postingPane(job) {
        const box = h("textarea", {
            class: "input posting-text",
            id: "postingText",
            rows: 16,
            "aria-labelledby": "postingHead",
            placeholder:
                "Paste the job’s posting here: what the job involves, what it asks for and what it offers.",
        });
        box.value = job.description || "";
        box.addEventListener("input", () =>
            typeDetail(job.id, "description", () => box.value),
        );
        return [
            h("h3", { id: "postingHead" }, "Posting"),
            isWebLink(job.link)
                ? h(
                      "p",
                      { class: "desc" },
                      h(
                          "a",
                          {
                              class: "text-link",
                              href: job.link,
                              target: "_blank",
                              rel: "noopener",
                          },
                          "Open the job’s page",
                          icon("external"),
                      ),
                  )
                : null,
            box,
            h(
                "p",
                { class: "fine" },
                job.description
                    ? "Kept with the job, so you can read it after the posting is taken down."
                    : "Jobsave keeps a job’s posting when you click Apply. For this job, copy it from the job’s page and paste it here.",
            ),
        ];
    }

    /** What stops a text being written yet: a note and a button to fix it, or null. */
    function writingGate(job, kind) {
        const gate = (text, label, run) =>
            h(
                "div",
                { class: "note gate" },
                icon("info"),
                h("p", {}, text),
                h(
                    "button",
                    { type: "button", class: "btn btn-secondary", onclick: run },
                    label,
                ),
            );
        if (!state.ai.signedIn)
            return gate(
                "Sign in to your account to write with Jobsave. Your first few are free.",
                "Sign in",
                () => openSettingsAt("account"),
            );
        if (!resumeText())
            return gate(
                "Add your resume first: everything is written from it.",
                "Add your resume",
                () => openSettingsAt("resume"),
            );
        const needsPosting = ["letter", "prep", "answers"].includes(kind);
        if (needsPosting && !String(job.description || "").trim())
            return gate(
                "Paste this job’s posting first: " +
                    (kind === "letter" ? "the letter is" : "these are") +
                    " written from it.",
                "Go to Posting",
                () => showDetailsPane("posting"),
            );
        return null;
    }

    function errorBox(err) {
        return h(
            "div",
            { class: "alert err", role: "alert" },
            icon("alert"),
            h("span", { class: "alert-text" }, err.message),
            err.code === "credits"
                ? h(
                      "button",
                      {
                          type: "button",
                          class: "btn btn-secondary",
                          onclick: () => openSettingsAt("account"),
                      },
                      "Buy credits",
                  )
                : null,
        );
    }

    function creditsLine() {
        const n = state.ai.credits;
        const line = h("span", { class: "writing-meta", id: "creditsLine" });
        if (n != null)
            line.append(
                plural(n, "credit") + " left · ",
                h(
                    "button",
                    {
                        type: "button",
                        class: "link-btn",
                        onclick: () => openSettingsAt("account"),
                    },
                    "Buy credits",
                ),
            );
        return line;
    }

    function updateCreditsLine() {
        const line = $("#creditsLine");
        if (line) line.replaceWith(creditsLine());
    }

    function writeButton(kind, label, primary) {
        const busy = state.details.busy === kind;
        return h(
            "button",
            {
                type: "button",
                class: "btn " + (primary ? "btn-primary" : "btn-secondary"),
                id: "writeBtn",
                disabled: !!state.details.busy,
                "aria-busy": busy ? "true" : null,
                onclick: () => writeFor(kind),
            },
            icon("sparkles"),
            busy ? "Writing…" : label,
        );
    }

    function copyBar(text, what, at, ...more) {
        return h(
            "div",
            { class: "writing-bar" },
            h(
                "button",
                {
                    type: "button",
                    class: "btn btn-secondary",
                    onclick: () => copyWriting(text(), what),
                },
                icon("copy"),
                "Copy",
            ),
            ...more,
            h(
                "span",
                { class: "writing-meta" },
                at ? "Written " + savedWhen(at) : "",
            ),
        );
    }

    function writingPane(job, kind) {
        const w = WRITING[kind];
        const d = state.details;
        const done = job.writing && job.writing[kind];
        const parts = [
            h(
                "h3",
                {},
                w.label,
                h("span", { class: "tag" }, plural(costOf(kind), "credit")),
            ),
            h("p", { class: "desc" }, w.about),
        ];
        const gate = writingGate(job, kind);
        if (gate) return parts.concat(gate);
        if (done) {
            const box = h("textarea", {
                class: "input writing-text",
                id: "writingText",
                rows: kind === "prep" ? 22 : 16,
                "aria-label": w.label,
            });
            box.value = done.text;
            box.addEventListener("input", () =>
                saveSoon(kind, () => saveWriting(job.id, kind, box.value)),
            );
            parts.push(box, copyBar(() => box.value, w.label, done.at));
        }
        const note = h("textarea", {
            class: "input",
            id: "writeNote",
            rows: 2,
            maxlength: 600,
            placeholder: w.hint,
        });
        note.value = d.notes[kind] || "";
        note.addEventListener("input", () => {
            d.notes[kind] = note.value;
        });
        const fields = [h("label", { class: "field" }, h("span", {}, w.note), note)];
        if (kind === "thankYou") {
            const who = h("input", {
                class: "input",
                id: "writeInterviewer",
                maxlength: 120,
                placeholder: "Their name",
            });
            who.value =
                d.interviewer != null ? d.interviewer : job.contactPerson || "";
            who.addEventListener("input", () => {
                d.interviewer = who.value;
            });
            fields.unshift(
                h("label", { class: "field" }, h("span", {}, "Interviewer"), who),
            );
        }
        parts.push(
            h("div", { class: "writing-form" + (done ? " again" : "") }, ...fields),
            h(
                "div",
                { class: "writing-bar" },
                writeButton(kind, done ? "Write it again" : w.button, !done),
                creditsLine(),
            ),
        );
        if (d.busy === kind)
            parts.push(
                h(
                    "p",
                    { class: "fine", role: "status" },
                    "This takes up to a minute. You can keep using Jobsave meanwhile.",
                ),
            );
        if (d.error && d.error.kind === kind) parts.push(errorBox(d.error));
        return parts;
    }

    function answersPane(job) {
        const d = state.details;
        const parts = [
            h(
                "h3",
                {},
                "Form answers",
                h("span", { class: "tag" }, plural(costOf("answer"), "credit") + " each"),
            ),
            h(
                "p",
                { class: "desc" },
                "Application forms often ask questions such as “Why do you want to work here?” Paste one, and Jobsave answers it from your resume and the posting.",
            ),
        ];
        const gate = writingGate(job, "answers");
        if (gate) return parts.concat(gate);
        const q = h("textarea", {
            class: "input",
            id: "answerQuestion",
            rows: 3,
            maxlength: 400,
            placeholder: "Paste a question from the application form",
        });
        q.value = d.question || "";
        q.addEventListener("input", () => {
            d.question = q.value;
        });
        parts.push(
            h(
                "div",
                { class: "writing-form" },
                h("label", { class: "field" }, h("span", {}, "Question"), q),
            ),
            h(
                "div",
                { class: "writing-bar" },
                writeButton("answer", "Write an answer", true),
                creditsLine(),
            ),
        );
        if (d.busy === "answer")
            parts.push(
                h(
                    "p",
                    { class: "fine", role: "status" },
                    "This takes up to a minute. You can keep using Jobsave meanwhile.",
                ),
            );
        if (d.error && d.error.kind === "answer") parts.push(errorBox(d.error));
        const answers = (job.writing && job.writing.answers) || [];
        answers.forEach((a) => {
            const box = h("textarea", {
                class: "input answer-text",
                rows: 6,
                "aria-label": "Answer to: " + a.q,
            });
            box.value = a.a;
            box.addEventListener("input", () =>
                saveSoon("answer " + a.at, () =>
                    saveAnswer(job.id, a.at, box.value),
                ),
            );
            parts.push(
                h(
                    "div",
                    { class: "answer-item" },
                    h("h4", {}, a.q),
                    box,
                    copyBar(
                        () => box.value,
                        "Answer",
                        a.at,
                        h(
                            "button",
                            {
                                type: "button",
                                class: "btn btn-ghost",
                                onclick: () => deleteAnswer(job.id, a.at),
                            },
                            icon("trash"),
                            "Delete",
                        ),
                    ),
                ),
            );
        });
        return parts;
    }

    /** The job's fields the server writes from. */
    function writingJob(job) {
        const out = {};
        [
            "title",
            "company",
            "location",
            "workSetup",
            "salary",
            "status",
            "dateApplied",
            "interviewDate",
            "contactPerson",
            "description",
        ].forEach((k) => {
            if (job[k]) out[k] = job[k];
        });
        return out;
    }

    async function writeFor(kind) {
        const d = state.details;
        const job = detailsJob();
        if (!d || !job || d.busy) return;
        const id = job.id;
        const input = { kind, resume: resumeText(), job: writingJob(job) };
        if (kind === "answer") {
            input.question = String(d.question || "").trim();
            if (!input.question) {
                const box = $("#answerQuestion");
                if (box) box.focus();
                return;
            }
        } else input.note = String(d.notes[kind] || "").trim();
        if (kind === "thankYou")
            input.interviewer = String(
                d.interviewer != null ? d.interviewer : job.contactPerson || "",
            ).trim();
        d.busy = kind;
        d.error = null;
        renderDetailsPane();
        const pane = kind === "answer" ? "answers" : kind;
        let ok = false;
        try {
            const r = await jtAi("write", input);
            state.ai.credits = r.credits;
            const now = new Date().toISOString();
            const fresh = await jtGetJob(id);
            if (!fresh) throw new Error("That job was deleted.");
            const writing = Object.assign({}, fresh.writing);
            if (kind === "answer") {
                writing.answers = [{ q: input.question, a: r.text, at: now }].concat(
                    writing.answers || [],
                );
                d.question = "";
            } else writing[kind] = { text: r.text, at: now };
            keepSaved(await jtUpdateJob(id, { writing }));
            ok = true;
        } catch (e) {
            if (typeof e.credits === "number") state.ai.credits = e.credits;
            if (e.code === "signin") state.ai.signedIn = false;
            d.error = { kind, message: e.message, code: e.code };
        }
        d.busy = null;
        const open = state.details === d && $("#detailsDialog").open;
        if (open && d.pane === pane) {
            renderDetailsPane();
            const box = $(kind === "answer" ? ".answer-text" : "#writingText");
            if (ok && box) box.focus();
        } else if (ok)
            /* the details were closed, or another section opened, meanwhile */
            toast(
                (kind === "answer" ? "The answer" : WRITING[kind].label) +
                    " for " +
                    describe(job) +
                    " is ready.",
                { action: "Show", run: () => openDetails(id, pane) },
            );
        else if (open) renderDetailsPane();
        else toast(d.error.message, { error: true });
    }

    async function saveWriting(id, kind, text) {
        const job = await jtGetJob(id);
        if (!job) return;
        const writing = Object.assign({}, job.writing);
        const before = writing[kind];
        if (text.trim())
            writing[kind] = {
                text,
                at: (before && before.at) || new Date().toISOString(),
            };
        else delete writing[kind];
        keepSaved(await jtUpdateJob(id, { writing }));
    }

    async function saveAnswer(id, at, text) {
        const job = await jtGetJob(id);
        if (!job || !job.writing) return;
        const writing = Object.assign({}, job.writing);
        writing.answers = (writing.answers || []).map((a) =>
            a.at === at ? Object.assign({}, a, { a: text }) : a,
        );
        keepSaved(await jtUpdateJob(id, { writing }));
    }

    async function deleteAnswer(id, at) {
        const job = await jtGetJob(id);
        if (!job || !job.writing) return;
        const writing = Object.assign({}, job.writing);
        writing.answers = (writing.answers || []).filter((a) => a.at !== at);
        keepSaved(await jtUpdateJob(id, { writing }));
        if (state.details && state.details.id === id) renderDetailsPane();
        toast("Answer deleted.");
    }

    async function copyWriting(text, what) {
        try {
            await navigator.clipboard.writeText(text);
            toast(what + " copied.");
        } catch (e) {
            toast("Couldn’t copy. Select the text and press Ctrl+C.", {
                error: true,
            });
        }
    }

    /** Settings at a section (Account, Resume), over the job's details. */
    function openSettingsAt(pane) {
        state.settingsPane = pane;
        openSettings();
    }

    /* ------------------------------------------------- credits and resume */

    async function refreshSignIn() {
        const st =
            (await chrome.runtime.sendMessage({ type: "cloud-status" })) || {};
        state.ai.signedIn = !!st.signedIn;
        return state.ai.signedIn;
    }

    /** The balance, the prices and the packs on sale, from the server. */
    async function refreshCredits() {
        let r;
        try {
            r = await jtAi("status", {});
        } catch (e) {
            state.ai.problem = e.message;
            if ($("#settingsDialog").open) drawCredits();
            throw e;
        }
        Object.assign(state.ai, {
            problem: "",
            credits: r.credits,
            costs: r.costs || JT_AI_COSTS,
            packs: r.packs || [],
            loaded: true,
            signedIn: true,
        });
        updateCreditsLine();
        if ($("#settingsDialog").open) drawCredits();
    }

    const money = (p) => {
        const n = p.amount / 100;
        const amount = n % 1 ? n.toFixed(2) : String(n);
        return p.currency === "PHP"
            ? "₱" + amount
            : p.currency === "USD"
              ? "US$" + amount
              : amount + " " + p.currency;
    };

    /** Settings > Account, signed in with writing set up: the balance and the packs for sale. */
    function drawCredits() {
        const a = state.ai;
        const box = $("#creditsBox");
        box.hidden = !(jtAiReady() && a.signedIn);
        if (box.hidden) return;
        if (!a.loaded) {
            box.replaceChildren(
                h("h3", {}, "Credits"),
                h("p", { class: "desc" }, a.problem || "Checking your credits…"),
            );
            return;
        }
        const pack = (p) =>
            h(
                "button",
                {
                    type: "button",
                    class: "pack",
                    "data-pack": p.id,
                    onclick: (e) => buyPack(p, e.currentTarget),
                },
                h("b", {}, money(p)),
                h("span", {}, plural(p.credits, "credit")),
            );
        const home = a.packs.filter((p) => p.currency === "PHP");
        const abroad = a.packs.filter((p) => p.currency !== "PHP");
        const costs = a.costs || JT_AI_COSTS;
        box.replaceChildren(
            ...[
                h("h3", {}, "Credits"),
                h(
                    "p",
                    { class: "credits-count", id: "creditsCount" },
                    "You have " + plural(a.credits, "credit") + ".",
                ),
                h(
                    "p",
                    { class: "desc" },
                    "A cover letter, a follow-up or thank-you email, or a form answer uses " +
                        plural(costs.letter, "credit") +
                        "; interview prep uses " +
                        costs.prep +
                        ".",
                ),
                home.length ? h("div", { class: "packs" }, ...home.map(pack)) : null,
                home.length
                    ? h(
                          "p",
                          { class: "fine" },
                          "Pay with GCash, Maya, QR Ph or a card, through PayMongo.",
                      )
                    : null,
                abroad.length
                    ? h("p", { class: "pack-group" }, "Outside the Philippines")
                    : null,
                abroad.length
                    ? h("div", { class: "packs" }, ...abroad.map(pack))
                    : null,
                abroad.length
                    ? h(
                          "p",
                          { class: "fine" },
                          "In US dollars, through Freemius, which handles the sale and its taxes.",
                      )
                    : null,
                a.packs.length
                    ? null
                    : h("p", { class: "fine" }, "Buying credits isn’t set up yet."),
            ].filter(Boolean),
        );
    }

    async function buyPack(p, button) {
        if (button) button.disabled = true;
        try {
            const r = await jtAi("checkout", { pack: p.id });
            state.ai.paying = state.ai.credits;
            if (chrome.tabs && chrome.tabs.create) await chrome.tabs.create({ url: r.url });
            else window.open(r.url, "_blank", "noopener");
            toast(
                "The payment page opened in a new tab. Your credits show here once it’s paid.",
            );
        } catch (e) {
            toast(e.message, { error: true });
        } finally {
            if (button) button.disabled = false;
        }
    }

    /** Back from a payment page: the credits, once its webhook has added them. */
    async function checkPaid(again) {
        const before = state.ai.paying;
        if (before == null) return;
        await refreshCredits().catch(() => {});
        if (state.ai.credits > before) {
            state.ai.paying = null;
            toast(
                "Credits added. You have " + plural(state.ai.credits, "credit") + ".",
            );
        } else if (!again) setTimeout(() => checkPaid(true), 8000);
    }

    /** Settings > Resume: the resume kept in this browser. */
    function renderResume() {
        const r = state.resume;
        const box = $("#resumeText");
        if (document.activeElement !== box) box.value = r ? r.text : "";
        $("#resumeFile").textContent = r && r.name ? r.name : "";
        $("#resumeRemove").hidden = !r;
        noteResume();
    }

    function noteResume(text) {
        const r = state.resume;
        const removed = r ? jtResumeClean(r.text).removed : 0;
        $("#resumeNote").textContent =
            text ||
            (removed
                ? plural(removed, "personal detail") +
                  " (such as a phone number or a birthday) will be left out when something is written."
                : "Before your resume is sent, Jobsave leaves out what writing doesn’t need: your email address, phone numbers, home address, age, birthday, civil status, religion, height, weight and ID numbers.");
    }

    /**
     * The resume changed in storage: another Jobsave tab's is taken (this tab's own saves are
     * drawn already). Read again rather than from the change, which can arrive after a newer save.
     */
    async function syncResume() {
        const now =
            (await chrome.storage.local.get(JT_RESUME_KEY))[JT_RESUME_KEY] || null;
        const mine = state.resume;
        if (now ? mine && now.at <= mine.at : !mine) return;
        state.resume = now;
        if ($("#settingsDialog").open) renderResume();
        /* a job's details waiting for a resume (nothing is typed there then) */
        if ($("#detailsDialog").open && $("#detailsPane .note.gate"))
            renderDetailsPane();
    }

    async function saveResume(text, name) {
        const t = String(text || "").slice(0, JT_RESUME_MAX);
        if (!t.trim()) {
            state.resume = null;
            await chrome.storage.local.remove(JT_RESUME_KEY);
            return;
        }
        state.resume = { text: t, name: name || "", at: new Date().toISOString() };
        await chrome.storage.local.set({ [JT_RESUME_KEY]: state.resume });
    }

    let resumeTimer = null;
    function onResumeTyping() {
        clearTimeout(resumeTimer);
        const name = state.resume ? state.resume.name : "";
        resumeTimer = setTimeout(async () => {
            await saveResume($("#resumeText").value, name);
            $("#resumeRemove").hidden = !state.resume;
            noteResume();
        }, 500);
    }

    async function onResumeFile(e) {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (!file) return;
        const name = file.name || "your file";
        let text = "";
        try {
            if (/\.pdf$/i.test(name) || file.type === "application/pdf") {
                if (file.size > 4 * 1024 * 1024)
                    throw new Error(
                        "That PDF is over 4 MB. Use a smaller one, or paste your resume’s text.",
                    );
                noteResume("Reading " + name + "…");
                text = (await jtAi("resume", { pdf: jtBase64(await file.arrayBuffer()) }))
                    .text;
            } else if (/\.docx$/i.test(name))
                text = await jtDocxText(await file.arrayBuffer());
            else if (/\.doc$/i.test(name))
                throw new Error(
                    "Jobsave can’t read older Word files (.doc). Save it as .docx or PDF, or paste the text.",
                );
            else text = await file.text();
        } catch (err) {
            noteResume();
            toast(
                err.code === "signin"
                    ? "Sign in first (Settings > Account) to read a PDF, or paste your resume’s text."
                    : err.code === "setup"
                      ? "Jobsave can’t read PDFs yet: its writing server hasn’t been set up. Upload a .docx file, or paste your resume’s text."
                      : err.message,
                { error: true },
            );
            return;
        }
        const cleaned = jtResumeClean(text);
        if (!cleaned.text) {
            noteResume();
            toast("No text was found in " + name + ". Paste your resume’s text instead.", {
                error: true,
            });
            return;
        }
        clearTimeout(resumeTimer);
        await saveResume(cleaned.text, name);
        renderResume();
        noteResume(
            "Read " +
                name +
                (cleaned.removed
                    ? ". Left out " +
                      plural(cleaned.removed, "personal detail") +
                      " writing doesn’t need, such as a phone number or a birthday."
                    : "."),
        );
    }

    async function removeResume() {
        clearTimeout(resumeTimer);
        await saveResume("");
        renderResume();
        toast("Your resume was removed from Jobsave.");
    }

    /* ------------------------------------------------- asking for a rating */

    /*
     * A rating in the store Jobsave came from, asked for at two moments: once after a while of use (rateAsk),
     * and when a job's status becomes Offer (offerAsk; or a tip). Never twice within 30 days, and never again
     * once rated. Kept in chrome.storage.local: { at, rated, saved }, `saved` once rateAsk has asked.
     */
    const ASK_KEY = "offerAsk";
    const ASK_EVERY_MS = 30 * DAY_MS;
    /* "a while of use": this many saves, the first of them at least this many days ago */
    const RATE_SAVES = 10;
    const RATE_DAYS = 3;

    /** Where this copy of Jobsave came from, to rate it there; none when loaded unpacked. */
    function storeReview() {
        const update = String(chrome.runtime.getManifest().update_url || "");
        const id = encodeURIComponent(chrome.runtime.id);
        if (/^https:\/\/clients2\.google\.com\//.test(update))
            return {
                where: "the Chrome Web Store",
                url: "https://chromewebstore.google.com/detail/jobsave/" + id + "/reviews",
            };
        if (/^https:\/\/edge\.microsoft\.com\//.test(update))
            return {
                where: "Edge Add-ons",
                url: "https://microsoftedge.microsoft.com/addons/detail/jobsave/" + id,
            };
        return null;
    }

    /** What was asked before, or null when it's too soon to ask again (or never to). */
    async function askedBefore() {
        const asked = (await chrome.storage.local.get(ASK_KEY))[ASK_KEY] || {};
        const lately =
            asked.at && Date.now() - Date.parse(asked.at) < ASK_EVERY_MS;
        return asked.rated || lately ? null : asked;
    }

    async function showAsk(asked, heading, text, review, tip) {
        await chrome.storage.local.set({
            [ASK_KEY]: Object.assign({}, asked, {
                at: new Date().toISOString(),
                rated: false,
            }),
        });
        $("#offerText").replaceChildren(h("b", {}, heading), " ", text);
        $("#offerRate").hidden = !review;
        if (review) $("#offerRate").href = review.url;
        $("#offerTip").hidden = !tip;
        if (tip) $("#offerTip").href = tip;
        $("#offerBar").hidden = false;
    }

    /** How many times jobs were saved. An import, a paste or a copied sheet adds many at once, and counts as one. */
    const savesOf = (jobs) =>
        new Set(jobs.map((j) => String(j.createdAt || "").slice(0, 16))).size;

    /** Asks once there have been enough saves over a few days: as the page opens, or its tab is gone back to. */
    async function rateAsk() {
        const review = storeReview();
        if (!review || document.visibilityState !== "visible") return;
        const jobs = state.all.filter((j) => j.createdAt && !j.trashedAt);
        if (savesOf(jobs) < RATE_SAVES) return;
        const first = jobs.map((j) => j.createdAt).sort()[0];
        if (Date.now() - Date.parse(first) < RATE_DAYS * DAY_MS) return;
        /* one question at a time, and not behind something open */
        if ($("dialog[open]") || $(".update-bar:not([hidden])")) return;
        const asked = await askedBefore();
        if (!asked || asked.saved) return;
        await showAsk(
            Object.assign({}, asked, { saved: true }),
            "Is Jobsave helping your job search?",
            "A rating on " +
                review.where +
                " helps other job seekers find it.",
            review,
            "",
        );
    }

    async function offerAsk() {
        const review = storeReview();
        const tip = (window.JT_LINKS || {}).tip || "";
        if (!review && !tip) return;
        const asked = await askedBefore();
        if (!asked) return;
        await showAsk(
            asked,
            "Congratulations on the offer!",
            review
                ? "If Jobsave helped along the way, a rating on " +
                      review.where +
                      " helps other job seekers find it."
                : "If Jobsave helped along the way, you can leave a tip.",
            review,
            tip,
        );
    }

    async function offerAnswered(rated) {
        $("#offerBar").hidden = true;
        if (rated)
            await chrome.storage.local.set({
                [ASK_KEY]: { at: new Date().toISOString(), rated: true },
            });
    }

    /* what a notification, the popup or the card opens this page for (background.js, openApp): the end of
       its address, or a message when it's open already */
    const PROMPTS = new Map([
        ["site-access", offerSiteAccess],
        ["feedback", reportPage],
        ["follow-up", showFollowUps],
        ["coming-up", showComingUp],
    ]);

    function wire() {
        $("#views").addEventListener("click", (e) => {
            const b = e.target.closest("[data-view]");
            if (b) showView(b.dataset.view);
        });
        $("#manualBtn").addEventListener("click", openJobDialog);
        $("#devAddBtn").hidden = !new URLSearchParams(location.search).has(
            "dev",
        );
        $("#devAddBtn").addEventListener("click", addDummyJobs);
        $("#jobForm").addEventListener("submit", saveDialogJob);
        $("#search").addEventListener("input", (e) => {
            state.query = e.target.value;
            state.page = 0;
            renderRows();
            renderSelection();
        });
        $("#pagePrev").addEventListener("click", () => turnPage(-1));
        $("#pageNext").addEventListener("click", () => turnPage(1));
        /* ticking rows by pressing and dragging over their checkboxes (startTickDrag) */
        $("#rows").addEventListener("mousedown", startTickDrag);
        $("#rows").addEventListener(
            "click",
            (e) => {
                /* the press already ticked it: the click that follows mustn't untick it */
                if (state.swallowTick && e.target.closest("td.c-sel")) {
                    e.preventDefault();
                    e.stopPropagation();
                }
            },
            true,
        );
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
        for (const id of ["#rows", "#board"]) {
            $(id).addEventListener("mousedown", onRowPress);
            $(id).addEventListener("contextmenu", onRowMenu);
            /* a new job's highlight goes when the pointer moves over it (rows moving under a still pointer
               send nothing), or when the keyboard reaches it; and when you leave the page */
            $(id).addEventListener("pointermove", seeFresh);
            $(id).addEventListener("focusin", seeFresh);
        }
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("pagehide", moveOn);
        /* copied jobs: Ctrl+V, or Paste in the menu where there's no row; copying other text forgets them */
        $("main.page").addEventListener("contextmenu", onTableMenu);
        document.addEventListener("paste", onPaste);
        document.addEventListener("copy", forgetCopy);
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
            /* a menu under a button: pressing the button, or a label of it (which clicks it), closes it with that click */
            const picker = state.picker;
            if (
                picker &&
                !picker.menu.contains(e.target) &&
                !(
                    press &&
                    [picker.button, ...(picker.button.labels || [])].some(
                        (el) => el.contains(e.target),
                    )
                )
            )
                closePicker();
            if (state.rowMenu && !state.rowMenu.menu.contains(e.target))
                closeRowMenu();
            /* a sheet's menu; pressing its own button closes it with that button's click */
            const sheetMenu = state.sheetMenu;
            if (
                sheetMenu &&
                !sheetMenu.menu.contains(e.target) &&
                !(press && sheetMenu.more && sheetMenu.more.contains(e.target))
            )
                closeSheetMenu();
        };
        document.addEventListener("pointerdown", leaveStatusMenus, true);
        document.addEventListener("scroll", leaveStatusMenus, true);
        window.addEventListener("resize", () => {
            if (state.editing && state.editing.menu) commitEdit();
            closePicker();
            closeRowMenu();
            closeSheetMenu();
        });
        /* the sheets, at the bottom left */
        $("#sheetAdd").addEventListener("click", addSheet);
        $("#sheetDeleteConfirm").addEventListener("click", deleteSheet);
        $("#sheetDeleteDialog").addEventListener("close", () => {
            state.sheetToDelete = null;
        });
        $("#sheetTabs").addEventListener("contextmenu", (e) => {
            const tab = e.target.closest("[data-sheet]");
            if (!tab || e.target.closest("input")) return;
            e.preventDefault();
            openSheetMenu(tab.dataset.sheet, e);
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
                : n > PAGE_SIZE
                  ? "Exports all " + n + " jobs, on every page."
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
        document.addEventListener("keydown", onUndoKey);
        $("#importBtn").addEventListener("click", () =>
            $("#importFile").click(),
        );
        $("#importFile").addEventListener("change", onImportFile);
        $("#importConfirm").addEventListener("click", confirmImport);
        $("#selDelete").addEventListener("click", () =>
            removeJobs(Array.from(state.selected)),
        );
        $("#selCopy").addEventListener("click", () => exportAs("copy"));
        $("#selStatus").addEventListener("click", pickSelectedStatus);
        $("#selFavorite").addEventListener("click", () =>
            toggleFavorite(Array.from(state.selected)),
        );
        $("#selRestore").addEventListener("click", () =>
            restoreJobs(Array.from(state.selected)),
        );
        $("#selAll").addEventListener("click", selectWholeList);
        $("#selClear").addEventListener("click", clearSelection);
        document
            .querySelectorAll("dialog [data-close]")
            .forEach((b) =>
                b.addEventListener("click", () => b.closest("dialog").close()),
            );
        document
            .querySelectorAll("dialog")
            .forEach((d) => d.addEventListener("close", placeToasts));

        $("#feedbackBtn").addEventListener("click", openFeedback);
        $("#feedbackForm").addEventListener("submit", sendFeedback);
        $("#feedbackForm").addEventListener("input", () => {
            countFeedback();
            showFeedbackError(""); /* it was about what was there before */
        });
        $("#reloadExtension").addEventListener("click", reloadExtension);
        $("#helpBtn").addEventListener("click", () => {
            renderHelp();
            openModal("#helpDialog");
        });
        $("#helpTurnOn").addEventListener("click", () =>
            chrome.storage.sync.set({ autoOnApply: true }),
        );
        $("#settingsBtn").addEventListener("click", openSettings);
        $("#settingsDialog .settings-nav").addEventListener("click", (e) => {
            const b = e.target.closest("[data-pane]");
            if (b) showSettingsPane(b.dataset.pane);
        });
        $("#setAuto").addEventListener("change", () =>
            chrome.storage.sync.set({ autoOnApply: $("#setAuto").checked }),
        );
        $("#setAllSites").addEventListener("change", onSiteSwitch);
        $("#siteAllow").addEventListener("click", allowAllSites);
        $("#siteNotNow").addEventListener("click", () =>
            answerSiteAccess("no"),
        );
        /* granted or taken away elsewhere too (Chrome's page for the extension) */
        const accessChanged = () => readSiteAccess().catch(() => {});
        chrome.permissions.onAdded.addListener(accessChanged);
        chrome.permissions.onRemoved.addListener(accessChanged);
        $("#cardTest").addEventListener("click", testCard);
        for (const [id, key] of [
            ["#setInterviews", "remindInterviews"],
            ["#setFollowUps", "remindFollowUps"],
        ])
            $(id).addEventListener("change", (e) =>
                chrome.storage.sync.set({ [key]: e.target.checked }),
            );
        $("#remindTest").addEventListener("click", testReminder);
        $("#backupBtn").addEventListener("click", downloadBackup);
        $("#restoreBtn").addEventListener("click", () =>
            $("#restoreFile").click(),
        );
        $("#restoreFile").addEventListener("change", onRestoreFile);
        $("#detailsDialog .settings-nav").addEventListener("click", (e) => {
            const b = e.target.closest("[data-pane]");
            if (b && state.details) showDetailsPane(b.dataset.pane);
        });
        $("#detailsDialog").addEventListener("close", leaveDetails);
        $("#resumeUpload").addEventListener("click", () =>
            $("#resumeInput").click(),
        );
        $("#resumeInput").addEventListener("change", onResumeFile);
        $("#resumeText").addEventListener("input", onResumeTyping);
        $("#resumeRemove").addEventListener("click", removeResume);
        $("#offerNotNow").addEventListener("click", () => offerAnswered(false));
        $("#offerTip").addEventListener("click", () => offerAnswered(false));
        $("#offerRate").addEventListener("click", () => offerAnswered(true));
        /* back from a payment page */
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") checkPaid();
        });
        $("#setStatus").addEventListener("click", toggleDefaultStatusMenu);
        /* a menu or calendar open in Add manually goes with it */
        $("#jobDialog").addEventListener("close", () => closePicker());
        $("#settingsDialog").addEventListener("close", () => {
            closePicker();
            /* signed in, or a resume added, from a job's details: they may write now */
            if ($("#detailsDialog").open && jtAiReady())
                refreshSignIn()
                    .catch(() => {})
                    .then(() => {
                        if (state.details && !state.details.busy) renderDetailsPane();
                    });
            /* the sample card from Test goes with Settings, and isn't there when it opens again */
            const sample = $("#settingsDialog").querySelector(
                "#job-tracker-extension-toast",
            );
            if (sample) sample.remove();
        });
        /* pressing outside these (on the dimmed page) closes them; Import's question stays */
        [
            "#settingsDialog",
            "#helpDialog",
            "#jobDialog",
            "#sheetDeleteDialog",
            "#feedbackDialog",
            "#detailsDialog",
        ].forEach((id) => {
            const dialog = $(id);
            let pressedOutside = false;
            dialog.addEventListener("mousedown", (e) => {
                pressedOutside = e.target === dialog;
            });
            dialog.addEventListener("click", (e) => {
                if (pressedOutside && e.target === dialog) dialog.close();
                pressedOutside = false;
            });
        });
        chrome.storage.onChanged.addListener(onStorageChange);
        chrome.runtime.onMessage.addListener((msg) => {
            if (msg && msg.type === "focus-job") {
                pointOut(msg.id);
                if (msg.write) openDetails(msg.id, msg.write);
            }
            if (msg && PROMPTS.has(msg.type)) PROMPTS.get(msg.type)();
        });
    }

    async function init() {
        jtHydrateIcons(document);
        wire();
        watchBars();
        state.settings = await jtSettings();
        const kept = await chrome.storage.local.get([LAYOUT_KEY, VIEW_KEY]);
        state.layout = readLayout(kept[LAYOUT_KEY]);
        if (kept[VIEW_KEY] === "board") state.view = state.listView = "board";
        await jtMigrate(); /* before showing them: jobs saved by an older version */
        state.sheets = await jtSheets();
        await readFresh();
        state.all = await jtListJobs();
        state.resume =
            (await chrome.storage.local.get(JT_RESUME_KEY))[JT_RESUME_KEY] || null;
        state.copied =
            (await chrome.storage.session.get(COPIED_KEY).catch(() => ({})))[
                COPIED_KEY
            ] || null;
        pickSheet();
        renderSheets();
        const focus = new URLSearchParams(location.search).get("focus");
        state.headStale = true;
        if (focus) pointOut(focus);
        else render();
        const write = new URLSearchParams(location.search).get("write");
        if (focus && write) openDetails(focus, write);
        /* back from Google sign-in (signin.js): Settings > Account shows the result */
        const signin = new URLSearchParams(location.search).get("signin");
        if (location.hash === "#account") {
            history.replaceState(null, "", location.pathname);
            state.settingsPane = "account";
            openSettings();
            if (signin === "done")
                toast("Signed in. Your jobs are saved to your account.");
        } else if (location.hash === "#settings") openSettings();
        renderTopLinks();
        const bars = [checkForUpdate().catch(() => {})];
        const prompt = location.hash.slice(1);
        if (PROMPTS.has(prompt)) {
            history.replaceState(null, "", location.pathname + location.search);
            bars.push(PROMPTS.get(prompt)());
        }
        if (prompt !== "site-access") bars.push(readSiteAccess().catch(() => {}));
        /* a rating is asked for only once the other bars had their turn */
        Promise.all(bars)
            .then(rateAsk)
            .catch(() => {});
        /* signed in: what changed on other computers comes down (it arrives as storage changes) */
        if (cloudReady())
            chrome.runtime.sendMessage({ type: "cloud-sync" }).catch(() => {});
    }

    init();
})();
