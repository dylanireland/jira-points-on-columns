(() => {
  "use strict";

  const BADGE_CLASS = "jcsp-points-badge";
  const API_POLL_INTERVAL = 10000;
  let pollTimer = null;
  let columnPoints = {};
  let renderScheduled = false;
  let apiFetched = false;
  let lastUrl = location.href;

  const SEL = {
    board: '[data-testid="software-board.board"]',
    column:
      '[data-testid="platform-board-kit.ui.column.draggable-column.styled-wrapper"]',
    columnHeader:
      '[data-testid="platform-board-kit.common.ui.column-header.header.column-header-container"]',
    columnName:
      '[data-testid="platform-board-kit.common.ui.column-header.editable-title.column-title.column-name"]',
    card:
      '[data-testid="software-board.board-container.board.card-container.card-with-icc"]',
    storyPointField: '[data-issuefieldid="customfield_10020"]',
  };

  function getBoardId() {
    const match =
      location.pathname.match(/\/boards?\/(\d+)/) ||
      location.search.match(/rapidView=(\d+)/);
    return match ? match[1] : null;
  }

  // ─── Immediate DOM scan (fast, but only covers visible/rendered cards) ───

  function scanDOM() {
    const columns = document.querySelectorAll(SEL.column);
    if (columns.length === 0) return;

    columns.forEach((column) => {
      const nameEl = column.querySelector(SEL.columnName);
      if (!nameEl) return;

      const colName = nameEl.textContent.trim();
      const cards = column.querySelectorAll(SEL.card);
      let total = 0;
      cards.forEach((card) => {
        const field = card.querySelector(SEL.storyPointField);
        if (field) {
          const val = parseFloat(field.textContent.trim());
          if (!isNaN(val)) total += val;
        }
      });

      // Only use DOM values if API hasn't loaded yet
      if (!apiFetched) {
        columnPoints[colName] = total;
      }
    });
  }

  // ─── API fetch (accurate, includes off-screen cards) ───

  async function fetchColumnConfig(boardId) {
    const res = await fetch(
      `/rest/agile/1.0/board/${boardId}/configuration`
    );
    if (!res.ok) throw new Error(`Board config: ${res.status}`);
    return res.json();
  }

  async function fetchActiveSprintId(boardId) {
    try {
      const res = await fetch(
        `/rest/agile/1.0/board/${boardId}/sprint?state=active`
      );
      if (!res.ok) return null;
      const data = await res.json();
      return data.values?.[0]?.id || null;
    } catch {
      return null;
    }
  }

  async function fetchIssues(url) {
    const issues = [];
    let startAt = 0;

    while (true) {
      const sep = url.includes("?") ? "&" : "?";
      const res = await fetch(
        `${url}${sep}startAt=${startAt}&maxResults=100&fields=status,customfield_10020`
      );
      if (!res.ok) throw new Error(`Issues fetch: ${res.status}`);
      const data = await res.json();
      issues.push(...data.issues);
      if (startAt + data.maxResults >= data.total) break;
      startAt += data.maxResults;
    }

    return issues;
  }

  async function fetchColumnPoints() {
    const boardId = getBoardId();
    if (!boardId) return;

    try {
      const [config, sprintId] = await Promise.all([
        fetchColumnConfig(boardId),
        fetchActiveSprintId(boardId),
      ]);

      // Fetch issues — prefer sprint-scoped if there's an active sprint
      const issueUrl = sprintId
        ? `/rest/agile/1.0/sprint/${sprintId}/issue`
        : `/rest/agile/1.0/board/${boardId}/issue`;

      const issues = await fetchIssues(issueUrl);

      // Build statusId → columnName lookup
      const statusToColumn = {};
      const points = {};
      for (const col of config.columnConfig.columns) {
        points[col.name] = 0;
        for (const s of col.statuses) {
          statusToColumn[s.id] = col.name;
        }
      }

      for (const issue of issues) {
        const statusId = issue.fields.status?.id;
        const sp = issue.fields.customfield_10020;
        if (statusId && statusToColumn[statusId] && sp) {
          points[statusToColumn[statusId]] += sp;
        }
      }

      columnPoints = points;
      apiFetched = true;
    } catch (err) {
      console.warn("[JCSP] API error:", err.message);
    }
  }

  // ─── Rendering ───

  function renderBadges() {
    const columns = document.querySelectorAll(SEL.column);
    if (columns.length === 0) return;

    columns.forEach((column) => {
      const nameEl = column.querySelector(SEL.columnName);
      if (!nameEl) return;

      // Insert badge next to the column title (same line)
      const titleEl = nameEl.closest('h2') || nameEl.parentElement;
      if (!titleEl) return;

      const colName = nameEl.textContent.trim();
      const total = columnPoints[colName] || 0;
      const label = `${total} pts`;

      let badge = titleEl.querySelector(`.${BADGE_CLASS}`);
      if (!badge) {
        badge = document.createElement("span");
        badge.className = BADGE_CLASS;
        titleEl.appendChild(badge);
      }

      if (badge.textContent !== label) {
        badge.textContent = label;
        badge.title = `${total} story points in this column`;
      }
      const display = total > 0 ? "" : "none";
      if (badge.style.display !== display) {
        badge.style.display = display;
      }
    });
  }

  function scheduleRender() {
    if (renderScheduled) return;
    renderScheduled = true;
    requestAnimationFrame(() => {
      renderScheduled = false;
      renderBadges();
    });
  }

  // ─── Init ───

  async function refresh() {
    await fetchColumnPoints();
    renderBadges();
  }

  function init() {
    // Fast: scan visible DOM cards immediately
    scanDOM();
    renderBadges();

    // Accurate: fetch from API in background
    refresh();

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      // Detect SPA navigation (board switch)
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        apiFetched = false;
        columnPoints = {};
      }
      refresh();
    }, API_POLL_INTERVAL);

    // Re-render when Jira's SPA swaps DOM
    const obs = new MutationObserver((mutations) => {
      const onlyBadges = mutations.every((m) =>
        [...m.addedNodes, ...m.removedNodes].every(
          (n) => n.classList?.contains(BADGE_CLASS)
        )
      );
      if (onlyBadges) return;

      // Detect SPA navigation
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        apiFetched = false;
        columnPoints = {};
        refresh();
        return;
      }

      scheduleRender();
    });
    obs.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
