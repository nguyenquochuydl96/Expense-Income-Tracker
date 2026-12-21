import React from 'react';
import { Calendar } from 'lucide-react';
import { getTodayIsoDate } from '../utils/csvParser';
import { appliedMonths, monthLabel, monthResults, monthTriggerLabel } from '../utils/monthFilter';
import { ExcelFilterDropdown } from './ExcelFilterDropdown';

export interface MultiMonthPickerDropdownProps {
  availableMonths: string[];
  selectedMonths: string[];
  onChange: (newMonths: string[]) => void;
  monthRecordCounts?: Record<string, number>;
}

function monthBadge(key: string) {
  return key === getTodayIsoDate().slice(0, 7) ? 'Hiện tại' : undefined;
}

export function MultiMonthPickerDropdown({
  availableMonths, selectedMonths, monthRecordCounts = {}, onChange,
}: MultiMonthPickerDropdownProps) {
  return (
    <ExcelFilterDropdown
      title={monthTriggerLabel(selectedMonths, availableMonths)}
      subject="tháng"
      icon={Calendar}
      options={availableMonths}
      selected={selectedMonths}
      counts={monthRecordCounts}
      results={monthResults}
      selection={appliedMonths}
      label={monthLabel}
      badge={monthBadge}
      onChange={onChange}
    />
  );
}
