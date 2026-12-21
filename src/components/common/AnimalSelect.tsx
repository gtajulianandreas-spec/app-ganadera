import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import type { Animal } from '../../types/animal';

export interface AnimalSelectProps {
  animals: Animal[];
  value: string;
  onChange: (animalId: string) => void;
  label?: string;
  placeholder?: string;
  emptyMessage?: string;
  renderMeta?: (animal: Animal) => string;
  disabled?: boolean;
  compact?: boolean;
  id?: string;
  className?: string;
}

const MAX_RENDERED_OPTIONS = 80;

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Accent-insensitive animal search used by `AnimalSelect`.
 * Matches `earTagCode`, `name`, `electronicId`, `tattooCode`, `brandMark`, and `currentStage`,
 * prioritizing exact and prefix matches on `earTagCode`.
 */
export function filterAnimalsForPicker(animals: Animal[], query: string): Animal[] {
  const q = normalizeText(query);
  if (!q) return animals;

  const scored: Array<{ animal: Animal; rank: number }> = [];
  for (const animal of animals) {
    const tag = normalizeText(animal.earTagCode || '');
    const name = normalizeText(animal.name || '');
    const rfid = normalizeText(animal.electronicId || '');
    const tattoo = normalizeText(animal.tattooCode || '');
    const brand = normalizeText(animal.brandMark || '');
    const stage = normalizeText(animal.currentStage || '');

    let rank = 99;
    if (tag === q) rank = 0;
    else if (tag.startsWith(q)) rank = 1;
    else if (name.startsWith(q)) rank = 2;
    else if (tag.includes(q)) rank = 3;
    else if (name.includes(q)) rank = 4;
    else if (rfid.includes(q) || tattoo.includes(q) || brand.includes(q)) rank = 5;
    else if (stage.includes(q)) rank = 6;

    if (rank < 99) {
      scored.push({ animal, rank });
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    return (a.animal.earTagCode || '').localeCompare(b.animal.earTagCode || '');
  });

  return scored.map(entry => entry.animal);
}

