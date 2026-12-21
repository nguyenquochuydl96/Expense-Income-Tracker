import React from 'react';
import { Tag } from 'lucide-react';
import { getCategoryIcon } from '../utils/categoryIcons';
import { appliedCategories, categoryResults } from '../utils/categoryFilter';
import { ExcelFilterDropdown } from './ExcelFilterDropdown';

export interface MultiCategoryPickerDropdownProps {
  allCategories: string[];
  selectedCategories: string[];
  onChange: (categories: string[]) => void;
  categoryRecordCounts: Record<string, number>;
  clearButtonRef?: React.RefObject<HTMLButtonElement | null>;
}

function renderCategoryIcon(name: string) {
  const { icon: Icon, color } = getCategoryIcon(name);
  return <Icon className={`size-4 shrink-0 ${color}`} />;
}

export function MultiCategoryPickerDropdown({
  allCategories, selectedCategories, categoryRecordCounts, onChange, clearButtonRef,
}: MultiCategoryPickerDropdownProps) {
  const all = !selectedCategories.length || selectedCategories.includes('ALL') ||
    allCategories.every(name => selectedCategories.includes(name));
  const title = all ? 'Tất cả danh mục' : selectedCategories.length === 1
    ? selectedCategories[0] : `${selectedCategories.length} danh mục`;

  return (
    <ExcelFilterDropdown
      title={title}
      subject="danh mục"
      icon={Tag}
      options={allCategories}
      selected={selectedCategories}
      counts={categoryRecordCounts}
      results={categoryResults}
      selection={appliedCategories}
      renderIcon={renderCategoryIcon}
      onChange={onChange}
      clearButtonRef={clearButtonRef}
    />
  );
}
