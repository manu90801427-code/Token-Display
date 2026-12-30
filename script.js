/* TokenDisplay System */

/* Storage settings */

const STORAGE_KEY = "digital-token-v1";
const LOCK_NAME = "digital-token-write";

const services = {
    "1": "General",
    "2": "Billing",
    "3": "Support"
};

const page = document.body.dataset.page;

function get(id) {
    return document.getElementById(id);
}

/* Format token number */

function formatToken(number) {
    return "T" + String(number).padStart(3, "0");
}

/* Initial system data */

function freshState() {
    return {
        next: 1,
        waiting: [],
        current: null,
        recent: [],
        callId: 0
    };
}

/* Read saved data */

function readState() {

    const saved = localStorage.getItem(STORAGE_KEY);

    if (!saved) {
        return freshState();
    }

    const state = JSON.parse(saved);

    if (
        !Number.isSafeInteger(state.next) ||
        state.next < 1 ||
        !Array.isArray(state.waiting) ||
        !Array.isArray(state.recent) ||
        !Number.isSafeInteger(state.callId)
    ) {
        throw new Error("Invalid saved data. Reset the system.");
    }

    return state;
}

/* Show status message */

function message(text) {

    if (get("message")) {
        get("message").textContent = text;
    }

}

/*
   Update the queue.

   Web Locks coordinates changes across tabs
   to prevent duplicate token generation.
*/

async function change(action, reset = false) {

    try {

        if (!navigator.locks) {
            throw new Error(
                "Open this project through localhost " +
                "or HTTPS in a modern browser."
            );
        }

        await navigator.locks.request(LOCK_NAME, () => {

            const state = reset
                ? freshState()
                : readState();

            const afterSave = action(state);

            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(state)
            );

            if (typeof afterSave === "function") {
                afterSave();
            }

        });

        render();

    } catch (error) {

        message(error.message);

    }

}

/* Counter name */

function counterName(item) {

    return "Counter " +
        item.counter +
        " - " +
        services[item.counter];

}

/* Create queue row */

function addRow(parent, title, detail) {

    const row = document.createElement("div");
    row.className = "row";

    const number = document.createElement("strong");
    number.textContent = title;

    const description = document.createElement("span");
    description.textContent = detail;

    row.append(number, description);
    parent.append(row);

}

/* Display list */

function fillList(id, items, emptyText, describe) {

    const parent = get(id);

    if (!parent) {
        return;
    }

    parent.replaceChildren();

    if (!items.length) {

        const empty = document.createElement("p");
        empty.textContent = emptyText;

        parent.append(empty);

        return;

    }

    items.forEach(item => {

        addRow(parent, ...describe(item));

    });

}

/* Sound notification */

let audioContext = null;
let soundEnabled = false;
let lastCall = null;
let initialized = false;

function beep() {

    if (
        !soundEnabled ||
        !audioContext ||
        audioContext.state !== "running"
    ) {
        return;
    }

    const start = audioContext.currentTime;

    [660, 880].forEach((frequency, index) => {

        const oscillator =
            audioContext.createOscillator();

        const volume =
            audioContext.createGain();

        const time = start + index * 0.16;

        oscillator.frequency.value = frequency;

        volume.gain.setValueAtTime(0, time);

        volume.gain.linearRampToValueAtTime(
            0.12,
            time + 0.02
        );

        volume.gain.exponentialRampToValueAtTime(
            0.001,
            time + 0.14
        );

        oscillator.connect(volume);
        volume.connect(audioContext.destination);

        oscillator.start(time);
        oscillator.stop(time + 0.15);

    });

}

/* Update page */

function render() {

    let state;

    try {

        state = readState();

    } catch (error) {

        message(error.message);
        return;

    }

    /* Waiting count */

    if (get("waiting")) {

        get("waiting").textContent =
            state.waiting.length;

    }

    /* Current token */

    if (get("current")) {

        get("current").textContent =
            state.current
                ? formatToken(state.current.number)
                : "—";

    }

    /* Current counter */

    if (get("counter")) {

        get("counter").textContent =
            state.current
                ? counterName(state.current)
                : "Waiting for a call";

    }

    /* Public display */

    if (page === "display") {

        fillList(
            "recent",
            state.recent,
            "No recent calls.",
            item => [
                formatToken(item.number),
                "Counter " + item.counter
            ]
        );

        fillList(
            "next",
            state.waiting.slice(0, 3),
            "Queue is empty.",
            item => [
                formatToken(item.number),
                "Counter " + item.counter
            ]
        );

        const call = state.current
            ? state.callId + ":" + state.current.number
            : null;

        /* Play sound when a token is called */

        if (
            initialized &&
            call !== null &&
            call !== lastCall
        ) {

            beep();

        }

        lastCall = call;
        initialized = true;

    }

    /* Staff dashboard */

    if (page === "staff") {

        fillList(
            "queue",
            state.waiting,
            "No customers waiting.",
            item => [
                formatToken(item.number),

                counterName(item) +
                (item.name ? " - " + item.name : "")
            ]
        );

        get("call").disabled =
            !!state.current ||
            !state.waiting.length;

        ["recall", "complete", "skip"].forEach(id => {

            get(id).disabled = !state.current;

        });

    }

}

