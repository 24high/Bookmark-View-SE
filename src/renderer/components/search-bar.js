/*
 * Copyright 2026 Dennis Michael Heine. All rights reserved.
 * Proprietary software. See LICENSE.md for the End User License Agreement.
 */

export function renderSearchControls(container, { searchValue, sortValue, onSearch, onSort }) {
  const wrapper = document.createElement('div');
  wrapper.className = 'search-toolbar';

  const searchLabel = document.createElement('label');
  searchLabel.className = 'search-field';
  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.placeholder = 'Search title, URL, or description';
  searchInput.value = searchValue;
  searchInput.autocomplete = 'off';
  searchInput.addEventListener('input', (event) => onSearch(event.target.value));
  searchLabel.appendChild(searchInput);

  const sortLabel = document.createElement('label');
  sortLabel.className = 'sort-field';
  const sortSelect = document.createElement('select');
  const options = [
    { value: 'date', label: 'Date' },
    { value: 'name', label: 'Name A-Z' },
    { value: 'domain', label: 'Domain' }
  ];

  for (const optionConfig of options) {
    const option = document.createElement('option');
    option.value = optionConfig.value;
    option.textContent = optionConfig.label;
    option.selected = optionConfig.value === sortValue;
    sortSelect.appendChild(option);
  }

  sortSelect.addEventListener('change', (event) => onSort(event.target.value));
  sortLabel.appendChild(sortSelect);

  wrapper.append(searchLabel, sortLabel);
  container.replaceChildren(wrapper);
}