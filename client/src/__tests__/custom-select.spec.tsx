import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act, useState } from 'react';
import { CustomSelect, SelectOption } from '../components/CustomSelect.tsx';

describe('CustomSelect Component', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  const options: SelectOption[] = [
    { value: 'opt1', label: 'Option 1' },
    { value: 'opt2', label: 'Option 2' },
    { value: 'opt3', label: 'Option 3' }
  ];

  it('renders selected option label and hidden fallback select', async () => {
    const handleChange = vi.fn();
    const root = createRoot(container);

    await act(async () => {
      root.render(<CustomSelect value="opt1" onChange={handleChange} options={options} id="test-select" />);
    });

    expect(container.textContent).toContain('Option 1');
    const hiddenSelect = container.querySelector('select#test-select') as HTMLSelectElement;
    expect(hiddenSelect).not.toBeNull();
    expect(hiddenSelect.value).toBe('opt1');
  });

  it('opens and closes dropdown on trigger click', async () => {
    const handleChange = vi.fn();
    const root = createRoot(container);

    await act(async () => {
      root.render(<CustomSelect value="opt1" onChange={handleChange} options={options} />);
    });

    const trigger = container.querySelector('[role="combobox"]') as HTMLElement;
    expect(trigger).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    await act(async () => {
      trigger.click();
    });

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const listbox = container.querySelector('[role="listbox"]') as HTMLElement;
    expect(listbox).not.toBeNull();

    const optionNodes = container.querySelectorAll('[role="option"]');
    expect(optionNodes.length).toBe(3);

    // Click trigger again to close
    await act(async () => {
      trigger.click();
    });
    expect(container.querySelector('[role="listbox"]')).toBeNull();
  });

  it('calls onChange and closes when an option is clicked', async () => {
    let selectedValue = 'opt1';
    const handleChange = vi.fn((val: string) => {
      selectedValue = val;
    });

    const TestComponent = () => {
      const [val, setVal] = useState('opt1');
      return (
        <CustomSelect
          value={val}
          onChange={(newVal) => {
            setVal(newVal);
            handleChange(newVal);
          }}
          options={options}
        />
      );
    };

    const root = createRoot(container);
    await act(async () => {
      root.render(<TestComponent />);
    });

    const trigger = container.querySelector('[role="combobox"]') as HTMLElement;
    await act(async () => {
      trigger.click();
    });

    const option2 = container.querySelectorAll('[role="option"]')[1] as HTMLElement;
    expect(option2.textContent).toContain('Option 2');

    await act(async () => {
      option2.click();
    });

    expect(handleChange).toHaveBeenCalledWith('opt2');
    expect(selectedValue).toBe('opt2');
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(container.textContent).toContain('Option 2');
  });

  it('handles keyboard navigation and closing on Escape', async () => {
    const TestComponent = () => {
      const [val, setVal] = useState('opt1');
      return <CustomSelect value={val} onChange={setVal} options={options} />;
    };

    const root = createRoot(container);
    await act(async () => {
      root.render(<TestComponent />);
    });

    const trigger = container.querySelector('[role="combobox"]') as HTMLElement;

    // Open via Enter
    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();

    // Close via Escape
    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(container.querySelector('[role="listbox"]')).toBeNull();
  });
});