export const AnimalSelect: React.FC<AnimalSelectProps> = ({
  animals,
  value,
  onChange,
  label,
  placeholder = 'Buscar por chapeta, nombre o RFID...',
  emptyMessage = 'Sin animales que coincidan',
  renderMeta,
  disabled = false,
  compact = false,
  id,
  className = '',
}) => {
  const generatedId = useId();
  const controlId = id || generatedId;
  const listboxId = `${controlId}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const selectedAnimal = useMemo(
    () => animals.find(a => a.id === value) || null,
    [animals, value]
  );

  const filtered = useMemo(
    () => filterAnimalsForPicker(animals, query),
    [animals, query]
  );

  const visibleOptions = useMemo(
    () => filtered.slice(0, MAX_RENDERED_OPTIONS),
    [filtered]
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setActiveIndex(0);
      const timer = window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 10);
      return () => window.clearTimeout(timer);
    } else {
      setQuery('');
    }
  }, [isOpen]);

  const handleSelect = (animal: Animal) => {
    onChange(animal.id);
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (!disabled && animals.length > 0) setIsOpen(true);
      }
      return;
    }

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setIsOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex(prev => Math.min(prev + 1, Math.max(0, visibleOptions.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex(prev => Math.max(prev - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = visibleOptions[activeIndex];
      if (target) handleSelect(target);
    }
  };

  const selectedMeta = selectedAnimal && renderMeta ? renderMeta(selectedAnimal) : null;

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {label && (
        <label
          htmlFor={controlId}
          className="block font-semibold text-[#173B33] mb-1 text-xs"
        >
          {label}
        </label>
      )}

      <button
        id={controlId}
        type="button"
        disabled={disabled || animals.length === 0}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        onClick={() => setIsOpen(prev => !prev)}
        onKeyDown={handleKeyDown}
        className={`w-full flex items-center justify-between gap-2 text-left bg-[#FAF6EF] border border-[#E8E0D0] rounded-[10px] transition-colors focus:outline-none focus:ring-2 focus:ring-[#0F3D36]/30 focus:border-[#0F3D36] disabled:opacity-60 disabled:cursor-not-allowed ${
          compact ? 'px-2.5 py-2 text-xs' : 'px-3 py-2 text-xs'
        }`}
      >
        <span className="min-w-0 flex-1 truncate">
          {selectedAnimal ? (
            <>
              <span className="font-mono font-bold text-[#173B33]">
                {selectedAnimal.earTagCode}
              </span>
              <span className="text-[#6B7A74] font-medium">
                {' '}
                · {selectedAnimal.name || 'Sin nombre'}
              </span>
              {selectedMeta && (
                <span className="text-[#6B7A74] text-[11px] font-normal">
                  {' '}
                  ({selectedMeta})
                </span>
              )}
            </>
          ) : (
            <span className="text-[#6B7A74]">
              {animals.length === 0 ? emptyMessage : 'Seleccionar animal...'}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-[#6B7A74] shrink-0 transition-transform ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          className="mt-1 w-full rounded-[12px] border border-[#E8E0D0] bg-[#FFFDF9] shadow-[0_8px_24px_rgba(23,59,51,0.12)] overflow-hidden z-30 relative"
          onKeyDown={handleKeyDown}
        >
          <div className="p-2 border-b border-[#E8E0D0] bg-[#FAF6EF]/70 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-[#6B7A74] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={e => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              placeholder={placeholder}
              aria-label={label ? `Buscar en ${label}` : placeholder}
              className="w-full bg-transparent text-xs text-[#173B33] placeholder-[#6B7A74] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setActiveIndex(0);
                  searchInputRef.current?.focus();
                }}
                aria-label="Limpiar búsqueda"
                className="p-0.5 rounded text-[#6B7A74] hover:text-[#173B33] hover:bg-[#E8E0D0]/50"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <span className="text-[10px] font-semibold text-[#6B7A74] tabular-nums whitespace-nowrap shrink-0">
              {filtered.length}/{animals.length}
            </span>
          </div>

          <ul
            id={listboxId}
            role="listbox"
            className="max-h-52 overflow-y-auto divide-y divide-[#E8E0D0]/40"
          >
            {visibleOptions.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-[#6B7A74]">
                {emptyMessage}
              </li>
            ) : (
              visibleOptions.map((animal, idx) => {
                const isSelected = animal.id === value;
                const isActive = idx === activeIndex;
                const meta = renderMeta ? renderMeta(animal) : null;
                return (
                  <li
                    key={animal.id}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(animal)}
                    className={`px-3 py-2 text-xs cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                      isSelected
                        ? 'bg-[#C5D9A3]/45 text-[#173B33] font-bold'
                        : isActive
                        ? 'bg-[#FAF6EF] text-[#173B33]'
                        : 'text-[#173B33] hover:bg-[#FAF6EF]'
                    }`}
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-mono font-bold">{animal.earTagCode}</span>
                      <span className="font-normal text-[#6B7A74]">
                        {' '}
                        · {animal.name || 'Sin nombre'}
                      </span>
                    </div>
                    {meta && (
                      <span className="text-[11px] font-medium text-[#6B7A74] whitespace-nowrap shrink-0">
                        {meta}
                      </span>
                    )}
                  </li>
                );
              })
            )}
          </ul>

          {filtered.length > MAX_RENDERED_OPTIONS && (
            <div className="px-3 py-1.5 text-[10px] text-[#6B7A74] bg-[#FAF6EF]/80 border-t border-[#E8E0D0]">
              Mostrando {MAX_RENDERED_OPTIONS} de {filtered.length}. Escribe más letras o el número de chapeta para refinar.
            </div>
          )}
        </div>
      )}
    </div>
  );
};
