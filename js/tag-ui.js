// ==========================================
// UI-МОДУЛЬ ТЕГОВ (TagUI)
// Плавающий поповер с поиском и мультивыбором, модалка, сайдбар, настройки
// ==========================================
window.TagUI = (() => {
  let ctx = null;

  // Состояние модального окна тега
  let editingTagId = null;
  let modalColor = window.TagService.PALETTE[0].hex;
  let modalIcon = "dot";

  // Состояние плавающего поповера
  let popoverState = {
    open: false,
    mode: null,        // "composer" | "todo"
    todoId: null,
    anchorEl: null,
    query: ""
  };

  // Подтверждение удаления тега в настройках (2 клика)
  let pendingDeleteId = null;
  let pendingDeleteTimer = null;

  const els = {};

  function cacheElements() {
    els.modal = document.getElementById("tag-modal");
    els.modalEyebrow = document.getElementById("tag-modal-eyebrow");
    els.modalTitle = document.getElementById("tag-modal-title");
    els.modalCloseX = document.getElementById("tag-modal-close-x");
    els.nameInput = document.getElementById("tag-name-input");
    els.nameError = document.getElementById("tag-name-error");
    els.iconOptions = document.getElementById("tag-icon-options");
    els.colorOptions = document.getElementById("color-options");
    els.previewWrap = document.getElementById("tag-preview-slot");
    els.saveBtn = document.getElementById("tag-save-btn");
    els.cancelBtn = document.getElementById("tag-cancel-btn");
    els.deleteModalBtn = document.getElementById("tag-modal-delete-btn");

    els.popover = document.getElementById("tag-popover");
    els.popoverSearch = document.getElementById("tag-popover-search");
    els.popoverCounter = document.getElementById("tag-popover-counter");
    els.popoverList = document.getElementById("tag-popover-list");
    els.popoverCreateRow = document.getElementById("tag-popover-create");
    els.popoverClearBtn = document.getElementById("tag-popover-clear");
    els.popoverManageBtn = document.getElementById("tag-popover-new-modal");

    els.composer = document.getElementById("task-composer");
    els.todoInput = document.getElementById("todo-input");
    els.pickBtn = document.getElementById("tag-pick-btn");
    els.composerTagsChips = document.getElementById("composer-tags-chips");
    els.hashtagSuggest = document.getElementById("hashtag-suggest");

    els.sidebarList = document.getElementById("sidebar-tags-list");
    els.mobileFilters = document.getElementById("tag-filters");
    els.settingsList = document.getElementById("tags-list");
    els.activeBar = document.getElementById("desktop-active-tag-bar");
    els.activePills = document.getElementById("desktop-active-tag-pills");
  }

  function renderPaletteButtons() {
    if (!els.colorOptions) return;
    els.colorOptions.innerHTML = window.TagService.PALETTE.map((c) => `
      <button
        class="color-opt ${c.hex === modalColor ? "active" : ""}"
        data-color="${c.hex}"
        style="--swatch:${c.hex}"
        title="${c.label}"
        type="button"
        aria-label="${c.label}"
      >
        <svg class="color-opt-check" width="12" height="12" viewBox="0 0 12 12" fill="none">
          <path d="M2.2 6.2l2.5 2.5L9.8 3.5" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    `).join("");
  }

  function renderIconButtons() {
    if (!els.iconOptions) return;
    els.iconOptions.innerHTML = window.TagService.ICONS.map((ic) => {
      const inner = ic.id === "dot"
        ? `<span class="icon-opt-dot" style="background:${modalColor}"></span>`
        : window.TagService.renderIconSvg(ic.id, 15);
      return `
        <button
          class="icon-opt ${ic.id === modalIcon ? "active" : ""}"
          data-icon="${ic.id}"
          title="${ic.label}"
          type="button"
          aria-label="${ic.label}"
        >${inner}</button>
      `;
    }).join("");
  }

  function updateModalPreview() {
    if (!els.previewWrap) return;
    const name = els.nameInput?.value.trim() || "Название тега";
    els.previewWrap.innerHTML = window.TagService.renderPill({
      id: "preview",
      name,
      color: modalColor,
      icon: modalIcon
    });
    const dotPreview = els.iconOptions?.querySelector(".icon-opt-dot");
    if (dotPreview) dotPreview.style.background = modalColor;
  }

  function setModalError(msg) {
    if (!els.nameError) return;
    els.nameError.textContent = msg || "";
    els.nameError.classList.toggle("hidden", !msg);
    els.nameInput?.classList.toggle("error", !!msg);
  }

  function openModal(editId = null, prefillName = "", fromHistory = false) {
    closePopover();
    editingTagId = editId;
    const tags = ctx.getTags();
    setModalError("");

    if (editId) {
      const tag = tags.find((t) => t.id === editId);
      if (tag) {
        modalColor = tag.color;
        modalIcon = tag.icon || "dot";
        if (els.nameInput) els.nameInput.value = tag.name;
      }
      if (els.modalEyebrow) els.modalEyebrow.textContent = "Редактирование";
      if (els.modalTitle) els.modalTitle.textContent = "Изменить тег";
      if (els.saveBtn) els.saveBtn.textContent = "Сохранить";
      els.deleteModalBtn?.classList.remove("hidden");
      resetModalDeleteConfirm();
    } else {
      modalColor = window.TagService.pickNextColor(tags);
      modalIcon = "dot";
      if (els.nameInput) els.nameInput.value = prefillName || "";
      if (els.modalEyebrow) els.modalEyebrow.textContent = "Новый тег";
      if (els.modalTitle) els.modalTitle.textContent = "Создать тег";
      if (els.saveBtn) els.saveBtn.textContent = "Создать тег";
      els.deleteModalBtn?.classList.add("hidden");
    }

    renderPaletteButtons();
    renderIconButtons();
    updateModalPreview();
    els.modal?.classList.remove("hidden");
    if (fromHistory !== true) {
      window.HistoryManager?.push();
    }
    setTimeout(() => {
      els.nameInput?.focus();
      els.nameInput?.select();
    }, 40);
  }

  function closeModal(fromHistory = false) {
    const wasOpen = Boolean(els.modal && !els.modal.classList.contains("hidden"));
    els.modal?.classList.add("hidden");
    resetModalDeleteConfirm();
    setModalError("");
    if (wasOpen && fromHistory !== true) {
      window.HistoryManager?.notifyModalClosed();
    }
  }

  function getEditingTagId() {
    return editingTagId;
  }

  let modalDeleteTimer = null;
  function resetModalDeleteConfirm() {
    if (modalDeleteTimer) {
      clearTimeout(modalDeleteTimer);
      modalDeleteTimer = null;
    }
    if (els.deleteModalBtn) {
      els.deleteModalBtn.classList.remove("confirm-mode");
      els.deleteModalBtn.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
        </svg>
        <span>Удалить</span>
      `;
    }
  }

  async function handleModalSave() {
    const name = els.nameInput?.value.trim() || "";
    if (!name) {
      setModalError("Введите название тега");
      els.nameInput?.focus();
      return;
    }

    const duplicate = ctx.getTags().find(
      (t) => t.name.toLowerCase() === name.toLowerCase() && t.id !== editingTagId
    );
    if (duplicate) {
      setModalError("Тег с таким названием уже существует");
      els.nameInput?.focus();
      return;
    }

    if (els.saveBtn) els.saveBtn.disabled = true;
    try {
      await ctx.onSaveTag({ name, color: modalColor, icon: modalIcon }, editingTagId);
      closeModal();
    } finally {
      if (els.saveBtn) els.saveBtn.disabled = false;
    }
  }

  // ==========================================
  // ПЛАВАЮЩИЙ ПОПОВЕР ВЫБОРА ТЕГОВ
  // ==========================================
  function getPopoverSelectedIds() {
    if (popoverState.mode === "custom") {
      return Array.isArray(popoverState.getSelectedIds?.()) ? popoverState.getSelectedIds() : [];
    }
    if (popoverState.mode === "composer") {
      return ctx.getComposerTagIds();
    }
    if (popoverState.mode === "todo" && popoverState.todoId) {
      const todo = ctx.getTodos().find((t) => t.id === popoverState.todoId);
      const validIds = new Set(ctx.getTags().map((t) => t.id));
      return window.TagService.getTodoTagIds(todo, validIds);
    }
    return [];
  }

  function resolvePopoverAnchor() {
    if (popoverState.anchorEl && popoverState.anchorEl.isConnected) {
      return popoverState.anchorEl;
    }
    if (popoverState.mode === "composer" && els.pickBtn?.isConnected) {
      popoverState.anchorEl = els.pickBtn;
      return els.pickBtn;
    }
    if (popoverState.mode === "todo" && popoverState.todoId) {
      const card = document.querySelector(`.todo-item[data-id="${CSS.escape(popoverState.todoId)}"]`);
      const fallback = card?.querySelector(".add-tag-to-item, .item-tag-pill, .todo-tags-row");
      if (fallback) {
        popoverState.anchorEl = fallback;
        return fallback;
      }
    }
    return null;
  }

  function positionPopover() {
    const pop = els.popover;
    const anchor = resolvePopoverAnchor();
    if (!pop || !anchor || !popoverState.open) return;

    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popWidth = Math.min(280, vw - 24);
    pop.style.width = `${popWidth}px`;

    // Измеряем высоту после рендера
    const popHeight = pop.offsetHeight || 280;
    const margin = 8;

    let left = rect.left;
    if (left + popWidth > vw - 12) {
      left = Math.max(12, rect.right - popWidth);
    }
    if (left < 12) left = 12;

    const spaceBelow = vh - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    let top;
    if (spaceBelow >= popHeight || spaceBelow >= spaceAbove) {
      top = Math.min(rect.bottom + margin, vh - popHeight - 12);
    } else {
      top = Math.max(12, rect.top - popHeight - margin);
    }

    pop.style.left = `${Math.round(left)}px`;
    pop.style.top = `${Math.round(top)}px`;
  }

  function renderPopoverContents() {
    if (!popoverState.open || !els.popoverList) return;
    const tags = ctx.getTags();
    const selectedIds = getPopoverSelectedIds();
    const maxTags = window.TagService.MAX_TAGS_PER_TODO;
    const query = popoverState.query.trim();
    const qLower = query.toLowerCase();

    if (els.popoverCounter) {
      els.popoverCounter.textContent = `${selectedIds.length} / ${maxTags}`;
      els.popoverCounter.classList.toggle("at-limit", selectedIds.length >= maxTags);
    }

    const filtered = qLower
      ? tags.filter((t) => t.name.toLowerCase().includes(qLower))
      : tags;

    const exactMatch = qLower && tags.some((t) => t.name.toLowerCase() === qLower);

    if (filtered.length === 0 && !query) {
      els.popoverList.innerHTML = `<div class="tag-popover-empty">Тегов пока нет — введите название выше, чтобы создать первый.</div>`;
    } else if (filtered.length === 0) {
      els.popoverList.innerHTML = `<div class="tag-popover-empty">Совпадений нет</div>`;
    } else {
      els.popoverList.innerHTML = filtered.map((t) => {
        const isSelected = selectedIds.includes(t.id);
        const disabled = !isSelected && selectedIds.length >= maxTags;
        return `
          <button
            class="tag-popover-option ${isSelected ? "selected" : ""}"
            data-tag-id="${window.TagService.escapeHtml(t.id)}"
            ${disabled ? "disabled" : ""}
            type="button"
          >
            <span class="tag-popover-opt-left">
              ${window.TagService.renderMarker(t, 13)}
              <span class="tag-popover-opt-name">${window.TagService.escapeHtml(t.name)}</span>
            </span>
            <span class="tag-popover-check">
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                <path d="M2 6.2l2.6 2.6L10 3.2" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </span>
          </button>
        `;
      }).join("");
    }

    if (els.popoverCreateRow) {
      if (query && !exactMatch && query.length <= 24) {
        const nextColor = window.TagService.pickNextColor(tags);
        els.popoverCreateRow.innerHTML = `
          <span class="tag-dot" style="background:${nextColor}"></span>
          <span>Создать <strong>«${window.TagService.escapeHtml(query)}»</strong></span>
        `;
        els.popoverCreateRow.classList.remove("hidden");
      } else {
        els.popoverCreateRow.classList.add("hidden");
      }
    }

    if (els.popoverClearBtn) {
      els.popoverClearBtn.classList.toggle("hidden", selectedIds.length === 0);
    }

    positionPopover();
  }

  function openPopover({ mode, todoId = null, anchorEl, getSelectedIds = null, onChange = null }) {
    window.DatePickerUI?.closePopover();
    window.PriorityUI?.closePopover();
    window.BoardUI?.closeJumpPopover?.();
    if (
      popoverState.open &&
      popoverState.mode === mode &&
      popoverState.todoId === todoId &&
      popoverState.anchorEl === anchorEl
    ) {
      closePopover();
      return;
    }

    popoverState = {
      open: true,
      mode,
      todoId,
      anchorEl,
      getSelectedIds,
      onChange,
      query: ""
    };

    if (els.popoverSearch) els.popoverSearch.value = "";
    els.popover?.classList.remove("hidden");
    renderPopoverContents();

    if (window.innerWidth >= 900) {
      setTimeout(() => els.popoverSearch?.focus(), 20);
    }
  }

  function closePopover() {
    if (!popoverState.open) return;
    popoverState.open = false;
    popoverState.anchorEl = null;
    els.popover?.classList.add("hidden");
  }

  async function toggleTagInPopover(tagId) {
    const current = [...getPopoverSelectedIds()];
    const idx = current.indexOf(tagId);
    let next;
    if (idx >= 0) {
      next = current.filter((id) => id !== tagId);
    } else {
      if (current.length >= window.TagService.MAX_TAGS_PER_TODO) return;
      next = [...current, tagId];
    }

    if (popoverState.mode === "custom") {
      popoverState.onChange?.(next);
    } else if (popoverState.mode === "composer") {
      ctx.setComposerTagIds(next, true);
    } else if (popoverState.mode === "todo" && popoverState.todoId) {
      await ctx.onUpdateTodoTags(popoverState.todoId, next);
    }
    renderPopoverContents();
  }

  async function quickCreateFromPopover() {
    const name = popoverState.query.trim();
    if (!name || name.length > 24) return;

    const existing = ctx.getTags().find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      await toggleTagInPopover(existing.id);
      popoverState.query = "";
      if (els.popoverSearch) els.popoverSearch.value = "";
      renderPopoverContents();
      return;
    }

    const color = window.TagService.pickNextColor(ctx.getTags());
    const created = await ctx.onSaveTag({ name, color, icon: "dot" }, null);

    popoverState.query = "";
    if (els.popoverSearch) els.popoverSearch.value = "";

    if (created?.id) {
      const current = getPopoverSelectedIds();
      if (current.length < window.TagService.MAX_TAGS_PER_TODO && !current.includes(created.id)) {
        const next = [...current, created.id];
        if (popoverState.mode === "custom") {
          popoverState.onChange?.(next);
        } else if (popoverState.mode === "composer") {
          ctx.setComposerTagIds(next, true);
        } else if (popoverState.mode === "todo" && popoverState.todoId) {
          await ctx.onUpdateTodoTags(popoverState.todoId, next);
        }
      }
    }
    renderPopoverContents();
  }

  // ==========================================
  // КОМПОЗЕР: ЧИПЫ ТЕГОВ И #ХЭШТЕГ-АВТОКОМПЛИТ
  // ==========================================
  let suggestState = {
    open: false,
    token: "",
    startIdx: -1,
    endIdx: -1,
    items: [],
    activeIndex: 0,
    userNavigated: false
  };

  function renderComposerButton() {
    const tags = ctx.getTags();
    const selectedIds = ctx.getComposerTagIds().filter((id) => tags.some((t) => t.id === id));
    const selectedTags = selectedIds.map((id) => tags.find((t) => t.id === id)).filter(Boolean);

    if (els.pickBtn) {
      els.pickBtn.classList.toggle("has-tag", selectedTags.length > 0);
      els.pickBtn.classList.toggle("hidden", selectedTags.length >= window.TagService.MAX_TAGS_PER_TODO);
    }

    if (els.composerTagsChips) {
      if (selectedTags.length === 0) {
        els.composerTagsChips.innerHTML = "";
      } else {
        els.composerTagsChips.innerHTML = selectedTags
          .map((t) => window.TagService.renderPill(t, { removable: true, extraClass: "composer-tag-chip" }))
          .join("");

        els.composerTagsChips.querySelectorAll("[data-remove-tag]").forEach((btn) => {
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            const idToRemove = btn.dataset.removeTag;
            const next = ctx.getComposerTagIds().filter((id) => id !== idToRemove);
            ctx.setComposerTagIds(next, true);
            els.todoInput?.focus();
          });
        });
      }
    }
  }

  function closeHashtagSuggest() {
    if (!suggestState.open) return;
    suggestState.open = false;
    suggestState.items = [];
    suggestState.activeIndex = 0;
    suggestState.userNavigated = false;
    els.hashtagSuggest?.classList.add("hidden");
  }

  function isHashtagSuggestOpen() {
    return suggestState.open;
  }

  function renderHashtagSuggest() {
    const box = els.hashtagSuggest;
    if (!box) return;
    if (!suggestState.open || suggestState.items.length === 0) {
      box.classList.add("hidden");
      return;
    }

    const selectedIds = ctx.getComposerTagIds();
    box.innerHTML = suggestState.items.map((item, idx) => {
      const isActive = idx === suggestState.activeIndex;
      if (item.kind === "create") {
        return `
          <button class="hashtag-suggest-item is-create ${isActive ? "active" : ""}" data-suggest-idx="${idx}" type="button" role="option" aria-selected="${isActive}">
            <span class="hashtag-suggest-left">
              <span class="tag-dot" style="background:${item.color}"></span>
              <span>Создать тег <strong>«${window.TagService.escapeHtml(item.name)}»</strong></span>
            </span>
            <span class="hashtag-suggest-kbd">Enter</span>
          </button>
        `;
      }
      const already = selectedIds.includes(item.tag.id);
      return `
        <button class="hashtag-suggest-item ${isActive ? "active" : ""} ${already ? "is-attached" : ""}" data-suggest-idx="${idx}" type="button" role="option" aria-selected="${isActive}">
          <span class="hashtag-suggest-left">
            ${window.TagService.renderMarker(item.tag, 13)}
            <span>${window.TagService.escapeHtml(item.tag.name)}</span>
          </span>
          ${already ? '<span class="hashtag-suggest-badge">добавлен</span>' : '<span class="hashtag-suggest-kbd">Tab</span>'}
        </button>
      `;
    }).join("");

    box.classList.remove("hidden");
  }

  function updateHashtagSuggest() {
    const inputEl = els.todoInput;
    if (!inputEl) return;

    const val = inputEl.value;
    const caret = inputEl.selectionStart ?? val.length;
    const beforeCaret = val.slice(0, caret);
    const match = beforeCaret.match(/(^|\s)#([^\s#]{0,24})$/);

    if (!match) {
      closeHashtagSuggest();
      return;
    }

    const token = match[2];
    const tokenLower = token.toLowerCase();
    const startIdx = caret - token.length - 1; // позиция '#'
    const tags = ctx.getTags();
    const matched = tokenLower
      ? tags.filter((t) => t.name.toLowerCase().includes(tokenLower))
      : tags.slice(0, 8);

    const items = matched.slice(0, 6).map((tag) => ({ kind: "tag", tag }));
    const exactExists = tokenLower && tags.some((t) => t.name.toLowerCase() === tokenLower);
    if (token.trim() && !exactExists) {
      items.push({
        kind: "create",
        name: token.trim(),
        color: window.TagService.pickNextColor(tags)
      });
    }

    if (items.length === 0) {
      closeHashtagSuggest();
      return;
    }

    suggestState = {
      open: true,
      token,
      startIdx,
      endIdx: caret,
      items,
      activeIndex: 0,
      userNavigated: false
    };
    renderHashtagSuggest();
  }

  async function applyHashtagSuggestion(index) {
    const item = suggestState.items[index];
    const inputEl = els.todoInput;
    if (!item || !inputEl) return;

    let tagId = null;
    if (item.kind === "tag") {
      tagId = item.tag.id;
    } else if (item.kind === "create") {
      const created = await ctx.onSaveTag({ name: item.name, color: item.color, icon: "dot" }, null);
      tagId = created?.id || null;
    }

    if (tagId) {
      const current = ctx.getComposerTagIds();
      if (!current.includes(tagId) && current.length < window.TagService.MAX_TAGS_PER_TODO) {
        ctx.setComposerTagIds([...current, tagId], true);
      }
    }

    // Удаляем #token из текста и оставляем курсор на месте
    const val = inputEl.value;
    const before = val.slice(0, suggestState.startIdx);
    const after = val.slice(suggestState.endIdx);
    const joined = (before + after).replace(/\s{2,}/g, " ");
    const nextCaret = Math.min(before.length, joined.length);
    inputEl.value = joined.trimStart();
    const adjustedCaret = Math.max(0, nextCaret - (joined.length - inputEl.value.length));
    inputEl.setSelectionRange(adjustedCaret, adjustedCaret);
    inputEl.dispatchEvent(new Event("input", { bubbles: true }));

    closeHashtagSuggest();
    inputEl.focus();
  }

  function handleComposerKeydown(e) {
    if (!suggestState.open) return false;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      suggestState.activeIndex = (suggestState.activeIndex + 1) % suggestState.items.length;
      suggestState.userNavigated = true;
      renderHashtagSuggest();
      return true;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      suggestState.activeIndex = (suggestState.activeIndex - 1 + suggestState.items.length) % suggestState.items.length;
      suggestState.userNavigated = true;
      renderHashtagSuggest();
      return true;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeHashtagSuggest();
      return true;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      applyHashtagSuggestion(suggestState.activeIndex);
      return true;
    }
    if (e.key === "Enter") {
      const activeItem = suggestState.items[suggestState.activeIndex];
      const exactMatchTag =
        !suggestState.userNavigated &&
        activeItem?.kind === "tag" &&
        activeItem.tag.name.toLowerCase() === suggestState.token.toLowerCase();

      // Если пользователь полностью дописал существующий #тег и нажал Enter — даём сразу отправить задачу
      if (exactMatchTag) {
        closeHashtagSuggest();
        return false;
      }

      e.preventDefault();
      applyHashtagSuggestion(suggestState.activeIndex);
      return true;
    }
    return false;
  }

  // ==========================================
  // РЕНДЕР ТЕГОВ В САЙДБАРЕ, МОБИЛЬНОЙ ЛЕНТЕ И АКТИВНОЙ ПАНЕЛИ
  // ==========================================
  function renderFilters(stats) {
    const tags = ctx.getTags();
    const filterState = ctx.getFilterState();
    const activePage = ctx.getActivePage();

    // 1) Мобильная горизонтальная лента
    if (els.mobileFilters) {
      const chips = tags.map((t) => {
        const isActive = filterState.tagIds.includes(t.id);
        return window.TagService.renderPill(t, {
          clickable: true,
          active: isActive,
          extraClass: "tag-filter-chip",
          dataAttr: `data-filter-tag="${window.TagService.escapeHtml(t.id)}"`
        });
      });

      if (tags.length > 0 || stats.untaggedActive > 0) {
        chips.push(`
          <button class="tag-filter-chip tag-filter-untagged ${filterState.untaggedOnly ? "active" : ""}" data-filter-untagged="true" type="button">
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
              <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.5 2.5"/>
            </svg>
            <span>Без тега</span>
            ${stats.untaggedActive > 0 ? `<span class="chip-count">${stats.untaggedActive}</span>` : ""}
          </button>
        `);
      }

      chips.push(`
        <button class="tag-filter-chip tag-filter-add" id="mobile-add-tag-chip" type="button" title="Создать тег">
          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M7 2v10M2 7h10"/>
          </svg>
          <span>Новый</span>
        </button>
      `);

      els.mobileFilters.innerHTML = chips.join("");

      els.mobileFilters.querySelectorAll("[data-filter-tag]").forEach((btn) => {
        btn.addEventListener("click", () => ctx.onToggleTagFilter(btn.dataset.filterTag, false));
      });
      els.mobileFilters.querySelector("[data-filter-untagged]")?.addEventListener("click", () => {
        ctx.onToggleUntaggedFilter();
      });
      els.mobileFilters.querySelector("#mobile-add-tag-chip")?.addEventListener("click", () => {
        openModal();
      });
    }

    // 2) Десктопный сайдбар
    if (els.sidebarList) {
      let html = "";

      if (tags.length === 0) {
        html += `
          <button class="sidebar-empty-cta" id="sidebar-empty-create-tag" type="button">
            <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round">
              <path d="M7 2v10M2 7h10"/>
            </svg>
            <span>Создать первый тег</span>
          </button>
        `;
      } else {
        html += tags.map((t) => {
          const count = stats.tagCounts.get(t.id)?.active || 0;
          const isActive = activePage === "tasks" && filterState.tagIds.includes(t.id);
          return `
            <div class="sidebar-tag-row ${isActive ? "active" : ""}">
              <button
                class="sidebar-item sidebar-tag-btn ${isActive ? "active" : ""}"
                data-tag-id="${window.TagService.escapeHtml(t.id)}"
                title="${window.TagService.escapeHtml(t.name)} (${count}) • Ctrl+клик для мультифильтра"
                type="button"
              >
                <span class="sidebar-item-left">
                  ${window.TagService.renderMarker(t, 14)}
                  <span class="sidebar-label">${window.TagService.escapeHtml(t.name)}</span>
                </span>
                <span class="sidebar-badge">${count}</span>
              </button>
              <button
                class="sidebar-tag-edit-btn"
                data-edit-tag="${window.TagService.escapeHtml(t.id)}"
                title="Редактировать тег"
                type="button"
              >
                <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                  <path d="M9.5 2.5l2 2L4 12H2v-2L9.5 2.5z" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
            </div>
          `;
        }).join("");
      }

      // Пункт «Без тега» для быстрого разбора неразобранных задач
      if (tags.length > 0 || stats.untaggedActive > 0) {
        const untaggedActiveCls = activePage === "tasks" && filterState.untaggedOnly ? "active" : "";
        html += `
          <button
            class="sidebar-item sidebar-untagged-btn ${untaggedActiveCls}"
            data-filter-untagged="true"
            title="Задачи без тега (${stats.untaggedActive})"
            type="button"
          >
            <span class="sidebar-item-left">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.5 2.5"/>
              </svg>
              <span class="sidebar-label">Без тега</span>
            </span>
            <span class="sidebar-badge">${stats.untaggedActive}</span>
          </button>
        `;
      }

      els.sidebarList.innerHTML = html;

      els.sidebarList.querySelector("#sidebar-empty-create-tag")?.addEventListener("click", () => openModal());
      els.sidebarList.querySelectorAll(".sidebar-tag-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          ctx.onToggleTagFilter(btn.dataset.tagId, e.ctrlKey || e.metaKey);
        });
      });
      els.sidebarList.querySelectorAll(".sidebar-tag-edit-btn").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          openModal(btn.dataset.editTag);
        });
      });
      els.sidebarList.querySelector("[data-filter-untagged]")?.addEventListener("click", () => {
        ctx.onToggleUntaggedFilter();
      });
    }

    // 3) Строка активных фильтров в шапке на ПК
    if (els.activeBar && els.activePills) {
      if (!window.FilterEngine.hasTagFilter(filterState)) {
        els.activeBar.classList.add("hidden");
        els.activePills.innerHTML = "";
      } else {
        if (filterState.untaggedOnly) {
          els.activePills.innerHTML = `
            <span class="tag-pill tag-pill-untagged">
              <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                <circle cx="8" cy="8" r="6" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.5 2.5"/>
              </svg>
              <span class="tag-pill-name">Без тега</span>
            </span>
          `;
        } else {
          const activeTags = filterState.tagIds
            .map((id) => tags.find((t) => t.id === id))
            .filter(Boolean);
          els.activePills.innerHTML = activeTags
            .map((t) => window.TagService.renderPill(t, { removable: true }))
            .join("");

          els.activePills.querySelectorAll("[data-remove-tag]").forEach((btn) => {
            btn.addEventListener("click", () => ctx.onRemoveTagFilter(btn.dataset.removeTag));
          });
        }
        els.activeBar.classList.remove("hidden");
      }
    }
  }

  // ==========================================
  // РЕНДЕР РАЗДЕЛА «ТЕГИ» В НАСТРОЙКАХ (В ЕДИНОМ СТИЛЕ СТРОК)
  // ==========================================
  function formatTaskCount(activeCount, totalCount) {
    if (totalCount === 0) return "Не используется";
    const word = (n) => {
      const m10 = n % 10;
      const m100 = n % 100;
      if (m10 === 1 && m100 !== 11) return "задача";
      if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return "задачи";
      return "задач";
    };
    if (activeCount === totalCount) {
      return `${totalCount} ${word(totalCount)}`;
    }
    return `${activeCount} активных · ${totalCount} всего`;
  }

  function renderSettingsList(stats) {
    if (!els.settingsList) return;
    const tags = ctx.getTags();

    if (tags.length === 0) {
      els.settingsList.innerHTML = `
        <div class="settings-row settings-tags-empty-row">
          <div class="settings-row-left-icon">
            <div class="row-icon-box">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/>
                <line x1="7" y1="7" x2="7.01" y2="7"/>
              </svg>
            </div>
            <div class="settings-row-info">
              <span class="settings-row-title">Тегов пока нет</span>
              <span class="settings-row-desc">Группируйте задачи по контексту, учёбе или проектам</span>
            </div>
          </div>
          <button class="settings-outline-btn" id="settings-empty-add-tag" type="button">
            <span>Создать тег</span>
          </button>
        </div>
      `;
      els.settingsList.querySelector("#settings-empty-add-tag")?.addEventListener("click", () => openModal());
      return;
    }

    els.settingsList.innerHTML = tags.map((t, index) => {
      const counts = stats.tagCounts.get(t.id) || { active: 0, total: 0 };
      const isConfirming = pendingDeleteId === t.id;
      return `
        ${index > 0 ? '<div class="settings-row-sep"></div>' : ""}
        <div class="settings-tag-row">
          <div class="settings-tag-main">
            ${window.TagService.renderPill(t)}
            <span class="settings-tag-meta">${formatTaskCount(counts.active, counts.total)}</span>
          </div>
          <div class="settings-tag-actions">
            <button class="tag-action-btn" data-edit="${window.TagService.escapeHtml(t.id)}" title="Редактировать" type="button">
              <svg width="15" height="15" viewBox="0 0 14 14" fill="none">
                <path d="M9.5 2.5l2 2L4 12H2v-2L9.5 2.5z" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
            <button
              class="tag-action-btn delete ${isConfirming ? "confirm-mode" : ""}"
              data-delete="${window.TagService.escapeHtml(t.id)}"
              title="${isConfirming ? "Нажмите ещё раз для удаления" : "Удалить тег"}"
              type="button"
            >
              ${isConfirming
                ? `<span class="tag-delete-confirm-text">Удалить?</span>`
                : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`
              }
            </button>
          </div>
        </div>
      `;
    }).join("");

    els.settingsList.querySelectorAll("[data-edit]").forEach((btn) => {
      btn.addEventListener("click", () => openModal(btn.dataset.edit));
    });

    els.settingsList.querySelectorAll("[data-delete]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.delete;
        if (pendingDeleteId === id) {
          clearTimeout(pendingDeleteTimer);
          pendingDeleteId = null;
          await ctx.onDeleteTag(id);
        } else {
          pendingDeleteId = id;
          clearTimeout(pendingDeleteTimer);
          renderSettingsList(window.FilterEngine.getStats(ctx.getTodos(), ctx.getTags()));
          pendingDeleteTimer = setTimeout(() => {
            pendingDeleteId = null;
            renderSettingsList(window.FilterEngine.getStats(ctx.getTodos(), ctx.getTags()));
          }, 3000);
        }
      });
    });
  }

  // ==========================================
  // ИНИЦИАЛИЗАЦИЯ ОБРАБОТЧИКОВ
  // ==========================================
  function init(context) {
    ctx = context;
    cacheElements();

    // Кнопка выбора тегов в строке ввода
    els.pickBtn?.addEventListener("click", (e) => {
      e.stopPropagation();
      closeHashtagSuggest();
      openPopover({ mode: "composer", anchorEl: els.pickBtn });
    });

    // Подсказка по # при вводе задачи
    els.todoInput?.addEventListener("input", () => updateHashtagSuggest());
    els.todoInput?.addEventListener("click", () => updateHashtagSuggest());
    els.hashtagSuggest?.addEventListener("pointerdown", (e) => {
      const btn = e.target.closest("[data-suggest-idx]");
      if (!btn) return;
      e.preventDefault();
      applyHashtagSuggestion(Number(btn.dataset.suggestIdx));
    });

    // События внутри плавающего поповера
    els.popover?.addEventListener("click", (e) => e.stopPropagation());

    els.popoverSearch?.addEventListener("input", (e) => {
      popoverState.query = e.target.value;
      renderPopoverContents();
    });

    els.popoverSearch?.addEventListener("keydown", async (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const firstOpt = els.popoverList?.querySelector(".tag-popover-option:not(:disabled)");
        if (firstOpt && els.popoverCreateRow?.classList.contains("hidden")) {
          await toggleTagInPopover(firstOpt.dataset.tagId);
        } else if (!els.popoverCreateRow?.classList.contains("hidden")) {
          await quickCreateFromPopover();
        }
      } else if (e.key === "Escape") {
        closePopover();
      }
    });

    els.popoverList?.addEventListener("click", async (e) => {
      const btn = e.target.closest(".tag-popover-option");
      if (!btn || btn.disabled) return;
      await toggleTagInPopover(btn.dataset.tagId);
    });

    els.popoverCreateRow?.addEventListener("click", () => quickCreateFromPopover());

    els.popoverClearBtn?.addEventListener("click", async () => {
      if (popoverState.mode === "custom") {
        popoverState.onChange?.([]);
      } else if (popoverState.mode === "composer") {
        ctx.setComposerTagIds([], true);
      } else if (popoverState.mode === "todo" && popoverState.todoId) {
        await ctx.onUpdateTodoTags(popoverState.todoId, []);
      }
      renderPopoverContents();
    });

    els.popoverManageBtn?.addEventListener("click", () => {
      const prefill = popoverState.query.trim();
      openModal(null, prefill);
    });

    document.addEventListener("click", (e) => {
      if (suggestState.open && !els.composer?.contains(e.target)) {
        closeHashtagSuggest();
      }
      if (!popoverState.open) return;
      if (els.popover?.contains(e.target)) return;
      if (popoverState.anchorEl?.contains(e.target)) return;
      closePopover();
    });

    window.addEventListener("resize", () => {
      if (popoverState.open) positionPopover();
    });

    window.addEventListener("scroll", () => {
      if (popoverState.open) positionPopover();
    }, true);

    // Модальное окно тега
    document.getElementById("add-tag-btn")?.addEventListener("click", () => openModal());
    document.getElementById("sidebar-add-tag-btn")?.addEventListener("click", () => openModal());

    els.nameInput?.addEventListener("input", () => {
      setModalError("");
      updateModalPreview();
    });

    els.nameInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleModalSave();
      }
    });

    els.colorOptions?.addEventListener("click", (e) => {
      const btn = e.target.closest(".color-opt");
      if (!btn) return;
      modalColor = btn.dataset.color;
      renderPaletteButtons();
      updateModalPreview();
    });

    els.iconOptions?.addEventListener("click", (e) => {
      const btn = e.target.closest(".icon-opt");
      if (!btn) return;
      modalIcon = btn.dataset.icon;
      renderIconButtons();
      updateModalPreview();
    });

    els.saveBtn?.addEventListener("click", handleModalSave);
    els.cancelBtn?.addEventListener("click", () => closeModal(false));
    els.modalCloseX?.addEventListener("click", () => closeModal(false));
    els.modal?.addEventListener("click", (e) => {
      if (e.target === els.modal) closeModal();
    });

    els.deleteModalBtn?.addEventListener("click", async () => {
      if (!editingTagId) return;
      if (els.deleteModalBtn.classList.contains("confirm-mode")) {
        clearTimeout(modalDeleteTimer);
        const idToDelete = editingTagId;
        closeModal();
        await ctx.onDeleteTag(idToDelete);
      } else {
        els.deleteModalBtn.classList.add("confirm-mode");
        els.deleteModalBtn.innerHTML = `<span>Подтвердить удаление</span>`;
        modalDeleteTimer = setTimeout(resetModalDeleteConfirm, 3000);
      }
    });
  }

  return {
    init,
    openModal,
    closeModal,
    getEditingTagId,
    openPopover,
    closePopover,
    closeHashtagSuggest,
    isHashtagSuggestOpen,
    handleComposerKeydown,
    refreshPopover: renderPopoverContents,
    renderComposerButton,
    renderFilters,
    renderSettingsList
  };
})();
