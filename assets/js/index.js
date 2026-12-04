// The index: MIPs / MRCs tabs, one search box across both, category and status
// filters, and sortable columns.
(function () {
  var FILTERS = [
    { key: "category", plural: "categories" },
    { key: "status", plural: "statuses" }
  ];

  function slug(s) {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }

  function escapeRegex(v) {
    return v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function highlightCell(cell, re) {
    var walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT, null);
    var nodes = [];
    var n;
    while ((n = walker.nextNode())) nodes.push(n);
    nodes.forEach(function (node) {
      var text = node.nodeValue || "";
      re.lastIndex = 0;
      if (!re.test(text)) return;
      re.lastIndex = 0;
      var frag = document.createDocumentFragment();
      var lastIndex = 0;
      var m;
      while ((m = re.exec(text)) !== null) {
        if (m[0].length === 0) { re.lastIndex++; continue; }
        if (m.index > lastIndex) frag.appendChild(document.createTextNode(text.slice(lastIndex, m.index)));
        var mark = document.createElement("mark");
        mark.textContent = m[0];
        frag.appendChild(mark);
        lastIndex = re.lastIndex;
      }
      if (lastIndex < text.length) frag.appendChild(document.createTextNode(text.slice(lastIndex)));
      node.parentNode.replaceChild(frag, node);
    });
  }

  function start() {
    var panels = {
      mips: document.getElementById("panel-mips"),
      mrcs: document.getElementById("panel-mrcs")
    };
    if (!panels.mips) return;

    var tabs = Array.prototype.slice.call(document.querySelectorAll(".tab"));
    var input = document.getElementById("proposal-search");
    var clearButton = document.getElementById("search-clear");
    var hint = document.getElementById("search-hint");
    var emptyState = document.getElementById("no-results");
    var active = "mips";

    var statusOrder = (document.querySelector(".controls").dataset.statusOrder || "").split(",");
    function statusRank(status) {
      var i = statusOrder.indexOf(status);
      return i === -1 ? statusOrder.length : i;
    }

    var collator = new Intl.Collator("en", { sensitivity: "base", numeric: true });
    var compare = {
      num: function (a, b) { return a - b; },
      title: collator.compare,
      author: collator.compare,
      category: collator.compare,
      status: function (a, b) { return statusRank(a) - statusRank(b) || collator.compare(a, b); }
    };
    var filters = FILTERS.map(function (f) {
      var root = document.querySelector('.filter[data-filter="' + f.key + '"]');
      var button = root.querySelector(".fbtn");
      return {
        key: f.key,
        label: button.firstChild.nodeValue,
        plural: f.plural,
        root: root,
        button: button,
        menu: root.querySelector(".fmenu"),
        picked: []
      };
    });

    var groups = Object.keys(panels).map(function (key) {
      var table = panels[key] && panels[key].querySelector(".ledger");
      if (!table || !table.tBodies[0]) return null;
      var group = {
        key: key,
        table: table,
        body: table.tBodies[0],
        heads: Array.prototype.slice.call(table.querySelectorAll("thead .sort")),
        sort: { key: "status", dir: "asc" },
        rows: Array.prototype.slice.call(table.tBodies[0].rows).map(function (row) {
          var cells = Array.prototype.slice.call(row.cells);
          function text(selector) {
            var el = row.querySelector(selector);
            return el ? (el.textContent || "").trim() : "";
          }
          return {
            row: row,
            num: Number(text(".num")),
            title: text(".title"),
            author: text(".author"),
            category: row.dataset.category || "",
            status: row.dataset.status || "",
            cells: cells,
            originals: cells.map(function (cell) { return cell.innerHTML; }),
            text: ((row.textContent || "") + " " + (row.dataset.type || "")).toLowerCase()
          };
        }),
        values: {}
      };
      filters.forEach(function (f) {
        var seen = [];
        group.rows.forEach(function (d) {
          if (d[f.key] && seen.indexOf(d[f.key]) === -1) seen.push(d[f.key]);
        });
        group.values[f.key] = seen;
      });
      return group;
    }).filter(Boolean);

    function activeGroup() {
      return groups.filter(function (g) { return g.key === active; })[0];
    }

    function activate(name, focusTab) {
      active = panels[name] ? name : "mips";
      tabs.forEach(function (tab) {
        var on = tab.dataset.panel === active;
        tab.setAttribute("aria-selected", on ? "true" : "false");
        tab.tabIndex = on ? 0 : -1;
        if (on && focusTab) tab.focus();
      });
      Object.keys(panels).forEach(function (key) {
        if (panels[key]) panels[key].hidden = key !== active;
      });
    }

    function closeMenu(f) {
      f.menu.hidden = true;
      f.button.setAttribute("aria-expanded", "false");
    }

    function renderMenu(f, counts, total) {
      f.button.firstChild.nodeValue = f.picked.length === 0 ? f.label
        : f.picked.length === 1 ? f.picked[0]
        : f.picked.length + " " + f.plural;

      f.menu.textContent = "";
      f.menu.appendChild(menuItem(f, "All " + f.plural, "", total, f.picked.length === 0));
      var sep = document.createElement("div");
      sep.className = "fsep";
      f.menu.appendChild(sep);

      var group = activeGroup();
      var names = group ? group.values[f.key].slice() : [];
      f.picked.forEach(function (name) {
        if (names.indexOf(name) === -1) names.push(name);
      });
      // A picked value stays listed at zero, or it couldn't be unpicked.
      names.sort(compare[f.key]).forEach(function (name) {
        var on = f.picked.indexOf(name) !== -1;
        if (counts[name] || on) f.menu.appendChild(menuItem(f, name, name, counts[name] || 0, on));
      });
    }

    function menuItem(f, label, value, count, on) {
      var item = document.createElement("button");
      item.type = "button";
      item.className = "fitem";
      item.setAttribute("role", "menuitemcheckbox");
      item.setAttribute("aria-checked", on ? "true" : "false");
      item.dataset.value = value;
      // Dot first so every label starts at the same left edge; the check sits
      // at the end, where its empty space costs nothing.
      if (f.key === "status") {
        item.dataset.st = slug(value || "all");
        item.innerHTML = '<span class="dot"></span>';
      }
      item.appendChild(document.createTextNode(label));
      var n = document.createElement("span");
      n.className = "n";
      n.textContent = count;
      item.appendChild(n);
      item.insertAdjacentHTML("beforeend",
        '<svg class="ck" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7"/></svg>');
      item.addEventListener("click", function (e) {
        // The menu is multi-select, so a pick must not reach the close-on-
        // outside-click handler; renderMenu has already replaced this node.
        e.stopPropagation();
        if (!value) f.picked = [];
        else if (f.picked.indexOf(value) === -1) f.picked = f.picked.concat([value]);
        else f.picked = f.picked.filter(function (v) { return v !== value; });
        apply();
      });
      return item;
    }

    function apply() {
      var q = input.value.trim();
      var ql = q.toLowerCase();
      var re = q ? new RegExp("(" + escapeRegex(q) + ")", "gi") : null;
      var visible = {};
      var counts = filters.map(function () { return {}; });
      var pools = filters.map(function () { return 0; });

      // A filter with one value to offer is hidden: every MRC has the category MRC.
      var current = activeGroup();
      filters.forEach(function (f) {
        f.root.hidden = !current || current.values[f.key].length < 2;
        if (f.root.hidden) {
          f.picked = [];
          closeMenu(f);
        }
      });

      groups.forEach(function (g) {
        var shown = 0;
        g.rows.forEach(function (d) {
          var matches = !ql || d.text.indexOf(ql) !== -1;
          // A filter the collection hides doesn't apply to it.
          var passes = filters.map(function (f) {
            return f.picked.length === 0 || g.values[f.key].length < 2 || f.picked.indexOf(d[f.key]) !== -1;
          });
          // Each menu counts what the query and the other filter leave, so a
          // pick always shows the number its menu promised.
          if (matches && g.key === active) {
            filters.forEach(function (f, i) {
              if (!passes.every(function (ok, j) { return ok || j === i; })) return;
              pools[i]++;
              counts[i][d[f.key]] = (counts[i][d[f.key]] || 0) + 1;
            });
          }
          var on = matches && passes.every(Boolean);
          d.row.classList.toggle("is-hidden", !on);
          if (on) shown++;
          d.cells.forEach(function (cell, i) {
            cell.innerHTML = d.originals[i];
            if (re && on) highlightCell(cell, re);
          });
        });
        visible[g.key] = shown;
      });

      // A query searches every collection, so never leave a match stranded
      // behind an empty tab.
      if (ql && !visible[active]) {
        var other = active === "mips" ? "mrcs" : "mips";
        if (visible[other]) {
          activate(other);
          apply();
          return;
        }
      }

      clearButton.hidden = q.length === 0;
      hint.hidden = q.length > 0;
      filters.forEach(function (f, i) { renderMenu(f, counts[i], pools[i]); });
      emptyState.hidden = visible[active] !== 0;
      groups.forEach(function (g) { g.table.hidden = g.key === active && visible[active] === 0; });
    }

    function sortRows(g) {
      var key = g.sort.key;
      var sign = g.sort.dir === "desc" ? -1 : 1;
      g.rows.sort(function (a, b) {
        return sign * compare[key](a[key], b[key]) || a.num - b.num;
      });
      g.rows.forEach(function (d) { g.body.appendChild(d.row); });
      g.heads.forEach(function (button) {
        var th = button.closest("th");
        if (button.dataset.sort !== key) th.removeAttribute("aria-sort");
        else th.setAttribute("aria-sort", g.sort.dir === "desc" ? "descending" : "ascending");
      });
    }

    groups.forEach(function (g) {
      g.heads.forEach(function (button) {
        button.addEventListener("click", function () {
          var key = button.dataset.sort;
          g.sort = { key: key, dir: g.sort.key === key && g.sort.dir === "asc" ? "desc" : "asc" };
          sortRows(g);
        });
      });
    });

    tabs.forEach(function (tab, i) {
      tab.addEventListener("click", function () {
        filters.forEach(function (f) { f.picked = []; });
        activate(tab.dataset.panel);
        apply();
        var hash = tab.dataset.panel === "mrcs" ? "#mrcs" : "";
        history.replaceState(null, "", location.pathname + location.search + hash);
      });
      tab.addEventListener("keydown", function (e) {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        tabs[(i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length].click();
      });
    });

    input.addEventListener("input", apply);
    input.addEventListener("search", apply);
    clearButton.addEventListener("click", function () {
      input.value = "";
      input.focus();
      apply();
    });
    document.getElementById("reset-filters").addEventListener("click", function () {
      input.value = "";
      filters.forEach(function (f) { f.picked = []; });
      apply();
    });

    filters.forEach(function (f) {
      f.button.addEventListener("click", function (e) {
        e.stopPropagation();
        var wasClosed = f.menu.hidden;
        filters.forEach(closeMenu);
        if (!wasClosed) return;
        f.menu.hidden = false;
        f.button.setAttribute("aria-expanded", "true");
      });
    });
    document.addEventListener("click", function (e) {
      filters.forEach(function (f) {
        if (!f.menu.hidden && !f.menu.contains(e.target)) closeMenu(f);
      });
    });

    // Clicking a row opens its proposal. Links inside it keep their targets,
    // and a click is ignored while a text selection touches the row, so
    // drag-selecting across rows doesn't navigate.
    document.addEventListener("click", function (e) {
      var row = e.target.closest("tr[data-href]");
      if (!row || e.target.closest("a[href]")) return;
      var selection = window.getSelection ? window.getSelection() : null;
      if (selection && !selection.isCollapsed && selection.containsNode(row, true)) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey) window.open(row.dataset.href, "_blank", "noopener");
      else location.assign(row.dataset.href);
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        var open = filters.filter(function (f) { return !f.menu.hidden; });
        if (open.length) { open.forEach(closeMenu); return; }
        if (e.target === input) {
          input.value = "";
          input.blur();
          apply();
          return;
        }
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        input.focus();
        return;
      }
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target;
      var tag = t && t.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
      e.preventDefault();
      input.focus();
    });

    activate(location.hash === "#mrcs" ? "mrcs" : "mips");
    apply();
  }

  // Waits for the shared script's DOMContentLoaded work (author links and the
  // glossary tooltips), so the row HTML captured for filtering includes both.
  document.addEventListener("DOMContentLoaded", function () {
    setTimeout(start, 0);
  });
})();
