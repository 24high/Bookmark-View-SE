/*
 * Copyright 2026 Dennis Michael Heine. All rights reserved.
 * Proprietary software. See LICENSE.md for the End User License Agreement.
 */

function createChipButton(label, active, count) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = active ? 'chip-button is-active' : 'chip-button';

  const labelSpan = document.createElement('span');
  labelSpan.textContent = label;
  button.appendChild(labelSpan);

  if (typeof count === 'number') {
    const countSpan = document.createElement('span');
    countSpan.className = 'chip-count';
    countSpan.textContent = String(count);
    button.appendChild(countSpan);
  }

  return button;
}

export function renderCategoryBar(container, items, activeId, onSelect) {
  const wrapper = document.createElement('div');
  wrapper.className = 'chip-row';

  for (const item of items) {
    const button = createChipButton(item.label, item.id === activeId, item.count);
    button.dataset.categoryId = item.id;
    button.addEventListener('click', () => onSelect(item.id));
    wrapper.appendChild(button);
  }

  container.replaceChildren(wrapper);
}