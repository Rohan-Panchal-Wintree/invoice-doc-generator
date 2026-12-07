import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";

export default function WebsiteSelect({
  websites = [],
  value,
  onChange,
  disabled = false,
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef(null);
  const inputRef = useRef(null);

  const selected = websites.find((website) => website.id === value);

  const filteredWebsites = websites.filter((website) =>
    website.name.toLowerCase().includes(search.trim().toLowerCase()),
  );

  useEffect(() => {
    function handleOutsideClick(event) {
      if (!containerRef.current?.contains(event.target)) {
        setOpen(false);
        setSearch("");
      }
    }

    document.addEventListener("pointerdown", handleOutsideClick);

    return () => {
      document.removeEventListener("pointerdown", handleOutsideClick);
    };
  }, []);

  function selectWebsite(id) {
    onChange(id);
    setOpen(false);
    setSearch("");
    setActiveIndex(0);
  }

  function toggleDropdown() {
    if (disabled) return;

    if (open) {
      setOpen(false);
      setSearch("");
    } else {
      setOpen(true);
      setActiveIndex(0);

      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      setOpen(false);
      setSearch("");
      return;
    }

    if (!open && ["Enter", " ", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      toggleDropdown();
      return;
    }

    if (!open) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) =>
        Math.min(index + 1, filteredWebsites.length - 1),
      );
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => Math.max(0, index - 1));
    }

    if (event.key === "Enter" && filteredWebsites[activeIndex]) {
      event.preventDefault();
      selectWebsite(filteredWebsites[activeIndex].id);
    }
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      onKeyDown={handleKeyDown}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={toggleDropdown}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-left text-sm text-slate-900 outline-none transition hover:border-slate-400 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="truncate">{selected?.name || "Select website"}</span>

        <ChevronDown
          size={17}
          className={`shrink-0 text-slate-500 transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xl">
          <div className="border-b border-slate-100 p-2">
            <div className="flex items-center gap-2 rounded-md border border-slate-200 px-3">
              <Search size={16} className="shrink-0 text-slate-400" />

              <input
                ref={inputRef}
                type="text"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setActiveIndex(0);
                }}
                placeholder="Search websites..."
                aria-label="Search websites"
                className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-slate-400"
              />
            </div>
          </div>

          <div
            role="listbox"
            aria-label="Websites"
            className="max-h-64 overflow-y-auto p-1"
          >
            {filteredWebsites.length === 0 ? (
              <p className="px-3 py-5 text-center text-sm text-slate-500">
                No websites found.
              </p>
            ) : (
              filteredWebsites.map((website, index) => (
                <button
                  key={website.id}
                  type="button"
                  role="option"
                  aria-selected={website.id === value}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectWebsite(website.id)}
                  className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-left text-sm transition ${
                    index === activeIndex
                      ? "bg-blue-50 text-blue-700"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="truncate">{website.name}</span>

                  {website.id === value && (
                    <Check size={16} className="shrink-0 text-blue-600" />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