/* ==============================
   TOKEN ENTRY
================================ */

if (page === "entry") {

    get("entry-form").addEventListener(
        "submit",
        async event => {

            event.preventDefault();

            const name =
                get("customer").value.trim();

            const counter =
                get("service").value;

            /* Validate service */

            if (!Object.hasOwn(services, counter)) {

                message("Select a valid service.");
                return;

            }

            await change(state => {

                if (!Number.isSafeInteger(state.next + 1)) {
                    throw new Error("Token limit reached.");
                }

                /* Generate token */

                const number = state.next++;

                /* Add token to queue */

                state.waiting.push({
                    number,
                    name,
                    counter
                });

                return () => {

                    get("issued").textContent =
                        formatToken(number);

                    get("ticket-counter").textContent =
                        counterName({ counter });

                    get("ticket").hidden = false;

                    get("entry-form").reset();

                    message("Token generated successfully.");

                };

            });

        }
    );

}

/* ==============================
   STAFF DASHBOARD
================================ */

if (page === "staff") {

    /* Call next token using FIFO */

    get("call").addEventListener("click", () => {

        change(state => {

            if (
                state.current ||
                !state.waiting.length
            ) {
                throw new Error("Cannot call next token.");
            }

            /* Remove first waiting token */

            state.current = state.waiting.shift();

            state.callId++;

            /* Save recent calls */

            state.recent.unshift({
                number: state.current.number,
                counter: state.current.counter
            });

            /* Keep last five calls */

            state.recent = state.recent.slice(0, 5);

            return () => {

                message(
                    formatToken(state.current.number) +
                    " called."
                );

            };

        });

    });

    /* Recall token */

    get("recall").addEventListener("click", () => {

        change(state => {

            if (!state.current) {
                throw new Error("No active token.");
            }

            state.callId++;

            return () => {

                message(
                    formatToken(state.current.number) +
                    " recalled."
                );

            };

        });

    });

    /* Complete token */

    get("complete").addEventListener("click", () => {

        change(state => {

            if (!state.current) {
                throw new Error("No active token.");
            }

            const number = state.current.number;

            state.current = null;

            return () => {

                message(
                    formatToken(number) +
                    " completed."
                );

            };

        });

    });

    /* Skip token */

    get("skip").addEventListener("click", () => {

        change(state => {

            if (!state.current) {
                throw new Error("No active token.");
            }

            const number = state.current.number;

            /* Move token to end of queue */

            state.waiting.push(state.current);

            state.current = null;

            return () => {

                message(
                    formatToken(number) +
                    " moved to queue end."
                );

            };

        });

    });

    /* Reset system */

    get("reset").addEventListener("click", () => {

        const confirmed = confirm(
            "Delete all tokens and restart at T001?"
        );

        if (confirmed) {

            change(
                () => () => message("System reset."),
                true
            );

        }

    });

}

/* ==============================
   DISPLAY CONTROLS
================================ */

if (page === "display") {

    /* Enable sound */

    get("sound").addEventListener(
        "click",
        async () => {

            try {

                const Audio =
                    window.AudioContext ||
                    window.webkitAudioContext;

                audioContext =
                    audioContext || new Audio();

                await audioContext.resume();

                soundEnabled =
                    audioContext.state === "running";

                get("sound").textContent =
                    soundEnabled
                        ? "Sound Enabled"
                        : "Enable Sound";

                if (soundEnabled) {
                    beep();
                }

            } catch {

                get("sound").textContent =
                    "Sound Unavailable";

            }

        }
    );

    /* Full-screen mode */

    get("fullscreen").addEventListener(
        "click",
        async () => {

            try {

                if (document.fullscreenElement) {

                    await document.exitFullscreen();

                } else {

                    await document.documentElement
                        .requestFullscreen();

                }

            } catch {

                get("fullscreen").textContent =
                    "Full Screen Unavailable";

            }

        }
    );

    document.addEventListener(
        "fullscreenchange",
        () => {

            get("fullscreen").textContent =
                document.fullscreenElement
                    ? "Exit Full Screen"
                    : "Full Screen";

        }
    );

}

/* Synchronize browser tabs */

window.addEventListener("storage", event => {

    if (
        event.key === STORAGE_KEY ||
        event.key === null
    ) {

        render();

    }

});

/* Start application */

render();