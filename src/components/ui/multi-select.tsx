"use client";

import { useState } from "react";

import { CheckIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

export interface MultiSelectOption {
  value: string;
  label: string;
}

interface MultiSelectProps {
  options: MultiSelectOption[];
  /** Selected option values, in the order they were picked. */
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  id?: string;
  className?: string;
}

/**
 * A searchable multi-select composed from ShadCN pieces (Popover, Command,
 * Badge): a combobox button opens a filterable list where each option toggles,
 * and the picked options show as removable badges below it.
 */
const MultiSelect = ({
  options,
  value,
  onChange,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyMessage = "No results.",
  disabled,
  id,
  className,
}: MultiSelectProps): React.ReactElement => {
  const [open, setOpen] = useState(false);

  const selected = new Set(value);
  const selectedOptions = value
    .map((selectedValue) => options.find((option) => option.value === selectedValue))
    .filter((option): option is MultiSelectOption => option !== undefined);

  const toggle = (optionValue: string): void => {
    onChange(selected.has(optionValue) ? value.filter((v) => v !== optionValue) : [...value, optionValue]);
  };

  return (
    <div className={cn("flex w-full flex-col gap-2", className)}>
      {/* modal keeps wheel scrolling working when the popover is opened inside a Dialog */}
      <Popover open={open} onOpenChange={setOpen} modal>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="w-full justify-between font-normal"
          >
            <span className={cn("truncate", selectedOptions.length === 0 && "text-muted-foreground")}>
              {selectedOptions.length === 0 ? placeholder : `${selectedOptions.length} selected`}
            </span>
            <ChevronsUpDownIcon className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="p-0" style={{ width: "var(--radix-popover-trigger-width)" }}>
          <Command>
            <CommandInput placeholder={searchPlaceholder} />
            <CommandList>
              <CommandEmpty>{emptyMessage}</CommandEmpty>
              <CommandGroup>
                {options.map((option) => (
                  <CommandItem
                    key={option.value}
                    value={option.label}
                    onSelect={() => toggle(option.value)}
                    aria-checked={selected.has(option.value)}
                  >
                    <CheckIcon className={cn(selected.has(option.value) ? "opacity-100" : "opacity-0")} />
                    {option.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {selectedOptions.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Selected">
          {selectedOptions.map((option) => (
            <li key={option.value}>
              <Badge variant="secondary" className="gap-1 pr-1">
                {option.label}
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => toggle(option.value)}
                  disabled={disabled}
                  aria-label={`Remove ${option.label}`}
                  className="size-4 cursor-pointer rounded-sm p-0"
                >
                  <XIcon className="size-3" />
                </Button>
              </Badge>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export { MultiSelect };
