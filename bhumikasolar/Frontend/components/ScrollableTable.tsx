import React from 'react';

interface ScrollableTableProps {
  children: React.ReactNode;
  maxHeight?: string;
  className?: string;
}

export const ScrollableTable: React.FC<ScrollableTableProps> = ({
  children,
  maxHeight = 'max-h-[70vh]',
  className = '',
}) => {
  return (
    <div
      className={`overflow-auto custom-scrollbar ${maxHeight} ${className}`}
      style={{
        scrollbarGutter: 'stable',
        scrollbarWidth: 'thin',
        scrollbarColor: 'rgba(148,163,184,0.60) transparent'
      }}
    >
      <table className="w-full">
        {children}
      </table>
    </div>
  );
};

interface StickyTableHeaderProps {
  children: React.ReactNode;
  className?: string;
}

export const StickyTableHeader: React.FC<StickyTableHeaderProps> = ({
  children,
  className = '',
}) => {
  return (
    <thead className={`sticky top-0 z-10 bg-white/95 dark:bg-slate-900/85 backdrop-blur ${className}`}>
      {children}
    </thead>
  );
};
