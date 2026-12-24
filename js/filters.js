// ==========================================
// МОДУЛЬ ФИЛЬТРАЦИИ И СТАТИСТИКИ (FilterEngine)
// Единая точка для статусов, тегов, «Без тега» и будущего поиска/сортировки
// ==========================================
window.FilterEngine = (() => {
  function createState() {
    return {
      status: "active",   // "active" | "all" | "done"
      tagIds: [],         // выбранные теги (AND-фильтр)
      untaggedOnly: false,
      search: "",         // задел под будущий поиск по тексту
      sortBy: "created_desc"
    };
  }

  function hasTagFilter(state) {
    return state.untaggedOnly || state.tagIds.length > 0;
  }

  function toggleTag(state, tagId, additive = false) {
    state.untaggedOnly = false;
    if (additive) {
      const idx = state.tagIds.indexOf(tagId);
      if (idx >= 0) {
        state.tagIds.splice(idx, 1);
      } else {
        state.tagIds.push(tagId);
      }
      return;
    }

    if (state.tagIds.length === 1 && state.tagIds[0] === tagId) {
      state.tagIds = [];
    } else {
      state.tagIds = [tagId];
    }
  }

  function removeTagFilter(state, tagId) {
    state.tagIds = state.tagIds.filter((id) => id !== tagId);
  }

  function toggleUntagged(state) {
    state.untaggedOnly = !state.untaggedOnly;
    if (state.untaggedOnly) {
      state.tagIds = [];
    }
  }

  function clearTagFilters(state) {
    state.tagIds = [];
    state.untaggedOnly = false;
  }

  function pruneDeletedTags(state, validIdSet) {
    state.tagIds = state.tagIds.filter((id) => validIdSet.has(id));
  }

  function getVisibleTodos(todos, state, validIdSet) {
    const query = (state.search || "").trim().toLowerCase();

    const filtered = todos.filter((todo) => {
      if (state.status === "active" && todo.done) return false;
      if (state.status === "done" && !todo.done) return false;

      const todoTagIds = window.TagService.getTodoTagIds(todo, validIdSet);

      if (state.untaggedOnly) {
        if (todoTagIds.length > 0) return false;
      } else if (state.tagIds.length > 0) {
        for (const reqId of state.tagIds) {
          if (!todoTagIds.includes(reqId)) return false;
        }
      }

      if (query && !String(todo.text || "").toLowerCase().includes(query)) {
        return false;
      }

      return true;
    });

    if (state.sortBy === "created_asc") {
      return filtered.slice().sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || "")));
    }

    return filtered;
  }

  function getStats(todos, tags) {
    const validIdSet = new Set(tags.map((t) => t.id));
    const tagCounts = new Map();
    tags.forEach((t) => tagCounts.set(t.id, { active: 0, total: 0 }));

    let done = 0;
    let untaggedActive = 0;
    let untaggedTotal = 0;

    for (const todo of todos) {
      if (todo.done) done++;
      const ids = window.TagService.getTodoTagIds(todo, validIdSet);
      if (ids.length === 0) {
        untaggedTotal++;
        if (!todo.done) untaggedActive++;
      } else {
        for (const id of ids) {
          const entry = tagCounts.get(id);
          if (entry) {
            entry.total++;
            if (!todo.done) entry.active++;
          }
        }
      }
    }

    const total = todos.length;
    return {
      total,
      done,
      left: total - done,
      untaggedActive,
      untaggedTotal,
      tagCounts,
      validIdSet
    };
  }

  return {
    createState,
    hasTagFilter,
    toggleTag,
    removeTagFilter,
    toggleUntagged,
    clearTagFilters,
    pruneDeletedTags,
    getVisibleTodos,
    getStats
  };
})();
