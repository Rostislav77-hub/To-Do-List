// ==========================================
// МОДУЛЬ ТЕГОВ: палитра, SVG-иконки, рендер, парсинг #тегов
// ==========================================
window.TagService = (() => {
  const MAX_TAGS_PER_TODO = 4;

  const PALETTE = [
    { id: "blue",    hex: "#3B82F6", label: "Синий" },
    { id: "emerald", hex: "#10B981", label: "Изумрудный" },
    { id: "violet",  hex: "#8B5CF6", label: "Фиолетовый" },
    { id: "amber",   hex: "#F59E0B", label: "Янтарный" },
    { id: "coral",   hex: "#EF4444", label: "Коралловый" },
    { id: "rose",    hex: "#EC4899", label: "Розовый" },
    { id: "cyan",    hex: "#06B6D4", label: "Бирюзовый" },
    { id: "lime",    hex: "#84CC16", label: "Лаймовый" },
    { id: "slate",   hex: "#64748B", label: "Графитовый" }
  ];

  const ICONS = [
    {
      id: "dot",
      label: "Точка",
      svg: null
    },
    {
      id: "briefcase",
      label: "Работа",
      svg: `<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/>`
    },
    {
      id: "book",
      label: "Учёба",
      svg: `<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>`
    },
    {
      id: "code",
      label: "Код",
      svg: `<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>`
    },
    {
      id: "home",
      label: "Дом",
      svg: `<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>`
    },
    {
      id: "cart",
      label: "Покупки",
      svg: `<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>`
    },
    {
      id: "bolt",
      label: "Срочно",
      svg: `<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>`
    },
    {
      id: "star",
      label: "Важное",
      svg: `<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>`
    },
    {
      id: "dumbbell",
      label: "Спорт",
      svg: `<path d="M6.5 6.5l11 11"/><path d="M21 21l-1-1"/><path d="M3 3l1 1"/><path d="M18 22l4-4"/><path d="M2 6l4-4"/><path d="M3 10l7-7"/><path d="M14 21l7-7"/>`
    },
    {
      id: "flag",
      label: "Цель",
      svg: `<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/>`
    }
  ];

  const ICON_MAP = Object.fromEntries(ICONS.map((item) => [item.id, item]));

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sanitizeColor(hex) {
    return /^#[0-9a-fA-F]{6}$/.test(hex || "") ? hex : PALETTE[0].hex;
  }

  function normalizeTag(raw) {
    const icon = raw?.icon && ICON_MAP[raw.icon] ? raw.icon : "dot";
    return {
      id: raw.id,
      name: String(raw.name || "").trim(),
      color: sanitizeColor(raw.color),
      icon,
      created_at: raw.created_at || new Date().toISOString()
    };
  }

  function getTodoTagIds(todo, validIdSet = null) {
    if (!todo) return [];
    let ids = [];
    if (Array.isArray(todo.tag_ids)) {
      ids = todo.tag_ids;
    } else if (todo.tag_id) {
      ids = [todo.tag_id];
    }

    const seen = new Set();
    const clean = [];
    for (const rawId of ids) {
      if (!rawId || seen.has(rawId)) continue;
      if (validIdSet && !validIdSet.has(rawId)) continue;
      seen.add(rawId);
      clean.push(rawId);
    }
    return clean;
  }

  function renderIconSvg(iconId, size = 12, extraClass = "") {
    const entry = ICON_MAP[iconId];
    if (!entry || !entry.svg) return "";
    return `<svg class="tag-svg-icon ${extraClass}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${entry.svg}</svg>`;
  }

  function renderMarker(tag, size = 12) {
    const color = sanitizeColor(tag?.color);
    const iconId = tag?.icon && ICON_MAP[tag.icon] ? tag.icon : "dot";
    if (iconId !== "dot") {
      return `<span class="tag-marker-icon" style="color:${color}">${renderIconSvg(iconId, size)}</span>`;
    }
    return `<span class="tag-dot" style="background:${color}"></span>`;
  }

  function renderPill(tag, { clickable = false, removable = false, active = false, extraClass = "", dataAttr = "" } = {}) {
    const color = sanitizeColor(tag?.color);
    const safeName = escapeHtml(tag?.name || "");
    const elTag = clickable ? "button" : "span";
    const typeAttr = clickable ? ' type="button"' : "";
    const activeCls = active ? " active" : "";
    const clickCls = clickable ? " is-clickable" : "";
    const removeBtn = removable
      ? `<button class="tag-pill-remove" data-remove-tag="${escapeHtml(tag.id)}" title="Убрать фильтр" type="button" aria-label="Убрать"><svg width="10" height="10" viewBox="0 0 12 12" fill="none"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>`
      : "";

    return `<${elTag} class="tag-pill${clickCls}${activeCls}${extraClass ? " " + extraClass : ""}" style="--tag-c:${color}"${typeAttr}${dataAttr ? " " + dataAttr : ""}>${renderMarker(tag, 12)}<span class="tag-pill-name">${safeName}</span>${removeBtn}</${elTag}>`;
  }

  function pickNextColor(existingTags = []) {
    const counts = new Map(PALETTE.map((c) => [c.hex.toLowerCase(), 0]));
    existingTags.forEach((t) => {
      const key = sanitizeColor(t.color).toLowerCase();
      if (counts.has(key)) counts.set(key, counts.get(key) + 1);
    });
    let bestHex = PALETTE[0].hex;
    let minCount = Infinity;
    for (const c of PALETTE) {
      const count = counts.get(c.hex.toLowerCase()) || 0;
      if (count < minCount) {
        minCount = count;
        bestHex = c.hex;
      }
    }
    return bestHex;
  }

  // Извлекает #теги из текста задачи, если они совпадают с существующими тегами
  function extractHashtags(rawText, existingTags = []) {
    if (!rawText || !existingTags.length) {
      return { cleanText: rawText, matchedTagIds: [] };
    }

    const byLowerName = new Map();
    existingTags.forEach((t) => {
      const key = t.name.trim().toLowerCase();
      if (key) byLowerName.set(key, t.id);
    });

    const matchedTagIds = [];
    const seen = new Set();

    const stripped = rawText.replace(/(^|\s)#([A-Za-zА-Яа-яЁёІіЇїЄєҐґ0-9_-]{1,24})(?=\s|$|[.,!?;:])/g, (full, lead, token) => {
      const id = byLowerName.get(token.toLowerCase());
      if (!id) return full;
      if (!seen.has(id) && matchedTagIds.length < MAX_TAGS_PER_TODO) {
        seen.add(id);
        matchedTagIds.push(id);
      }
      return lead;
    }).replace(/\s{2,}/g, " ").trim();

    if (!stripped) {
      return { cleanText: rawText.trim(), matchedTagIds };
    }
    return { cleanText: stripped, matchedTagIds };
  }

  return {
    MAX_TAGS_PER_TODO,
    PALETTE,
    ICONS,
    ICON_MAP,
    escapeHtml,
    sanitizeColor,
    normalizeTag,
    getTodoTagIds,
    renderIconSvg,
    renderMarker,
    renderPill,
    pickNextColor,
    extractHashtags
  };
})();
