function getVacationEntryById(entryId) {
  return getVacationEntryByIdFromAbsences(state.absences || [], entryId);
}

function openVacationDialog(emp) {
  const defaultIso = state.weekFrom || toIsoDate(new Date());

  openShiftDialog("U", {
    emp,
    isoDate: defaultIso,
    type: "U"
  });
}

function openVacationEntryDialog(emp, entry) {
  if (!emp || !entry) return;

  openShiftDialog("U", {
    emp,
    isoDate: entry.from,
    type: "U"
  });

  if (typeof shiftDialogAbsenceFrom !== "undefined" && shiftDialogAbsenceFrom) {
    shiftDialogAbsenceFrom.value = entry.from;
  }

  if (typeof shiftDialogAbsenceTo !== "undefined" && shiftDialogAbsenceTo) {
    shiftDialogAbsenceTo.value = entry.to;
  }
}

function renderVacationRangesForEmployee(emp, year = null) {
  // Mit Jahr: nur Zeiträume, die dieses Jahr berühren. Ohne Jahr: alle.
  const inYear = (entry) => !Number.isInteger(year) || (String(entry.from) <= `${year}-12-31` && String(entry.to) >= `${year}-01-01`);
  const entries = getVacationEntriesForEmployeeFromAbsences(state.absences || [], emp.id)
    .filter(inYear)
    .sort((a, b) => a.from.localeCompare(b.from));

  if (!entries.length) {
    return `<span class="small">—</span>`;
  }

  return entries
    .map((entry) => {
      const text = formatVacationRange(entry);

      return `
        <div class="vacationRangeItem">
          <span class="vacationRangeText">${escapeHtml(text)}</span>
          <button
            type="button"
            class="vacationRangeEditBtn"
            data-emp-id="${escapeHtml(emp.id)}"
            data-entry-id="${escapeHtml(entry.id)}"
            title="Urlaub bearbeiten"
          >✎</button>
          <button
            type="button"
            class="vacationRangeDeleteBtn"
            data-entry-id="${escapeHtml(entry.id)}"
            title="Urlaub löschen"
          >🗑</button>
        </div>
      `;
    })
    .join("");
}

function bindVacationRangeActions() {
  document.querySelectorAll(".vacationRangeEditBtn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const empId = btn.dataset.empId;
      const entryId = btn.dataset.entryId;

      const emp = state.employees.find((e) => e.id === empId);
      const entry = getVacationEntryById(entryId);

      if (!emp || !entry) return;

      openVacationEntryDialog(emp, entry);
    });
  });

  document.querySelectorAll(".vacationRangeDeleteBtn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const entryId = btn.dataset.entryId;
      const entry = getVacationEntryById(entryId);

      if (!entry) return;

      if (!confirm("Diesen Urlaubszeitraum löschen?")) return;

      removeAbsence(entryId);
    });
  });
}

function renderDayView() {
  const body = document.getElementById("vacationTableBody");
  if (!body) return;

  body.innerHTML = "";

  const year = getVacationViewYear();
  bindVacationViewControls();
  renderVacationViewHeading(year);

  state.employees.forEach((emp) => {
    const usedVacationDays = getUsedVacationDaysFromScheduleForEmployee(emp.id, year);
    const summary = getVacationSummaryForEmployee(emp, year, {
      usedVacationDays,
      absences: state.absences || []
    });
    const months = getVacationMonthsForEmployeeFromAbsences(state.absences || [], emp.id, year);
    const rangesHtml = renderVacationRangesForEmployee(emp, year);

    const tr = document.createElement("tr");


   

let monthsHtml = "";

months.forEach((hasVacation, i) => {
  monthsHtml += `
    <td class="vacMonthCell">
      ${hasVacation ? "U" : "-"}
    </td>
  `;
});
    
   tr.innerHTML = `
<td>${escapeHtml(emp.name || "—")}</td>
<td>${summary.total}</td>
<td>${summary.used}</td>
<td>${summary.remaining}</td>
<td class="vacationRangesCell">${rangesHtml}</td>
`;

const actionCell = document.createElement("td");

const addBtn = document.createElement("button");
addBtn.type = "button";
addBtn.textContent = "+ Urlaub";
addBtn.addEventListener("click", () => {
  openVacationDialog(emp);
});

actionCell.appendChild(addBtn);
tr.appendChild(actionCell);

tr.insertAdjacentHTML("beforeend", monthsHtml);

body.appendChild(tr);
  });

  bindVacationRangeActions();
}

// Die Übersicht zeigt genehmigten Urlaub eines Jahres. Sie startet immer im laufenden
// Kalenderjahr, unabhängig davon, welcher Monat im Plan geöffnet ist. Die Auswahl gilt
// nur für die laufende Sitzung.
let vacationViewYearOverride = null;
let vacationViewControlsBound = false;

function getVacationViewYear() {
  if (Number.isInteger(vacationViewYearOverride)) return vacationViewYearOverride;
  return new Date().getFullYear();
}

function setVacationViewYear(year) {
  const next = Number(year);
  if (!Number.isInteger(next) || next < 1900 || next > 2099) return false;
  vacationViewYearOverride = next === new Date().getFullYear() ? null : next;
  renderDayView();
  return true;
}

function describeVacationViewYear(year, currentYear = new Date().getFullYear()) {
  if (year === currentYear) return "laufendes Jahr";
  if (year === currentYear + 1) return "nächstes Jahr";
  if (year === currentYear - 1) return "Vorjahr";
  return "";
}

function setVacationViewTab(tab) {
  const planning = tab === "planning";
  const currentTab = document.getElementById("vacationTabCurrent");
  const planningTab = document.getElementById("vacationTabPlanning");
  const currentPanel = document.getElementById("vacationCurrentPanel");
  const planningPanel = document.getElementById("vacationPlanningPanel");
  if (!currentTab || !planningTab || !currentPanel || !planningPanel) return;
  currentTab.classList.toggle("active", !planning);
  planningTab.classList.toggle("active", planning);
  currentTab.setAttribute("aria-selected", String(!planning));
  planningTab.setAttribute("aria-selected", String(planning));
  currentPanel.hidden = planning;
  planningPanel.hidden = !planning;
  if (planning) window.WochenplanVacationCalendarPanel?.render();
}

function bindVacationViewControls() {
  if (vacationViewControlsBound || typeof document === "undefined") return;
  const prev = document.getElementById("vacationYearPrev");
  const next = document.getElementById("vacationYearNext");
  const currentTab = document.getElementById("vacationTabCurrent");
  const planningTab = document.getElementById("vacationTabPlanning");
  if (!prev || !next || !currentTab || !planningTab) return;
  vacationViewControlsBound = true;
  prev.addEventListener("click", () => setVacationViewYear(getVacationViewYear() - 1));
  next.addEventListener("click", () => setVacationViewYear(getVacationViewYear() + 1));
  currentTab.addEventListener("click", () => setVacationViewTab("current"));
  planningTab.addEventListener("click", () => setVacationViewTab("planning"));
}

function renderVacationViewHeading(year) {
  const heading = document.getElementById("vacationOverviewHeading");
  if (!heading) return;
  const note = describeVacationViewYear(year);
  heading.textContent = `Urlaub ${year}${note ? " · " + note : ""}`;
}
