const form = document.getElementById("uploadForm");
const fileInput = document.getElementById("csvUpload");
const fileNameSpan = document.getElementById("fileName");
const countrySelect = document.getElementById("country-select");
const progressText = document.getElementById("progressText");
const resultsBody = document.getElementById("resultsBody");

const MAX_ROWS = 25;

const summaryChart = new Chart(document.getElementById("summaryChart"), {
    type: "doughnut",
    data: {
        labels: ["Ready", "Double-check", "Fix or remove"],
        datasets: [{
            data: [0, 0, 0],
            backgroundColor: ["#1b7a43", "#9a6200", "#b3261e"]
        }]
    },
    options: {
        plugins: { legend: { position: "bottom" } }
    }
});

fileInput.addEventListener("change", function () {
    if (fileInput.files.length > 0) {
        fileNameSpan.textContent = fileInput.files[0].name;
    } else {
        fileNameSpan.textContent = "your file";
    }
});


form.addEventListener("submit", function (event) {
    event.preventDefault();  

    Papa.parse(fileInput.files[0], {
        header: true,
        skipEmptyLines: true,
        transformHeader: function (h) { return h.trim().toLowerCase(); },
        complete: function (parsed) {
            runChecks(parsed.data);
        }
    });
});

async function runChecks(rows) {
    if (rows.length > MAX_ROWS) {
        rows = rows.slice(0, MAX_ROWS);
        alert("Only the first " + MAX_ROWS + " contacts will be checked.");
    }

    resultsBody.innerHTML = "";
    const results = [];

    for (let i = 0; i < rows.length; i++) {
        progressText.textContent = "Checked " + i + " of " + rows.length + "...";

        const row = rows[i];
        let result;

        try {
            const response = await fetch("/api/verify", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: row.name,
                    email: row.email,
                    phone: row.phone,
                    country: countrySelect.value
                })
            });
            result = await response.json();
            if (!response.ok) {
                throw new Error(result.error);
            }
        } catch (error) {
            result = {
                name: row.name,
                email: row.email,
                phone: row.phone,
                status: "warn",
                reason: "Could not be checked, try again"
            };
        }

        results.push(result);
        addRow(result);
        updateStats(results);
    }

    progressText.textContent = "Done. Checked " + rows.length + " contacts.";
    await saveBatch(fileInput.files[0].name, countrySelect.value, results);
    loadPastChecks();
}

function addRow(result) {
    const labels = { ok: "\u2713 Ready", warn: "! Check", bad: "\u2717 Fix" };
    const tr = document.createElement("tr");

    const nameCell = document.createElement("td");
    nameCell.textContent = result.name || "";

    const contactCell = document.createElement("td");
    contactCell.textContent = [result.email, result.phone].filter(Boolean).join(" / ");

    const statusCell = document.createElement("td");
    const tag = document.createElement("span");
    tag.className = "tag " + result.status;
    tag.textContent = labels[result.status];
    statusCell.appendChild(tag);

    const reasonCell = document.createElement("td");
    reasonCell.textContent = result.reason;

    tr.append(nameCell, contactCell, statusCell, reasonCell);
    resultsBody.appendChild(tr);
}

function updateStats(results) {
    let ready = 0;
    let check = 0;
    let fix = 0;

    for (let i = 0; i < results.length; i++) {
        if (results[i].status === "ok") ready++;
        else if (results[i].status === "warn") check++;
        else fix++;
    }

    document.getElementById("readyCount").textContent = ready;
    document.getElementById("checkCount").textContent = check;
    document.getElementById("fixCount").textContent = fix;
    summaryChart.data.datasets[0].data = [ready, check, fix];
    summaryChart.update();
}

async function saveBatch(filename, country, results) {
    try {
        const response = await fetch("/api/batches", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ filename: filename, country: country, results: results })
        });
        if (!response.ok) {
            throw new Error("Save failed");
        }
        progressText.textContent += " Saved to past checks.";
    } catch (error) {
        progressText.textContent += " (This check could not be saved.)";
    }
}

async function loadPastChecks() {
    const list = document.getElementById("pastChecks");

    try {
        const response = await fetch("/api/batches");
        const batches = await response.json();
        if (!response.ok) {
            throw new Error("Load failed");
        }

        list.innerHTML = "";
        if (batches.length === 0) {
            list.textContent = "No saved checks yet.";
            return;
        }

        for (let i = 0; i < batches.length; i++) {
            const b = batches[i];
            const li = document.createElement("li");
            const button = document.createElement("button");
            button.className = "past-button";
            button.textContent = b.filename + " (" + new Date(b.created_at).toLocaleString() + "): "
                + b.ready_count + " ready, " + b.check_count + " check, " + b.fix_count + " fix";
            button.addEventListener("click", function () {
                openBatch(b.id, b.filename);
            });
            li.appendChild(button);
            list.appendChild(li);
        }
    } catch (error) {
        list.textContent = "Could not load past checks.";
    }
}

async function openBatch(id, filenname) {
    try {
        const response = await fetch("/api/batches/" + id);
        const data = await response.json();
        if (!response.ok) {
            throw new Error("Load failed");
        }

        fileNameSpan.textContent = filename;
        resultsBody.innerHTML = "";
        for (let i = 0; i < data.contacts.length; i++) {
            addRow(data.contacts[i]);
        }
        updateStats(data.contacts);
        progressText.textContent = "Showing saved check";
    } catch (error) {
        progressText.textContent = "Could not open check";
    } 
}

loadPastChecks();